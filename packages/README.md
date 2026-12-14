# Zoma agent kit

- [npm package](npm/) — Node 22+, `zoma-ads-mcp` CLI and JS SDK
- [PyPI package](pypi/) — Python 3.10+, `zoma-ads-mcp` CLI and `zoma_ads` SDK
- [Starter](starter/) — copy into a new folder, then run the installer for your editor to opt in to instructions

Run `bash packages/smoke.sh` from the repository for artifact-based checks without publishing. No ad logic runs locally.

## Release gates

- Review and approve first publication from AgentWebPro-controlled registry accounts; reconfirm both names and verify registry ownership/permissions. An HTTP 404 on the public metadata endpoint only shows no public package was found.
- Confirm current pricing and safety copy with the product owner against actual behavior. The kit specifies `zoma_confirm`; the hosted guide instead specifies repeating the same guarded tool call with `confirm: true` and `preview_token`. Major currency units are verified in the hosted guide. The SDK report example intentionally uses the supported Meta report arguments.
- Complete a real device approval and one read-only tool call with an authorized test account; open the starter in a clean Claude project and run the weekly prompt. Do not confirm ad changes.
- Backend `zoma_status.project_instructions`, hosted docs/llms.txt links and a standalone public starter repository are outside this checkout. Coordinate with the backend/docs workers before claiming full kit completion.
