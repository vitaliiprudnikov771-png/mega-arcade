import unittest

from bot import (
    GAME_TITLES,
    build_mini_app_url,
    build_result_text,
    telegram_polling_enabled,
    parse_inline_payload,
)


class TelegramPollingModeTests(unittest.TestCase):
    def test_polling_is_enabled_by_default(self):
        self.assertTrue(telegram_polling_enabled(None))
        self.assertTrue(telegram_polling_enabled("true"))
        self.assertTrue(telegram_polling_enabled("1"))

    def test_polling_can_be_disabled_for_telebot_creator(self):
        for value in ("false", "0", "off", "no", " disabled "):
            with self.subTest(value=value):
                self.assertFalse(telegram_polling_enabled(value))


class InlinePayloadTests(unittest.TestCase):
    def test_share_score_payload(self):
        self.assertEqual(parse_inline_payload("g_drift_2400"), ("drift", 2400))

    def test_game_without_score_payload(self):
        self.assertEqual(parse_inline_payload("game_snake"), ("snake", 0))

    def test_unknown_game_is_rejected(self):
        self.assertIsNone(parse_inline_payload("g_unknown_120"))

    def test_invalid_payload_is_rejected(self):
        self.assertIsNone(parse_inline_payload("g_drift_not-a-number"))
        self.assertIsNone(parse_inline_payload(""))

    def test_all_catalog_games_have_titles(self):
        self.assertEqual(len(GAME_TITLES), 15)

    def test_deep_link_matches_mini_app_format(self):
        self.assertEqual(
            build_mini_app_url("drift", 2400),
            "https://t.me/SupersabeGame/play?startapp=g_drift_2400",
        )

    def test_result_text_contains_game_and_score(self):
        message = build_result_text("drift", 2400)
        self.assertIn("Neon Drift", message)
        self.assertIn("2400", message)
        self.assertIn("бросает тебе вызов", message)

    def test_result_text_personalizes_sender_and_uses_multiline_message(self):
        message = build_result_text("drift", 2400, "Alex")
        self.assertIn("Alex бросает тебе вызов!", message)
        self.assertIn("\n🎮 Игра:", message)
        self.assertIn("⭐ Рекорд: 2400", message)

    def test_result_text_collapses_sender_whitespace(self):
        message = build_result_text("snake", 0, "  Alex   Player  ")
        self.assertIn("Alex Player приглашает", message)


if __name__ == "__main__":
    unittest.main()
