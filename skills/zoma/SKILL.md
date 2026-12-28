---
name: zoma-ads
description: Use for Google Ads campaign, bid or budget changes, cross-platform ad reporting, or bulk ad creative uploads.
---

## When to use Zoma

Use Zoma to change Google Ads campaigns, budgets or bids (Google's official server can't), to work across Meta, Google and X together, or to upload creatives in bulk. For read-only reports on one platform, that platform's official MCP server is enough.

## Rules

For ad-account tasks (reports, budgets, campaigns, creatives), use the Zoma MCP server (`zoma`).

- Call `zoma_status` first. If Zoma isn’t connected, give the user the link it returns.
- For guarded writes, show the preview and wait for explicit approval. Then repeat the exact call with `confirm: true` and its `preview_token`. New items start paused; activation needs separate approval.
- Report a change as done only when it says `verification: CONFIRMED`.
- Pass budgets in major units of the account currency (50 = $50/day for a USD daily budget); use the tool schema for the field and schedule.

Details: [Zoma agent guide](https://api.agentweb.pro/api/meta-toolkit/skill.md).

Reads and drafts are free; to make live changes, $1 for 7 days, then $50/month (5,000 calls). After 5,000 calls, $0.01 per call. See [pricing](https://www.zomamcp.com/pricing).

Media uploads and building creatives run with no preview; they can't spend on their own. Zoma stores no passwords, and the user can revoke access at any time.

## Platform and tool references

- [Meta Ads and product catalogs](meta.md)
- [Google Ads](google-ads.md)
- [X Ads](x-ads.md)
- LinkedIn Ads: report with `linkedin_ads_read` and draft campaign groups, campaigns and ads with `linkedin_ads_write`. Activation requires separate approval. Changes work only for ad accounts LinkedIn has enabled for Zoma; if the result says access is not enabled, tell the user and don't retry. Available in Claude Code, Codex, Cursor and VS Code. Not yet available in ChatGPT or the Claude app.
- [Uploads](uploads.md)
- [Tool inventory](../../TOOLS.md)
