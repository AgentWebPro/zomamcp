# Zoma: Google Ads MCP with write access (Meta, Google, X)

Change Google, Meta and X ads from your AI, with a preview and your approval before anything goes live. (For single-platform reports the official servers are enough; add Zoma to change Google ads or work across platforms.)

Every change is previewed and only goes live after you approve it; new items start paused; no passwords are stored, and you can revoke access at any time.

## Add it to your project

```bash
npx zoma-ads-mcp init
```

This connects Zoma for Claude Code, plus Cursor and VS Code if you use them, and adds a short note to `AGENTS.md` so your agent knows when to use it. Run `npx zoma-ads-mcp remove` to undo both.

Then ask your agent: **"Using Zoma, how are my ads doing?"** It shows you a sign-in link in the chat. No API keys, no developer app.

## Add it by hand

```json
{ "mcpServers": { "zoma": { "command": "npx", "args": ["-y", "zoma-ads-mcp"] } } }
```

Or connect directly to the hosted server: `https://api.agentweb.pro/api/meta-toolkit/mcp`

## Use it from a script

```bash
npx zoma-ads-mcp connect
```

```js
import { createInterface } from "node:readline/promises";
import { Zoma } from "zoma-ads-mcp";
const zoma = new Zoma();

const report = await zoma.call("zoma_ads_report", { date_preset: "last_7d" });

const preview = await zoma.preview("google_ads_write", {
  customer_id: "1234567890", entity_type: "BUDGET", action: "UPDATE",
  budget_resource_name: "customers/1234567890/campaignBudgets/111", amount: 50
});
console.log(JSON.stringify(preview.result, null, 2));

// Stop here until a person has read the preview and typed yes.
const ask = createInterface({ input: process.stdin, output: process.stdout });
const answer = await ask.question("Make this change? Type yes: ");
ask.close();
if (answer.trim().toLowerCase() === "yes") await zoma.confirm(preview);
else console.log("Nothing was changed.");
```

`call()` refuses to confirm a change. `confirm()` makes it at once, so always ask a person first, as above.

## Price

Reads and drafts are free; to make live changes, $1 for 7 days, then $50/month (5,000 calls). See [pricing](https://www.zomamcp.com/pricing).

[Docs](https://docs.agentweb.pro/zoma) | [Security](https://www.zomamcp.com/security) | [Google Ads](https://www.zomamcp.com/google-ads-mcp) | [Meta Ads](https://www.zomamcp.com/meta-ads-mcp) | [X Ads](https://www.zomamcp.com/x-ads-mcp)

Zoma is built by AgentWeb. It is not affiliated with Meta, Google, X, or zoma.ai.
