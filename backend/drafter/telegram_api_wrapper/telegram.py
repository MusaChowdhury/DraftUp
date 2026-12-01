from __future__ import annotations

import time
from enum import Enum

import httpx
from pydantic import BaseModel

from drafter.telegram_api_wrapper.utils import MessageWithHeading, chunk_message
from shared import get_redis_lock


class ParseMode(str, Enum):
    MARKDOWN = "MarkdownV2"
    HTML = "HTML"
    PLAIN = "PLAIN"


class TelegramMessageResult(BaseModel):
    message_id: int
    chat_id: int


def delete_message(
    bot_token: str,
    chat_id: str,
    message_id: int,
    timeout: int = 10,
) -> bool:
    url = f"https://api.telegram.org/bot{bot_token}/deleteMessage"
    payload = {
        "chat_id": chat_id,
        "message_id": message_id,
    }
    dynamic_lock_name = f"{bot_token}:{chat_id}"

    with get_redis_lock(dynamic_lock_name, blocking=True):
        # to respect telegram limit
        time.sleep(1)

        response = httpx.post(url, json=payload, timeout=timeout)
        response.raise_for_status()
        data = response.json()
        return data.get("ok", False)


def send_message(
    bot_token: str,
    chat_id: str,
    message: str | list[MessageWithHeading],
    parse_mode: ParseMode = ParseMode.PLAIN,
) -> list[TelegramMessageResult]:
    delay: float = 1.0

    chunks = chunk_message(message)

    dynamic_lock_name = f"{bot_token}:{chat_id}"

    with get_redis_lock(
        dynamic_lock_name,
        expire_seconds=30,
        blocking=True,
    ) as lock:
        results: list[TelegramMessageResult] = []

        for chunk in chunks:
            payload: dict = {"chat_id": chat_id, "text": chunk}

            if parse_mode and parse_mode != ParseMode.PLAIN:
                payload["parse_mode"] = parse_mode.value

            url = f"https://api.telegram.org/bot{bot_token}/sendMessage"
            response = httpx.post(url, json=payload, timeout=30)
            response.raise_for_status()
            data = response.json()
            result = data["result"]

            results.append(
                TelegramMessageResult(
                    message_id=result["message_id"],
                    chat_id=result["chat"]["id"],
                )
            )

            lock.extend(10)

            # to respect telegram limit
            time.sleep(delay)

        return results
