// Zoma client: sign-in, tool calls, and changes that always go preview first.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export class ZomaError extends Error { constructor(message, status = 0, body) { super(message); this.status = status; this.body = body } }

export const DEFAULT_API = "https://api.agentweb.pro";
const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"]);

// Returns the origin of an API address. Only https is allowed, except on this machine.
export function apiOrigin(api) {
  let u;
  try { u = new URL(api) } catch { throw new ZomaError("ZOMA_API is not a valid address.") }
  if (u.protocol !== "https:" && !(u.protocol === "http:" && LOCAL.has(u.hostname))) throw new ZomaError("ZOMA_API must start with https://.");
  return u.origin;
}
export const API = (process.env.ZOMA_API || DEFAULT_API).replace(/\/+$/, "");
const tokenFile = () => process.env.ZOMA_TOKEN_FILE || path.join(os.homedir(), ".zoma", "token.json");

// Trims a token and refuses one that can't be sent as a header. The message never includes the value.
export function cleanToken(value, label = "The Zoma token") {
  const t = String(value ?? "").trim();
  if (/[\s\x00-\x1f\x7f]/.test(t)) throw new ZomaError(`${label} contains a space or a line break. Set it again as a single line.`);
  return t || null;
}

// Where the token comes from: { token, source: "env" | "file" | null }.
// A token is only returned for the server that issued it: the saved file records its server,
// and ZOMA_TOKEN is used only with the standard server or one on this machine.
export function tokenFor(api = API) {
  const origin = apiOrigin(api);
  if (process.env.ZOMA_TOKEN) {
    if (origin !== DEFAULT_API && !LOCAL.has(new URL(origin).hostname)) throw new ZomaError("ZOMA_TOKEN is only sent to the standard Zoma server. Unset ZOMA_API, or unset ZOMA_TOKEN and sign in.");
    return { token: cleanToken(process.env.ZOMA_TOKEN, "ZOMA_TOKEN"), source: "env" };
  }
  let saved;
  try { saved = JSON.parse(fs.readFileSync(tokenFile(), "utf8")) } catch { return { token: null, source: null } }
  if (!saved || typeof saved.access_token !== "string" || (saved.api || DEFAULT_API) !== origin) return { token: null, source: null };
  return { token: cleanToken(saved.access_token, "The saved Zoma token"), source: "file" };
}
export function savedToken(api = API) { return tokenFor(api).token }
export function saveToken(access_token, api = API) {
  const f = tokenFile();
  fs.mkdirSync(path.dirname(f), { recursive: true, mode: 0o700 });
  fs.writeFileSync(f, JSON.stringify({ access_token, api: apiOrigin(api) }), { mode: 0o600 });
  fs.chmodSync(f, 0o600);
}
export function forgetToken() { fs.rmSync(tokenFile(), { force: true }) }

// Removes a token from text that is about to be shown to a person or an agent.
export function scrub(text, ...tokens) {
  let out = String(text ?? "");
  for (const t of [...tokens, process.env.ZOMA_TOKEN]) {
    if (!t || !String(t).trim()) continue;
    out = out.split(String(t)).join("[token]").split(String(t).trim()).join("[token]");
  }
  return out;
}

async function post(url, body, headers = {}) {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) });
  const text = await r.text();
  let json; try { json = JSON.parse(text) } catch { json = null }
  if (!json || typeof json !== "object" || Array.isArray(json)) json = { message: text.slice(0, 300) };
  return { status: r.status, json };
}

// Device sign-in. start() gives the link for the user, poll() says what is left to do.
export class SignIn {
  constructor({ ref = "npm", api = API } = {}) { apiOrigin(api); this.ref = ref; this.api = api; this.flow = null }
  async start() {
    if (this.flow && Date.now() < this.flow.expires) return this.flow;
    const { status, json } = await post(`${this.api}/api/zoma/setup?ref=${encodeURIComponent(this.ref)}`, {});
    if (status >= 400 || !json.device_code) throw new Error(`Zoma sign-in could not start (${status}).`);
    this.flow = { device_code: json.device_code, code: json.user_code, link: json.verification_uri_complete || json.verification_uri, wait: (json.interval || 5) * 1000, expires: Date.now() + (json.expires_in || 600) * 1000 };
    return this.flow;
  }
  // Returns { done, step, link?, message?, question?, options? }
  async poll() {
    const { json } = await post(`${this.api}/api/zoma/setup/poll`, { device_code: this.flow.device_code });
    const state = json.next_step || json.status || json.error;
    if (json.access_token) { saveToken(json.access_token, this.api); this.flow = null; return { done: true, step: "complete" } }
    if (["expired_token", "access_denied", "invalid_grant"].includes(json.error)) { this.flow = null; return { done: false, step: json.error } }
    if (json.next_step === "not_interested") { this.flow = null; return { done: false, step: state, message: json.message } }
    if (json.error === "slow_down") this.flow.wait = (json.interval || 10) * 1000;
    if (json.link) this.flow.link = json.link;
    const options = Array.isArray(json.options) ? json.options.map(o => (o && typeof o === "object" ? o.label || o.value : o)).filter(Boolean) : undefined;
    return { done: false, step: state, link: this.flow.link, message: json.message || json.note, question: json.question, options };
  }
}

// What to tell the user for a setup step. A step this version doesn't know still shows the server's own text.
export function describeStep(p) {
  if (p.step === "connect_meta") return "The user is signed in. Next they connect their Meta ad account here";
  if (p.step === "add_payment") return "Last step: the user adds a payment method here (nothing is charged now)";
  const extra = [p.question, p.options?.length ? `Options: ${p.options.join("; ")}` : "", p.message].filter(Boolean).join("\n");
  return extra ? `Zoma setup needs one more step from the user.\n${extra}\nThey can do it here` : null;
}

// The preview token can sit at any depth, or inside a JSON string.
export function findPreviewToken(v) {
  if (typeof v === "string") {
    const m = v.match(/\\?"?preview_token\\?"?\s*[:=]\s*\\?"([^"\\]+)\\?"/);
    return m ? m[1] : null;
  }
  if (!v || typeof v !== "object") return null;
  if (typeof v.preview_token === "string") return v.preview_token;
  for (const x of Object.values(v)) { const t = findPreviewToken(x); if (t) return t }
  return null;
}
// True only when the response says verification: CONFIRMED. Anything else means the change is not proven.
export function isConfirmed(v) {
  if (typeof v === "string") return /\\?"?verification\\?"?\s*[:=]\s*\\?"?CONFIRMED\b/.test(v);
  if (!v || typeof v !== "object") return false;
  return v.verification === "CONFIRMED" || Object.values(v).some(isConfirmed);
}

export class Zoma {
  #previews = new WeakMap();
  #token;
  constructor({ token, api = API } = {}) {
    this.api = api.replace(/\/+$/, ""); apiOrigin(this.api);
    this.#token = token === undefined ? savedToken(this.api) : cleanToken(token);
    if (!this.#token) throw new ZomaError("Not connected. Run: npx zoma-ads-mcp connect", 401);
  }
  async #send(method, url, body) {
    let r;
    try {
      r = await fetch(this.api + url, { method, headers: { authorization: `Bearer ${this.#token}`, "content-type": "application/json" }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(120000) });
    } catch (e) { throw new ZomaError(`Zoma can't be reached: ${scrub(e.message, this.#token)}`) }
    const text = await r.text();
    let json; try { json = JSON.parse(text) } catch { json = text }
    if (!r.ok) throw new ZomaError(json?.error?.message || json?.error || json?.message || `Zoma answered ${r.status}`, r.status, json);
    return json;
  }
  tools() { return this.#send("GET", "/api/meta-toolkit/tools") }
  // Reads, and anything that can't spend. To change ads, use preview() then confirm().
  call(name, args = {}) {
    if (args.confirm) throw new ZomaError("Use preview() and then confirm(), so a person sees the change first.");
    return this.#send("POST", `/api/meta-toolkit/tools/${encodeURIComponent(name)}/call`, { args });
  }
  async preview(name, args = {}) {
    const kept = structuredClone(args);
    const result = await this.call(name, kept), token = findPreviewToken(result);
    if (!token) throw new ZomaError("The call ran and returned no preview, so there is nothing to confirm. It may already have taken effect: check error.body before you try again.", 0, result);
    const preview = Object.freeze({ name, args: structuredClone(kept), token, result });
    this.#previews.set(preview, { name, args: kept, token });
    return preview;
  }
  // Works once, and only with an object that preview() returned. Sends exactly what was previewed.
  confirm(preview) {
    const kept = preview && typeof preview === "object" ? this.#previews.get(preview) : undefined;
    if (!kept) throw new ZomaError("Call preview() first. Each preview can be confirmed once.");
    this.#previews.delete(preview);
    return this.#send("POST", `/api/meta-toolkit/tools/${encodeURIComponent(kept.name)}/call`, { args: { ...kept.args, confirm: true, preview_token: kept.token } });
  }
  // Ends this sign-in on the server.
  revoke() { return this.#send("POST", "/api/zoma/token/revoke") }
}