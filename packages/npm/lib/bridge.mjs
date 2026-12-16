// Local MCP server (stdio) that forwards to hosted Zoma.
// When nobody is signed in, it still starts and lists tools. The first real call returns a
// sign-in link the agent can show in the chat. After the user approves, the next call just works.
import readline from "node:readline";
import { API, savedToken, forgetToken, SignIn } from "./client.mjs";
import { INSTRUCTIONS, PRICE } from "./text.mjs";

const VERSION = "1.0.0";

export function createBridge({ ref = process.env.ZOMA_REF || "npm", api = API, signIn = new SignIn({ ref, api }) } = {}) {
  const url = `${api}/api/meta-toolkit/mcp?ref=${encodeURIComponent(ref)}`;
  let session = null, protocol = "2025-06-18", ready = null, client = { name: "zoma-ads-mcp", version: VERSION };

  async function forward(msg, token) {
    const headers = { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": protocol };
    if (token) headers.authorization = `Bearer ${token}`;
    if (session) headers["mcp-session-id"] = session;
    const r = await fetch(url, { method: "POST", headers, body: JSON.stringify(msg), signal: AbortSignal.timeout(180000) });
    session = r.headers.get("mcp-session-id") || session;
    const text = await r.text();
    if (r.status === 401) return { unauthorized: true };
    if (msg.id === undefined || !text) return {};
    if ((r.headers.get("content-type") || "").includes("text/event-stream")) {
      for (const block of text.split(/\r?\n\r?\n/)) {
        const data = block.split(/\r?\n/).filter(l => l.startsWith("data:")).map(l => l.slice(5).trim()).join("\n");
        if (!data) continue;
        const m = JSON.parse(data);
        if (m.id === msg.id) return { reply: m };
      }
      return { reply: fail(msg.id, "Zoma ended the stream without an answer.") };
    }
    try { return { reply: JSON.parse(text) } } catch { return { reply: fail(msg.id, `Zoma answered ${r.status}.`) } }
  }
  const fail = (id, message) => ({ jsonrpc: "2.0", id, error: { code: -32000, message } });
  const say = (id, text) => ({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text }], isError: true } });

  async function connect(token) {
    ready ??= (async () => {
      session = null;
      const a = await forward({ jsonrpc: "2.0", id: "zoma-init", method: "initialize", params: { protocolVersion: protocol, capabilities: {}, clientInfo: client } }, token);
      if (a.unauthorized) return false;
      await forward({ jsonrpc: "2.0", method: "notifications/initialized" }, token);
      return true;
    })().catch(e => { ready = null; throw e });
    return ready;
  }

  async function askToSignIn(id) {
    let step;
    if (signIn.flow) {
      const p = await signIn.poll();
      if (p.done) { ready = null; return null }
      step = p.step;
    }
    const f = await signIn.start();
    const next = step === "connect_meta" ? "The user is signed in. Next they connect their Meta ad account here"
      : step === "add_payment" ? "Last step: the user adds a payment method here (nothing is charged now)"
      : "Zoma isn't connected yet. It takes about 2 minutes. Show the user this link";
    return say(id, `${next}:\n${f.link}\n${step === "connect_meta" || step === "add_payment" ? "" : `Code: ${f.code}\n`}\n${PRICE}\nWhen the user says they're done, call the same tool again. Don't ask them for a password or a token.`);
  }

  return async function handle(msg) {
    const { id, method } = msg;
    try {
      if (method === "initialize") {
        protocol = msg.params?.protocolVersion || protocol;
        client = msg.params?.clientInfo || client;
        return { jsonrpc: "2.0", id, result: { protocolVersion: protocol, capabilities: { tools: {} }, serverInfo: { name: "zoma", title: "Zoma", version: VERSION }, instructions: INSTRUCTIONS } };
      }
      if (method === "ping") return { jsonrpc: "2.0", id, result: {} };
      if (id === undefined) return null;
      let token = savedToken();
      if (!token && method === "tools/call") {
        const ask = await askToSignIn(id);
        if (ask) return ask;
        token = savedToken();
      }
      if (token && !(await connect(token))) { forgetToken(); ready = null; token = null; if (method === "tools/call") return await askToSignIn(id) || fail(id, "Sign in to Zoma again.") }
      const r = await forward(msg, token);
      if (r.unauthorized) { forgetToken(); ready = null; return method === "tools/call" ? await askToSignIn(id) : fail(id, "Sign in to Zoma first.") }
      return r.reply || null;
    } catch (e) {
      return id === undefined ? null : fail(id, `Zoma can't be reached: ${e.message}`);
    }
  };
}

export function runBridge(opts) {
  const handle = createBridge(opts);
  let queue = Promise.resolve();
  readline.createInterface({ input: process.stdin }).on("line", line => {
    if (!line.trim()) return;
    let msg; try { msg = JSON.parse(line) } catch { return }
    queue = queue.then(async () => { const out = await handle(msg); if (out) await new Promise(done => process.stdout.write(JSON.stringify(out) + "\n", done)) });
  }).on("close", () => queue.then(() => process.exit(0)));
}
