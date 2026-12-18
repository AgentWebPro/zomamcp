import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { execFile, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { mock } from "./mock.mjs";
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "zoma-"));
process.env.ZOMA_TOKEN_FILE = path.join(tmp(), "token.json"); delete process.env.ZOMA_TOKEN; delete process.env.ZOMA_API;
const { createBridge } = await import("../lib/bridge.mjs");
const { Zoma, SignIn, savedToken, saveToken, forgetToken, tokenFor, isConfirmed, findPreviewToken } = await import("../lib/client.mjs");
const { plan, apply } = await import("../lib/init.mjs");
const BIN = fileURLToPath(new URL("../bin/zoma.mjs", import.meta.url));
const rpc = (id, method, params) => ({ jsonrpc: "2.0", id, method, params });
const status = id => rpc(id, "tools/call", { name: "zoma_status", arguments: {} });
const cli = (args, env = {}, input) => new Promise(done => {
  const p = execFile(process.execPath, [BIN, ...args], { env: { ...process.env, ...env } }, (err, stdout, stderr) => done({ code: err ? err.code : 0, stdout, stderr }));
  if (input !== undefined) p.stdin.end(input);
});

test("signs the user up inside the conversation", async () => {
  const z = await mock(), h = createBridge({ api: z.api, ref: "t" }); forgetToken();
  const init = await h(rpc(1, "initialize", { protocolVersion: "2025-06-18" }));
  assert.match(init.result.instructions, /Start with zoma_status/);
  assert.equal((await h(rpc(2, "tools/list"))).result.tools.length, 2, "tools show before sign-in");
  const call = () => h(status(3));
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
test("a setup question is asked in the chat and answered on the next call, without the used-up link", async () => {
  const z = await mock(), h = createBridge({ api: z.api }); forgetToken();
  await h(status(1)); z.s.approved = "ask";
  const t = (await h(status(2))).result.content[0].text;
  assert.match(t, /How familiar are you with ads\?/); assert.match(t, /runs_ads \(I run ads\); new_to_ads \(I'm new\)/); assert.match(t, /zoma_status with ads_experience/);
  assert.doesNotMatch(t, /https:\/\/z\/a|isn't connected yet|poll again/, "the first link no longer works once it is approved");
  const wrong = (await h(rpc(3, "tools/call", { name: "zoma_status", arguments: { ads_experience: "maybe" } }))).result.content[0].text;
  assert.match(wrong, /isn't one of the options/); assert.match(wrong, /How familiar/);
  const done = await h(rpc(4, "tools/call", { name: "zoma_status", arguments: { ads_experience: "runs_ads" } }));
  assert.match(done.result.content[0].text, /"ok":true/); assert.equal(z.s.answer, "runs_ads");
  z.close();
});
test("an answer is sent only for the ads_experience question, and only from zoma_status", async () => {
  const z = await mock(), h = createBridge({ api: z.api }); forgetToken();
  const early = (await h(rpc(1, "tools/call", { name: "zoma_status", arguments: { ads_experience: "runs_ads" } }))).result.content[0].text;
  assert.match(early, /isn't connected yet/); z.s.approved = "ask";
  const again = (await h(rpc(2, "tools/call", { name: "zoma_status", arguments: { ads_experience: "runs_ads" } }))).result.content[0].text;
  assert.match(again, /How familiar/, "an answer given before the question was asked is not sent"); assert.equal(z.s.answer, undefined);
  await h(rpc(3, "tools/call", { name: "google_ads_write", arguments: { ads_experience: "runs_ads" } }));
  assert.equal(z.s.answer, undefined, "another tool's argument is not an answer");
  z.close();
});
test("an answer sent too soon is retried, and the user is told if it still was not sent", async () => {
  const z = await mock(), h = createBridge({ api: z.api }); forgetToken();
  const answer = id => h(rpc(id, "tools/call", { name: "zoma_status", arguments: { ads_experience: "runs_ads" } }));
  await h(status(1)); z.s.approved = "ask"; await h(status(2));
  z.s.mode = "slower";
  const t = (await answer(3)).result.content[0].text;
  assert.match(t, /was not sent/); assert.match(t, /How familiar/);
  z.s.mode = "slow";
  assert.match((await answer(4)).result.content[0].text, /"ok":true/); assert.equal(z.s.answer, "runs_ads");
  z.close();
});
test("an error from the poll is not shown as a setup step", async () => {
  const z = await mock(), h = createBridge({ api: z.api }); forgetToken();
  await h(status(1)); z.s.mode = "pollbusy";
  const t = (await h(status(2))).result.content[0].text;
  assert.match(t, /isn't connected yet[\s\S]*https:\/\/z\/a/); assert.doesNotMatch(t, /Too many|one more step/);
  z.s.mode = ""; z.s.approved = "ask"; await h(status(3)); z.s.mode = "pollbusy";
  assert.match((await h(status(4))).result.content[0].text, /How familiar/, "the stored question is kept");
  z.close();
});
test("connect prints a step once even though its link changes on every poll", async () => {
  const z = await mock(), dir = tmp(); z.s.approved = "relink";
  const c = await cli(["connect"], { ZOMA_API: z.api, ZOMA_TOKEN_FILE: path.join(dir, "t.json") });
  assert.match(c.stdout, /Connected\./); assert.equal(c.stdout.match(/z\/meta/g).length, 1, c.stdout);
  z.close();
});
test("a step with no link says where to finish instead of repeating the first link", async () => {
  const z = await mock(), h = createBridge({ api: z.api }); forgetToken();
  await h(status(1)); z.s.approved = "other";
  const t = (await h(status(2))).result.content[0].text;
  assert.match(t, /fix_meta_page/); assert.match(t, /Create a Facebook Page first\./); assert.match(t, /browser page that opened/); assert.doesNotMatch(t, /https:\/\/z\/a/);
  z.close();
});
test("a 401 from another server leaves the saved sign-in alone", async () => {
  const a = await mock(), b = await mock(); saveToken("good", a.api);
  b.s.approved = false;
  const h = createBridge({ api: b.api });
  await h(rpc(1, "resources/list")); await h(status(2));
  assert.equal(savedToken(a.api), "good");
  a.close(); b.close();
});
test("a blank ZOMA_TOKEN is ignored", async () => {
  const z = await mock(); saveToken("good", z.api); process.env.ZOMA_TOKEN = " \n";
  try {
    assert.deepEqual(tokenFor(z.api), { token: "good", source: "file" });
    assert.match((await createBridge({ api: z.api })(status(1))).result.content[0].text, /"ok":true/);
  } finally { delete process.env.ZOMA_TOKEN }
  z.close();
});
test("a revoked sign-in asks again, then the call after approval gets an answer", async () => {
  const z = await mock(); saveToken("old", z.api);
  const h = createBridge({ api: z.api });
  const r = await h(status(1));
  assert.match(r.result.content[0].text, /isn't connected yet/); assert.equal(savedToken(z.api), null);
  z.s.approved = true;
  const again = await h(status(2));
  assert.equal(again.id, 2); assert.match(again.result.content[0].text, /"ok":true/);
  z.close();
});
test("every request gets exactly one JSON-RPC reply, whatever the server sends", async () => {
  const z = await mock(); saveToken("good", z.api);
  const h = createBridge({ api: z.api });
  for (const [mode, want] of [["busy", /429: Too many requests/], ["empty", /202 without a usable reply/], ["wrong-id", /200 without a usable reply/]]) {
    z.s.mode = mode;
    const r = await h(status(7));
    assert.equal(r.jsonrpc, "2.0"); assert.equal(r.id, 7); assert.match(r.error.message, want);
  }
  z.close();
});
test("a rejected ZOMA_TOKEN is reported once and the saved sign-in is kept", async () => {
  const z = await mock(); saveToken("good", z.api); process.env.ZOMA_TOKEN = "stale";
  try {
    const h = createBridge({ api: z.api });
    for (let i = 0; i < 2; i++) assert.match((await h(status(i))).result.content[0].text, /ZOMA_TOKEN was rejected/);
    assert.equal(z.s.setups, 0, "no sign-in link for a token the user set themselves");
  } finally { delete process.env.ZOMA_TOKEN }
  assert.equal(savedToken(z.api), "good");
  z.close();
});
test("the token only goes to the server that issued it, and never into an error", async () => {
  const a = await mock(), b = await mock(); saveToken("good", a.api);
  assert.equal(savedToken(a.api), "good"); assert.equal(savedToken(b.api), null);
  const r = await createBridge({ api: b.api })(status(1));
  assert.match(r.result.content[0].text, /isn't connected yet/);
  assert.ok(b.s.seen.every(x => !x.authorization), "the other host never saw the token");
  assert.throws(() => tokenFor("http://other.example"), /https/);
  process.env.ZOMA_TOKEN = "zoma_SECRET";
  try { assert.throws(() => tokenFor("https://other.example"), e => /only sent to the standard/.test(e.message) && !e.message.includes("SECRET")) } finally { delete process.env.ZOMA_TOKEN }
  process.env.ZOMA_TOKEN = "zoma_SECRET\nx";
  try {
    const bad = await createBridge({ api: a.api })(status(2));
    assert.match(bad.result.content[0].text, /line break/); assert.doesNotMatch(JSON.stringify(bad), /SECRET/);
    assert.throws(() => new Zoma({ token: "zoma_SECRET\nx", api: a.api }), e => !e.message.includes("SECRET"));
  } finally { delete process.env.ZOMA_TOKEN }
  process.env.ZOMA_TOKEN = "good\n";
  try { assert.equal(tokenFor(a.api).token, "good", "a trailing newline is trimmed") } finally { delete process.env.ZOMA_TOKEN }
  a.close(); b.close();
});
test("the bridge answers with a protocol version it supports and ignores lines that aren't objects", async () => {
  const h = createBridge({ api: "http://localhost:1" });
  assert.equal((await h(rpc(1, "initialize", { protocolVersion: "2099-01-01" }))).result.protocolVersion, "2025-06-18");
  assert.equal((await h(rpc(1, "initialize", { protocolVersion: "2025-03-26" }))).result.protocolVersion, "2025-03-26");
  for (const junk of [null, [], 5, "x"]) assert.equal(await h(junk), null);
});
test("the server keeps running through bad lines and non-ASCII text", async () => {
  const z = await mock(), dir = tmp();
  fs.writeFileSync(path.join(dir, "t.json"), JSON.stringify({ access_token: "good", api: z.api }));
  const p = spawn(process.execPath, [BIN], { env: { ...process.env, ZOMA_API: z.api, ZOMA_TOKEN_FILE: path.join(dir, "t.json") } });
  let out = ""; p.stdout.on("data", d => out += d);
  p.stdin.end(["null", "[]", "not json", JSON.stringify(rpc(1, "tools/call", { name: "zoma_status", arguments: { text: "café ❤️" } }))].join("\n") + "\n");
  await new Promise(r => p.on("close", r));
  const lines = out.trim().split("\n").map(l => JSON.parse(l));
  assert.equal(lines.length, 1); assert.equal(lines[0].id, 1);
  assert.equal(z.s.calls.at(-1).a.text, "café ❤️");
  z.close();
});
test("no change without a preview, each preview works once, and confirm sends what was previewed", async () => {
  const z = await mock(), c = new Zoma({ token: "good", api: z.api });
  assert.throws(() => c.call("google_ads_write", { confirm: true }), /preview/);
  const args = { amount: 50, name: "Brand", targeting: { geo: ["US"] } };
  const p = await c.preview("google_ads_write", args);
  assert.equal(z.s.calls.length, 1); assert.equal(findPreviewToken(p.result), "pv_1");
  args.targeting.geo.push("CA"); args.amount = 9999;
  const done = await c.confirm(p);
  assert.ok(isConfirmed(done)); assert.equal(done.result.verification, "CONFIRMED");
  assert.deepEqual(z.s.calls[1].a, { amount: 50, name: "Brand", targeting: { geo: ["US"] }, confirm: true, preview_token: "pv_1" });
  assert.throws(() => c.confirm(p), /once/); assert.throws(() => c.confirm({ ...p }), /preview\(\) first/);
  assert.throws(() => c.confirm({ name: "google_ads_write", args: {}, token: "anything" }), /preview\(\) first/);
  z.close();
});
test("isConfirmed reads only the overall verdict", () => {
  assert.equal(isConfirmed({ result: { success: true, verification: "CONFIRMED" } }), true);
  assert.equal(isConfirmed({ success: true, verification: "CONFIRMED" }), true);
  assert.equal(isConfirmed({ content: [{ type: "text", text: '{"verification":"CONFIRMED"}' }] }), true);
  assert.equal(isConfirmed({ content: [{ type: "text", text: '{"verification":"CONFIRMED"}' }, { type: "text", text: "Next step: nothing." }] }), true, "the hosted server adds a next-step item");
  for (const no of [
    { result: { success: false, verification: "MISMATCH", steps: [{ verification: "CONFIRMED" }] } },
    { result: { status: "PARTIAL", results: [{ verification: "CONFIRMED" }, { success: false }] } },
    { result: { verification: "UNCONFIRMED", message: "not done until verification: CONFIRMED" } },
    { content: [{ type: "text", text: '{"verification":"MISMATCH","steps":[{"verification":"CONFIRMED"}]}' }] },
    { content: [{ type: "text", text: "not done until verification: CONFIRMED" }] },
    { content: [{ type: "text", text: '{"verification":"MISMATCH"}' }, { type: "text", text: '{"verification":"CONFIRMED"}' }] },
    { result: { verification: "MISMATCH" } }, "verification: CONFIRMED", [{ verification: "CONFIRMED" }], null, undefined
  ]) assert.equal(isConfirmed(no), false, JSON.stringify(no));
});
test("preview() on a call with no preview says the call ran", async () => {
  const z = await mock(), c = new Zoma({ token: "good", api: z.api });
  await assert.rejects(c.preview("upload_creative", {}), e => /ran and returned no preview/.test(e.message) && e.body.result.id === "c1");
  z.close();
});
test("init adds, updates and removes cleanly", () => {
  const d = tmp(); fs.writeFileSync(path.join(d, "AGENTS.md"), "# Mine\nKeep me.\n\n```\na\n\n\n\nb\n```\n"); fs.writeFileSync(path.join(d, "CLAUDE.md"), "Claude rules\n");
  fs.writeFileSync(path.join(d, ".mcp.json"), '{"mcpServers":{"other":{"url":"x"}}}'); fs.mkdirSync(path.join(d, ".cursor"));
  apply(d, plan(d)); const a = fs.readFileSync(path.join(d, "AGENTS.md"), "utf8");
  assert.match(a, /^# Mine\nKeep me\./); assert.equal(a.split("zoma:start").length, 2);
  const j = JSON.parse(fs.readFileSync(path.join(d, ".mcp.json"))); assert.ok(j.mcpServers.other && j.mcpServers.zoma);
  assert.ok(fs.existsSync(path.join(d, ".cursor/mcp.json"))); assert.deepEqual(plan(d), [], "second run changes nothing");
  apply(d, plan(d, true));
  assert.equal(fs.readFileSync(path.join(d, "AGENTS.md"), "utf8"), "# Mine\nKeep me.\n\n```\na\n\n\n\nb\n```\n", "text outside the block is untouched");
  assert.equal(fs.readFileSync(path.join(d, "CLAUDE.md"), "utf8"), "Claude rules\n");
  assert.equal(JSON.parse(fs.readFileSync(path.join(d, ".mcp.json"))).mcpServers.zoma, undefined);
  assert.ok(!fs.existsSync(path.join(d, ".cursor/mcp.json")), "a config init created is deleted");
});
test("init then remove leaves an empty project empty", () => {
  const d = tmp(); apply(d, plan(d)); assert.deepEqual(fs.readdirSync(d).sort(), [".mcp.json", "AGENTS.md"]);
  apply(d, plan(d, true)); assert.deepEqual(fs.readdirSync(d), []);
});
test("init and remove leave someone else's zoma entry alone unless forced", () => {
  const d = tmp(), mine = '{"mcpServers":{"zoma":{"type":"http","url":"https://api.agentweb.pro/api/meta-toolkit/mcp","headers":{"x":"y"}}}}';
  fs.writeFileSync(path.join(d, ".mcp.json"), mine);
  for (const remove of [false, true]) {
    const p = plan(d, remove); apply(d, p);
    assert.match(p.find(x => x.file === ".mcp.json").skip, /left alone/); assert.equal(fs.readFileSync(path.join(d, ".mcp.json"), "utf8"), mine);
  }
  apply(d, plan(d, false, { force: true }));
  assert.equal(JSON.parse(fs.readFileSync(path.join(d, ".mcp.json"))).mcpServers.zoma.command, "npx");
});
test("init never overwrites a config it can't read", () => {
  for (const text of ["{ // comment\n}", "null", "[]", '{"mcpServers":[]}']) {
    const d = tmp(); fs.writeFileSync(path.join(d, ".mcp.json"), text);
    const p = plan(d); apply(d, p); assert.ok(p.find(x => x.skip), text); assert.equal(fs.readFileSync(path.join(d, ".mcp.json"), "utf8"), text);
  }
});
test("the CLI replaces a revoked sign-in, disconnects, and passes a tool argument called name", async () => {
  const z = await mock(), dir = tmp(), env = { ZOMA_API: z.api, ZOMA_TOKEN_FILE: path.join(dir, "t.json") };
  fs.writeFileSync(env.ZOMA_TOKEN_FILE, JSON.stringify({ access_token: "old", api: z.api })); z.s.approved = true;
  const c = await cli(["connect"], env);
  assert.equal(c.code, 0, c.stderr); assert.match(c.stdout, /no longer works[\s\S]*Connected\./);
  assert.match((await cli(["connect"], env)).stdout, /Already connected/);
  const call = await cli(["call", "google_ads_write", '{"name":"x","amount":5}'], env);
  assert.equal(JSON.parse(call.stdout).result.status, "PREVIEW"); assert.equal(z.s.calls.at(-1).a.name, "x");
  const bad = await cli(["call", "zoma_status", "{not json"], env);
  assert.equal(bad.code, 1); assert.equal(bad.stderr.trim().split("\n").length, 1);
  const withEnv = await cli(["disconnect"], { ...env, ZOMA_TOKEN: "another-apps-token" });
  assert.match(withEnv.stdout, /ended on Zoma and deleted[\s\S]*ZOMA_TOKEN is still set. It was not revoked/);
  assert.deepEqual(z.s.revoked, ["Bearer good"], "only the saved sign-in is revoked, never ZOMA_TOKEN"); assert.ok(!fs.existsSync(env.ZOMA_TOKEN_FILE));
  assert.match((await cli(["disconnect"], env)).stdout, /no saved sign-in/);
  z.close();
});
test("disconnect keeps the sign-in when Zoma could not end it", async () => {
  const z = await mock(), dir = tmp(), env = { ZOMA_API: z.api, ZOMA_TOKEN_FILE: path.join(dir, "t.json") };
  fs.writeFileSync(env.ZOMA_TOKEN_FILE, JSON.stringify({ access_token: "good", api: z.api })); z.s.mode = "busy";
  const d = await cli(["disconnect"], env);
  assert.equal(d.code, 1); assert.match(d.stderr, /still active and was kept/); assert.ok(fs.existsSync(env.ZOMA_TOKEN_FILE));
  z.close();
});
