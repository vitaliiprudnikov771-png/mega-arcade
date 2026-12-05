# MEGA ARCADE — Telebot Creator backend design

Date: 2026-12-06

## Intent

Finish the MEGA ARCADE Telegram Mini App integration without replacing the existing @SupersabeGame bot or paying for a separate database. Telebot Creator remains the only owner of the Telegram bot update webhook. Render remains an HTTP-only service for Telegram Mini App validation and prepared-message sharing.

## Current findings

- TBC bot `@SupersabeGame` (internal bot id `11890908`) is working and has five existing commands: `/start`, `/games`, `/help`, `/about`, and `/handler_inline_query`.
- Those commands already launch the Mini App at the GitHub Pages URL and support inline challenge links.
- The Render `mega-arcade-bot` service runs aiogram polling for the same Telegram bot ID and calls `delete_webhook` at startup. This conflicts with TBC's webhook ownership.
- The separate Render Share API is HTTP-only and can remain live without owning the Telegram update webhook.
- The Share API currently stores leaderboard records in SQLite under Render `/tmp`, which is ephemeral on the Free plan.

## Chosen architecture

1. **Telebot Creator owns bot updates.** Keep all existing commands. Add a signed webhook command for leaderboard operations and an admin-only setup/status command.
2. **Render Share API owns Mini App trust validation.** It validates Telegram `initData`, enforces request limits, and signs canonical JSON requests with a shared HMAC-SHA256 secret before calling the TBC webhook.
3. **TBC owns durable leaderboard state.** Store each user's personal best with `User.saveData`; maintain a bounded Top-100-per-game index with `Bot.saveData`. Return only Top 10 to the Mini App. Bound stored names and photo URLs so the 2 MB per-value TBC storage limit is respected.
4. **No SQLite fallback in production.** If the TBC webhook is unavailable, leaderboard writes/reads fail explicitly instead of silently appearing to persist in ephemeral storage.
5. **Render bot polling is disabled.** Keep its lightweight health service if needed, but it must never call `delete_webhook` or `getUpdates`. TBC re-registers its webhook after polling is disabled.
6. **Prepared sharing remains on Render.** The Share API can continue calling `savePreparedInlineMessage` and `sendMessage` with its protected bot token; those Bot API methods do not alter the webhook.

## Score integrity

Telegram `initData` proves the Telegram user identity, not that the browser game score was earned legitimately. The Render-to-TBC HMAC protects the backend bridge from forged external writes, but it does not make the original client score server-authoritative. Keep responses explicitly marked `client-reported` and `verified: false`; never imply competitive anti-cheat or use scores for prizes. Strict integer/range checks, Telegram identity validation, rate limits, short-lived signed bridge requests, and bounded storage reduce abuse without making a false security claim.

## Compatibility and preservation

- Keep the current Mini App URL, bot username, short name, existing TBC commands, inline sharing, and native `shareMessage` behavior.
- Do not change the main TBC bot token or create a second bot.
- Do not expose the shared secret, webhook URL, or Telegram bot token in GitHub files or frontend assets.
- No Supabase project or paid Render storage is introduced.

## Acceptance criteria

- Existing TBC commands remain unchanged and working.
- TBC webhook signature validation rejects missing/invalid signatures.
- TBC health and leaderboard webhook requests return structured JSON.
- User personal bests and bounded per-game Top 100 survive Render redeploys because they live in TBC storage.
- Render Share API validates `initData`, calls TBC for leaderboard state, and fails closed if TBC is unavailable.
- Render's main bot service no longer polls Telegram or deletes TBC's webhook.
- CI tests cover HMAC request construction, failure paths, strict score validation, TBC storage response handling, and polling-disabled mode.
- GitHub Pages and both Render services deploy successfully; TBC webhook is re-registered and its command errors are clear.
