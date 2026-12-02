# ZomaMCP by AgentWeb

**Plan, launch and report on Meta, Google and X ads from Claude, ChatGPT, Codex and Cursor. Nothing spends until you approve.**

ZomaMCP (Zoma) is a remote MCP server from [AgentWeb](https://agentweb.pro). Connect it to your AI agent and ask in plain English:

- "Report on my Instagram and Facebook ads for the last 30 days."
- "Build Meta ad campaigns from my own images and videos."
- "Pause a campaign, with my approval."
- "Change this ad set's budget, but show me the preview first."

| | |
|---|---|
| MCP server | `https://api.agentweb.pro/api/meta-toolkit/mcp` (Streamable HTTP) |
| Auth | MCP OAuth with your AgentWeb login, or a Zoma bearer token from the setup flow |
| Registry name | `com.zomamcp/zoma` on the [official MCP Registry](https://registry.modelcontextprotocol.io) ([server.json](./server.json)) |
| Agent guide | [`skill.md`](https://api.agentweb.pro/api/meta-toolkit/skill.md) |
| Website | [zomamcp.com](https://www.zomamcp.com) · Docs: [docs.agentweb.pro/zoma](https://docs.agentweb.pro/zoma) |

## What you can ask it to do

- **Report on ads:** spend, impressions, clicks, CTR, CPC, cost per lead, conversions and ROAS for Meta (Facebook and Instagram), Google and X.
- **Launch from your own creative:** upload images and videos from your computer or a URL, build creatives, and create campaigns, ad sets and ads.
- **Manage budgets and pause campaigns with your approval:** every change shows a preview first, and only runs after you say yes.
- **Audiences:** customer-list, website and lookalike audiences, and excluding existing customers.
- **Google Ads:** reporting, budgets, campaigns, ad groups, keywords, responsive search ads and Performance Max.
- **X Ads:** campaigns, line items, promoted posts and stats.

## Safe by default

- Every change is two steps: a preview, then a confirm after you approve. The approval token works once and expires in 15 minutes.
- New campaigns, ad sets and ads are always created **paused**.
- Turning something on is its own change with its own preview.
- Large budget jumps, launches without tracking, and rapid repeated edits are checked or blocked.
- A change counts as done only when Zoma reads it back from the ad platform (`verification: CONFIRMED`).

## Setup

The fastest path on any client: paste this into your agent.

> Get me set up with ZomaMCP, AgentWeb's ads tools for Meta, Google and X. Follow the setup guide at https://api.agentweb.pro/api/meta-toolkit/skill.md. Send me each link I need to open, register the MCP server yourself, then call zoma_status to confirm I'm set up.

You'll approve a sign-in link, connect your Meta ad account, and (only if you want to make changes) add a card. Nothing is charged at that step.

### Claude (claude.ai and Claude Desktop)

1. Go to **Settings → Connectors → Add custom connector**.
2. Name it `Zoma` and paste `https://api.agentweb.pro/api/meta-toolkit/mcp`.
3. Click **Connect** and sign in to AgentWeb.
4. In a chat, ask: "Call zoma_status and tell me what's left to set up."

### Claude Code

```bash
claude mcp add --transport http zoma https://api.agentweb.pro/api/meta-toolkit/mcp
```

The first connection opens the AgentWeb login in your browser.

### ChatGPT

1. Go to **Settings → Apps & Connectors → Advanced** and turn on developer mode (needed for custom connectors).
2. **Create** a connector named `Zoma` with the URL `https://api.agentweb.pro/api/meta-toolkit/mcp` and OAuth authentication.
3. Sign in to AgentWeb when prompted, then enable Zoma in a chat.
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

Open **Cursor Settings → MCP**, click **Connect** next to `zoma`, and sign in to AgentWeb.

### Any other MCP client

Add a remote (Streamable HTTP) MCP server with the URL above. Clients without MCP can call the same tools over HTTPS. See the [docs](https://docs.agentweb.pro/zoma#use-zoma-without-mcp).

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
| `ads_get_datasets`, `ads_get_dataset_details`, `ads_get_dataset_stats`, `ads_pixel_event_read`, `ads_get_customconversions` | Check pixels, events and custom conversions |
| `google_ads_read`, `google_ads_write`, `google_ads_remove` | Google Ads reporting and changes |
| `x_ads_read`, `x_ads_write` | X Ads reads, stats and changes |

## Pricing

Reads and drafts need no card. Going live starts a $1 7-day trial, then $50/month with 5,000 calls included, then $0.01 per call. See [docs.agentweb.pro/zoma#pricing](https://docs.agentweb.pro/zoma#pricing).

## About

Zoma is built by [AgentWeb](https://agentweb.pro) and runs on the same ad connections and safety checks as AgentWeb's Emma. It is not affiliated with Meta, Google, X, or the unrelated company at zoma.ai.

This repository holds the public listing materials (README and `server.json`). The server itself is hosted; there is nothing to install.

Questions: [zomamcp.com](https://www.zomamcp.com).
