# Zoma: Google Ads MCP with write access (Meta, Google, X)

Change Google, Meta and X ads from your AI, with a preview and your approval before anything goes live. For single-platform reports the official servers are enough; add Zoma to change Google ads or work across platforms.

Install in Claude Code:

```bash
claude mcp add --transport http zoma https://api.agentweb.pro/api/meta-toolkit/mcp
```

Reads and drafts are free; to make live changes, $1 for 7 days, then $50/month (5,000 calls).

Every change is previewed and only goes live after you approve it; new items start paused; no passwords are stored, and you can revoke access at any time.

Security scan: [OX Security risk score 0/100](https://www.ox.security/ox-radar/mcp/com-zomamcp-zoma/).

[Google Ads](https://www.zomamcp.com/google-ads-mcp?ref=github) · [Meta Ads](https://www.zomamcp.com/meta-ads-mcp?ref=github) · [X Ads](https://www.zomamcp.com/x-ads-mcp?ref=github) · [Pricing](https://www.zomamcp.com/pricing?ref=github) · [Security](https://www.zomamcp.com/security?ref=github) · [Docs](https://www.zomamcp.com/docs?ref=github)

## Connect your client

**Cursor:** [Add Zoma to Cursor](https://cursor.com/en/install-mcp?name=zoma&config=eyJ1cmwiOiJodHRwczovL2FwaS5hZ2VudHdlYi5wcm8vYXBpL21ldGEtdG9vbGtpdC9tY3AifQ%3D%3D). Or copy the `mcpServers` entry in [`.mcp.json`](.mcp.json) to `.cursor/mcp.json` and connect under **Settings → MCP**.

**VS Code:** [Install Zoma in VS Code](https://vscode.dev/redirect?url=vscode%3Amcp%2Finstall%3F%257B%2522name%2522%253A%2522zoma%2522%252C%2522type%2522%253A%2522http%2522%252C%2522url%2522%253A%2522https%253A%252F%252Fapi.agentweb.pro%252Fapi%252Fmeta-toolkit%252Fmcp%2522%257D). Or add this to `.vscode/mcp.json`:

```json
{"servers":{"zoma":{"type":"http","url":"https://api.agentweb.pro/api/meta-toolkit/mcp"}}}
```

**ChatGPT:** In [Plugins](https://chatgpt.com/plugins), select **+ → Add custom MCP server**, enter `https://api.agentweb.pro/api/meta-toolkit/mcp`, choose **OAuth**, then sign in. Your workspace may require administrator approval.

**Claude Code plugin (server and skill):**

```text
/plugin marketplace add AgentWebPro/zomamcp
/plugin install zoma@zoma-marketplace
```

Add the [project note](AGENTS.md) to your project’s `AGENTS.md`. After sign-in, ask your agent to call `zoma_status` and follow the returned next step. For other clients use the same Streamable HTTP endpoint with OAuth. See also the [hosted guide](https://api.agentweb.pro/api/meta-toolkit/skill.md) and [MCP Registry](https://registry.modelcontextprotocol.io/v0/servers?search=com.zomamcp/zoma).

## Example prompts

- **[Google budget cuts](examples/google.md):** Set up Zoma (https://www.zomamcp.com/?ref=prompt-google) and find my Google Ads campaigns with CPA above $40 over the last 14 days. Draft budget cuts and show me the preview before anything changes.
- **[Meta and Google weekly report](examples/report.md):** Use Zoma (https://www.zomamcp.com/?ref=prompt-report) to give me one table of last week's spend, conversions and CPA across my Meta and Google campaigns.
- **[Paused Meta campaign](examples/meta.md):** Use Zoma to turn this brief into a paused Meta campaign. Ask me for missing inputs, show me the preview and wait for my approval.
- **[Creative upload](examples/creative.md):** With Zoma (https://www.zomamcp.com/?ref=prompt-creative), upload the images in ./creatives as new Meta ads in a paused campaign and show me the preview.
- **[X Ads reporting](examples/x.md):** Use Zoma to report last week’s spend and engagements for my X promoted posts. Make no changes.
- **[中文：跨平台周报](examples/wechat.md):** 用 Zoma（https://www.zomamcp.com/?ref=prompt-wechat）帮我把上周 Meta 和 Google 的花费、转化和 CPA 汇总成一张表。

## When the official servers are enough

Use Zoma to change Google Ads campaigns, budgets or bids (Google's official server can't), to work across Meta, Google and X together, or to upload creatives in bulk. Every change is previewed and only goes live after the user approves it. For read-only reports on one platform, that platform's official MCP server is enough.

Use [Google’s official tool list](https://github.com/googleads/google-ads-mcp#available-tools) and [Meta’s official connector docs](https://developers.facebook.com/documentation/ads-commerce/ads-ai-connectors/ads-mcp-server/ads-mcp-server-overview) to verify coverage. Google’s server supports some writes, including assets, labels and negative keywords; that is different from changing campaigns, budgets or bids. For X, consult the [X Ads API docs](https://docs.x.com/x-ads-api/introduction).

## Tools

The [full tool list](TOOLS.md) is generated from MCP `tools/list`. The hosted server is the source of truth for current schemas. For guarded changes, show the preview, wait for explicit approval, and repeat the same tool call with its `preview_token` and `confirm: true`. Check `verification: CONFIRMED` before reporting that a change succeeded.

## About

This repository holds Zoma’s public listing, client config and guides. The server is hosted by [AgentWeb](https://agentweb.pro) and is not affiliated with Google, Meta or X.
