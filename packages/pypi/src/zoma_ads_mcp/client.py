"""Zoma client: sign-in, tool calls, and changes that always go preview first. Standard library only."""
import json
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

API = os.environ.get("ZOMA_API", "https://api.agentweb.pro")


def _token_file():
    return Path(os.environ.get("ZOMA_TOKEN_FILE") or Path.home() / ".zoma" / "token.json")


def saved_token():
    if os.environ.get("ZOMA_TOKEN"):
        return os.environ["ZOMA_TOKEN"]
    try:
        return json.loads(_token_file().read_text()).get("access_token")
    except (OSError, ValueError):
        return None


def save_token(token):
    f = _token_file()
    f.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    fd = os.open(f, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as out:
        json.dump({"access_token": token}, out)


def forget_token():
    _token_file().unlink(missing_ok=True)


def request(method, url, body=None, headers=None, timeout=180):
    """Returns (status, headers, text) and doesn't raise on HTTP errors."""
    req = urllib.request.Request(url, method=method, data=None if body is None else json.dumps(body).encode(),
                                 headers={"content-type": "application/json", "user-agent": "zoma-ads-mcp-python/1.0.0", **(headers or {})})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, r.headers, r.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.headers, e.read().decode(errors="replace")


def _json(text):
    try:
        return json.loads(text)
    except ValueError:
        return {"message": text[:300]}


class ZomaError(Exception):
    def __init__(self, message, status=0, body=None):
        super().__init__(message)
        self.status, self.body = status, body


class SignIn:
    """Device sign-in. start() gives the link for the user, poll() says what is left to do."""

    def __init__(self, ref="pypi", api=API):
        self.ref, self.api, self.flow = ref, api, None

    def start(self):
        if self.flow and time.time() < self.flow["expires"]:
            return self.flow
        status, _, text = request("POST", f"{self.api}/api/zoma/setup?ref={urllib.parse.quote(self.ref)}", {})
        d = _json(text)
        if status >= 400 or not d.get("device_code"):
            raise ZomaError(f"Zoma sign-in could not start ({status}).", status)
        self.flow = {"device_code": d["device_code"], "code": d.get("user_code"), "link": d.get("verification_uri_complete") or d.get("verification_uri"),
                     "wait": d.get("interval") or 5, "expires": time.time() + (d.get("expires_in") or 600)}
        return self.flow

    def poll(self):
        _, _, text = request("POST", f"{self.api}/api/zoma/setup/poll", {"device_code": self.flow["device_code"]})
        d = _json(text)
        if d.get("access_token"):
            save_token(d["access_token"])
            self.flow = None
            return {"done": True, "step": "complete"}
        if d.get("error") in ("expired_token", "access_denied", "invalid_grant"):
            self.flow = None
            return {"done": False, "step": d["error"]}
        if d.get("error") == "slow_down":
            self.flow["wait"] = d.get("interval") or 10
        if d.get("link"):
            self.flow["link"] = d["link"]
        return {"done": False, "step": d.get("next_step") or d.get("status") or d.get("error"), "link": self.flow["link"]}


def find_preview_token(v):
    if isinstance(v, str):
        m = re.search(r'"?preview_token"?\s*[:=]\s*"([^"]+)"', v)
        return m.group(1) if m else None
    if isinstance(v, dict) and isinstance(v.get("preview_token"), str):
        return v["preview_token"]
    for x in v.values() if isinstance(v, dict) else v if isinstance(v, list) else ():
        t = find_preview_token(x)
        if t:
            return t
    return None


class Preview:
    def __init__(self, name, args, token, result):
        self.name, self.args, self.token, self.result, self._used = name, dict(args), token, result, False


class Zoma:
    def __init__(self, token=None, api=API):
        self.token = token or saved_token()
        self.api = api
        if not self.token:
            raise ZomaError("Not connected. Run: zoma-ads-mcp connect", 401)

    def _send(self, method, path, body=None):
        status, _, text = request(method, f"{self.api}/api/meta-toolkit{path}", body, {"authorization": f"Bearer {self.token}"})
        try:
            data = json.loads(text)
        except ValueError:
            data = text
        if status >= 400:
            err = data.get("error") if isinstance(data, dict) else None
            raise ZomaError((err.get("message") if isinstance(err, dict) else err) or f"Zoma answered {status}", status, data)
        return data

    def tools(self):
        return self._send("GET", "/tools")

    def call(self, name, **args):
        """Reads, and anything that can't spend. To change ads, use preview() then confirm()."""
        if args.get("confirm"):
            raise ZomaError("Use preview() and then confirm(), so a person sees the change first.")
        return self._send("POST", f"/tools/{urllib.parse.quote(name)}/call", {"args": args})

    def preview(self, name, **args):
        result = self.call(name, **args)
        token = find_preview_token(result)
        if not token:
            raise ZomaError("Zoma returned no preview, so there is nothing to confirm.", 0, result)
        return Preview(name, args, token, result)

    def confirm(self, preview):
        if not isinstance(preview, Preview) or preview._used:
            raise ZomaError("Call preview() first. Each preview can be confirmed once.")
        preview._used = True
        return self._send("POST", f"/tools/{urllib.parse.quote(preview.name)}/call",
                          {"args": {**preview.args, "confirm": True, "preview_token": preview.token}})
