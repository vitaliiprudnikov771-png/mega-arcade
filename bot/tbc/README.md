# Telebot Creator integration

Target bot: `@SupersabeGame` (TBC bot ID `11890908`).

## Live command mapping

Existing public commands are preserved and versioned in `bot/tbc/commands/`:

- `/start` → `commands/start.tpy`
- `/games` → `commands/games.tpy`
- `/help` → `commands/help.tpy`
- `/about` → `commands/about.tpy`
- `/handler_inline_query` → `commands/handler_inline_query.tpy`

Added backend commands:

- `api_score` → `api_score.tpy`: public webhook command. Accepts only signed requests from the Render Share API.
- `/api_setup` → `api_setup.tpy`: admin-only setup and health check. Generates the webhook URL, stores it in TBC Bot data, verifies a valid HMAC request, and confirms that invalid signatures are rejected.
- `/api_selftest` → `api_selftest.tpy`: admin-only test helper. Uses a synthetic Telegram user ID, verifies submit + leaderboard, then restores the previous test-game board.

## One-time setup

1. In TBC `.env`, set `MEGA_ARCADE_API_SECRET` to a long random value. Never put its value in Git or frontend files.
2. Run `/api_setup` once. It stores the webhook URL in `Bot.saveData("mega_arcade_score_webhook_url", ...)` and performs a signed health/security round-trip.
3. Put that URL in Render Share API as `TBC_SCORE_WEBHOOK_URL`; put the same secret in Render as `TBC_API_SECRET`.
4. The Render API signs each request body with HMAC-SHA256 and includes a timestamp. TBC rejects missing/invalid signatures and requests older than 90 seconds.
5. Keep Render `BOT_POLLING_ENABLED=false`. TBC must remain the only Telegram update receiver for this bot.

## Persistent score model

- Personal bests: `User.saveData("mega_arcade_scores", ...)`, keyed by Telegram user ID.
- Global index: `Bot.saveData("mega_arcade_leaderboard_<game>", ...)`, Top 100 for each game.
- API exposes Top 10. Names are limited to 48 characters and photo URLs to 250 characters.
- TBC's documented maximum is 2 MB per Bot data value; each game has its own bounded list.
- Scores remain `client-reported` and `verified: false`. Telegram identity validation and HMAC protect the bridge, not the client-side game simulation.

## Recovery

If Render reports `tbc_unavailable`, check that the bot is running in TBC, run `/api_setup`, and verify both Render variables are present. Do not start a second polling bot or call `deleteWebhook` from Render.
