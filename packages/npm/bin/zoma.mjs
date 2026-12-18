#!/usr/bin/env node
import { runBridge } from "../lib/bridge.mjs";
import { plan, apply } from "../lib/init.mjs";
import { SignIn, Zoma, tokenFor, forgetToken, describeStep } from "../lib/client.mjs";

const [cmd, ...rest] = process.argv.slice(2);
const help = `zoma-ads-mcp               Run the MCP server (what your AI app starts)
zoma-ads-mcp init          Add Zoma to this project: the connection and a short note for agents
zoma-ads-mcp remove        Take both out again
                           (both leave a zoma entry they didn't write alone; --force overrides)
zoma-ads-mcp connect       Sign in from a terminal
zoma-ads-mcp disconnect    End the saved sign-in and delete it from this computer
zoma-ads-mcp call <tool> '<json>'   Run one tool, for scripts. It never sends confirm:
                           changes to ads return a preview; uploads and other calls with no preview run at once.`;

function project(remove) {
  const changes = plan(process.cwd(), remove, { force: rest.includes("--force") });
  apply(process.cwd(), changes);
  for (const c of changes) console.log(c.skip ? `Skipped ${c.file}: ${c.skip}.` : `${c.remove ? "Deleted" : remove ? "Cleaned" : "Updated"} ${c.file}`);
  if (!changes.length) console.log("Nothing to change.");
  else if (!remove && changes.some(c => !c.skip)) console.log('\nRestart your AI app in this folder, then ask: "Using Zoma, how are my ads doing?"');
}
async function connect() {
  const { token, source } = tokenFor();
  if (token) {
    try { await new Zoma({ token }).tools(); return console.log("Already connected.") }
    catch (e) {
      if (e.status !== 401) throw e;
      if (source === "env") throw new Error("ZOMA_TOKEN was rejected by Zoma. Update it or unset it, then run connect again.");
      forgetToken(); console.log("The saved sign-in no longer works. Signing in again.");
    }
  }
  const s = new SignIn({ ref: process.env.ZOMA_REF || "npm_connect" }), f = await s.start();
  console.log(`Open this link and approve it:\n${f.link}\nCode: ${f.code}`);
  let shown = f.link, told = "";
  for (;;) {
    await new Promise(r => setTimeout(r, s.flow.wait));
    const p = await s.poll();
    if (p.done) return console.log("Connected.");
    if (!s.flow) throw new Error(p.message || `Sign-in stopped (${p.step}). Run connect again.`);
    const note = describeStep(p);
    if (p.link !== shown || (note && note !== told)) { shown = p.link; told = note || told; console.log(`${note || "Next step"}:\n${shown}`) }
  }
}
async function disconnect() {
  const { token, source } = tokenFor();
  if (!token) return console.log("Not connected.");
  const ended = await new Zoma({ token }).revoke().then(() => true, () => false);
  if (source === "file") forgetToken();
  console.log(`${ended ? "The sign-in was ended on Zoma" : "Zoma could not be reached to end the sign-in"}${source === "file" ? " and deleted from this computer." : ". Now unset ZOMA_TOKEN."}`);
}
try {
  if (!cmd) runBridge();
  else if (cmd === "init" || cmd === "remove") project(cmd === "remove");
  else if (cmd === "connect") await connect();
  else if (cmd === "disconnect") await disconnect();
  else if (cmd === "call" && rest[0]) console.log(JSON.stringify(await new Zoma().call(rest[0], JSON.parse(rest[1] || "{}")), null, 2));
  else { console.log(help); process.exitCode = ["help", "--help", "-h"].includes(cmd) ? 0 : 1 }
} catch (e) { console.error(e.message); process.exitCode = 1 }
