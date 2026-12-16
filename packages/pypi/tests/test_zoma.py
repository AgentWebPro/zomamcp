import json, os, sys, tempfile, threading, unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

os.environ["ZOMA_TOKEN_FILE"] = str(Path(tempfile.mkdtemp()) / "token.json")
os.environ.pop("ZOMA_TOKEN", None)
sys.path.insert(0, str(Path(__file__).parents[1] / "src"))
from zoma_ads_mcp import Zoma, ZomaError, saved_token
from zoma_ads_mcp.bridge import Bridge
from zoma_ads_mcp.client import forget_token, save_token

S = {}


class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass

    def out(self, code, o, **h):
        self.send_response(code)
        for k, v in {"content_type": "application/json", **h}.items(): self.send_header(k.replace("_", "-"), v)
        self.end_headers()
        self.wfile.write(o.encode() if isinstance(o, str) else json.dumps(o).encode())

    def do_POST(self):
        b = json.loads(self.rfile.read(int(self.headers["content-length"])) or "{}")
        ok = self.headers.get("authorization") == "Bearer good"
        if self.path.startswith("/api/zoma/setup/poll"):
            return self.out(200, {"next_step": "complete", "access_token": "good"}) if S["ok"] else self.out(400, {"error": "authorization_pending"})
        if self.path.startswith("/api/zoma/setup"):
            S["setups"] += 1
            return self.out(200, {"device_code": "d", "user_code": "AB", "verification_uri_complete": "https://z/a", "interval": 1, "expires_in": 600})
        if self.path.endswith("/call"):
            a = b["args"]; S["calls"].append(a)
            if not ok: return self.out(401, {"error": "Missing access token."})
            return self.out(200, {"verification": "CONFIRMED"} if a.get("confirm") else {"content": [{"text": json.dumps({"preview_token": "pv"})}]})
        if not ok and b["method"] != "tools/list": return self.out(401, {})
        if "id" not in b: return self.out(202, "")
        r = {"jsonrpc": "2.0", "id": b["id"], "result": {"tools": [1]} if b["method"] == "tools/list" else {"ran": True}}
        self.out(200, f"event: message\ndata: {json.dumps(r)}\n\n", content_type="text/event-stream", mcp_session_id="s")


class T(unittest.TestCase):
    def setUp(self):
        S.update(ok=False, setups=0, calls=[]); forget_token()
        self.srv = HTTPServer(("127.0.0.1", 0), H); threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.api = f"http://127.0.0.1:{self.srv.server_port}"

    def tearDown(self): self.srv.shutdown(); self.srv.server_close()

    def test_signs_up_in_the_conversation(self):
        b = Bridge("t", self.api)
        call = lambda: b.handle({"id": 1, "method": "tools/call", "params": {"name": "zoma_status"}})["result"]
        self.assertEqual(b.handle({"id": 0, "method": "tools/list"})["result"]["tools"], [1])
        self.assertIn("https://z/a", call()["content"][0]["text"]); self.assertTrue(call()["isError"])
        S["ok"] = True
        self.assertEqual(call(), {"ran": True}); self.assertEqual(S["setups"], 1); self.assertEqual(saved_token(), "good")

    def test_revoked_asks_again(self):
        save_token("old"); r = Bridge("t", self.api).handle({"id": 1, "method": "tools/call", "params": {}})
        self.assertIn("isn't connected yet", r["result"]["content"][0]["text"]); self.assertIsNone(saved_token())

    def test_preview_then_confirm_once(self):
        z = Zoma("good", self.api)
        with self.assertRaises(ZomaError): z.call("google_ads_write", confirm=True)
        p = z.preview("google_ads_write", amount=50)
        self.assertEqual(z.confirm(p)["verification"], "CONFIRMED")
        self.assertEqual(S["calls"][-1], {"amount": 50, "confirm": True, "preview_token": "pv"})
        with self.assertRaises(ZomaError): z.confirm(p)


if __name__ == "__main__": unittest.main()
