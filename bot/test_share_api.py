import hashlib
import hmac
import json
import time
import unittest
from urllib.parse import urlencode

import share_api
from aiohttp import ClientSession
from aiohttp.test_utils import AioHTTPTestCase, unittest_run_loop

from share_api import (
    SESSION, TBC_CALL, build_deep_link, build_prepared_result, sign_tbc_payload,
    close_http_session, create_app, create_http_session, notification_allowed,
    parse_score, rate_limit_entry, validate_init_data,
)

TOKEN = "123456:TEST_TOKEN_FOR_UNIT_TESTS_ONLY"
ORIGIN = "https://vitaliiprudnikov771-png.github.io"


def signed_init_data(user_id=42, *, token=TOKEN, auth_date=None):
    fields = {
        "auth_date": str(auth_date or int(time.time())),
        "query_id": "AAE-test-query",
        "user": json.dumps(
            {"id": user_id, "first_name": "Test Player", "photo_url": "https://example.com/avatar.jpg"},
            separators=(",", ":"),
        ),
    }
    check = "\n".join(f"{key}={value}" for key, value in sorted(fields.items()))
    secret = hmac.new(b"WebAppData", token.encode(), hashlib.sha256).digest()
    fields["hash"] = hmac.new(secret, check.encode(), hashlib.sha256).hexdigest()
    return urlencode(fields)


class RateLimitTests(unittest.TestCase):
    def test_rate_limit_maps_are_bounded(self):
        original_limit = share_api.MAX_RATE_KEYS
        try:
            share_api.MAX_RATE_KEYS = 2
            prepare = {}
            rate_limit_entry(prepare, 1, 1.0, 60).append(1.0)
            rate_limit_entry(prepare, 2, 2.0, 60).append(2.0)
            rate_limit_entry(prepare, 3, 3.0, 60).append(3.0)
            self.assertLessEqual(len(prepare), 2)

            notifications = {}
            self.assertTrue(notification_allowed(notifications, (1, "drift"), 1.0))
            self.assertTrue(notification_allowed(notifications, (2, "drift"), 2.0))
            self.assertTrue(notification_allowed(notifications, (3, "drift"), 3.0))
            self.assertLessEqual(len(notifications), 2)
        finally:
            share_api.MAX_RATE_KEYS = original_limit


class ScoreValidationTests(unittest.TestCase):
    def test_integer_score_is_accepted(self):
        self.assertEqual(parse_score(2400, allow_zero=True), 2400)

    def test_float_and_boolean_scores_are_rejected(self):
        for value in (2400.9, True, False, "2400.9"):
            with self.subTest(value=value):
                with self.assertRaises(ValueError):
                    parse_score(value, allow_zero=True)


class InitDataTests(unittest.TestCase):
    def test_valid_signature(self):
        result = validate_init_data(signed_init_data(), TOKEN)
        self.assertIsNotNone(result)
        self.assertEqual(result["user"]["id"], 42)

    def test_modified_payload_rejected(self):
        raw = signed_init_data().replace("Test+Player", "Fake+Player")
        self.assertIsNone(validate_init_data(raw, TOKEN))

    def test_expired_data_rejected(self):
        self.assertIsNone(validate_init_data(signed_init_data(auth_date=int(time.time()) - 90000), TOKEN))

    def test_future_data_rejected(self):
        self.assertIsNone(validate_init_data(signed_init_data(auth_date=int(time.time()) + 600), TOKEN))

    def test_duplicate_fields_rejected(self):
        self.assertIsNone(validate_init_data(signed_init_data() + "&user=duplicate", TOKEN))


class MessageAndRecordTests(unittest.TestCase):
    def test_challenge_contains_real_play_button(self):
        result = build_prepared_result(
            {"id": 42, "first_name": "Alex"}, "drift", 2400, "SupersabeGame", "play"
        )
        button = result["reply_markup"]["inline_keyboard"][0][0]
        self.assertEqual(button["text"], "🎮 Играть")
        self.assertEqual(button["url"], "https://t.me/SupersabeGame/play?startapp=g_drift_2400")
        self.assertIn("2400", result["input_message_content"]["message_text"])

    def test_plain_invite_contains_game_start_parameter(self):
        self.assertEqual(
            build_deep_link("snake", 0, "SupersabeGame", "play"),
            "https://t.me/SupersabeGame/play?startapp=game_snake",
        )

    def test_invalid_game_or_username_rejected(self):
        with self.assertRaises(ValueError):
            build_deep_link("unknown", 1, "SupersabeGame", "play")
        with self.assertRaises(ValueError):
            build_deep_link("drift", 1, "not a username", "play")

    def test_tbc_payload_is_canonical_and_signed(self):
        payload = {"score": 2400, "game": "drift", "action": "submit"}
        body, signature = sign_tbc_payload(payload, "test-secret")
        self.assertEqual(body, '{"action":"submit","game":"drift","score":2400}')
        expected = hmac.new(b"test-secret", body.encode(), hashlib.sha256).hexdigest()
        self.assertEqual(signature, expected)


class LifecycleTests(unittest.IsolatedAsyncioTestCase):
    async def test_http_session_lifecycle(self):
        app = create_app({
            "bot_token": TOKEN, "bot_username": "SupersabeGame", "app_short_name": "play",
            "allowed_origins": ORIGIN, "tbc_score_webhook_url": "https://tbc.example/webhook",
            "tbc_api_secret": "test-secret",
        })
        await create_http_session(app)
        session = app[SESSION]
        self.assertIsInstance(session, ClientSession)
        await close_http_session(app)
        self.assertTrue(session.closed)


class ApiRouteTests(AioHTTPTestCase):
    async def get_application(self):
        async def fake_telegram(_session, _token, method, payload):
            self.calls.append((method, payload))
            if method == "savePreparedInlineMessage":
                return {"id": "prepared-test-id", "expiration_date": 1900000000}
            return {"message_id": 123}

        self.calls = []
        self.tbc_calls = []

        async def fake_tbc(_session, url, secret, payload):
            self.tbc_calls.append((url, secret, payload))
            if payload["action"] == "submit":
                return {"ok": True, "record": True, "best": payload["score"]}
            if payload["action"] == "leaderboard":
                return {
                    "ok": True, "game": payload["game"], "verified": False,
                    "verification": "client-reported",
                    "top": [{"id": "hash42", "name": "Test Player", "photo": "", "score": 2400,
                             "me": payload.get("current_user") == 42}],
                }
            if payload["action"] == "fail":
                raise RuntimeError("TBC unavailable")
            return {"ok": True}

        config = {
            "bot_token": TOKEN, "bot_username": "SupersabeGame", "app_short_name": "play",
            "allowed_origins": ORIGIN, "tbc_score_webhook_url": "https://tbc.example/webhook",
            "tbc_api_secret": "test-secret",
        }
        return create_app(config, telegram_request=fake_telegram, tbc_request=fake_tbc)

    @unittest_run_loop
    async def test_prepare_share_returns_id_and_game_button(self):
        response = await self.client.post(
            "/api/prepare-share",
            json={"initData": signed_init_data(), "game": "drift", "score": 2400},
            headers={"Origin": ORIGIN},
        )
        data = await response.json()
        self.assertEqual(response.status, 200)
        self.assertEqual(data["id"], "prepared-test-id")
        method, payload = self.calls[0]
        self.assertEqual(method, "savePreparedInlineMessage")
        self.assertEqual(payload["user_id"], 42)
        self.assertEqual(
            payload["result"]["reply_markup"]["inline_keyboard"][0][0]["url"],
            "https://t.me/SupersabeGame/play?startapp=g_drift_2400",
        )

    @unittest_run_loop
    async def test_invalid_init_data_does_not_call_telegram(self):
        response = await self.client.post(
            "/api/prepare-share",
            json={"initData": "invalid", "game": "drift", "score": 2400},
        )
        self.assertEqual(response.status, 401)
        self.assertEqual(self.calls, [])

    @unittest_run_loop
    async def test_prepare_rejects_fractional_and_boolean_scores(self):
        for score in (1.5, True):
            with self.subTest(score=score):
                response = await self.client.post(
                    "/api/prepare-share",
                    json={"initData": signed_init_data(), "game": "drift", "score": score},
                )
                self.assertEqual(response.status, 400)

    @unittest_run_loop
    async def test_unknown_game_rejected(self):
        response = await self.client.post(
            "/api/prepare-share",
            json={"initData": signed_init_data(), "game": "missing", "score": 10},
        )
        self.assertEqual(response.status, 400)

    @unittest_run_loop
    async def test_bad_origin_rejected(self):
        response = await self.client.post(
            "/api/prepare-share",
            json={"initData": signed_init_data(), "game": "drift", "score": 10},
            headers={"Origin": "https://evil.example"},
        )
        self.assertEqual(response.status, 403)

    @unittest_run_loop
    async def test_preflight_has_cors_headers(self):
        response = await self.client.options("/api/prepare-share", headers={"Origin": ORIGIN})
        self.assertEqual(response.status, 204)
        self.assertEqual(response.headers.get("Access-Control-Allow-Origin"), ORIGIN)

    @unittest_run_loop
    async def test_submit_result_saves_best_and_sends_link(self):
        response = await self.client.post(
            "/api/result",
            json={"initData": signed_init_data(), "game": "drift", "score": 2400},
        )
        data = await response.json()
        self.assertEqual(response.status, 200)
        self.assertTrue(data["record"])
        self.assertFalse(data["verified"])
        self.assertEqual(data["verification"], "client-reported")
        self.assertEqual(self.tbc_calls[0][0], "https://tbc.example/webhook")
        self.assertEqual(self.tbc_calls[0][1], "test-secret")
        self.assertEqual(self.tbc_calls[0][2]["action"], "submit")
        self.assertEqual(self.tbc_calls[0][2]["user_id"], 42)
        self.assertEqual(self.tbc_calls[0][2]["score"], 2400)
        method, payload = self.calls[-1]
        self.assertEqual(method, "sendMessage")
        self.assertEqual(payload["reply_markup"]["inline_keyboard"][0][0]["url"],
                         "https://t.me/SupersabeGame/play?startapp=g_drift_2400")

    @unittest_run_loop
    async def test_submit_result_rejects_fractional_and_boolean_scores(self):
        for score in (1.5, True):
            with self.subTest(score=score):
                response = await self.client.post(
                    "/api/result",
                    json={"initData": signed_init_data(), "game": "drift", "score": score},
                )
                self.assertEqual(response.status, 400)

    @unittest_run_loop
    async def test_leaderboard_rejects_non_object_post_body(self):
        response = await self.client.post("/api/leaderboard", json=["not", "an", "object"])
        self.assertEqual(response.status, 400)

    @unittest_run_loop
    async def test_leaderboard_returns_saved_rows(self):
        response = await self.client.get("/api/leaderboard?game=drift")
        data = await response.json()
        self.assertEqual(response.status, 200)
        self.assertFalse(data["verified"])
        self.assertEqual(data["verification"], "client-reported")
        self.assertEqual(data["top"][0]["score"], 2400)
        self.assertEqual(self.tbc_calls[-1][2], {"action": "leaderboard", "game": "drift", "current_user": None})

    @unittest_run_loop
    async def test_leaderboard_post_uses_user_from_validated_init_data(self):
        response = await self.client.post(
            "/api/leaderboard",
            json={"initData": signed_init_data(user_id=99), "game": "drift", "user_id": 1},
        )
        self.assertEqual(response.status, 200)
        self.assertEqual(self.tbc_calls[-1][2]["current_user"], 99)

    @unittest_run_loop
    async def test_leaderboard_fails_closed_when_tbc_is_unavailable(self):
        async def broken_tbc(_session, _url, _secret, _payload):
            raise RuntimeError("TBC unavailable")
        self.client.app[TBC_CALL] = broken_tbc
        response = await self.client.get("/api/leaderboard?game=drift")
        self.assertEqual(response.status, 502)
        self.assertEqual((await response.json())["error"], "tbc_unavailable")
    @unittest_run_loop
    async def test_health_reports_tbc_storage_configuration(self):
        response = await self.client.get("/healthz")
        data = await response.json()
        self.assertTrue(data["ok"])
        self.assertTrue(data["leaderboard_configured"])
        self.assertEqual(data["leaderboard_backend"], "telebot_creator")

    @unittest_run_loop
    async def test_health_endpoint_is_public(self):
        response = await self.client.get("/healthz")
        self.assertEqual(response.status, 200)
        self.assertTrue((await response.json())["ok"])


if __name__ == "__main__":
    unittest.main()
