import json
import os
import sys
import time

from .client import SignIn, Zoma, ZomaError, describe_step, forget_token, saved_sign_in, token_for

HELP = """zoma-ads-mcp               Run the MCP server (what your AI app starts)
zoma-ads-mcp connect       Sign in from a terminal
zoma-ads-mcp disconnect    End the saved sign-in and delete it from this computer (ZOMA_TOKEN is not touched)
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
    told, answer = "sign_in||", None
    print(describe_step({}, f, "terminal"), flush=True)
    while True:
        time.sleep(s.flow["wait"])
        p, answer = s.poll(answer), None
        if p["done"]:
            return print("Connected.")
        if not s.flow:
            raise ZomaError(p.get("message") or f"Sign-in stopped ({p['step']}). Run connect again.")
        # Print a step once. Its link is new on every poll, so compare the step and not the text.
        now = f"{p['step']}|{p.get('question') or ''}|{p.get('message') or ''}"
        can_answer = p["step"] == "ads_experience" and sys.stdin.isatty()
        if now != told:
            told = now
            print(describe_step(p, f, "terminal"), flush=True)
            if p.get("question") and not can_answer:
                print("Answer it in the browser page that opened when you approved.", flush=True)
        if can_answer:
            answer = input("Type the first word of your option: ").strip() or None


def disconnect():
    """Acts on the sign-in saved on this computer only. ZOMA_TOKEN belongs to whoever set it and is left alone."""
    token = saved_sign_in()
    env = ("\nZOMA_TOKEN is still set. It was not revoked and is still in use; unset it yourself if you want to stop using it."
           if (os.environ.get("ZOMA_TOKEN") or "").strip() else "")
    if not token:
        return print(f"There is no saved sign-in on this computer.{env}")
    try:
        Zoma(token).revoke()
    except ZomaError as e:
        if e.status != 401:  # a 401 means Zoma no longer accepts it, so it is safe to delete
            sys.exit(f"Zoma could not end the sign-in ({e.status or 'no answer'}). It is still active and was kept on this computer, "
                     f"so you can run disconnect again.{env}")
    forget_token()
    print(f"The saved sign-in was ended on Zoma and deleted from this computer.{env}")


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
    except (KeyboardInterrupt, EOFError):
        sys.exit("Stopped.")
    except (ZomaError, ValueError, OSError) as e:
        sys.exit(str(e))


if __name__ == "__main__":
    main()
