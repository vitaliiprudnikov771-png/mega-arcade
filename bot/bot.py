from __future__ import annotations

import asyncio
import logging
import os
import re
from typing import Optional

GAME_TITLES = {
    "basement": "Basement Escape",
    "colorsort": "Color Sort",
    "cubehole": "Cube Hole",
    "drift": "Neon Drift",
    "flapper": "Flapper",
    "g2048": "2048",
    "ghosthunt": "Ghost Hunt",
    "invaders": "Space Invaders",
    "memory": "Memory",
    "runner": "Runner",
    "skyjumper": "Sky Jumper",
    "snake": "Snake",
    "stack": "Stack",
    "tactics": "Tactics",
    "tanks": "Tanks",
}

DEFAULT_BOT_USERNAME = "SupersabeGame"
DEFAULT_APP_SHORT_NAME = "play"
BOT_CATALOG_SUMMARY = "15 игр в одном приложении"
LOGGER = logging.getLogger("mega_arcade_bot")


def telegram_polling_enabled(value: str | None = None) -> bool:
    """Return whether this process may own Telegram getUpdates/webhook state."""
    configured = os.getenv("BOT_POLLING_ENABLED", "true") if value is None else value
    return str(configured).strip().lower() not in {"0", "false", "off", "no", "disabled"}


def parse_inline_payload(query: str) -> Optional[tuple[str, int]]:
    """Parse the same payload formats produced by share.js."""
    value = query.strip().lower()

    score_match = re.fullmatch(r"g_([a-z0-9_-]+)_([0-9]{1,15})", value)
    if score_match:
        game_id, score_text = score_match.groups()
        score = int(score_text)
    else:
        game_match = re.fullmatch(r"game_([a-z0-9_-]+)", value)
        if not game_match:
            return None
        game_id = game_match.group(1)
        score = 0

    if game_id not in GAME_TITLES:
        return None
    return game_id, score


def build_mini_app_url(game_id: str, score: int) -> str:
    username = os.getenv("BOT_USERNAME", DEFAULT_BOT_USERNAME).strip().lstrip("@")
    short_name = os.getenv("APP_SHORT_NAME", DEFAULT_APP_SHORT_NAME).strip()

    if not re.fullmatch(r"[A-Za-z0-9_]{5,32}", username):
        raise ValueError("BOT_USERNAME must be a valid Telegram bot username")
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,64}", short_name):
        raise ValueError("APP_SHORT_NAME contains unsupported characters")
    if game_id not in GAME_TITLES or score < 0:
        raise ValueError("Unknown game or invalid score")

    payload = f"g_{game_id}_{score}" if score > 0 else f"game_{game_id}"
    return f"https://t.me/{username}/{short_name}?startapp={payload}"


def build_result_text(game_id: str, score: int, player_name: str = "Игрок") -> str:
    """Build the message that Telegram inserts when the inline result is selected."""
    title = GAME_TITLES[game_id]
    name = " ".join(player_name.split())[:64] or "Игрок"
    if score > 0:
        return (
            f"🏆 {name} бросает тебе вызов!\n"
            f"🎮 Игра: «{title}»\n"
            f"⭐ Рекорд: {score}\n\n"
            "Сможешь побить результат?"
        )
    return f"🎮 {name} приглашает тебя сыграть в «{title}» в MEGA ARCADE!"


async def health_handler(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
    """Tiny HTTP health endpoint so this process can also run as a Render Web Service."""
    try:
        await asyncio.wait_for(reader.readline(), timeout=4)
        while True:
            line = await asyncio.wait_for(reader.readline(), timeout=4)
            if line in (b"\r\n", b"\n", b""):
                break

        body = b'{"ok":true,"service":"mega-arcade-bot"}'
        response = (
            b"HTTP/1.1 200 OK\r\n"
            b"Content-Type: application/json; charset=utf-8\r\n"
            + f"Content-Length: {len(body)}\r\n".encode("ascii")
            + b"Connection: close\r\n\r\n"
            + body
        )
        writer.write(response)
        await writer.drain()
    except (asyncio.TimeoutError, ConnectionError):
        pass
    finally:
        writer.close()
        try:
            await writer.wait_closed()
        except ConnectionError:
            pass


async def main() -> None:
    health_server = None
    port_value = os.getenv("PORT", "").strip()
    if port_value:
        port = int(port_value)
        health_server = await asyncio.start_server(
            health_handler,
            host="0.0.0.0",
            port=port,
        )
        LOGGER.info("Health endpoint listening on 0.0.0.0:%s", port)

    if not telegram_polling_enabled():
        LOGGER.info(
            "Telegram polling disabled; Telebot Creator owns Telegram updates."
        )
        try:
            await asyncio.Event().wait()
        finally:
            if health_server is not None:
                health_server.close()
                await health_server.wait_closed()
        return

    token = os.getenv("BOT_TOKEN", "").strip()
    if not token:
        if health_server is not None:
            health_server.close()
            await health_server.wait_closed()
        raise SystemExit("BOT_TOKEN environment variable is required")

    from aiogram import Bot, Dispatcher, Router
    from aiogram.types import (
        InlineKeyboardButton,
        InlineKeyboardMarkup,
        InlineQueryResultArticle,
        InputTextMessageContent,
    )

    bot = Bot(token=token)
    dispatcher = Dispatcher()
    router = Router()

    @router.inline_query()
    async def handle_inline_query(inline_query) -> None:
        parsed = parse_inline_payload(inline_query.query)
        results = []

        if parsed is not None:
            game_id, score = parsed
            title = GAME_TITLES[game_id]
            url = build_mini_app_url(game_id, score)
            player_name = getattr(inline_query.from_user, "full_name", None) or "Игрок"
            message = build_result_text(game_id, score, player_name)
            description = f"Результат: {score}" if score > 0 else "Открыть игру"

            results.append(
                InlineQueryResultArticle(
                    id=f"{game_id}-{score}",
                    title=f"🎮 {title}",
                    description=description,
                    input_message_content=InputTextMessageContent(
                        message_text=message
                    ),
                    reply_markup=InlineKeyboardMarkup(
                        inline_keyboard=[
                            [
                                InlineKeyboardButton(
                                    text="🎮 Играть",
                                    url=url,
                                )
                            ]
                        ]
                    ),
                )
            )

        await inline_query.answer(
            results,
            cache_time=0,
            is_personal=True,
        )

    dispatcher.include_router(router)

    try:
        await bot.delete_webhook(drop_pending_updates=True)
        LOGGER.info("Telegram inline bot polling started")
        await dispatcher.start_polling(
            bot,
            allowed_updates=dispatcher.resolve_used_update_types(),
        )
    finally:
        if health_server is not None:
            health_server.close()
            await health_server.wait_closed()
        await bot.session.close()


if __name__ == "__main__":
    logging.basicConfig(
        level=os.getenv("LOG_LEVEL", "INFO").upper(),
        format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
    )
    asyncio.run(main())
