"""Zoma client: sign-in, tool calls, and changes that always go preview first. Standard library only."""
import copy
import json
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

DEFAULT_API = "https://api.agentweb.pro"
_LOCAL = ("localhost", "127.0.0.1", "::1")


class ZomaError(Exception):
    def __init__(self, message, status=0, body=None):
        super().__init__(message)
        self.status, self.body = status, body


def api_origin(api):
    """Returns the origin of an API address. Only https is allowed, except on this machine."""
    u = urllib.parse.urlsplit(api or "")
    if not u.hostname or u.scheme not in ("http", "https"):
        raise ZomaError("ZOMA_API is not a valid address.")
    if u.scheme != "https" and u.hostname not in _LOCAL:
        raise ZomaError("ZOMA_API must start with https://.")
    return f"{u.scheme}://{u.netloc}"


API = (os.environ.get("ZOMA_API") or DEFAULT_API).rstrip("/")


def _token_file():
    return Path(os.environ.get("ZOMA_TOKEN_FILE") or Path.home() / ".zoma" / "token.json")


def clean_token(value, label="The Zoma token"):
    """Trims a token and refuses one that can't be sent as a header. The message never includes the value."""
    t = str(value or "").strip()
    if re.search(r"[\s\x00-\x1f\x7f]", t):
        raise ZomaError(f"{label} contains a space or a line break. Set it again as a single line.")
    return t or None


def token_for(api=None):
    """Returns (token, source), where source is "env", "file" or None.

    A token is only returned for the server that issued it: the saved file records its server,
    and ZOMA_TOKEN is used only with the standard server or one on this machine.
    """
    origin = api_origin(api or API)
    if (os.environ.get("ZOMA_TOKEN") or "").strip():
        if origin != DEFAULT_API and urllib.parse.urlsplit(origin).hostname not in _LOCAL:
            raise ZomaError("ZOMA_TOKEN is only sent to the standard Zoma server. Unset ZOMA_API, or unset ZOMA_TOKEN and sign in.")
        return clean_token(os.environ["ZOMA_TOKEN"], "ZOMA_TOKEN"), "env"
    token = saved_sign_in(origin)
    return token, ("file" if token else None)


def saved_sign_in(api=None):
    """The sign-in saved on this computer for this server, whatever ZOMA_TOKEN says."""
    origin = api_origin(api or API)
    try:
        saved = json.loads(_token_file().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    if not isinstance(saved, dict) or not isinstance(saved.get("access_token"), str) or (saved.get("api") or DEFAULT_API) != origin:
        return None
    return clean_token(saved["access_token"], "The saved Zoma token")


def saved_token(api=None):
    return token_for(api)[0]


def save_token(token, api=None):
    f = _token_file()
    f.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    fd = os.open(f, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as out:
        json.dump({"access_token": token, "api": api_origin(api or API)}, out)
    try:
        os.chmod(f, 0o600)  # an older file keeps its old mode otherwise
    except OSError:
        pass


def forget_token():
    try:
        _token_file().unlink()
    except FileNotFoundError:
        pass


def scrub(text, *tokens):
    """Removes a token from text that is about to be shown to a person or an agent."""
    out = str(text)
    for t in (*tokens, os.environ.get("ZOMA_TOKEN")):
        if t and str(t).strip():
            out = out.replace(str(t), "[token]").replace(str(t).strip(), "[token]")
    return out


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    """A redirect would carry the sign-in token to another address, so it is never followed."""

    def redirect_request(self, *args, **kwargs):
        return None


_opener = urllib.request.build_opener(_NoRedirect)


def request(method, url, body=None, headers=None, timeout=180):
    """Returns (status, headers, text) and doesn't raise on HTTP errors."""
    req = urllib.request.Request(url, method=method, data=None if body is None else json.dumps(body).encode("utf-8"),
                                 headers={"content-type": "application/json", "user-agent": "zoma-ads-mcp-python/1.0.0", **(headers or {})})
    try:
        with _opener.open(req, timeout=timeout) as r:
            return r.status, r.headers, r.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as e:
        with e:
            return e.code, e.headers, e.read().decode("utf-8", errors="replace")


def _json(text):
    try:
        d = json.loads(text)
    except ValueError:
        d = None
    return d if isinstance(d, dict) else {"message": text[:300]}


class SignIn:
    """Device sign-in. start() gives the link for the user, poll() says what is left to do."""

    def __init__(self, ref="pypi", api=None):
        self.ref, self.api, self.flow = ref, (api or API).rstrip("/"), None
        api_origin(self.api)

    def start(self):
        if self.flow and time.time() < self.flow["expires"]:
            return self.flow
        status, _, text = request("POST", f"{self.api}/api/zoma/setup?ref={urllib.parse.quote(self.ref, safe='')}", {})
        d = _json(text)
        if status >= 400 or not d.get("device_code"):
            raise ZomaError(f"Zoma sign-in could not start ({status}).", status)
        self.flow = {"device_code": d["device_code"], "code": d.get("user_code"), "link": d.get("verification_uri_complete") or d.get("verification_uri"),
                     "wait": d.get("interval") or 5, "expires": time.time() + (d.get("expires_in") or 600)}
        return self.flow

    def poll(self, answer=None):
        """Returns a dict with done and step, and link, message, question and options when the server sends them.

        link is only set when the server sent one for this step: the first link stops working once it is approved.
        answer is the user's reply to the ads_experience question. It is sent only while that question is the pending step.
        """
        last = self.flow.get("last")
        if not (last and last.get("step") == "ads_experience"):
            answer = None
        body = {"device_code": self.flow["device_code"]}
        if answer:
            body["ads_experience"] = answer
        _, _, text = request("POST", f"{self.api}/api/zoma/setup/poll", body)
        d = _json(text)
        if d.get("error") == "slow_down" and answer:  # asked too soon: wait once and send the answer again rather than drop it
            time.sleep(min(d.get("interval") or 10, 15))
            _, _, text = request("POST", f"{self.api}/api/zoma/setup/poll", body)
            d = _json(text)
        if d.get("access_token"):
            save_token(d["access_token"], self.api)
            self.flow = None
            return {"done": True, "step": "complete"}
        if d.get("error") in ("expired_token", "access_denied", "invalid_grant"):
            self.flow = None
            return {"done": False, "step": d["error"]}
        if d.get("next_step") == "not_interested":
            self.flow = None
            return {"done": False, "step": "not_interested", "message": d.get("message")}
        last = last or {"done": False, "step": "sign_in"}
        if d.get("error") == "slow_down":
            self.flow["wait"] = d.get("interval") or 10
            return {**last, "message": "The answer was not sent because Zoma asked to wait. Send it again in a few seconds."} if answer else last
        if d.get("error") == "invalid_request" and answer:
            return {**last, "message": "That answer isn't one of the options."}
        # Any other error (429, 500, a refused request) is not a setup step: keep showing the step we were on.
        if d.get("error") and not d.get("next_step"):
            return last
        options = None
        if isinstance(d.get("options"), list):
            options = [{"value": str(o.get("value", o.get("label"))), "label": str(o.get("label", o.get("value")))} if isinstance(o, dict)
                       else {"value": str(o), "label": str(o)} for o in d["options"]]
        self.flow["last"] = {"done": False, "step": d.get("next_step") or d.get("status") or d.get("error"),
                             "link": d["link"] if isinstance(d.get("link"), str) else None,
                             "message": None if d.get("question") else d.get("message") or d.get("note"),
                             "question": d.get("question"), "options": options}
        return self.flow["last"]


def describe_step(p, flow, how="agent"):
    """What to show for a setup step. flow is what start() returned; p is what poll() returned ({} before the first poll).

    A step this version doesn't know still shows the server's own text. how is "agent" (in a chat) or "terminal".
    """
    step = p.get("step")
    if step in (None, "sign_in", "authorization_pending"):
        ask = "Show the user this link" if how == "agent" else "Open this link and approve it"
        return f"Zoma isn't connected yet. It takes about 2 minutes. {ask}:\n{flow['link']}\nCode: {flow['code']}"
    if p.get("question"):
        options = "; ".join(o["value"] if o["value"] == o["label"] else f"{o['value']} ({o['label']})" for o in p.get("options") or [])
        return "\n".join(x for x in (
            p.get("message"), f"Zoma setup needs one answer from the user.\n{p['question']}", options and f"Options: {options}",
            "" if how != "agent" else "Ask the user, then call zoma_status with ads_experience set to the option they chose (the first word of the option)."
            if step == "ads_experience" else "They can answer it in the browser page that opened when they approved.") if x)
    if step == "connect_meta":
        lead = "The user is signed in. Next they connect their Meta ad account"
    elif step == "add_payment":
        lead = "Last step: the user adds a payment method (nothing is charged now)"
    else:
        lead = f"Zoma setup needs one more step from the user ({step})." + (f"\n{p['message']}" if p.get("message") else "") + "\nThey can do it"
    return f"{lead} here:\n{p['link']}" if p.get("link") else f"{lead} in the browser page that opened when they approved."


def find_preview_token(v):
    if isinstance(v, str):
        m = re.search(r'\\?"?preview_token\\?"?\s*[:=]\s*\\?"([^"\\]+)\\?"', v)
        return m.group(1) if m else None
    if isinstance(v, dict) and isinstance(v.get("preview_token"), str):
        return v["preview_token"]
    for x in v.values() if isinstance(v, dict) else v if isinstance(v, list) else ():
        t = find_preview_token(x)
        if t:
            return t
    return None


def is_confirmed(v):
    """True only when the response's own overall verdict is verification: CONFIRMED.

    A confirmed part inside a failed or partial result does not count, and neither does the word in a message.
    Accepts what confirm() returns ({"result": ...}), the bare result, or an MCP tool result whose first text item is that JSON
    (the hosted server adds a second item with the next step).
    """
    r = v["result"] if isinstance(v, dict) and isinstance(v.get("result"), dict) else v
    if isinstance(r, dict) and "verification" not in r and isinstance(r.get("content"), list) and r["content"] \
            and isinstance(r["content"][0], dict) and isinstance(r["content"][0].get("text"), str):
        try:
            r = json.loads(r["content"][0]["text"])
        except ValueError:
            return False
    return isinstance(r, dict) and r.get("verification") == "CONFIRMED"


class Preview:
    """What preview() returns. Read-only: confirm() sends the copy that Zoma kept, not this object."""
    __slots__ = ("name", "args", "token", "result")

    def __init__(self, name, args, token, result):
        for k, v in (("name", name), ("args", args), ("token", token), ("result", result)):
            object.__setattr__(self, k, v)

    def __setattr__(self, *_):
        raise AttributeError("A preview can't be changed.")


class Zoma:
    def __init__(self, token=None, api=None):
        self.api = (api or API).rstrip("/")
        api_origin(self.api)
        self._token = clean_token(token) if token is not None else saved_token(self.api)
        self._previews = {}
        if not self._token:
            raise ZomaError("Not connected. Run: zoma-ads-mcp connect", 401)

    def _send(self, method, path, body=None):
        try:
            status, _, text = request(method, f"{self.api}{path}", body, {"authorization": f"Bearer {self._token}"})
        except (OSError, ValueError) as e:
            raise ZomaError(f"Zoma can't be reached: {scrub(e, self._token)}") from None
        try:
            data = json.loads(text)
        except ValueError:
            data = text
        if not 200 <= status < 300:  # a redirect is refused, not followed
            err = data.get("error") if isinstance(data, dict) else None
            raise ZomaError((err.get("message") if isinstance(err, dict) else err) or f"Zoma answered {status}", status, data)
        return data

    def tools(self):
        return self._send("GET", "/api/meta-toolkit/tools")

    def call(self, tool, /, **args):
        """Reads, and anything that can't spend. To change ads, use preview() then confirm()."""
        if args.get("confirm"):
            raise ZomaError("Use preview() and then confirm(), so a person sees the change first.")
        return self._send("POST", f"/api/meta-toolkit/tools/{urllib.parse.quote(tool, safe='')}/call", {"args": args})

    def preview(self, tool, /, **args):
        kept = copy.deepcopy(args)
        result = self.call(tool, **kept)
        token = find_preview_token(result)
        if not token:
            raise ZomaError("The call ran and returned no preview, so there is nothing to confirm. "
                            "It may already have taken effect: check error.body before you try again.", 0, result)
        preview = Preview(tool, copy.deepcopy(kept), token, result)
        self._previews[id(preview)] = (preview, tool, kept, token)
        return preview

    def confirm(self, preview):
        """Works once, and only with an object that preview() on this client returned. Sends exactly what was previewed."""
        kept = self._previews.get(id(preview))
        if not kept or kept[0] is not preview:
            raise ZomaError("Call preview() first. Each preview can be confirmed once.")
        del self._previews[id(preview)]
        _, tool, args, token = kept
        return self._send("POST", f"/api/meta-toolkit/tools/{urllib.parse.quote(tool, safe='')}/call",
                          {"args": {**args, "confirm": True, "preview_token": token}})

    def revoke(self):
        """Ends this sign-in on the server."""
        return self._send("POST", "/api/zoma/token/revoke")
