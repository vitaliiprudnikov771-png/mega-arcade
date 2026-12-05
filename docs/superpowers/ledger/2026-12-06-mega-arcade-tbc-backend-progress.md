# Progress ledger — MEGA ARCADE TBC backend

Date: 2026-12-06

## Decisions

1. Preserve the existing `@SupersabeGame` TBC bot and all five public commands. Do not create a second bot.
2. TBC is the sole owner of Telegram updates. The Render polling process must not call `getUpdates` or `deleteWebhook`.
3. Keep the existing Render Share API HTTP-only. It validates Telegram `initData`, signs internal requests with HMAC-SHA256, and proxies score storage to TBC.
4. Use TBC's persistent `User.saveData` and bounded `Bot.saveData` rather than introduce a paid database or use Render `/tmp`.
5. Do not call client-submitted scores server-verified. Keep `verified: false` until each game's scoring can be authoritatively simulated or replay-validated on a server.
6. Keep the shared HMAC secret only in TBC `.env` and Render protected environment variables. No secret values or webhook URL belong in Git or frontend assets.

## Evidence

- Live TBC bot: 5 existing public commands; no source changes to those commands.
- TBC webhook health round-trip: accepted valid HMAC and rejected invalid HMAC.
- TBC synthetic submit/leaderboard self-test: passed; original leaderboard and synthetic user's prior personal data restored.
- Share API unit tests: 33 baseline tests plus TBC integration assertions.
- V4 archive synchronization: PR workflow updates `mega-arcade/bot/bot.py` from root `bot/bot.py`, preventing Render from running a stale poller.
- Final deployment checks remain pending until PR merge and Render deployment.

## Known boundary

This completes persistent leaderboard storage and bot ownership. It does not create true anti-cheat: the games still calculate scores in the client. The API labels them as client-reported, validates Telegram identity and request integrity, limits submissions, and bounds storage.
