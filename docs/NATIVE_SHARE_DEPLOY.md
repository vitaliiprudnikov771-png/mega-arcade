# Native Telegram sharing and Telebot Creator backend

MEGA ARCADE V4 is published as a Telegram Mini App and uses the existing `@SupersabeGame` bot managed by Telebot Creator (TBC).

## Runtime ownership

- **Telebot Creator** owns the Telegram bot webhook and handles `/start`, `/games`, `/help`, `/about`, and inline queries.
- **Render Share API** is HTTP-only. It validates Telegram Mini App `initData`, prepares native share messages, sends record notifications, and proxies leaderboard requests to TBC.
- **Render mega-arcade-bot** must not poll Telegram. Set `BOT_POLLING_ENABLED=false` and use the repository's `python bot/bot.py` as its start command. Do not start the archived aiogram poller: it calls `delete_webhook` and would take update ownership away from TBC.

## Native Telegram sharing

1. At Game Over, the client sends signed Mini App `initData`, game ID and score to `POST /api/prepare-share`.
2. The Share API validates `initData` and calls Bot API `savePreparedInlineMessage`.
3. The prepared message contains a real inline URL button labelled **🎮 Играть**.
4. On tap, the client calls `Telegram.WebApp.shareMessage(preparedMessageId)`, opening Telegram's native chat picker.
5. The URL button opens `https://t.me/<bot>/<app>?startapp=g_<game>_<score>`.

The HTTP Share API never calls `getUpdates`, `deleteWebhook` or `setWebhook`.

## TBC leaderboard storage

The Share API validates `initData` before it trusts the Telegram user ID. It then signs a canonical JSON request using HMAC-SHA256 and sends it to the TBC `api_score` webhook. TBC verifies the signature and a 90-second request timestamp before processing it.

- Personal bests are stored with `User.saveData("mega_arcade_scores", ...)`.
- Each game's global leaderboard index is stored separately with `Bot.saveData("mega_arcade_leaderboard_<game>", ...)`.
- TBC retains at most 100 players per game; the Mini App displays the Top 10.
- Names are capped at 48 characters and photo URLs at 250 characters.
- Each per-game Bot data value stays bounded below TBC's documented 2 MB per-value limit.
- This is persistent TBC storage, not Render's ephemeral `/tmp` filesystem. The old `DATA_FILE` environment variable is no longer used.

### Configure TBC

The live commands are versioned in `bot/tbc/`.

1. In TBC `.env`, set `MEGA_ARCADE_API_SECRET` to a long random secret. The value must never be committed or added to frontend code.
2. Run the admin-only `/api_setup` command once. It creates and stores the webhook URL, verifies a valid signed health request, and confirms that invalid signatures are rejected.
3. Render Share API must have protected environment variables `TBC_SCORE_WEBHOOK_URL` and `TBC_API_SECRET`, with the URL and the same secret.
4. Keep `BOT_POLLING_ENABLED=false` on the Render bot service. TBC is the sole Telegram update receiver.
5. If the TBC webhook URL ever changes, run `/api_setup` again and update the Render variable.

The setup command has already been tested against the live TBC bot. The webhook accepted valid HMAC requests, rejected invalid signatures, and the submit/leaderboard self-test passed with test data restored afterward.

## Score integrity

Scores are still **client-reported**. Telegram `initData` proves user identity, and HMAC protects the Render-to-TBC bridge, but neither proves that a score was earned legitimately inside a browser game. API responses therefore keep `verified: false` and `verification: "client-reported"`. Do not use these scores for prizes or other competitive decisions. True anti-cheat requires server-authoritative game simulation or replay validation designed for each game; this generic Mini App does not have that.

The API additionally enforces strict integer/range validation, Telegram identity validation, per-user request limits, short-lived signed backend requests, and bounded leaderboard storage.

## Verify the Mini App in BotFather

For deep links to open the game rather than a generic web page, the bot must have a Mini App registered with short name `play`:

- Bot: `SupersabeGame`
- Web App URL: `https://vitaliiprudnikov771-png.github.io/mega-arcade/`
- Short name: `play`

The short name in BotFather must exactly match `appShortName` in the deployed client and `APP_SHORT_NAME` on Render.

## End-to-end test

Use Telegram 8.0 or newer:

1. Open the Mini App from its BotFather direct link or the existing TBC `/start` command.
2. Start a game and reach Game Over.
3. Wait briefly for the share message to be prepared.
4. Tap **Поделиться**. Telegram should open its native chat picker.
5. Send the message to a test chat. It must contain a **🎮 Играть** button.
6. Open that button. It should launch the exact game and carry the challenger score into the game-start flow.
7. Open the leaderboard. It should read from TBC-backed persistent storage.

A browser-only test cannot prove Telegram's native picker or a real chat send. Those final UI interactions require a Telegram Mini App session.

## API

- `GET /healthz`: health status and TBC backend configuration.
- `POST /api/prepare-share`: validates `{initData, game, score}`, returns `{ok, id}`.
- `POST /api/result`: validates `initData`, updates TBC personal best/Top 100, and optionally sends a bot notification with a **🎮 Играть** button.
- `GET /api/leaderboard?game=<id>`: public Top-10 from TBC.
- `POST /api/leaderboard`: validates `initData` and marks the current user in the result.
- If TBC is unavailable, leaderboard reads/writes fail explicitly with `502 tbc_unavailable`; there is no silent SQLite fallback.
