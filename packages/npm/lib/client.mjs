// Zoma client: sign-in, tool calls, and changes that always go preview first.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const API = process.env.ZOMA_API || "https://api.agentweb.pro";
const tokenFile = () => process.env.ZOMA_TOKEN_FILE || path.join(os.homedir(), ".zoma", "token.json");

export function savedToken() {
  if (process.env.ZOMA_TOKEN) return process.env.ZOMA_TOKEN;
  try { return JSON.parse(fs.readFileSync(tokenFile(), "utf8")).access_token || null } catch { return null }
}
export function saveToken(access_token) {
  const f = tokenFile();
  fs.mkdirSync(path.dirname(f), { recursive: true, mode: 0o700 });
  fs.writeFileSync(f, JSON.stringify({ access_token }), { mode: 0o600 });
  fs.chmodSync(f, 0o600);
}
export function forgetToken() { fs.rmSync(tokenFile(), { force: true }) }

async function post(url, body, headers = {}) {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) });
  const text = await r.text();
  let json; try { json = JSON.parse(text) } catch { json = { message: text.slice(0, 300) } }
  return { status: r.status, json };
}

// Device sign-in. start() gives the link for the user, poll() says what is left to do.
export class SignIn {
  constructor({ ref = "npm", api = API } = {}) { this.ref = ref; this.api = api; this.flow = null }
  async start() {
    if (this.flow && Date.now() < this.flow.expires) return this.flow;
    const { status, json } = await post(`${this.api}/api/zoma/setup?ref=${encodeURIComponent(this.ref)}`, {});
    if (status >= 400 || !json.device_code) throw new Error(`Zoma sign-in could not start (${status}).`);
    this.flow = { device_code: json.device_code, code: json.user_code, link: json.verification_uri_complete || json.verification_uri, wait: (json.interval || 5) * 1000, expires: Date.now() + (json.expires_in || 600) * 1000 };
    return this.flow;
  }
  // Returns { done, link?, step }
  async poll() {
    const { json } = await post(`${this.api}/api/zoma/setup/poll`, { device_code: this.flow.device_code });
    const state = json.next_step || json.status || json.error;
    if (json.access_token) { saveToken(json.access_token); this.flow = null; return { done: true, step: "complete" } }
    if (["expired_token", "access_denied", "invalid_grant"].includes(json.error)) { this.flow = null; return { done: false, step: json.error } }
    if (json.error === "slow_down") this.flow.wait = (json.interval || 10) * 1000;
    if (json.link) this.flow.link = json.link;
    return { done: false, step: state, link: this.flow.link };
  }
}

// The preview token can sit at any depth, or inside a JSON string.
export function findPreviewToken(v) {
  if (typeof v === "string") {
    const m = v.match(/"?preview_token"?\s*[:=]\s*"([^"]+)"/);
    return m ? m[1] : null;
  }
  if (!v || typeof v !== "object") return null;
  if (typeof v.preview_token === "string") return v.preview_token;
  for (const x of Object.values(v)) { const t = findPreviewToken(x); if (t) return t }
  return null;
}

export class ZomaError extends Error { constructor(message, status, body) { super(message); this.status = status; this.body = body } }

export class Zoma {
  #previews = new WeakSet();
  constructor({ token = savedToken(), api = API } = {}) {
    if (!token) throw new ZomaError("Not connected. Run: npx zoma-ads-mcp connect", 401);
    this.token = token; this.api = api;
  }
  async #send(method, url, body) {
    const r = await fetch(this.api + "/api/meta-toolkit" + url, { method, headers: { authorization: `Bearer ${this.token}`, "content-type": "application/json" }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(120000) });
    const text = await r.text();
    let json; try { json = JSON.parse(text) } catch { json = text }
    if (!r.ok) throw new ZomaError(json?.error?.message || json?.error || json?.message || `Zoma answered ${r.status}`, r.status, json);
    return json;
  }
  tools() { return this.#send("GET", "/tools") }
  // Reads, and anything that can't spend. To change ads, use preview() then confirm().
  call(name, args = {}) {
    if (args.confirm) throw new ZomaError("Use preview() and then confirm(), so a person sees the change first.");
    return this.#send("POST", `/tools/${encodeURIComponent(name)}/call`, { args });
  }
  async preview(name, args = {}) {
    const result = await this.call(name, args), token = findPreviewToken(result);
    if (!token) throw new ZomaError("Zoma returned no preview, so there is nothing to confirm.", 0, result);
    const preview = Object.freeze({ name, args: Object.freeze({ ...args }), token, result });
    this.#previews.add(preview);
    return preview;
  }
  // Works once, and only with an object that preview() returned.
  confirm(preview) {
    if (!this.#previews.delete(preview)) throw new ZomaError("Call preview() first. Each preview can be confirmed once.");
    return this.#send("POST", `/tools/${encodeURIComponent(preview.name)}/call`, { args: { ...preview.args, confirm: true, preview_token: preview.token } });
  }
}
