# Implementation plan — TBC-backed MEGA ARCADE leaderboard

Date: 2026-12-06
Spec: `docs/superpowers/specs/2026-12-06-mega-arcade-tbc-backend-design.md`
Execution: inline, no subagent tool is available.

## Task 1 — Disable duplicate Render polling safely
- Add a pure `telegram_polling_enabled(value)` helper to `bot/bot.py`.
- Add tests proving unset/true values preserve the old default and false/0/off disable polling.
- Make `main()` start the health server and wait without constructing aiogram or calling Telegram when polling is disabled.
- Set `BOT_POLLING_ENABLED=false` on Render main service before deploying the code.
- Acceptance: CI tests pass; Render service stays healthy; logs contain no new polling or `delete_webhook` after deploy.

## Task 2 — Add a signed TBC storage webhook
- Add tests first for TBC bridge payload canonicalization/signing, successful submit/leaderboard responses, invalid signatures, and unavailable webhook errors.
- Add a TPY `api_score` webhook command that verifies `X-Mega-Arcade-Signature` with `libs.security.hmac_verify`, validates action/game/user/score fields, stores per-user personal bests with `User.saveData`, and maintains a Top-100-per-game index with `Bot.saveData`.
- Keep public output to Top 10, hashed user identifiers, bounded display names/photos, and `verified: false`.
- Add an admin-only `/api_setup` command that generates/stores the TBC webhook URL and performs a signed health round-trip.
- Add the shared secret only to TBC `.env` and Render protected environment variables. Never commit it or the webhook URL.
- Acceptance: TPY validates; setup command runs; health round-trip returns success; invalid signatures are rejected.

## Task 3 — Move Share API leaderboard persistence to TBC
- Replace the production SQLite leaderboard dependency with an injected TBC webhook client.
- Keep Telegram `initData` validation in Render; never accept browser-supplied user IDs.
- Submit results to TBC and read leaderboard results from TBC; preserve Telegram record notifications and native prepared sharing.
- Fail closed with 503/502 if TBC configuration or webhook is unavailable.
- Remove the ephemeral SQLite storage setting from Render Blueprint/docs.
- Acceptance: all Python tests pass; 33+ test baseline remains green; new tests prove API does not fall back to local ephemeral storage.

## Task 4 — CI, docs, and deployment wiring
- Expand pull_request path filters to include `bot/**`, `tests/**`, and `docs/**`.
- Add deployment smoke checks for TBC backend configuration and invalid Telegram initData rejection.
- Document TBC webhook storage, setup, data limits, score-integrity boundary, and recovery steps.
- Acceptance: PR CI is triggered by backend changes and all jobs pass.

## Task 5 — Deploy and verify
- Merge the reviewed PR; sync the Render Share API deployment branch to the merge commit.
- Verify Render Share API is live and TBC webhook health round-trip works.
- Re-register the TBC webhook after the Render poller is disabled.
- Verify TBC command errors and run the existing `/start` and `/games` commands without changing their source.
- Verify GitHub Pages deploy and all 15 game modules / 16 HTML entry points.
- Final review: self-review the complete diff because this harness has no independent reviewer subagent.

## Execution status (2026-12-06)

- [x] TBC bot ownership confirmed; existing five public commands preserved and their source exported into `bot/tbc/commands/`.
- [x] TBC `api_score` webhook installed; HMAC and 90-second timestamp checks validated with the live TBC validator.
- [x] TBC `/api_setup` health test passed; valid signatures accepted and invalid signatures rejected.
- [x] TBC `/api_selftest` passed submit + leaderboard + cleanup using a synthetic user; no test score was left on the public board.
- [x] Render Share API now proxies leaderboard reads/writes to TBC and no longer relies on ephemeral SQLite.
- [x] Render bot polling opt-out implemented and `BOT_POLLING_ENABLED=false` configured.
- [x] V4 archive sync job added so the actual Render runtime copy receives the polling opt-out code.
- [x] CI path filters, archive equality checks, TBC source checks, and deploy smoke checks updated.
- [ ] Merge PR after final CI/self-review.
- [ ] Confirm Render main bot service starts the synchronized archive in polling-disabled mode.
- [ ] Deploy Share API from the Render deployment branch and verify a live Render → TBC leaderboard read.
- [ ] Re-register TBC Telegram webhook after the duplicate Render poller is disabled.
- [ ] Confirm GitHub Pages deployment succeeds after the Share API becomes ready.

## Review note

No independent reviewer subagent is available in this chat. The final diff is being checked directly, and CI plus live TBC round-trip tests are used as independent verification signals where possible.
