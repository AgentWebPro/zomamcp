<!-- mcp-name: com.zomamcp/zoma -->
# Zoma: Google Ads MCP with write access (Meta, Google, X)

Change Google, Meta and X ads from your AI, with a preview before any change to ads that can spend. (For single-platform reports the official servers are enough; add Zoma to change Google ads or work across platforms.)

Every change to ads that can spend is previewed first, and the agent is told to wait for your approval before confirming; creative and asset uploads run in one call with no preview; new items start paused; no passwords are stored, and you can revoke access at any time.

The approval step is an instruction to the agent plus the tool approval in your AI app. Zoma does not ask you separately, so keep tool approval switched on in your AI app if you want to see each change yourself.

## Add it to your AI app

```json
{ "mcpServers": { "zoma": { "command": "uvx", "args": ["zoma-ads-mcp"] } } }
```

Then ask your agent: **"Using Zoma, how are my ads doing?"** It shows you a sign-in link in the chat. No API keys, no developer app.

Or connect directly to the hosted server: `https://api.agentweb.pro/api/meta-toolkit/mcp`

This package has no `init` or `remove` command. To add Zoma to a project's config files automatically, use the npm package: `npx zoma-ads-mcp init`.

## Use it from a script

```bash
pip install zoma-ads-mcp
zoma-ads-mcp connect
```

```python
import sys
from zoma_ads_mcp import Zoma, is_confirmed
zoma = Zoma()

report = zoma.call("zoma_ads_report", date_preset="last_7d")

preview = zoma.preview("google_ads_write", customer_id="1234567890", entity_type="BUDGET",
                       action="UPDATE", budget_resource_name="customers/1234567890/campaignBudgets/111", amount=50)
print(preview.result)

# Stop here until a person has read the preview and typed yes.
# Without a terminal there is no person to ask, so nothing is changed.
if not sys.stdin.isatty():
    sys.exit("No terminal, so nobody can approve this. Nothing was changed.")
if input("Make this change? Type yes: ").strip().lower() != "yes":
    print("Nothing was changed.")
else:
    done = zoma.confirm(preview)
    print(done)
    # Only an overall verification: CONFIRMED means the change happened. A partial or failed result is not confirmed.
    print("Done." if is_confirmed(done) else "Not confirmed. Check the result above before you try again.")
```

The tool name is the first argument and everything after it is passed to the tool, including an argument called `name`.

`call()` refuses to confirm a change. `confirm()` makes it at once and sends exactly what was previewed, so always ask a person first, as above. This is a convention, not a lock: any program that holds your sign-in can call `confirm()`.

Some calls have no preview step, such as creative and asset uploads. `call()` runs those at once, and `preview()` runs them and then raises an error saying no preview came back; the result is in `error.body`.

## Sign-in and settings

- `zoma-ads-mcp connect` signs in and checks that a saved sign-in still works. `zoma-ads-mcp disconnect` ends the saved sign-in on Zoma and deletes it from this computer; it never touches `ZOMA_TOKEN`, and it keeps the saved sign-in if Zoma could not end it.
- The sign-in is saved in `~/.zoma/token.json` together with the server that issued it, and is only ever sent to that server.
- `ZOMA_TOKEN` (optional) is used instead of the saved sign-in. It is only sent to the standard Zoma server. If Zoma rejects it, update or unset it; the saved sign-in is left alone.
- `ZOMA_API` (optional, for testing) must be an `https://` address, or one on this computer.

## Price

Reads and drafts are free; to make live changes, $1 for 7 days, then $50/month with 5,000 calls included, then $0.01 per call. See [pricing](https://www.zomamcp.com/pricing).

[Docs](https://docs.agentweb.pro/zoma) | [Security](https://www.zomamcp.com/security) | [Google Ads](https://www.zomamcp.com/google-ads-mcp) | [Meta Ads](https://www.zomamcp.com/meta-ads-mcp) | [X Ads](https://www.zomamcp.com/x-ads-mcp)

Zoma is built by AgentWeb. It is not affiliated with Meta, Google, X, or zoma.ai.
