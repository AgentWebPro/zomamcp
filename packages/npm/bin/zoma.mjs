#!/usr/bin/env node
import { runBridge } from "../lib/bridge.mjs";
import { plan, apply } from "../lib/init.mjs";
import { createInterface } from "node:readline/promises";
import { SignIn, Zoma, tokenFor, savedSignIn, forgetToken, describeStep } from "../lib/client.mjs";

const [cmd, ...rest] = process.argv.slice(2);
const help = `zoma-ads-mcp               Run the MCP server (what your AI app starts)
zoma-ads-mcp init          Add Zoma to this project: the connection and a short note for agents
zoma-ads-mcp remove        Take both out again
                           (both leave a zoma entry they didn't write alone; --force overrides)
zoma-ads-mcp connect       Sign in from a terminal
zoma-ads-mcp disconnect    End the saved sign-in and delete it from this computer (ZOMA_TOKEN is not touched)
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
  let told = "sign_in||", answer;
  console.log(describeStep({}, f, "terminal"));
  for (;;) {
    await new Promise(r => setTimeout(r, s.flow.wait));
    const p = await s.poll(answer);
    answer = undefined;
    if (p.done) return console.log("Connected.");
    if (!s.flow) throw new Error(p.message || `Sign-in stopped (${p.step}). Run connect again.`);
    // Print a step once. Its link is new on every poll, so compare the step and not the text.
    const now = `${p.step}|${p.question || ""}|${p.message || ""}`, canAnswer = p.step === "ads_experience" && process.stdin.isTTY;
    if (now !== told) {
      told = now;
      console.log(describeStep(p, f, "terminal"));
      if (p.question && !canAnswer) console.log("Answer it in the browser page that opened when you approved.");
    }
    if (canAnswer) {
      const ask = createInterface({ input: process.stdin, output: process.stdout });
      answer = (await ask.question("Type the first word of your option: ")).trim() || undefined;
      ask.close();
    }
  }
}
// Acts on the sign-in saved on this computer only. ZOMA_TOKEN belongs to whoever set it and is left alone.
async function disconnect() {
  const token = savedSignIn(), env = process.env.ZOMA_TOKEN?.trim() ? "\nZOMA_TOKEN is still set. It was not revoked and is still in use; unset it yourself if you want to stop using it." : "";
  if (!token) return console.log(`There is no saved sign-in on this computer.${env}`);
  try { await new Zoma({ token }).revoke() }
  catch (e) {
    if (e.status !== 401) { // a 401 means Zoma no longer accepts it, so it is safe to delete
      process.exitCode = 1;
      return console.error(`Zoma could not end the sign-in (${e.status || "no answer"}). It is still active and was kept on this computer, so you can run disconnect again.${env}`);
    }
  }
  forgetToken();
  console.log(`The saved sign-in was ended on Zoma and deleted from this computer.${env}`);
}
try {
  if (!cmd) runBridge();
  else if (cmd === "init" || cmd === "remove") project(cmd === "remove");
  else if (cmd === "connect") await connect();
  else if (cmd === "disconnect") await disconnect();
  else if (cmd === "call" && rest[0]) console.log(JSON.stringify(await new Zoma().call(rest[0], JSON.parse(rest[1] || "{}")), null, 2));
  else { console.log(help); process.exitCode = ["help", "--help", "-h"].includes(cmd) ? 0 : 1 }
} catch (e) { console.error(e.message); process.exitCode = 1 }
