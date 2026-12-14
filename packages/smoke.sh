#!/usr/bin/env bash
set -euo pipefail
root=$(cd "$(dirname "$0")" && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
npm pack "$root/npm" --pack-destination "$tmp"
uv build "$root/pypi" --out-dir "$tmp"
for artifact in "$tmp/"*.tgz "$tmp/"*.whl; do
  if [[ $artifact == *.tgz ]]; then
    kind=npm
    run=(npx --yes --package "$artifact" zoma-ads-mcp)
  else
    kind=pypi
    run=(uvx --from "$artifact" zoma-ads-mcp)
  fi
  for client in claude cursor vscode; do
    mkdir "$tmp/$kind-$client"
    cd "$tmp/$kind-$client"
    case $client in
      claude) config=.mcp.json; key=mcpServers; skills=.claude/skills ;;
      cursor) config=.cursor/mcp.json; key=mcpServers; skills=.cursor/skills ;;
      vscode) config=.vscode/mcp.json; key=servers; skills=.github/skills ;;
    esac
    mkdir -p "$(dirname "$config")"
    printf '{"%s":{"existing":{"command":"keep"}}}\n' "$key" > "$config"
    cp "$config" original.json
    printf 'existing instructions\n' > AGENTS.md
    printf 'existing Claude instructions\n' > CLAUDE.md
    "${run[@]}" init --client "$client" --dry-run
    printf 'n\n' | "${run[@]}" init --client "$client"
    cmp "$config" original.json
    test ! -e "$skills"
    test "$(cat AGENTS.md)" = 'existing instructions'
    printf 'y\n' | "${run[@]}" init --client "$client"
    jq -e --arg key "$key" '.[$key] | .existing.command == "keep" and .zoma.url == "https://api.agentweb.pro/api/meta-toolkit/mcp"' "$config"
    test -s "$skills/zoma-ads/SKILL.md"
    "${run[@]}" init --client "$client" --yes
    test "$(grep -c '^## Ads' AGENTS.md)" = 1
    grep -qx 'existing instructions' AGENTS.md
    grep -qx '@AGENTS.md' CLAUDE.md
    printf '{"%s":{"zoma":{"url":"https://example.invalid"}}}\n' "$key" > "$config"
    cp "$config" original.json
    if "${run[@]}" init --client "$client" --yes; then exit 1; fi
    cmp "$config" original.json
  done
  printf 'invalid\n' | "${run[@]}" stdio | jq -e '.error.code == -32700'
done
cmp "$root/npm/templates/SKILL.md" "$root/pypi/zoma_ads/templates/SKILL.md"
uv venv "$tmp/sdk-venv"
uv pip install --python "$tmp/sdk-venv/bin/python" "$tmp/"*.whl
mkdir "$tmp/sdk-home"
env -u ZOMA_TOKEN HOME="$tmp/sdk-home" "$tmp/sdk-venv/bin/python" "$root/sdk-smoke.py"
