# Zoma MCP: Google, LinkedIn, Meta and X Ads

Manage Google, Meta and X Ads from your AI, plus LinkedIn Ads in Claude Code, Codex, Cursor and VS Code, with a preview before any change to ads that can spend. (For single-platform reports the official servers are enough; add Zoma to change Google ads or work across platforms.) Every change to ads that can spend is previewed first, and the agent is told to wait for your approval before confirming; creative and asset uploads run in one call with no preview; new items start paused; no passwords are stored, and you can revoke access at any time.

Connect Zoma to your AI app with the steps under [Setup](#setup). Then ask your agent: **"Using Zoma, how are my ads doing?"**

## When to use Zoma

Use Zoma to change Google Ads campaigns, budgets or bids (Google's official server can't), to work across Meta, Google and X together, or to upload creatives in bulk. For read-only reports on one platform, that platform's official server is enough.

| You want to | Use |
|---|---|
| Change Google campaigns, budgets or bids | Zoma |
| Work across Meta, Google and X in one place | Zoma |
| Upload many images or videos and build ads from them | Zoma |
| Only read reports on one platform | That platform's official server |

| | |
|---|---|
| MCP server | `https://api.agentweb.pro/api/meta-toolkit/mcp` (Streamable HTTP) |
| Auth | MCP OAuth with your Zoma login, or a Zoma bearer token from the setup flow |
| Registry name | `com.zomamcp/zoma` on the [official MCP Registry](https://registry.modelcontextprotocol.io) ([server.json](./server.json)) |
| Agent guide | [`skill.md`](https://api.agentweb.pro/api/meta-toolkit/skill.md) |
| Website | [zomamcp.com](https://www.zomamcp.com) · Docs: [zomamcp.com/docs](https://www.zomamcp.com/docs) |

## What you can ask it to do

- **Report on ads:** spend, impressions, clicks, CTR, CPC, cost per lead, conversions and ROAS for Meta (Facebook and Instagram), Google and X.
- **Launch from your own creative:** upload images and videos from your computer or a URL, build creatives, and create campaigns, ad sets and ads.
- **Manage budgets and pause campaigns with your approval:** every change to ads that can spend is previewed first, and the agent is told to wait for your approval before confirming.
- **Audiences:** customer-list, website and lookalike audiences, and excluding existing customers.
- **Meta product catalogs:** create and manage catalogs, products, product sets, feeds and pixel connections, and see why products are rejected or missing. Create the catalog ad itself in Meta Ads Manager. Not yet available in ChatGPT or the Claude app.
- **LinkedIn Ads:** Report on performance and draft campaign groups, campaigns and ads. Activation requires separate approval. LinkedIn is not yet available in ChatGPT or the Claude app.
- **Google Ads:** New campaigns and ad groups start paused. Preview and approve activation separately. Supported tasks include reporting, budgets, campaigns, ad groups, keywords, responsive search ads and Performance Max.
- **X Ads:** campaigns, line items, promoted posts and stats.

## Safe by default

- Every change to ads that can spend is two steps: a preview, then a confirm. The agent is told to wait for your approval before confirming. The preview token works once and expires in 15 minutes.
- The approval step is an instruction to the agent plus the tool approval in your AI app. Zoma does not ask you separately, so keep tool approval switched on in your AI app if you want to see each change yourself.
- Media uploads and building creatives run in one call with no preview. They can't spend on their own.
- New campaigns, ad sets and ads are always created **paused**.
- Turning something on is its own change with its own preview.
- Large budget jumps, launches without tracking, and rapid repeated edits are checked or blocked.
- A change counts as done only when Zoma reads it back from the ad platform (`verification: CONFIRMED`).

## Setup

The fastest path on any client: paste this into your agent.

> Get me set up with ZomaMCP, AgentWeb's ads tools for Meta, Google and X. Follow the setup guide at https://api.agentweb.pro/api/meta-toolkit/skill.md. Send me each link I need to open, register the MCP server yourself, then call zoma_status to confirm I'm set up.

You'll approve a sign-in link and connect your Meta ad account. Reads, drafts and paused ads need no card; making an ad live needs the Zoma plan.

### Claude (claude.ai and Claude Desktop)

1. Go to **Settings → Connectors → Add custom connector**.
2. Name it `Zoma` and paste `https://api.agentweb.pro/api/meta-toolkit/mcp`.
3. Click **Connect** and sign in to Zoma.
4. In a chat, ask: "Call zoma_status and tell me what's left to set up."

### Claude Code

```bash
claude mcp add --transport http zoma https://api.agentweb.pro/api/meta-toolkit/mcp
```

The first connection opens the Zoma login in your browser.

Or install the plugin, which adds the same server plus the Zoma Ads skill. Inside Claude Code 2.1.275 or later, run:

```
/plugin install zoma --marketplace AgentWebPro/zomamcp
```

Then run `/mcp`, choose `plugin:zoma:zoma` and sign in. Use the command or the plugin, not both.

### ChatGPT

1. In ChatGPT on the web, open [Plugins](https://chatgpt.com/plugins), select **+** then **Add custom MCP server**.
2. Paste `https://api.agentweb.pro/api/meta-toolkit/mcp` as the server URL, choose **OAuth**, and select **Create as a plugin**. In a company workspace an admin may need to allow it.
3. Sign in to Zoma when prompted.
4. Ask: "Use Zoma to call zoma_status."

### Codex

```bash
codex mcp add zoma --url https://api.agentweb.pro/api/meta-toolkit/mcp
```

Using a token from the setup flow instead of OAuth:

```bash
export ZOMA_TOKEN=<access_token>
codex mcp add zoma --url https://api.agentweb.pro/api/meta-toolkit/mcp --bearer-token-env-var ZOMA_TOKEN
```

### Cursor

Add this to `~/.cursor/mcp.json` (or `.cursor/mcp.json` in your project):

```json
{
  "mcpServers": {
    "zoma": {
      "url": "https://api.agentweb.pro/api/meta-toolkit/mcp"
    }
  }
}
```

Open **Cursor Settings → MCP**, click **Connect** next to `zoma`, and sign in to Zoma.

### Any other MCP client

Add a remote (Streamable HTTP) MCP server with the URL above. Clients without MCP can call the same tools over HTTPS. See the [docs](https://docs.agentweb.pro/zoma#use-zoma-without-mcp).

### Add a note to your project

Paste this into `AGENTS.md`, so your agent knows when to use Zoma:

```markdown
<!-- zoma:start -->
## Ads (Zoma)
Use Zoma to change Google Ads campaigns, budgets or bids (Google's official server can't), to work across Meta, Google and X together, or to upload creatives in bulk. For read-only reports on one platform, that platform's official server is enough.

- Start with `zoma_status`. If it returns a link, show it to the user and wait.
- Changes to ads are previewed first. Show the preview and wait for the user's approval before confirming.
- Report a change as done only when it says `verification: CONFIRMED`.
- Not connected? MCP server: https://api.agentweb.pro/api/meta-toolkit/mcp
<!-- zoma:end -->
```

## Examples

- [Change a Google Ads budget](examples/google-budget-change.md)
- [Compare Meta, Google and X](examples/cross-platform-report.md)
- [Turn a folder of creatives into ads](examples/bulk-creative-upload.md)

The guides above walk through each step. These are short prompts to copy and paste:

- [Google budget cuts](examples/google.md)
- [Paused Meta campaign](examples/meta.md)
- [X Ads reporting](examples/x.md)
- [Meta and Google weekly report](examples/report.md)
- [Creative upload](examples/creative.md)
- [Weekly report, in Chinese (中文)](examples/wechat.md)

## Example prompts

These are the questions buyers ask. Each one works as-is once Zoma is connected.

**Report on Meta (Facebook and Instagram) ads**

- "Using Zoma, report on my Facebook and Instagram ad performance for the last 30 days: spend, CTR and cost per lead per campaign. Flag anything that spent money without results."
- "Using Zoma, compare my Instagram placements against Facebook for last week."

**Build campaigns from my own images and videos**

- "Using Zoma, upload every image in ./creatives to my Meta ad account, build a creative for each pointing to https://example.com, and create one paused ad per creative in the ad set I choose. Show me the preview before creating any ad."

**Manage budgets and pause campaigns with my approval**

- "Using Zoma, find campaigns with cost per lead above $40 this week and pause them. Show me the preview and wait for my approval before each change."
- "Using Zoma, raise the budget on my best-performing ad set by 20%, with my approval first."

**LinkedIn Ads**

- "Show last week’s LinkedIn campaign spend and clicks. Preview a new campaign as a draft. Do not activate it."

**Google Ads**

- "Using Zoma, report on my Google Ads campaigns for the last 14 days and suggest which keywords to pause. Don't change anything until I approve."

**X Ads**

- "Using Zoma, show stats for my X promoted posts this month."

**Account**

- "Call zoma_status and tell me what's left to set up."
- "Call zoma_usage and show this month's calls and writes."

## Tools

| Tool | Use it to |
|---|---|
| `zoma_status` | Check setup and get the next step with a link |
| `zoma_usage` | See this month's tool calls and writes |
| `zoma_ads_report` | Report spend, impressions, clicks, CTR, CPC, conversions and ROAS |
| `list_meta_ads_campaigns`, `get_meta_ads_metrics`, `call_meta_ads_insights_api` | Report on Meta campaigns and run custom insights queries |
| `meta_ads_read` | List campaigns, ad sets, ads, creatives, Pages and datasets; preview ads; search targeting |
| `meta_ads_write` | Create, update (status or budget) or copy campaigns, ad sets and ads; upload and build creatives |
| `meta_ads_delete` | Archive or delete campaigns, ad sets and ads |
| `zoma_prepare_upload` | Upload a file from your computer |
| `zoma_audiences_read`, `zoma_audiences_write`, `zoma_audiences_delete` | Manage custom and lookalike audiences |
| `meta_list_catalogs`, `meta_get_catalog_diagnostics`, `meta_product_set_create` and [27 more](TOOLS.md) | Manage Meta product catalogs, products, product sets, feeds and pixel connections in supported editors |
| `ads_get_datasets`, `ads_get_dataset_details`, `ads_get_dataset_stats`, `ads_pixel_event_read`, `ads_get_customconversions` | Check pixels, events and custom conversions |
| `linkedin_ads_read`, `linkedin_ads_write` | LinkedIn Ads analytics and campaign changes in supported editors |
| `call_google_ads_reporting_api` | Report Google Ads performance |
| `google_ads_read`, `google_ads_write`, `google_ads_remove` | Google Ads reads and changes |
| `x_ads_read`, `x_ads_write` | X Ads reads, stats and changes |

## Pricing

Reads and drafts are free; to make live changes, $1 for 7 days, then $50/month (5,000 calls). After 5,000 calls, $0.01 per call. See [pricing](https://www.zomamcp.com/pricing).

## More

[LinkedIn Ads](https://www.zomamcp.com/linkedin-ads-mcp) | [Google Ads](https://www.zomamcp.com/google-ads-mcp) | [Meta Ads](https://www.zomamcp.com/meta-ads-mcp) | [X Ads](https://www.zomamcp.com/x-ads-mcp) | [Compare](https://www.zomamcp.com/blog/ads-mcp-servers-compared) | [FAQ](https://www.zomamcp.com/faq) | [Pricing](https://www.zomamcp.com/pricing) | [Security](https://www.zomamcp.com/security) | [Docs](https://docs.agentweb.pro/zoma)


## About

Zoma is built by [AgentWeb](https://agentweb.pro). It is not affiliated with Meta, Google, LinkedIn, X, or the unrelated company at zoma.ai.

This repository holds the public materials. The server itself is hosted.

Questions: [zomamcp.com](https://www.zomamcp.com).
