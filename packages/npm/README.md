# Zoma: Google Ads MCP with write access (Meta, Google, X)

Change Google, Meta and X ads from your AI, with a preview and your approval before anything goes live. For single-platform reports the official servers are enough; add Zoma to change Google ads or work across platforms.

Install in Claude Code:

```sh
claude mcp add --transport http zoma https://api.agentweb.pro/api/meta-toolkit/mcp
```

After registry release, add Zoma to your project with `npx zoma-ads-mcp init` or `uvx zoma-ads-mcp init`. Use `--client cursor` or `--client vscode` for those editors; Claude is the default. Review the changes before approving, or use `--dry-run` to preview without writing. Strict JSON only (JSONC is refused, not rewritten). The installer only uses project-local paths and does not save tokens in the project.

Reads and drafts are free; to make live changes, $1 for 7 days, then $50/month (5,000 calls).

Every change is previewed and only goes live after you approve it; new items start paused; no passwords are stored, and you can revoke access at any time.

Security scan: [OX Security risk score 0/100](https://www.ox.security/ox-radar/mcp/com-zomamcp-zoma/). This scan did not see authenticated tools. See the [hosted guide](https://api.agentweb.pro/api/meta-toolkit/skill.md) for actual tool-specific behavior, including non-spending creative uploads and approval on guarded writes.

## Stdio and credentials

Run `zoma-ads-mcp setup` once in a terminal (via npx or uvx after publication), follow the links, then configure your stdio client to run `zoma-ads-mcp stdio`. This adapter targets Zoma’s stateless JSON MCP endpoint; it isn't a general session or SSE proxy. For browser OAuth, prefer the native remote configuration above.

The SDK and bridge prefer `ZOMA_TOKEN`, otherwise they use `~/.config/zoma-ads-mcp/token` (owner-only file permissions on POSIX). To switch accounts or recover from a revoked/expired token, unset `ZOMA_TOKEN`, remove the cached token and rerun setup. Do not commit tokens or log them. A 401 can also mean the account needs to reconnect.

## SDK

The SDK sends requests directly to the hosted toolkit, without an MCP client. This example reports on Meta; `zoma_ads_report` does not accept a cross-platform `platforms` argument. Query Google separately using the tools in the hosted guide. The SDK never confirms a preview or retries a tool call automatically.

```js
import { setup } from 'zoma-ads-mcp';
const z = await setup();
console.log(await z.call('zoma_ads_report', {date_preset: 'yesterday'}));
```
