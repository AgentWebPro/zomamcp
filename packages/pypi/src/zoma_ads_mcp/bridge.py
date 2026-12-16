"""Local MCP server (stdio) that forwards to hosted Zoma, and signs the user up inside the chat."""
import json
import os
import sys

from .client import API, SignIn, forget_token, request, saved_token
from .text import INSTRUCTIONS, PRICE

VERSION = "1.0.0"


def _fail(id_, message):
    return {"jsonrpc": "2.0", "id": id_, "error": {"code": -32000, "message": message}}


class Bridge:
    def __init__(self, ref=None, api=API):
        self.ref = ref or os.environ.get("ZOMA_REF", "pypi")
        self.url = f"{api}/api/meta-toolkit/mcp?ref={self.ref}"
        self.sign_in = SignIn(self.ref, api)
        self.session, self.protocol, self.ready = None, "2025-06-18", False
        self.client = {"name": "zoma-ads-mcp", "version": VERSION}

    def _forward(self, msg, token):
        h = {"accept": "application/json, text/event-stream", "mcp-protocol-version": self.protocol}
        if token:
            h["authorization"] = f"Bearer {token}"
        if self.session:
            h["mcp-session-id"] = self.session
        status, headers, text = request("POST", self.url, msg, h)
        self.session = headers.get("mcp-session-id") or self.session
        if status == 401:
            return "unauthorized"
        if "id" not in msg or not text:
            return None
        if "text/event-stream" in (headers.get("content-type") or ""):
            for block in text.replace("\r\n", "\n").split("\n\n"):
                data = "\n".join(x[5:].strip() for x in block.split("\n") if x.startswith("data:"))
                if data:
                    m = json.loads(data)
                    if m.get("id") == msg["id"]:
                        return m
            return _fail(msg["id"], "Zoma ended the stream without an answer.")
        try:
            return json.loads(text)
        except ValueError:
            return _fail(msg["id"], f"Zoma answered {status}.")

    def _connect(self, token):
        if not self.ready:
            self.session = None
            if self._forward({"jsonrpc": "2.0", "id": "zoma-init", "method": "initialize",
                              "params": {"protocolVersion": self.protocol, "capabilities": {}, "clientInfo": self.client}}, token) == "unauthorized":
                return False
            self._forward({"jsonrpc": "2.0", "method": "notifications/initialized"}, token)
            self.ready = True
        return True

    def _ask(self, id_):
        step = None
        if self.sign_in.flow:
            p = self.sign_in.poll()
            if p["done"]:
                self.ready = False
                return None
            step = p["step"]
        f = self.sign_in.start()
        lead = {"connect_meta": "The user is signed in. Next they connect their Meta ad account here",
                "add_payment": "Last step: the user adds a payment method here (nothing is charged now)"}.get(
            step, "Zoma isn't connected yet. It takes about 2 minutes. Show the user this link")
        code = "" if step in ("connect_meta", "add_payment") else f"Code: {f['code']}\n"
        text = (f"{lead}:\n{f['link']}\n{code}\n{PRICE}\nWhen the user says they're done, call the same tool again. "
                "Don't ask them for a password or a token.")
        return {"jsonrpc": "2.0", "id": id_, "result": {"content": [{"type": "text", "text": text}], "isError": True}}

    def handle(self, msg):
        id_, method = msg.get("id"), msg.get("method")
        try:
            if method == "initialize":
                p = msg.get("params") or {}
                self.protocol, self.client = p.get("protocolVersion", self.protocol), p.get("clientInfo", self.client)
                return {"jsonrpc": "2.0", "id": id_, "result": {"protocolVersion": self.protocol, "capabilities": {"tools": {}},
                        "serverInfo": {"name": "zoma", "title": "Zoma", "version": VERSION}, "instructions": INSTRUCTIONS}}
            if method == "ping":
                return {"jsonrpc": "2.0", "id": id_, "result": {}}
            if "id" not in msg:
                return None
            token, calling = saved_token(), method == "tools/call"
            if not token and calling:
                ask = self._ask(id_)
                if ask:
                    return ask
                token = saved_token()
            reply = "unauthorized" if token and not self._connect(token) else self._forward(msg, token)
            if reply == "unauthorized":
                forget_token()
                self.ready = False
                return self._ask(id_) if calling else _fail(id_, "Sign in to Zoma first.")
            return reply
        except Exception as e:  # the AI app must always get an answer
            return None if "id" not in msg else _fail(id_, f"Zoma can't be reached: {e}")


def run():
    bridge = Bridge()
    for line in sys.stdin:
        try:
            msg = json.loads(line)
        except ValueError:
            continue
        out = bridge.handle(msg)
        if out:
            print(json.dumps(out), flush=True)
