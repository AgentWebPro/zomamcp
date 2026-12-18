// Local MCP server (stdio) that forwards to hosted Zoma.
// When nobody is signed in, it still starts and lists tools. The first real call returns a
// sign-in link the agent can show in the chat. After the user approves, the next call just works.
import readline from "node:readline";
import { API, tokenFor, forgetToken, SignIn, describeStep, scrub } from "./client.mjs";
import { INSTRUCTIONS, PRICE } from "./text.mjs";

const VERSION = "1.0.0";
const SUPPORTED = ["2025-06-18", "2025-03-26"];
const ENV_REJECTED = "ZOMA_TOKEN was rejected by Zoma. Update it or unset it, then try again. The saved sign-in was not changed.";

export function createBridge({ ref = process.env.ZOMA_REF || "npm", api = API, signIn = new SignIn({ ref, api }) } = {}) {
  const url = `${api}/api/meta-toolkit/mcp?ref=${encodeURIComponent(ref)}`;
  let session = null, protocol = SUPPORTED[0], ready = null, client = { name: "zoma-ads-mcp", version: VERSION };

  const fail = (id, message) => ({ jsonrpc: "2.0", id, error: { code: -32000, message } });
  const say = (id, text) => ({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text }], isError: true } });
  // Only a JSON-RPC answer to this request is passed on. Anything else becomes an error the client can match.
  const answer = (msg, body, status) => {
    if (body && typeof body === "object" && !Array.isArray(body) && body.jsonrpc === "2.0" && body.id === msg.id && ("result" in body || "error" in body)) return body;
    const why = body && typeof body === "object" ? body.error?.message || body.error || body.message : "";
    return fail(msg.id, `Zoma answered ${status}${typeof why === "string" && why ? `: ${why.slice(0, 300)}` : " without a usable reply"}.`);
  };

  // A request with an id always gets { reply } or { unauthorized } back from here.
  async function forward(msg, token) {
    const headers = { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": protocol };
    if (token) headers.authorization = `Bearer ${token}`;
    if (session) headers["mcp-session-id"] = session;
    const r = await fetch(url, { method: "POST", headers, body: JSON.stringify(msg), signal: AbortSignal.timeout(180000) });
    session = r.headers.get("mcp-session-id") || session;
    const text = await r.text();
    if (r.status === 401) return { unauthorized: true };
    if (msg.id === undefined) return {};
    if ((r.headers.get("content-type") || "").includes("text/event-stream")) {
      for (const block of text.split(/\r?\n\r?\n/)) {
        const data = block.split(/\r?\n/).filter(l => l.startsWith("data:")).map(l => l.slice(5).trim()).join("\n");
        if (!data) continue;
        let m; try { m = JSON.parse(data) } catch { continue }
        if (m && typeof m === "object" && m.id === msg.id) return { reply: answer(msg, m, r.status) };
      }
      return { reply: fail(msg.id, "Zoma ended the stream without an answer.") };
    }
    let body = null; try { body = JSON.parse(text) } catch { /* not JSON */ }
    return { reply: answer(msg, body, r.status) };
  }

  async function connect(token) {
    ready ??= (async () => {
      session = null;
      const a = await forward({ jsonrpc: "2.0", id: "zoma-init", method: "initialize", params: { protocolVersion: protocol, capabilities: {}, clientInfo: client } }, token);
      if (a.unauthorized) return false;
      await forward({ jsonrpc: "2.0", method: "notifications/initialized" }, token);
      return true;
    })().catch(e => { ready = null; throw e });
    const ok = await ready;
    if (!ok) ready = null;
    return ok;
  }

  // Returns the message to show, or null when sign-in has just finished.
  async function askToSignIn(id, setupAnswer) {
    let p = {};
    if (signIn.flow) {
      p = await signIn.poll(setupAnswer);
      if (p.done) { ready = null; return null }
      if (p.step === "not_interested") return say(id, p.message || "Zoma setup was stopped at the user's request.");
    }
    const f = await signIn.start();
    if (!signIn.flow.last) p = {}; // a new sign-in was started, so the old step no longer applies
    return say(id, `${describeStep(p, f)}\n\n${PRICE}\nWhen the user says they're done, call the same tool again. Don't ask them for a password or a token.`);
  }

  return async function handle(msg) {
    if (!msg || typeof msg !== "object" || Array.isArray(msg)) return null;
    const { id, method } = msg;
    let token = null;
    try {
      if (method === "initialize") {
        const asked = msg.params?.protocolVersion;
        protocol = SUPPORTED.includes(asked) ? asked : SUPPORTED[0];
        client = msg.params?.clientInfo || client;
        return { jsonrpc: "2.0", id, result: { protocolVersion: protocol, capabilities: { tools: {} }, serverInfo: { name: "zoma", title: "Zoma", version: VERSION }, instructions: INSTRUCTIONS } };
      }
      if (method === "ping") return { jsonrpc: "2.0", id, result: {} };
      if (id === undefined) return null;
      const calling = method === "tools/call";
      // zoma_setup_answer is the user's reply to a setup question. It is for sign-in only and is never sent to a tool.
      let setupAnswer;
      const given = msg.params?.arguments;
      if (calling && given && typeof given === "object" && "zoma_setup_answer" in given) {
        const { zoma_setup_answer, ...others } = given;
        if (typeof zoma_setup_answer === "string") setupAnswer = zoma_setup_answer;
        msg = { ...msg, params: { ...msg.params, arguments: others } };
      }
      for (let attempt = 0; attempt < 2; attempt++) {
        let source;
        try { ({ token, source } = tokenFor(api)) } catch (e) { return calling ? say(id, e.message) : fail(id, e.message) }
        if (!token && calling) {
          const ask = await askToSignIn(id, setupAnswer);
          if (ask) return ask;
          continue; // sign-in just finished: run the call with the new token
        }
        if (!token || await connect(token)) {
          const r = await forward(msg, token);
          if (!r.unauthorized) return r.reply || fail(id, "Zoma gave no answer.");
        }
        ready = null;
        if (source === "env") return calling ? say(id, ENV_REJECTED) : fail(id, ENV_REJECTED);
        if (source === "file") forgetToken(); // never a sign-in that belongs to another server
        if (!calling) return fail(id, "Sign in to Zoma first.");
        const ask = await askToSignIn(id);
        if (ask) return ask;
      }
      return fail(id, "Sign in to Zoma again.");
    } catch (e) {
      return id === undefined ? null : fail(id, `Zoma can't be reached: ${scrub(e.message, token)}`);
    }
  };
}

export function runBridge(opts) {
  const handle = createBridge(opts);
  let queue = Promise.resolve();
  readline.createInterface({ input: process.stdin }).on("line", line => {
    if (!line.trim()) return;
    let msg; try { msg = JSON.parse(line) } catch { return }
    queue = queue.then(async () => { const out = await handle(msg); if (out) await new Promise(done => process.stdout.write(JSON.stringify(out) + "\n", done)) }).catch(() => {});
  }).on("close", () => queue.then(() => process.exit(0)));
}
