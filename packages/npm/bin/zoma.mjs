#!/usr/bin/env node
import { runBridge } from "../lib/bridge.mjs";
import { plan, apply } from "../lib/init.mjs";
import { SignIn, Zoma, savedToken } from "../lib/client.mjs";

const [cmd, ...rest] = process.argv.slice(2);
const help = `zoma-ads-mcp            Run the MCP server (what your AI app starts)
zoma-ads-mcp init       Add Zoma to this project: the connection and a short note for agents
zoma-ads-mcp remove     Take both out again
zoma-ads-mcp connect    Sign in from a terminal
zoma-ads-mcp call <tool> '<json>'   Run one tool, for scripts. Changes return a preview only.`;

function project(remove) {
  const changes = plan(process.cwd(), remove);
  apply(process.cwd(), changes);
  for (const c of changes) console.log(c.skip ? `Skipped ${c.file}: ${c.skip}.` : `${remove ? "Cleaned" : "Updated"} ${c.file}`);
  if (!changes.length) console.log("Nothing to change.");
  else if (!remove) console.log('\nRestart your AI app in this folder, then ask: "Using Zoma, how are my ads doing?"');
}
async function connect() {
  if (savedToken()) return console.log("Already connected.");
  const s = new SignIn({ ref: process.env.ZOMA_REF || "npm_connect" }), f = await s.start();
  console.log(`Open this link and approve it:\n${f.link}\nCode: ${f.code}`);
  let shown = f.link;
  for (;;) {
    await new Promise(r => setTimeout(r, s.flow.wait));
    const p = await s.poll();
    if (p.done) return console.log("Connected.");
    if (!s.flow) throw new Error(`Sign-in stopped (${p.step}). Run connect again.`);
    if (p.link !== shown) console.log(`Next step:\n${shown = p.link}`);
  }
}
try {
  if (!cmd) runBridge();
  else if (cmd === "init" || cmd === "remove") project(cmd === "remove");
  else if (cmd === "connect") await connect();
  else if (cmd === "call" && rest[0]) console.log(JSON.stringify(await new Zoma().call(rest[0], JSON.parse(rest[1] || "{}")), null, 2));
  else { console.log(help); process.exitCode = ["help", "--help", "-h"].includes(cmd) ? 0 : 1 }
} catch (e) { console.error(e.message); process.exitCode = 1 }
