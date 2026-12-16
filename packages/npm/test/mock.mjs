// A stand-in for Zoma that follows its public docs: device sign-in, MCP and HTTPS tools.
import http from "node:http";
export async function mock() {
  const s = { approved: false, polls: 0, calls: [], setups: 0 };
  const TOOLS = [{ name: "zoma_status", description: "status", inputSchema: { type: "object" } }, { name: "google_ads_write", description: "write", inputSchema: { type: "object" } }];
  const run = (name, a) => {
    s.calls.push({ name, a });
    if (name === "google_ads_write") return a.confirm ? (a.preview_token === "pv_1" ? { verification: "CONFIRMED" } : { error: "PREVIEW_MISMATCH" }) : { status: "PREVIEW", preview: "Budget $40 → $50", preview_token: "pv_1" };
    return { ok: true };
  };
  const server = http.createServer(async (q, r) => {
    let b = ""; for await (const c of q) b += c;
    const body = b ? JSON.parse(b) : {}, auth = q.headers.authorization === "Bearer good", u = new URL(q.url, "http://x");
    const send = (code, o, h = {}) => { r.writeHead(code, { "content-type": "application/json", ...h }); r.end(o === undefined ? "" : JSON.stringify(o)) };
    if (u.pathname === "/api/zoma/setup") { s.setups++; s.ref = u.searchParams.get("ref"); return send(200, { device_code: "dc", user_code: "ABCD-1234", verification_uri: "https://z/a", verification_uri_complete: "https://z/a?c=ABCD-1234", interval: 0.01, expires_in: 600 }) }
    if (u.pathname === "/api/zoma/setup/poll") { s.polls++; return s.approved === "meta" ? send(200, { next_step: "connect_meta", link: "https://z/meta" }) : s.approved ? send(200, { next_step: "complete", access_token: "good", mcp_url: "x" }) : send(400, { error: "authorization_pending", next_step: "sign_in" }) }
    if (u.pathname === "/api/meta-toolkit/tools") return auth ? send(200, { tools: TOOLS }) : send(401, { error: "Missing access token." });
    const m = u.pathname.match(/\/tools\/(.+)\/call$/);
    if (m) return auth ? send(200, run(m[1], body.args)) : send(401, { error: "Missing access token." });
    if (u.pathname.endsWith("/mcp")) {
      if (body.method === "tools/list") return send(200, { jsonrpc: "2.0", id: body.id, result: { tools: TOOLS } });
      if (!auth) return send(401, { jsonrpc: "2.0", id: body.id, error: { code: -32001, message: "Missing access token." } });
      if (body.method === "initialize") return send(200, { jsonrpc: "2.0", id: body.id, result: { protocolVersion: "2025-06-18", capabilities: {}, serverInfo: { name: "z", version: "1" } } }, { "mcp-session-id": "s1" });
      if (body.id === undefined) return send(202);
      if (q.headers["mcp-session-id"] !== "s1") return send(400, { jsonrpc: "2.0", id: body.id, error: { code: -32000, message: "no session" } });
      const out = { jsonrpc: "2.0", id: body.id, result: { content: [{ type: "text", text: JSON.stringify(run(body.params.name, body.params.arguments)) }] } };
      r.writeHead(200, { "content-type": "text/event-stream" }); return r.end(`event: message\ndata: ${JSON.stringify(out)}\n\n`);
    }
    send(404, {});
  });
  await new Promise(r => server.listen(0, r));
  return { s, api: `http://localhost:${server.address().port}`, close: () => server.close() };
}
