"""HTTP-only Telegram Mini App API. It never polls Telegram or changes the bot webhook."""
from __future__ import annotations

import hashlib
import hmac
import json
import logging
import os
import re
import time
import uuid
from urllib.parse import parse_qsl

from aiohttp import ClientSession, ClientTimeout, web

LOG = logging.getLogger("mega-arcade-share-api")
GAMES = {
    "tanks": ("Cyber Tanks", "очк."),
    "snake": ("Snake", "очк."),
    "flapper": ("Neon Flapper", "очк."),
    "invaders": ("Neon Invaders", "очк."),
    "cubehole": ("Cube Hole", "очк."),
    "memory": ("Memory", "очк."),
    "g2048": ("2048", "очк."),
    "colorsort": ("Color Sort", "ур."),
    "stack": ("Stack", "блок."),
    "skyjumper": ("Sky Jumper", "м"),
    "runner": ("Neon Runner", "м"),
    "basement": ("Basement Escape", "ур."),
    "ghosthunt": ("Ghost Hunter", "волн"),
    "tactics": ("Neon Tactics", "побед"),
    "drift": ("Neon Drift", "очк."),
}
MAX_SCORE = 1_000_000_000
MAX_INIT_AGE = 86_400
MAX_RATE_KEYS = 5_000

SETTINGS = web.AppKey("settings", dict)
ORIGINS = web.AppKey("origins", set)
TBC_CALL = web.AppKey("tbc_call", object)
SUBMIT_RATE = web.AppKey("submit_rate", dict)
TG_CALL = web.AppKey("telegram_call", object)
SESSION = web.AppKey("http_session", object)
PREP_RATE = web.AppKey("prepare_rate", dict)
NOTIFY_RATE = web.AppKey("notify_rate", dict)


def validate_init_data(raw: str, token: str, *, now: int | None = None) -> dict | None:
    """Verify Telegram Mini App initData; never trust initDataUnsafe on the server."""
    if not raw or len(raw) > 8192 or not token:
        return None
    try:
        pairs = parse_qsl(raw, keep_blank_values=True, strict_parsing=True)
        if len({key for key, _ in pairs}) != len(pairs):
            return None
        values = dict(pairs)
        received = values.pop("hash", "")
        auth_date = int(values.get("auth_date", "0"))
        current = int(time.time()) if now is None else int(now)
        age = current - auth_date
        if not received or auth_date <= 0 or age > MAX_INIT_AGE or age < -60:
            return None
        check = "\n".join(f"{key}={value}" for key, value in sorted(values.items()))
        secret = hmac.new(b"WebAppData", token.encode(), hashlib.sha256).digest()
        expected = hmac.new(secret, check.encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(expected, received):
            return None
        user_raw = values.get("user")
        if not user_raw:
            return None
        user = json.loads(user_raw)
        if not isinstance(user, dict) or type(user.get("id")) is not int or user["id"] <= 0:
            return None
        values["user"] = user
        return values
    except (ValueError, TypeError, json.JSONDecodeError):
        return None


def parse_score(raw: object, *, allow_zero: bool) -> int:
    """Accept only JSON integers; never silently truncate floats or accept booleans."""
    if type(raw) is not int:
        raise ValueError("score must be an integer")
    minimum = 0 if allow_zero else 1
    if not minimum <= raw <= MAX_SCORE:
        raise ValueError("score is outside the allowed range")
    return raw


def rate_limit_entry(limits: dict, key: object, now: float, window: int) -> list[float]:
    """Return a user's active timestamps while keeping the per-process map bounded."""
    active = [stamp for stamp in limits.get(key, []) if now - stamp < window]
    if active:
        limits[key] = active
    else:
        limits.pop(key, None)
    if key not in limits and len(limits) >= MAX_RATE_KEYS:
        stale = [candidate for candidate, stamps in limits.items()
                 if not stamps or now - stamps[-1] >= window]
        for candidate in stale:
            limits.pop(candidate, None)
        if len(limits) >= MAX_RATE_KEYS:
            oldest = min(limits, key=lambda candidate: limits[candidate][-1])
            limits.pop(oldest, None)
    return limits.setdefault(key, [])


def notification_allowed(limits: dict, key: object, now: float, window: int = 60) -> bool:
    """Apply a bounded per-user/game notification cooldown."""
    previous = limits.get(key)
    if previous is not None and now - previous < window:
        return False
    limits.pop(key, None)
    if key not in limits and len(limits) >= MAX_RATE_KEYS:
        stale = [candidate for candidate, stamp in limits.items() if now - stamp >= window]
        for candidate in stale:
            limits.pop(candidate, None)
        if len(limits) >= MAX_RATE_KEYS:
            oldest = min(limits, key=limits.get)
            limits.pop(oldest, None)
    limits[key] = now
    return True


def build_deep_link(game: str, score: int, username: str, short_name: str) -> str:
    username = username.strip().lstrip("@")
    short_name = short_name.strip()
    if game not in GAMES or not 0 <= score <= MAX_SCORE:
        raise ValueError("Invalid game or score")
    if not re.fullmatch(r"[A-Za-z0-9_]{5,32}", username):
        raise ValueError("BOT_USERNAME is missing or invalid")
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,64}", short_name):
        raise ValueError("APP_SHORT_NAME is missing or invalid")
    payload = f"g_{game}_{score}" if score else f"game_{game}"
    return f"https://t.me/{username}/{short_name}?startapp={payload}"


def build_prepared_result(user: dict, game: str, score: int, username: str, short_name: str) -> dict:
    title, unit = GAMES[game]
    name = " ".join(str(user.get("first_name") or user.get("username") or "Игрок").split())[:64] or "Игрок"
    if score:
        message = (
            f"🏆 {name} бросает тебе вызов!\n"
            f"🎮 Игра: «{title}»\n⭐ Результат: {score} {unit}\n\nСможешь побить результат?"
        )
    else:
        message = f"🎮 {name} приглашает тебя сыграть в «{title}» в MEGA ARCADE!"
    return {
        "type": "article",
        "id": f"share_{game}_{score}_{uuid.uuid4().hex[:12]}",
        "title": f"{title}: {score}" if score else title,
        "description": "Бросить вызов другу" if score else "Пригласить в игру",
        "input_message_content": {"message_text": message},
        "reply_markup": {"inline_keyboard": [[{
            "text": "🎮 Играть",
            "url": build_deep_link(game, score, username, short_name),
        }]]},
    }


def sign_tbc_payload(payload: dict, secret: str) -> tuple[str, str]:
    """Serialize a stable JSON body and sign it for the TBC webhook."""
    body = json.dumps(payload, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
    signature = hmac.new(secret.encode("utf-8"), body.encode("utf-8"), hashlib.sha256).hexdigest()
    return body, signature


async def tbc_webhook_call(session: ClientSession, url: str, secret: str, payload: dict) -> dict:
    """Call the TBC webhook and unwrap its platform response envelope."""
    request_payload = dict(payload)
    request_payload["timestamp"] = int(time.time())
    body, signature = sign_tbc_payload(request_payload, secret)
    async with session.post(
        url,
        data=body.encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "X-Mega-Arcade-Signature": signature,
        },
    ) as response:
        envelope = await response.json(content_type=None)
        if response.status >= 400 or not isinstance(envelope, dict) or not envelope.get("ok"):
            raise RuntimeError("TBC webhook transport failed")
        result = envelope.get("result")
        if not isinstance(result, dict) or not result.get("ok"):
            raise RuntimeError("TBC webhook rejected the request")
        return result


async def request_tbc(request: web.Request, payload: dict) -> dict:
    settings = request.app[SETTINGS]
    url = settings.get("tbc_score_webhook_url", "")
    secret = settings.get("tbc_api_secret", "")
    if not url or not secret:
        raise RuntimeError("TBC leaderboard backend is not configured")
    return await request.app[TBC_CALL](request.app[SESSION], url, secret, payload)


async def telegram_call(session: ClientSession, token: str, method: str, payload: dict) -> dict:
    url = f"https://api.telegram.org/bot{token}/{method}"
    async with session.post(url, json=payload) as response:
        data = await response.json(content_type=None)
        if response.status >= 400 or not isinstance(data, dict) or not data.get("ok"):
            reason = data.get("description", "Telegram API error") if isinstance(data, dict) else "Telegram API error"
            raise RuntimeError(str(reason)[:200])
        result = data.get("result")
        if not isinstance(result, dict):
            raise RuntimeError("Telegram API returned no result object")
        return result


@web.middleware
async def cors(request: web.Request, handler):
    origin = request.headers.get("Origin")
    allowed = request.app[ORIGINS]
    if origin and origin not in allowed:
        return web.json_response({"ok": False, "error": "origin_not_allowed"}, status=403)
    if request.method == "OPTIONS":
        response = web.Response(status=204)
    else:
        try:
            response = await handler(request)
        except web.HTTPException as exc:
            response = web.json_response({"ok": False, "error": exc.reason}, status=exc.status)
        except Exception:
            LOG.exception("Unhandled request error")
            response = web.json_response({"ok": False, "error": "internal_error"}, status=500)
    response.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
    response.headers["Access-Control-Allow-Headers"] = "Content-Type"
    response.headers["Access-Control-Max-Age"] = "600"
    if origin and origin in allowed:
        response.headers["Access-Control-Allow-Origin"] = origin
        response.headers["Vary"] = "Origin"
    return response


def require_settings(request: web.Request) -> dict:
    settings = request.app[SETTINGS]
    if not settings["bot_token"]:
        raise web.HTTPServiceUnavailable(text="BOT_TOKEN is not configured")
    return settings


async def health(request: web.Request) -> web.Response:
    settings = request.app[SETTINGS]
    configured = bool(settings.get("tbc_score_webhook_url") and settings.get("tbc_api_secret"))
    return web.json_response({
        "ok": True,
        "service": "mega-arcade-share-api",
        "leaderboard_backend": "telebot_creator",
        "leaderboard_configured": configured,
    })


async def options(_: web.Request) -> web.Response:
    return web.Response(status=204)


async def prepare_share(request: web.Request) -> web.Response:
    settings = require_settings(request)
    try:
        body = await request.json()
        if not isinstance(body, dict):
            raise ValueError("JSON object required")
        init = validate_init_data(str(body.get("initData", "")), settings["bot_token"])
        game = str(body.get("game", ""))
        score = parse_score(body.get("score", 0), allow_zero=True)
    except (ValueError, TypeError, json.JSONDecodeError):
        return web.json_response({"ok": False, "error": "bad_request"}, status=400)
    if init is None:
        return web.json_response({"ok": False, "error": "bad_init_data"}, status=401)
    if game not in GAMES or not 0 <= score <= MAX_SCORE:
        return web.json_response({"ok": False, "error": "bad_game_or_score"}, status=400)

    uid = int(init["user"]["id"])
    now = time.monotonic()
    limits = request.app[PREP_RATE]
    user_stamps = rate_limit_entry(limits, uid, now, 60)
    if len(user_stamps) >= 20:
        return web.json_response({"ok": False, "error": "rate_limited"}, status=429)
    user_stamps.append(now)

    try:
        prepared = await request.app[TG_CALL](
            request.app[SESSION], settings["bot_token"], "savePreparedInlineMessage",
            {
                "user_id": uid,
                "result": build_prepared_result(
                    init["user"], game, score, settings["bot_username"], settings["app_short_name"]
                ),
                "allow_user_chats": True,
                "allow_bot_chats": False,
                "allow_group_chats": True,
                "allow_channel_chats": True,
            },
        )
        message_id = prepared.get("id")
        if not isinstance(message_id, str) or not message_id:
            raise RuntimeError("No prepared message id returned")
    except Exception as exc:
        LOG.warning("Telegram savePreparedInlineMessage failed: %s", str(exc)[:200])
        return web.json_response({"ok": False, "error": "telegram_refused"}, status=502)
    return web.json_response({"ok": True, "id": message_id, "expiration_date": prepared.get("expiration_date")})


async def submit_result(request: web.Request) -> web.Response:
    settings = require_settings(request)
    try:
        body = await request.json()
        if not isinstance(body, dict):
            raise ValueError("JSON object required")
        init = validate_init_data(str(body.get("initData", "")), settings["bot_token"])
        game = str(body.get("game", ""))
        score = parse_score(body.get("score", -1), allow_zero=False)
    except (ValueError, TypeError, json.JSONDecodeError):
        return web.json_response({"ok": False, "error": "bad_request"}, status=400)
    if init is None:
        return web.json_response({"ok": False, "error": "bad_init_data"}, status=401)
    if game not in GAMES or not 0 < score <= MAX_SCORE:
        return web.json_response({"ok": False, "error": "bad_game_or_score"}, status=400)

    user = init["user"]
    uid = int(user["id"])
    name = " ".join(str(user.get("first_name") or user.get("username") or "Игрок").split())[:64]
    now = time.monotonic()
    submit_stamps = rate_limit_entry(request.app[SUBMIT_RATE], uid, now, 60)
    if len(submit_stamps) >= 10:
        return web.json_response({"ok": False, "error": "rate_limited"}, status=429)
    submit_stamps.append(now)

    try:
        stored = await request_tbc(request, {
            "action": "submit",
            "user_id": uid,
            "game": game,
            "score": score,
            "name": name,
            "photo": str(user.get("photo_url") or ""),
        })
    except Exception as exc:
        LOG.warning("TBC leaderboard submit failed: %s", str(exc)[:160])
        return web.json_response({"ok": False, "error": "tbc_unavailable"}, status=502)

    is_record = bool(stored.get("record"))
    best = stored.get("best", score)
    if type(best) is not int or best < score:
        best = score
    if not is_record:
        return web.json_response({
            "ok": True, "record": False, "best": best,
            "verified": False, "verification": "client-reported",
        })

    notify_key = (uid, game)
    now = time.monotonic()
    notifications = request.app[NOTIFY_RATE]
    sent = False
    if notification_allowed(notifications, notify_key, now):
        title, unit = GAMES[game]
        deep_link = build_deep_link(game, score, settings["bot_username"], settings["app_short_name"])
        try:
            await request.app[TG_CALL](
                request.app[SESSION], settings["bot_token"], "sendMessage",
                {
                    "chat_id": uid,
                    "text": f"🏆 {name} установил новый рекорд в «{title}»: {score} {unit}!\nСможешь побить?",
                    "reply_markup": {"inline_keyboard": [[{"text": "🎮 Играть", "url": deep_link}]]},
                },
            )
            sent = True
        except Exception as exc:
            LOG.info("Record notice not sent to user %s: %s", uid, str(exc)[:160])
    return web.json_response({
        "ok": True, "record": True, "sent": sent, "best": best,
        "verified": False, "verification": "client-reported",
    })


async def leaderboard(request: web.Request) -> web.Response:
    settings = require_settings(request)
    current_user = None
    if request.method == "POST":
        try:
            body = await request.json()
            if not isinstance(body, dict):
                raise ValueError("JSON object required")
            game = str(body.get("game", ""))
            init = validate_init_data(str(body.get("initData", "")), settings["bot_token"])
        except (ValueError, TypeError, json.JSONDecodeError):
            return web.json_response({"ok": False, "error": "bad_request"}, status=400)
        if init is None:
            return web.json_response({"ok": False, "error": "bad_init_data"}, status=401)
        current_user = int(init["user"]["id"])
    else:
        game = request.query.get("game", "")
    if game not in GAMES:
        return web.json_response({"ok": False, "error": "bad_game"}, status=400)
    try:
        stored = await request_tbc(request, {
            "action": "leaderboard",
            "game": game,
            "current_user": current_user,
        })
    except Exception as exc:
        LOG.warning("TBC leaderboard read failed: %s", str(exc)[:160])
        return web.json_response({"ok": False, "error": "tbc_unavailable"}, status=502)
    top = stored.get("top", [])
    if not isinstance(top, list):
        top = []
    return web.json_response({
        "ok": True, "game": game,
        "verified": False, "verification": "client-reported",
        "top": top[:10],
    })


async def create_http_session(app: web.Application) -> None:
    app[SESSION] = ClientSession(timeout=ClientTimeout(total=20, connect=8))


async def close_http_session(app: web.Application) -> None:
    session = app.get(SESSION)
    if session and not session.closed:
        await session.close()


def create_app(settings: dict | None = None, *, telegram_request=None, tbc_request=None) -> web.Application:
    env = os.environ
    config = settings or {
        "bot_token": env.get("BOT_TOKEN", "").strip(),
        "bot_username": env.get("BOT_USERNAME", "SupersabeGame").strip().lstrip("@"),
        "app_short_name": env.get("APP_SHORT_NAME", "play").strip(),
        "allowed_origins": env.get("ALLOWED_ORIGINS", "https://vitaliiprudnikov771-png.github.io"),
        "tbc_score_webhook_url": env.get("TBC_SCORE_WEBHOOK_URL", "").strip(),
        "tbc_api_secret": env.get("TBC_API_SECRET", "").strip(),
    }
    origins = {item.strip().rstrip("/") for item in config.get("allowed_origins", "").split(",") if item.strip()}
    app = web.Application(middlewares=[cors], client_max_size=16 * 1024)
    app[SETTINGS] = config
    app[ORIGINS] = origins
    app[TG_CALL] = telegram_request or telegram_call
    app[TBC_CALL] = tbc_request or tbc_webhook_call
    app[PREP_RATE] = {}
    app[SUBMIT_RATE] = {}
    app[NOTIFY_RATE] = {}
    if telegram_request is None:
        app.on_startup.append(create_http_session)
        app.on_cleanup.append(close_http_session)
    else:
        app[SESSION] = None
    app.router.add_get("/", health)
    app.router.add_get("/healthz", health)
    app.router.add_route("OPTIONS", "/{tail:.*}", options)
    app.router.add_post("/api/prepare-share", prepare_share)
    app.router.add_post("/api/result", submit_result)
    app.router.add_get("/api/leaderboard", leaderboard)
    app.router.add_post("/api/leaderboard", leaderboard)
    return app


def main() -> None:
    logging.basicConfig(
        level=os.getenv("LOG_LEVEL", "INFO").upper(),
        format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
    )
    web.run_app(create_app(), host="0.0.0.0", port=int(os.getenv("PORT", "10000")))


if __name__ == "__main__":
    main()
