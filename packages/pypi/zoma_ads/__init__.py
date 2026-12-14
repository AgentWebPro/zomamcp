"""Client for Zoma's hosted toolkit; no local ad logic."""
import json
import os
import re
import sys
import tempfile
import time
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import HTTPRedirectHandler, Request, build_opener

API = "https://api.agentweb.pro/api"
MCP = f"{API}/meta-toolkit/mcp"


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def _cache():
    return Path.home() / ".config/zoma-ads-mcp/token"


def _token():
    if token := os.getenv("ZOMA_TOKEN", "").strip():
        return token
    try:
        return _cache().read_text().strip()
    except FileNotFoundError:
        return None


def _post(url, body, **headers):
    request = Request(url, json.dumps(body).encode(), {"Content-Type": "application/json", **headers})
    try:
        return build_opener(NoRedirect()).open(request, timeout=30)
    except HTTPError as error:
        return error


def _json_post(url, body, **headers):
    with _post(url, body, **headers) as response:
        return response.status if hasattr(response, "status") else response.code, json.load(response)


def _store(token):
    path = _cache()
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    fd, name = tempfile.mkstemp(dir=path.parent)
    try:
        with os.fdopen(fd, "w") as stream:
            stream.write(token)
        os.replace(name, path)
    finally:
        Path(name).unlink(missing_ok=True)


def _show(message):
    print(message, file=sys.stderr)


class Zoma:
    def __init__(self, token):
        if not token:
            raise ValueError("Run zoma-ads-mcp setup or set ZOMA_TOKEN.")
        self._token = token

    @classmethod
    def setup(cls, *, show=None):
        if token := _token():
            return cls(token)
        if show is None:
            show = _show
        status, device = _json_post(f"{API}/zoma/setup?ref=pypi", {})
        if status != 200:
            raise RuntimeError(f"Zoma setup failed (HTTP {status})")
        show(f"Open {device['verification_uri_complete']} (code: {device['user_code']})")
        interval = device["interval"]
        deadline = time.monotonic() + device["expires_in"]
        shown = set()
        while interval > 0 and time.monotonic() + interval < deadline:
            time.sleep(interval)
            status, result = _json_post(f"{API}/zoma/setup/poll", {"device_code": device["device_code"]})
            if status == 200 and result.get("next_step") == "complete" and result.get("access_token"):
                _store(result["access_token"])
                return cls(result["access_token"])
            if result.get("error") == "slow_down":
                requested = result.get("interval", 0)
                interval = requested if requested > interval else interval + 5
            elif result.get("error") != "authorization_pending":
                if status != 200 or result.get("next_step") not in {"connect_meta", "add_payment"}:
                    raise RuntimeError(f"Zoma setup stopped (HTTP {status}).")
                if (link := result.get("link")) and link not in shown:
                    shown.add(link)
                    show(f"Continue setup: {link}")
        raise RuntimeError("Zoma setup expired. Run setup again.")

    def call(self, tool, args=None):
        if not re.fullmatch(r"[a-z][a-z0-9_]*", tool):
            raise ValueError("Invalid tool name")
        with _post(f"{API}/meta-toolkit/tools/{tool}/call", {"args": {} if args is None else args},
                   Authorization=f"Bearer {self._token}") as response:
            if response.code != 200:
                raise RuntimeError(f"Zoma tool call failed (HTTP {response.code})")
            return json.load(response)["result"]


def setup(**options):
    return Zoma.setup(**options)


def call(tool, args=None):
    return Zoma(_token()).call(tool, args)
