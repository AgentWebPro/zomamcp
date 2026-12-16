// Adds Zoma to a project: the MCP connection, plus a short note so agents know when to use it.
import fs from "node:fs";
import path from "node:path";
import { NOTE } from "./text.mjs";

const BLOCK = /<!-- zoma:start -->[\s\S]*?<!-- zoma:end -->/;
const server = { command: "npx", args: ["-y", "zoma-ads-mcp"], env: { ZOMA_REF: "project" } };
const CONFIGS = [
  { file: ".mcp.json", key: "mcpServers", value: server, when: () => true },
  { file: ".cursor/mcp.json", key: "mcpServers", value: server, when: d => fs.existsSync(path.join(d, ".cursor")) },
  { file: ".vscode/mcp.json", key: "servers", value: { type: "stdio", ...server }, when: d => fs.existsSync(path.join(d, ".vscode")) }
];
const read = f => { try { return fs.readFileSync(f, "utf8") } catch { return null } };

export function plan(dir, remove = false) {
  const out = [];
  const notes = ["AGENTS.md"];
  const claude = read(path.join(dir, "CLAUDE.md"));
  if (claude !== null && !/@AGENTS\.md/.test(claude)) notes.push("CLAUDE.md");
  for (const file of notes) {
    const old = read(path.join(dir, file));
    let text;
    if (remove) { if (old === null || !BLOCK.test(old)) continue; text = old.replace(BLOCK, "").replace(/\n{3,}/g, "\n\n").trim(); text = text ? text + "\n" : "" }
    else text = old === null || !old.trim() ? NOTE + "\n" : BLOCK.test(old) ? old.replace(BLOCK, () => NOTE) : old.trimEnd() + "\n\n" + NOTE + "\n";
    if (text !== old) out.push({ file, text });
  }
  for (const c of CONFIGS) {
    const old = read(path.join(dir, c.file));
    if (remove ? old === null : !c.when(dir)) continue;
    let json = {};
    if (old?.trim()) { try { json = JSON.parse(old) } catch { out.push({ file: c.file, skip: "it isn't plain JSON. Add Zoma to it by hand" }); continue } }
    if (remove) { if (!json[c.key]?.zoma) continue; delete json[c.key].zoma }
    else if (JSON.stringify(json[c.key]?.zoma) === JSON.stringify(c.value)) continue;
    else json[c.key] = { ...json[c.key], zoma: c.value };
    out.push({ file: c.file, text: JSON.stringify(json, null, 2) + "\n" });
  }
  return out;
}
export function apply(dir, changes) {
  for (const c of changes) {
    if (c.skip) continue;
    const f = path.join(dir, c.file);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, c.text);
  }
}
