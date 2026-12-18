import io, json, os, subprocess, sys, tempfile, threading, unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

os.environ["ZOMA_TOKEN_FILE"] = str(Path(tempfile.mkdtemp()) / "token.json")
os.environ.pop("ZOMA_TOKEN", None); os.environ.pop("ZOMA_API", None)
SRC = str(Path(__file__).parents[1] / "src")
sys.path.insert(0, SRC)
from zoma_ads_mcp import Zoma, ZomaError, is_confirmed, saved_token
from zoma_ads_mcp import bridge as bridge_module
from zoma_ads_mcp.bridge import Bridge
from zoma_ads_mcp.client import Preview, forget_token, save_token, token_for

S = {}


class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass

    def out(self, code, o, **h):
        self.send_response(code)
        for k, v in {"content_type": "application/json", **h}.items(): self.send_header(k.replace("_", "-"), v)
        self.end_headers()
        self.wfile.write(o.encode() if isinstance(o, str) else json.dumps(o).encode())

    def do_GET(self):
        S["seen"].append(self.headers.get("authorization"))
        if self.path == "/elsewhere": return self.out(200, {"tools": ["leaked"]})
        if S["mode"] == "redirect": return self.out(302, "", location=f"http://127.0.0.1:{self.server.server_port}/elsewhere")
        ok = self.headers.get("authorization") == "Bearer good"
        self.out(200, {"tools": [1]}) if ok else self.out(401, {"error": "Missing access token."})

    def do_POST(self):
        b = json.loads(self.rfile.read(int(self.headers.get("content-length") or 0)) or "{}")
        ok = self.headers.get("authorization") == "Bearer good"
        S["seen"].append(self.headers.get("authorization"))
        if self.path.startswith("/api/zoma/token/revoke"):
            S["revoked"].append(self.headers.get("authorization"))
            return self.out(429, {"error": "Too many requests."}) if S["mode"] == "busy" else self.out(200, {"revoked": True})
        if self.path.startswith("/api/zoma/setup/poll"):
            S["polls"] += 1
            if S["mode"] == "pollbusy": return self.out(429, {"error": "Too many requests."})
            if S["mode"] == "slow" and "ads_experience" in b and not S.get("slowed"): S["slowed"] = 1; return self.out(400, {"error": "slow_down", "interval": 0.01})
            if S["mode"] == "slower" and "ads_experience" in b: return self.out(400, {"error": "slow_down", "interval": 0.01})
            if S["ok"] == "relink":
                return self.out(200, {"next_step": "connect_meta", "link": f"https://z/meta?n={S['polls']}"}) if S["polls"] < 5 else self.out(200, {"next_step": "complete", "access_token": "good"})
            if S["ok"] == "ask":
                # Like the hosted service: no link for this step, and the answer comes back on the next poll.
                if b.get("ads_experience") == "runs_ads": S["answer"] = "runs_ads"; S["ok"] = True
                elif "ads_experience" in b: return self.out(400, {"error": "invalid_request"})
                else: return self.out(200, {"next_step": "ads_experience", "question": "How familiar are you with ads?", "options": [{"value": "runs_ads", "label": "I run ads"}], "message": "Ask and poll again with ads_experience."})
            if S["ok"] == "other": return self.out(200, {"next_step": "fix_meta_page", "message": "Create a Facebook Page first."})
            return self.out(200, {"next_step": "complete", "access_token": "good"}) if S["ok"] else self.out(400, {"error": "authorization_pending"})
        if self.path.startswith("/api/zoma/setup"):
            S["setups"] += 1; S["ref"] = self.path.split("ref=")[-1]
            return self.out(200, {"device_code": "d", "user_code": "AB", "verification_uri_complete": "https://z/a", "interval": 0.01, "expires_in": 600})
        if self.path.endswith("/call"):
            a = b["args"]; S["calls"].append(a)
            if not ok: return self.out(401, {"error": "Missing access token."})
            if "upload" in self.path: return self.out(200, {"result": {"success": True, "id": "c1"}})
            # The hosted route answers { result, next_step? }.
            return self.out(200, {"result": {"success": True, "verification": "CONFIRMED"} if a.get("confirm") else {"content": [{"text": json.dumps({"preview_token": "pv"})}]}})
        if not ok and b["method"] != "tools/list": return self.out(401, {})
        if "id" not in b: return self.out(202, "")
        if S["mode"] == "busy": return self.out(429, {"error": "Too many requests."})
        if S["mode"] == "empty": return self.out(202, "")
        if b["method"] == "tools/call": S["calls"].append(b["params"].get("arguments"))
        r = {"jsonrpc": "2.0", "id": b["id"], "result": {"tools": [1]} if b["method"] == "tools/list" else {"ran": True}}
        self.out(200, f"event: message\ndata: {json.dumps(r)}\n\n", content_type="text/event-stream", mcp_session_id="s")


CALL = {"id": 1, "method": "tools/call", "params": {"name": "zoma_status"}}


class T(unittest.TestCase):
    def setUp(self):
        S.update(ok=False, setups=0, calls=[], mode="", revoked=[], seen=[], polls=0, slowed=0, answer=None); forget_token(); os.environ.pop("ZOMA_TOKEN", None)
        self.srv = HTTPServer(("127.0.0.1", 0), H); threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.api = f"http://127.0.0.1:{self.srv.server_port}"

    def tearDown(self): self.srv.shutdown(); self.srv.server_close(); os.environ.pop("ZOMA_TOKEN", None)

    def cli(self, *args, **env):
        e = {**os.environ, "PYTHONPATH": SRC, "ZOMA_API": self.api, **env}
        return subprocess.run([sys.executable, "-m", "zoma_ads_mcp", *args], env=e, capture_output=True, text=True, timeout=60)

    def test_signs_up_in_the_conversation(self):
        b = Bridge("my app", self.api)
        call = lambda: b.handle(CALL)["result"]
        self.assertEqual(b.handle({"id": 0, "method": "tools/list"})["result"]["tools"], [1])
        self.assertIn("https://z/a", call()["content"][0]["text"]); self.assertTrue(call()["isError"])
        S["ok"] = True
        self.assertEqual(call(), {"ran": True}); self.assertEqual(S["setups"], 1); self.assertEqual(saved_token(self.api), "good")
        self.assertEqual(S["ref"], "my%20app", "the ref is URL-encoded")

    def test_setup_question_is_answered_on_the_next_call(self):
        b = Bridge("t", self.api); b.handle(CALL); S["ok"] = "ask"
        text = b.handle(CALL)["result"]["content"][0]["text"]
        self.assertIn("How familiar are you with ads?", text); self.assertIn("runs_ads (I run ads)", text); self.assertIn("zoma_status with ads_experience", text)
        for gone in ("https://z/a", "isn't connected yet", "poll again"): self.assertNotIn(gone, text)
        ans = lambda v, **more: b.handle({**CALL, "params": {"name": "zoma_status", "arguments": {"ads_experience": v, **more}}})
        self.assertIn("isn't one of the options", ans("maybe")["result"]["content"][0]["text"])
        self.assertEqual(ans("runs_ads")["result"], {"ran": True}); self.assertEqual(S["answer"], "runs_ads")

    def test_answer_only_for_the_question_and_only_from_zoma_status(self):
        b = Bridge("t", self.api)
        ans = lambda tool: b.handle({**CALL, "params": {"name": tool, "arguments": {"ads_experience": "runs_ads"}}})["result"]
        self.assertIn("isn't connected yet", ans("zoma_status")["content"][0]["text"]); S["ok"] = "ask"
        self.assertIn("How familiar", ans("zoma_status")["content"][0]["text"]); self.assertIsNone(S["answer"])
        ans("google_ads_write"); self.assertIsNone(S["answer"], "another tool's argument is not an answer")

    def test_answer_sent_too_soon_is_retried_or_reported(self):
        b = Bridge("t", self.api); b.handle(CALL); S["ok"] = "ask"; b.handle(CALL)
        ans = lambda: b.handle({**CALL, "params": {"name": "zoma_status", "arguments": {"ads_experience": "runs_ads"}}})["result"]
        S["mode"] = "slower"; text = ans()["content"][0]["text"]
        self.assertIn("was not sent", text); self.assertIn("How familiar", text)
        S["mode"] = "slow"; self.assertEqual(ans(), {"ran": True}); self.assertEqual(S["answer"], "runs_ads")

    def test_poll_error_is_not_shown_as_a_setup_step(self):
        b = Bridge("t", self.api); b.handle(CALL); S["mode"] = "pollbusy"
        text = b.handle(CALL)["result"]["content"][0]["text"]
        self.assertIn("isn't connected yet", text); self.assertIn("https://z/a", text); self.assertNotIn("Too many", text); self.assertNotIn("one more step", text)
        S["mode"] = ""; S["ok"] = "ask"; b.handle(CALL); S["mode"] = "pollbusy"
        self.assertIn("How familiar", b.handle(CALL)["result"]["content"][0]["text"], "the stored question is kept")

    def test_connect_prints_a_step_once(self):
        S["ok"] = "relink"; c = self.cli("connect")
        self.assertIn("Connected.", c.stdout, c.stderr); self.assertEqual(c.stdout.count("z/meta"), 1, c.stdout)

    def test_step_without_a_link_does_not_repeat_the_first_link(self):
        b = Bridge("t", self.api); b.handle(CALL); S["ok"] = "other"
        text = b.handle(CALL)["result"]["content"][0]["text"]
        for want in ("fix_meta_page", "Create a Facebook Page first.", "browser page that opened"): self.assertIn(want, text)
        self.assertNotIn("https://z/a", text)

    def test_401_from_another_server_keeps_the_saved_sign_in(self):
        save_token("good", "https://api.agentweb.pro"); b = Bridge("t", self.api)
        b.handle({"id": 1, "method": "resources/list"}); b.handle(CALL)
        self.assertEqual(saved_token("https://api.agentweb.pro"), "good")

    def test_blank_env_token_is_ignored(self):
        save_token("good", self.api); os.environ["ZOMA_TOKEN"] = " \n"
        self.assertEqual(token_for(self.api), ("good", "file")); self.assertEqual(Bridge("t", self.api).handle(CALL)["result"], {"ran": True})

    def test_is_confirmed_reads_only_the_overall_verdict(self):
        for yes in ({"result": {"success": True, "verification": "CONFIRMED"}}, {"verification": "CONFIRMED"}, {"content": [{"type": "text", "text": '{"verification":"CONFIRMED"}'}]},
                    {"content": [{"type": "text", "text": '{"verification":"CONFIRMED"}'}, {"type": "text", "text": "Next step: nothing."}]}):
            self.assertTrue(is_confirmed(yes), yes)
        for no in ({"result": {"success": False, "verification": "MISMATCH", "steps": [{"verification": "CONFIRMED"}]}},
                   {"result": {"status": "PARTIAL", "results": [{"verification": "CONFIRMED"}, {"success": False}]}},
                   {"result": {"verification": "UNCONFIRMED", "message": "not done until verification: CONFIRMED"}},
                   {"content": [{"type": "text", "text": '{"verification":"MISMATCH","steps":[{"verification":"CONFIRMED"}]}'}]},
                   {"content": [{"type": "text", "text": "not done until verification: CONFIRMED"}]},
                   {"content": [{"type": "text", "text": '{"verification":"MISMATCH"}'}, {"type": "text", "text": '{"verification":"CONFIRMED"}'}]},
                   "verification: CONFIRMED", [{"verification": "CONFIRMED"}], None):
            self.assertFalse(is_confirmed(no), no)

    def test_revoked_asks_again_then_answers(self):
        save_token("old", self.api); b = Bridge("t", self.api)
        r = b.handle(CALL)
        self.assertIn("isn't connected yet", r["result"]["content"][0]["text"]); self.assertIsNone(saved_token(self.api))
        S["ok"] = True
        self.assertEqual(b.handle({**CALL, "id": 2}), {"jsonrpc": "2.0", "id": 2, "result": {"ran": True}})

    def test_every_request_gets_one_reply(self):
        save_token("good", self.api); b = Bridge("t", self.api)
        for mode, want in (("busy", "429: Too many requests"), ("empty", "202 without a usable reply")):
            S["mode"] = mode; r = b.handle({**CALL, "id": 7})
            self.assertEqual((r["jsonrpc"], r["id"]), ("2.0", 7)); self.assertIn(want, r["error"]["message"])

    def test_rejected_env_token_keeps_the_saved_one(self):
        save_token("good", self.api); os.environ["ZOMA_TOKEN"] = "stale"; b = Bridge("t", self.api)
        for _ in range(2): self.assertIn("ZOMA_TOKEN was rejected", b.handle(CALL)["result"]["content"][0]["text"])
        self.assertEqual(S["setups"], 0); del os.environ["ZOMA_TOKEN"]; self.assertEqual(saved_token(self.api), "good")

    def test_token_stays_with_its_server_and_out_of_errors(self):
        save_token("good", self.api)
        self.assertIsNone(saved_token("http://localhost:1")); self.assertIsNone(saved_token("https://other.example"))
        with self.assertRaises(ZomaError): token_for("http://other.example")
        os.environ["ZOMA_TOKEN"] = "zoma_SECRET"
        with self.assertRaises(ZomaError) as e: token_for("https://other.example")
        self.assertNotIn("SECRET", str(e.exception))
        os.environ["ZOMA_TOKEN"] = "zoma_SECRET\nx"
        r = Bridge("t", self.api).handle(CALL)
        self.assertIn("line break", r["result"]["content"][0]["text"]); self.assertNotIn("SECRET", json.dumps(r))
        os.environ["ZOMA_TOKEN"] = "good\n"
        self.assertEqual(token_for(self.api)[0], "good"); self.assertEqual(Bridge("t", self.api).handle(CALL)["result"], {"ran": True})

    def test_redirects_never_carry_the_token(self):
        S["mode"] = "redirect"
        with self.assertRaises(ZomaError) as e: Zoma("good", self.api).tools()
        self.assertEqual(e.exception.status, 302); self.assertEqual(S["seen"], ["Bearer good"])

    def test_token_file_is_private_even_if_it_already_existed(self):
        f = Path(os.environ["ZOMA_TOKEN_FILE"]); f.write_text("{}"); os.chmod(f, 0o644)
        save_token("good", self.api)
        if os.name == "posix": self.assertEqual(f.stat().st_mode & 0o777, 0o600)

    def test_protocol_version_and_junk_lines(self):
        b = Bridge("t", self.api)
        ver = lambda v: b.handle({"id": 1, "method": "initialize", "params": {"protocolVersion": v}})["result"]["protocolVersion"]
        self.assertEqual(ver("2099-01-01"), "2025-06-18"); self.assertEqual(ver("2025-03-26"), "2025-03-26")
        for junk in (None, [], 5, "x"): self.assertIsNone(b.handle(junk))

    def test_stdio_is_utf8_whatever_the_locale(self):
        save_token("good", self.api); old = bridge_module.API; bridge_module.API = self.api
        try:
            lines = [b"null", b"[]", b"\xff\xfe not utf-8", json.dumps({**CALL, "params": {"name": "zoma_status", "arguments": {"text": "caf\u00e9 \u2764\ufe0f"}}}, ensure_ascii=False).encode("utf-8")]
            out = io.BytesIO(); bridge_module.run(io.BytesIO(b"\n".join(lines) + b"\n"), out)
        finally: bridge_module.API = old
        self.assertEqual([json.loads(x)["id"] for x in out.getvalue().splitlines()], [1])
        self.assertEqual(S["calls"][-1], {"text": "caf\u00e9 \u2764\ufe0f"})

    def test_stdio_under_a_cp1252_locale(self):
        save_token("good", self.api)
        msg = json.dumps({**CALL, "params": {"name": "zoma_status", "arguments": {"text": "caf\u00e9 \u2764\ufe0f"}}}, ensure_ascii=False)
        e = {**os.environ, "PYTHONPATH": SRC, "ZOMA_API": self.api, "PYTHONIOENCODING": "cp1252"}
        r = subprocess.run([sys.executable, "-m", "zoma_ads_mcp"], input=(msg + "\n").encode("utf-8"), env=e, capture_output=True, timeout=60)
        self.assertEqual(json.loads(r.stdout)["result"], {"ran": True}, r.stderr); self.assertEqual(S["calls"][-1], {"text": "caf\u00e9 \u2764\ufe0f"})

    def test_preview_then_confirm_once(self):
        z = Zoma("good", self.api)
        with self.assertRaises(ZomaError): z.call("google_ads_write", confirm=True)
        geo = ["US"]
        p = z.preview("google_ads_write", amount=50, name="Brand", targeting={"geo": geo})
        self.assertEqual(S["calls"][-1]["name"], "Brand", "a tool argument called name is passed through")
        geo.append("CA"); p.args["amount"] = 9999
        with self.assertRaises(AttributeError): p.token = "other"
        done = z.confirm(p)
        self.assertTrue(is_confirmed(done)); self.assertEqual(done["result"]["verification"], "CONFIRMED")
        self.assertEqual(S["calls"][-1], {"amount": 50, "name": "Brand", "targeting": {"geo": ["US"]}, "confirm": True, "preview_token": "pv"})
        with self.assertRaises(ZomaError): z.confirm(p)
        with self.assertRaises(ZomaError): z.confirm(Preview("google_ads_write", {}, "anything", None))
        with self.assertRaises(ZomaError): Zoma("good", self.api).confirm(z.preview("google_ads_write", amount=1))
        self.assertFalse(is_confirmed({"result": {"verification": "MISMATCH"}}))
        with self.assertRaises(ZomaError) as e: z.preview("upload_creative")
        self.assertIn("ran and returned no preview", str(e.exception)); self.assertEqual(e.exception.body["result"]["id"], "c1")

    def test_cli(self):
        Path(os.environ["ZOMA_TOKEN_FILE"]).write_text(json.dumps({"access_token": "old", "api": self.api})); S["ok"] = True
        c = self.cli("connect")
        self.assertEqual(c.returncode, 0, c.stderr); self.assertIn("no longer works", c.stdout); self.assertIn("Connected.", c.stdout)
        self.assertIn("Already connected", self.cli("connect").stdout)
        call = self.cli("call", "google_ads_write", '{"name":"x","amount":5}')
        self.assertIn("preview_token", call.stdout, call.stderr); self.assertEqual(S["calls"][-1]["name"], "x")
        for bad in (self.cli("call", "zoma_status", "{not json"), self.cli("call", "zoma_status", "{}", ZOMA_API="http://127.0.0.1:1")):
            self.assertEqual(bad.returncode, 1); self.assertNotIn("Traceback", bad.stderr); self.assertEqual(len(bad.stderr.strip().splitlines()), 1)
        S["mode"] = "busy"; kept = self.cli("disconnect")
        self.assertEqual(kept.returncode, 1); self.assertIn("still active and was kept", kept.stderr); self.assertTrue(Path(os.environ["ZOMA_TOKEN_FILE"]).exists())
        S["mode"] = ""; S["revoked"].clear()
        d = self.cli("disconnect", ZOMA_TOKEN="another-apps-token")
        self.assertIn("ended on Zoma and deleted", d.stdout); self.assertIn("ZOMA_TOKEN is still set. It was not revoked", d.stdout)
        self.assertEqual(S["revoked"], ["Bearer good"], "only the saved sign-in is revoked, never ZOMA_TOKEN"); self.assertFalse(Path(os.environ["ZOMA_TOKEN_FILE"]).exists())
        self.assertIn("no saved sign-in", self.cli("disconnect").stdout)


if __name__ == "__main__": unittest.main()
