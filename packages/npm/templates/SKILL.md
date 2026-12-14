---
name: zoma-ads
description: Use Zoma to report on or change Meta, Google and X ads.
---

## Ads (Meta, Google, X)
Use the `zoma` MCP server for ad-account tasks. Call `zoma_status` first; relay any connection link to the user. Read the [hosted tool guide](https://api.agentweb.pro/api/meta-toolkit/skill.md) for platform-specific rules.

Show guarded changes as a preview. After explicit user approval, repeat the exact call with `confirm: true` and its `preview_token`. New campaigns start paused. Activation is a separate change. Enter budgets in major units of the account currency: a USD daily budget of `50` means $50/day.
