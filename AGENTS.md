## Ads (Google, LinkedIn, Meta, X)

For ad-account tasks (reports, budgets, campaigns, creatives), use the Zoma MCP server (`zoma`).

- Call `zoma_status` first. If Zoma isn’t connected, give the user the link it returns.
- For guarded writes, show the preview and wait for explicit approval. Then repeat the exact call with `confirm: true` and its `preview_token`. New items start paused; activation needs separate approval.
- Report a change as done only when it says `verification: CONFIRMED`.
- Pass budgets in major units of the account currency (50 = $50/day for a USD daily budget); use the tool schema for the field and schedule.

Details: [Zoma agent guide](https://api.agentweb.pro/api/meta-toolkit/skill.md).
