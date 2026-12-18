import json
import os
import sys
import time

from .client import SignIn, Zoma, ZomaError, describe_step, forget_token, token_for

HELP = """zoma-ads-mcp               Run the MCP server (what your AI app starts)
zoma-ads-mcp connect       Sign in from a terminal
zoma-ads-mcp disconnect    End the saved sign-in and delete it from this computer
zoma-ads-mcp call <tool> '<json>'   Run one tool, for scripts. It never sends confirm:
                           changes to ads return a preview; uploads and other calls with no preview run at once.
(To add Zoma to a project's config files, use the npm package: npx zoma-ads-mcp init)"""


def connect():
    token, source = token_for()
    if token:
        try:
            Zoma(token).tools()
            return print("Already connected.")
        except ZomaError as e:
            if e.status != 401:
                raise
            if source == "env":
                raise ZomaError("ZOMA_TOKEN was rejected by Zoma. Update it or unset it, then run connect again.") from None
            forget_token()
            print("The saved sign-in no longer works. Signing in again.")
    s = SignIn(os.environ.get("ZOMA_REF", "pypi_connect"))
    f = s.start()
    print(f"Open this link and approve it:\n{f['link']}\nCode: {f['code']}", flush=True)
    shown, told = f["link"], ""
    while True:
        time.sleep(s.flow["wait"])
        p = s.poll()
        if p["done"]:
            return print("Connected.")
        if not s.flow:
            raise ZomaError(p.get("message") or f"Sign-in stopped ({p['step']}). Run connect again.")
        note = describe_step(p)
        if p["link"] != shown or (note and note != told):
            shown, told = p["link"], note or told
            print(f"{note or 'Next step'}:\n{shown}", flush=True)


def disconnect():
    token, source = token_for()
    if not token:
        return print("Not connected.")
    try:
        Zoma(token).revoke()
        ended = "The sign-in was ended on Zoma"
    except (ZomaError, OSError):
        ended = "Zoma could not be reached to end the sign-in"
    if source == "file":
        forget_token()
    print(ended + (" and deleted from this computer." if source == "file" else ". Now unset ZOMA_TOKEN."))


def main():
    a = sys.argv[1:]
    try:
        if not a:
            from .bridge import run
            run()
        elif a[0] == "connect":
            connect()
        elif a[0] == "disconnect":
            disconnect()
        elif a[0] == "call" and len(a) > 1:
            args = json.loads(a[2] if len(a) > 2 else "{}")
            if not isinstance(args, dict):
                raise ValueError("The arguments must be a JSON object.")
            print(json.dumps(Zoma().call(a[1], **args), indent=2))
        else:
            print(HELP)
            sys.exit(0 if a[0] in ("help", "-h", "--help") else 1)
    except KeyboardInterrupt:
        sys.exit("Stopped.")
    except (ZomaError, ValueError, OSError) as e:
        sys.exit(str(e))


if __name__ == "__main__":
    main()
