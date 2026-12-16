import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { mock } from "./mock.mjs";
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "zoma-"));
process.env.ZOMA_TOKEN_FILE = path.join(tmp(), "token.json"); delete process.env.ZOMA_TOKEN;
const { createBridge } = await import("../lib/bridge.mjs");
const { Zoma, savedToken, forgetToken } = await import("../lib/client.mjs");
const { plan, apply } = await import("../lib/init.mjs");
const rpc = (id, method, params) => ({ jsonrpc: "2.0", id, method, params });

test("signs the user up inside the conversation", async () => {
  const z = await mock(), h = createBridge({ api: z.api, ref: "t" }); forgetToken();
  const init = await h(rpc(1, "initialize", { protocolVersion: "2025-06-18" }));
  assert.match(init.result.instructions, /Start with zoma_status/);
  assert.equal((await h(rpc(2, "tools/list"))).result.tools.length, 2, "tools show before sign-in");
  const call = () => h(rpc(3, "tools/call", { name: "zoma_status", arguments: {} }));
  const first = (await call()).result;
  assert.ok(first.isError); assert.match(first.content[0].text, /https:\/\/z\/a\?c=ABCD-1234/); assert.match(first.content[0].text, /free/);
  assert.match((await call()).result.content[0].text, /isn't connected yet/, "still waiting");
  z.s.approved = "meta"; assert.match((await call()).result.content[0].text, /Meta ad account here:\nhttps:\/\/z\/meta/);
  z.s.approved = true; const done = (await call()).result;
  assert.equal(done.isError, undefined); assert.match(done.content[0].text, /"ok":true/);
  assert.equal(z.s.setups, 1, "one link, not one per call"); assert.equal(z.s.ref, "t");
  assert.equal(fs.statSync(process.env.ZOMA_TOKEN_FILE).mode & 0o777, 0o600);
  z.close();
});
test("a revoked sign-in asks again", async () => {
  const z = await mock(); fs.writeFileSync(process.env.ZOMA_TOKEN_FILE, '{"access_token":"old"}');
  const r = await createBridge({ api: z.api })(rpc(1, "tools/call", { name: "zoma_status", arguments: {} }));
  assert.match(r.result.content[0].text, /isn't connected yet/); assert.equal(savedToken(), null); z.close();
});
test("no change without a preview, and each preview works once", async () => {
  const z = await mock(), c = new Zoma({ token: "good", api: z.api });
  assert.throws(() => c.call("google_ads_write", { confirm: true }), /preview/);
  const p = await c.preview("google_ads_write", { amount: 50 });
  assert.equal(z.s.calls.length, 1);
  assert.deepEqual(await c.confirm(p), { verification: "CONFIRMED" });
  assert.deepEqual(z.s.calls[1].a, { amount: 50, confirm: true, preview_token: "pv_1" });
  assert.throws(() => c.confirm(p), /once/); assert.throws(() => c.confirm({ ...p }), /preview\(\) first/); z.close();
});
test("init adds, updates and removes cleanly", () => {
  const d = tmp(); fs.writeFileSync(path.join(d, "AGENTS.md"), "# Mine\nKeep me.\n"); fs.writeFileSync(path.join(d, "CLAUDE.md"), "Claude rules\n");
  fs.writeFileSync(path.join(d, ".mcp.json"), '{"mcpServers":{"other":{"url":"x"}}}'); fs.mkdirSync(path.join(d, ".cursor"));
  apply(d, plan(d)); const a = fs.readFileSync(path.join(d, "AGENTS.md"), "utf8");
  assert.match(a, /^# Mine\nKeep me\./); assert.equal(a.split("zoma:start").length, 2);
  const j = JSON.parse(fs.readFileSync(path.join(d, ".mcp.json"))); assert.ok(j.mcpServers.other && j.mcpServers.zoma);
  assert.ok(fs.existsSync(path.join(d, ".cursor/mcp.json"))); assert.deepEqual(plan(d), [], "second run changes nothing");
  apply(d, plan(d, true)); assert.equal(fs.readFileSync(path.join(d, "AGENTS.md"), "utf8"), "# Mine\nKeep me.\n");
  assert.equal(JSON.parse(fs.readFileSync(path.join(d, ".mcp.json"))).mcpServers.zoma, undefined);
});
test("init never overwrites a config it can't read", () => {
  const d = tmp(); fs.writeFileSync(path.join(d, ".mcp.json"), "{ // comment\n}");
  const p = plan(d); apply(d, p); assert.ok(p.find(x => x.skip)); assert.equal(fs.readFileSync(path.join(d, ".mcp.json"), "utf8"), "{ // comment\n}");
});
