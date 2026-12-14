import argparse
import json
import re
import sys
from pathlib import Path
from stat import S_ISDIR, S_ISREG

from . import MCP, _post, _token, setup

CLIENTS = {
    "claude": (".mcp.json", "mcpServers", ".claude/skills", "http"),
    "cursor": (".cursor/mcp.json", "mcpServers", ".cursor/skills", None),
    "vscode": (".vscode/mcp.json", "servers", ".github/skills", "http"),
}


def read(file):
    for path in (file, *file.parents):
        try:
            mode = path.lstat().st_mode
        except FileNotFoundError:
            continue
        if not (S_ISREG if path == file else S_ISDIR)(mode):
            raise ValueError(f"Not a regular project path: {path}")
    try:
        return file.read_bytes().decode("utf-8")
    except FileNotFoundError:
        return None


def append(before, content):
    return (before + ("\n" if before.endswith("\n") else "\n\n") if before else "") + content


def init(options):
    name, key, skills, transport = CLIENTS[options.client]
    path = Path(name)
    old = read(path)
    config = json.loads(old if old is not None else "{}")
    if not isinstance(config, dict) or not isinstance(config.get(key, {}), dict):
        raise ValueError(f"Invalid {path}")
    servers = config.setdefault(key, {})
    entry = {"url": MCP}
    if transport:
        entry["type"] = transport
    plan = []
    if "zoma" in servers:
        if not isinstance(servers["zoma"], dict) or any(servers["zoma"].get(k) != v for k, v in entry.items()):
            raise ValueError(f"Existing Zoma entry in {path} differs; no files written.")
    else:
        servers["zoma"] = entry
        plan.append((path, old, json.dumps(config, indent=2) + "\n", json.dumps({key: {"zoma": entry}}, indent=2)))
    template = (Path(__file__).parent / "templates/SKILL.md").read_text(encoding="utf-8")
    agents = Path("AGENTS.md")
    old = read(agents)
    if not re.search(r"^## Ads \(Meta, Google, X\)\s*$", old or "", re.M):
        note = template.split("---\n", 2)[2].lstrip()
        plan.append((agents, old, append(old, note), note))
    claude = Path("CLAUDE.md")
    old = read(claude)
    if old is not None and not re.search(r"^@AGENTS\.md\s*$", old, re.M):
        plan.append((claude, old, append(old, "@AGENTS.md\n"), "@AGENTS.md"))
    skill = Path(skills) / "zoma-ads/SKILL.md"
    if read(skill) is None:
        plan.append((skill, None, template, template))
    if not plan:
        print("Already configured.")
        return
    for file, before, _, preview in plan:
        print(f"{'Create' if before is None else 'Update'} {file}:\n{preview}")
    if options.dry_run:
        return
    if not options.yes:
        try:
            if input("Apply these changes? [y/N] ").strip().lower() not in {"y", "yes"}:
                return
        except EOFError:
            return
    for file, before, _, _ in plan:
        if read(file) != before:
            raise ValueError(f"Changed during review: {file}")
    for file, before, after, _ in plan:
        file.parent.mkdir(parents=True, exist_ok=True)
        with file.open("x" if before is None else "w", encoding="utf-8", newline="") as stream:
            stream.write(after)


def emit(value):
    print(json.dumps(value, separators=(",", ":")), flush=True)


def bridge():
    headers = {"Accept": "application/json, text/event-stream"}
    if auth := _token():
        headers["Authorization"] = f"Bearer {auth}"
    for line in sys.stdin:
        try:
            request = json.loads(line)
        except ValueError:
            emit(dict(jsonrpc="2.0", id=None, error=dict(code=-32700, message="Parse error")))
            continue
        if not isinstance(request, dict):
            emit(dict(jsonrpc="2.0", id=None, error=dict(code=-32600, message="Invalid request")))
            continue
        try:
            with _post(MCP, request, **headers) as response:
                if not 200 <= response.code < 300:
                    hint = "; run zoma-ads-mcp setup or set ZOMA_TOKEN" if response.code == 401 else ""
                    raise RuntimeError(f"Zoma HTTP {response.code}{hint}")
                if "id" in request and response.code not in {202, 204}:
                    emit(json.load(response))
        except (OSError, ValueError, RuntimeError) as error:
            if "id" in request:
                emit(dict(jsonrpc="2.0", id=request["id"], error=dict(code=-32000, message=str(error))))


def main():
    parser = argparse.ArgumentParser(prog="zoma-ads-mcp")
    commands = parser.add_subparsers(dest="command")
    commands.add_parser("stdio")
    commands.add_parser("setup")
    installer = commands.add_parser("init")
    installer.add_argument("--client", choices=CLIENTS, default="claude")
    installer.add_argument("--dry-run", action="store_true")
    installer.add_argument("--yes", action="store_true")
    options = parser.parse_args()
    try:
        if options.command == "init":
            init(options)
        elif options.command == "setup":
            setup()
        else:
            bridge()
    except (OSError, ValueError, RuntimeError) as error:
        print(str(error), file=sys.stderr)
        return 1
    return 0
