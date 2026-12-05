# Native Telegram sharing deployment

The web client now uses Telegram's prepared-message flow:

1. At Game Over, the client sends the signed Mini App `initData`, game ID and score to `POST /api/prepare-share`.
2. The HTTP service validates `initData` and calls Bot API `savePreparedInlineMessage`.
3. The prepared message contains a real inline URL button labelled **🎮 Играть**.
4. On tap, the client calls `Telegram.WebApp.shareMessage(preparedMessageId)`, opening Telegram's native chat picker.
5. The URL button opens `https://t.me/<bot>/<app>?startapp=g_<game>_<score>`.

The service is HTTP-only. It does not call `getUpdates`, `deleteWebhook` or `setWebhook`, so it can coexist with the bot's current Telebot Creator runtime.

## Deploy the backend

1. Merge the PR to `main`.
2. In Render, create a **Blueprint** from this GitHub repository. Render reads the root `render.yaml` and creates the web service.
3. When prompted, set `BOT_TOKEN` through Render's protected environment-variable UI. Do not add the token to Git, frontend files, build logs, or this chat.
4. Keep `BOT_USERNAME=SupersabeGame` and `APP_SHORT_NAME=play` only if those values match the bot and Mini App actually registered in BotFather.
5. After deploy, open the service's `/healthz` URL. Expected response: `{"ok":true,"service":"mega-arcade-share-api"}`.
6. Confirm the Render service's public URL matches `apiUrl` in `source-overrides/config.js`. If Render assigned a different hostname, update that config value and redeploy Pages.

The configured Blueprint service name is `mega-arcade-share-vitaliiprudnikov771-png`; the expected hostname is `https://mega-arcade-share-vitaliiprudnikov771-png.onrender.com`. Treat the URL shown in the Render dashboard as authoritative.

## Verify the Mini App in BotFather

For the deep link to open the game rather than a web page, the bot must have a Mini App registered with short name `play`:

- Bot: `SupersabeGame`
- Web App URL: `https://vitaliiprudnikov771-png.github.io/mega-arcade/`
- Short name: `play`

Create it with BotFather `/newapp` only if it does not already exist. The short name in BotFather must exactly match `appShortName` in the deployed client and `APP_SHORT_NAME` on Render.

## End-to-end test

Use Telegram 8.0 or newer:

1. Open the Mini App from its BotFather direct link.
2. Start a game and reach Game Over.
3. Wait briefly for the share message to be prepared (the app prewarms it as soon as the Game Over screen appears).
4. Tap **Поделиться**. Telegram should open its native chat picker.
5. Send the message to a test chat. It must contain a **🎮 Играть** button.
6. Open that button. It should launch the exact game and carry the challenger score into the game-start/leaderboard flow.

A browser-only test cannot prove the Telegram-native picker or real Bot API permission flow. Those two checks require an actual Telegram Mini App session with valid `initData` and a deployed bot token.

## Score integrity and storage

Scores submitted to `POST /api/result` are **client-reported**, not cryptographically verified. Telegram `initData` proves the Telegram user identity, but it does not prove that a score was earned legitimately inside a browser game. The API explicitly returns `verified: false` and `verification: "client-reported"` for submitted records and leaderboard responses. Do not use this leaderboard for prizes, purchases, or competitive rankings. Strong anti-cheat requires server-authoritative game simulation or replay validation designed per game; a generic API-side check cannot provide that guarantee.


### Storage durability

The included Render Free configuration stores SQLite data under `/tmp`. Render documents that free web services sleep after 15 minutes without inbound traffic and lose local filesystem changes when they sleep, restart or redeploy. The share-message flow can still be tested, but a durable global leaderboard needs a persistent database such as PostgreSQL or a persistent disk on a supported plan. Do not treat the free-tier SQLite file as durable production storage.

## API

- `GET /healthz`: health status.
- `POST /api/prepare-share`: validates `{initData, game, score}`, returns `{ok, id}`.
- `POST /api/result`: stores a new personal best and optionally sends a bot notification with a **🎮 Играть** button.
- `GET /api/leaderboard?game=<id>`: public Top-10.
- `POST /api/leaderboard`: validates `{initData, game}` and marks the current user in the result.
