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
const plain = v => v !== null && typeof v === "object" && !Array.isArray(v);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Takes out only the Zoma block and the blank line init put in front of it.
function withoutBlock(old) {
  const m = old.match(BLOCK), before = old.slice(0, m.index), after = old.slice(m.index + m[0].length);
  if (!after.trim()) { const kept = before.replace(/\n+$/, ""); return kept ? kept + "\n" : "" }
  return before + after.replace(/^\n/, "");
}

// Each entry is { file, text } to write, { file, remove: true } to delete, or { file, skip: reason }.
export function plan(dir, remove = false, { force = false } = {}) {
  const out = [];
  const notes = ["AGENTS.md"];
  const claude = read(path.join(dir, "CLAUDE.md"));
  if (claude !== null && !/@AGENTS\.md/.test(claude)) notes.push("CLAUDE.md");
  for (const file of notes) {
    const old = read(path.join(dir, file));
    let text;
    if (remove) {
      if (old === null || !BLOCK.test(old)) continue;
      text = withoutBlock(old);
      if (!text) { out.push({ file, remove: true }); continue }
    }
    else text = old === null || !old.trim() ? NOTE + "\n" : BLOCK.test(old) ? old.replace(BLOCK, () => NOTE) : old.trimEnd() + "\n\n" + NOTE + "\n";
    if (text !== old) out.push({ file, text });
  }
  for (const c of CONFIGS) {
    const old = read(path.join(dir, c.file));
    if (remove ? old === null : !c.when(dir)) continue;
    let json = {};
    if (old?.trim()) { try { json = JSON.parse(old) } catch { json = null } }
    if (!plain(json) || (json[c.key] !== undefined && !plain(json[c.key]))) { out.push({ file: c.file, skip: "it isn't plain JSON. Add Zoma to it by hand" }); continue }
    const mine = json[c.key]?.zoma;
    if (remove) {
      if (mine === undefined) continue;
      if (!same(mine, c.value) && !force) { out.push({ file: c.file, skip: "its zoma entry was not added by this command, so it was left alone. Use --force to remove it" }); continue }
      delete json[c.key].zoma;
      if (!Object.keys(json[c.key]).length && Object.keys(json).length === 1) { out.push({ file: c.file, remove: true }); continue }
    }
    else if (same(mine, c.value)) continue;
    else if (mine !== undefined && !force) { out.push({ file: c.file, skip: "it already has a different zoma entry, which was left alone. Use --force to replace it" }); continue }
    else json[c.key] = { ...json[c.key], zoma: c.value };
    out.push({ file: c.file, text: JSON.stringify(json, null, 2) + "\n" });
  }
  return out;
}
export function apply(dir, changes) {
  for (const c of changes) {
    if (c.skip) continue;
    const f = path.join(dir, c.file);
    if (c.remove) { fs.rmSync(f, { force: true }); continue }
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, c.text);
  }
}
