import json
import os
import sys
import time

from .client import SignIn, Zoma, ZomaError, saved_token

HELP = """zoma-ads-mcp            Run the MCP server (what your AI app starts)
zoma-ads-mcp connect    Sign in from a terminal
zoma-ads-mcp call <tool> '<json>'   Run one tool, for scripts. Changes return a preview only."""


def connect():
    if saved_token():
        return print("Already connected.")
    s = SignIn(os.environ.get("ZOMA_REF", "pypi_connect"))
    f = s.start()
    print(f"Open this link and approve it:\n{f['link']}\nCode: {f['code']}", flush=True)
    shown = f["link"]
    while True:
        time.sleep(s.flow["wait"])
        p = s.poll()
        if p["done"]:
            return print("Connected.")
        if not s.flow:
            raise ZomaError(f"Sign-in stopped ({p['step']}). Run connect again.")
        if p["link"] != shown:
            shown = p["link"]
            print(f"Next step:\n{shown}", flush=True)


def main():
    a = sys.argv[1:]
    try:
        if not a:
            from .bridge import run
            run()
        elif a[0] == "connect":
            connect()
        elif a[0] == "call" and len(a) > 1:
            print(json.dumps(Zoma().call(a[1], **json.loads(a[2] if len(a) > 2 else "{}")), indent=2))
        else:
            print(HELP)
            sys.exit(0 if a[0] in ("help", "-h", "--help") else 1)
    except ZomaError as e:
        sys.exit(str(e))


if __name__ == "__main__":
    main()
