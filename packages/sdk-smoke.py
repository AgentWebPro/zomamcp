"""Exercise installed SDKs against scripted device-flow responses; no live login."""
from io import BytesIO
from unittest.mock import patch

import zoma_ads

responses = [
    (200, dict(verification_uri_complete="https://example.invalid/verify", user_code="TEST", device_code="fixture", interval=1, expires_in=60)),
    (400, dict(error="authorization_pending")),
    (400, dict(error="slow_down", interval=3)),
    (200, dict(next_step="connect_meta", link="https://example.invalid/link")),
    (200, dict(next_step="complete", access_token="fixture-token")),
]


def main():
    shown = []
    with patch.object(zoma_ads, "_json_post", side_effect=responses) as post, patch.object(zoma_ads.time, "sleep") as sleep:
        first = zoma_ads.setup(show=shown.append)
        zoma_ads.setup(show=shown.append)
        assert post.call_count == 5
        assert [call.args[0] for call in sleep.call_args_list] == [1, 1, 3, 3]
    assert len(shown) == 2 and all("fixture" not in line for line in shown)
    assert zoma_ads._cache().stat().st_mode & 0o777 == 0o600
    class Response(BytesIO):
        code = 200

    result = Response(b'{"result":{"fixture":true}}')
    with patch.object(zoma_ads, "_post", return_value=result) as post:
        assert first.call("zoma_ads_report", {"date_preset": "yesterday"}) == {"fixture": True}
        assert post.call_args.args[1] == {"args": {"date_preset": "yesterday"}}
        assert post.call_args.kwargs["Authorization"] == "Bearer fixture-token"


if __name__ == "__main__":
    main()
