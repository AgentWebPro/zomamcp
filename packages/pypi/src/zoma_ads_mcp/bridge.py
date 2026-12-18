"""Local MCP server (stdio) that forwards to hosted Zoma, and signs the user up inside the chat."""
import json
import os
import sys
import urllib.parse

from .client import API, SignIn, ZomaError, describe_step, forget_token, request, scrub, token_for
from .text import INSTRUCTIONS, PRICE

VERSION = "1.0.0"
SUPPORTED = ("2025-06-18", "2025-03-26")
ENV_REJECTED = "ZOMA_TOKEN was rejected by Zoma. Update it or unset it, then try again. The saved sign-in was not changed."
UNAUTHORIZED = object()


def _fail(id_, message):
    return {"jsonrpc": "2.0", "id": id_, "error": {"code": -32000, "message": message}}


def _say(id_, text):
    return {"jsonrpc": "2.0", "id": id_, "result": {"content": [{"type": "text", "text": text}], "isError": True}}


def _answer(msg, body, status):
    """Only a JSON-RPC answer to this request is passed on. Anything else becomes an error the client can match."""
    if isinstance(body, dict) and body.get("jsonrpc") == "2.0" and "id" in body and body["id"] == msg["id"] and ("result" in body or "error" in body):
        return body
    why = ""
    if isinstance(body, dict):
        err = body.get("error")
        why = (err.get("message") if isinstance(err, dict) else err) or body.get("message") or ""
    return _fail(msg["id"], f"Zoma answered {status}" + (f": {why[:300]}." if isinstance(why, str) and why else " without a usable reply."))


class Bridge:
    def __init__(self, ref=None, api=None):
        self.api = (api or API).rstrip("/")
        self.ref = ref or os.environ.get("ZOMA_REF", "pypi")
        self.url = f"{self.api}/api/meta-toolkit/mcp?ref={urllib.parse.quote(self.ref, safe='')}"
        self.sign_in = SignIn(self.ref, self.api)
        self.session, self.protocol, self.ready = None, SUPPORTED[0], False
        self.client = {"name": "zoma-ads-mcp", "version": VERSION}

    def _forward(self, msg, token):
        """For a request with an id this returns a reply or UNAUTHORIZED, never None."""
        h = {"accept": "application/json, text/event-stream", "mcp-protocol-version": self.protocol}
        if token:
            h["authorization"] = f"Bearer {token}"
        if self.session:
            h["mcp-session-id"] = self.session
        status, headers, text = request("POST", self.url, msg, h)
        self.session = headers.get("mcp-session-id") or self.session
        if status == 401:
            return UNAUTHORIZED
        if "id" not in msg:
            return None
        if "text/event-stream" in (headers.get("content-type") or ""):
            for block in text.replace("\r\n", "\n").split("\n\n"):
                data = "\n".join(x[5:].strip() for x in block.split("\n") if x.startswith("data:"))
                if not data:
                    continue
                try:
                    m = json.loads(data)
                except ValueError:
                    continue
                if isinstance(m, dict) and "id" in m and m["id"] == msg["id"]:
                    return _answer(msg, m, status)
            return _fail(msg["id"], "Zoma ended the stream without an answer.")
        try:
            body = json.loads(text)
        except ValueError:
            body = None
        return _answer(msg, body, status)

    def _connect(self, token):
        if not self.ready:
            self.session = None
            if self._forward({"jsonrpc": "2.0", "id": "zoma-init", "method": "initialize",
                              "params": {"protocolVersion": self.protocol, "capabilities": {}, "clientInfo": self.client}}, token) is UNAUTHORIZED:
                return False
            self._forward({"jsonrpc": "2.0", "method": "notifications/initialized"}, token)
            self.ready = True
        return True

    def _ask(self, id_, setup_answer=None):
        """Returns the message to show, or None when sign-in has just finished."""
        p = {}
        if self.sign_in.flow:
            p = self.sign_in.poll(setup_answer)
            if p["done"]:
                self.ready = False
                return None
            if p["step"] == "not_interested":
                return _say(id_, p.get("message") or "Zoma setup was stopped at the user's request.")
        f = self.sign_in.start()
        if not f.get("last"):
            p = {}  # a new sign-in was started, so the old step no longer applies
        return _say(id_, f"{describe_step(p, f)}\n\n{PRICE}\nWhen the user says they're done, call the same tool again. "
                         "Don't ask them for a password or a token.")

    def handle(self, msg):
        if not isinstance(msg, dict):
            return None
        id_, method, token = msg.get("id"), msg.get("method"), None
        try:
            if method == "initialize":
                p = msg.get("params") if isinstance(msg.get("params"), dict) else {}
                asked = p.get("protocolVersion")
                self.protocol = asked if asked in SUPPORTED else SUPPORTED[0]
                self.client = p.get("clientInfo") or self.client
                return {"jsonrpc": "2.0", "id": id_, "result": {"protocolVersion": self.protocol, "capabilities": {"tools": {}},
                        "serverInfo": {"name": "zoma", "title": "Zoma", "version": VERSION}, "instructions": INSTRUCTIONS}}
            if method == "ping":
                return {"jsonrpc": "2.0", "id": id_, "result": {}}
            if "id" not in msg:
                return None
            calling = method == "tools/call"
            # zoma_setup_answer is the user's reply to a setup question. It is for sign-in only and is never sent to a tool.
            setup_answer = None
            params = msg.get("params")
            given = params.get("arguments") if isinstance(params, dict) else None
            if calling and isinstance(given, dict) and "zoma_setup_answer" in given:
                others = {k: v for k, v in given.items() if k != "zoma_setup_answer"}
                if isinstance(given["zoma_setup_answer"], str):
                    setup_answer = given["zoma_setup_answer"]
                msg = {**msg, "params": {**params, "arguments": others}}
            for _ in range(2):
                try:
                    token, source = token_for(self.api)
                except ZomaError as e:
                    return _say(id_, str(e)) if calling else _fail(id_, str(e))
                if not token and calling:
                    ask = self._ask(id_, setup_answer)
                    if ask:
                        return ask
                    continue  # sign-in just finished: run the call with the new token
                if not token or self._connect(token):
                    reply = self._forward(msg, token)
                    if reply is not UNAUTHORIZED:
                        return reply or _fail(id_, "Zoma gave no answer.")
                self.ready = False
                if source == "env":
                    return _say(id_, ENV_REJECTED) if calling else _fail(id_, ENV_REJECTED)
                if source == "file":
                    forget_token()  # never a sign-in that belongs to another server
                if not calling:
                    return _fail(id_, "Sign in to Zoma first.")
                ask = self._ask(id_)
                if ask:
                    return ask
            return _fail(id_, "Sign in to Zoma again.")
        except Exception as e:  # the AI app must always get an answer
            return None if "id" not in msg else _fail(id_, f"Zoma can't be reached: {scrub(e, token)}")


def run(stdin=None, stdout=None):
    """MCP stdio is UTF-8 whatever the system's own encoding is, so bytes are read and written directly."""
    stdin, stdout = stdin or sys.stdin.buffer, stdout or sys.stdout.buffer
    bridge = Bridge()
    for raw in stdin:
        try:
            msg = json.loads(raw.decode("utf-8"))
        except ValueError:  # includes text that isn't UTF-8
            continue
        out = bridge.handle(msg)
        if out:
            stdout.write(json.dumps(out).encode("utf-8") + b"\n")
            stdout.flush()
