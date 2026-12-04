from __future__ import annotations

import json
import re
from collections.abc import AsyncIterator
from urllib.parse import urlsplit

import httpx

from .config import LLMConfig

MARKER = re.compile(r"<<<\s*JSON\s*>>>", re.IGNORECASE)
FENCE = re.compile(r"^```(?:json)?\s*|\s*```$", re.IGNORECASE)


class LLMError(Exception):
    def __init__(self, message: str, status: int | None = None) -> None:
        super().__init__(message)
        self.status = status


def _safe(text: str, secret: str) -> str:
    cleaned = text.replace(secret, "***") if secret else text
    return " ".join(cleaned.split())[:400]


def extract_json_object(text: str) -> dict:
    match = MARKER.search(text)
    chunk = text[match.end() :] if match else text
    chunk = FENCE.sub("", chunk.strip()).strip()
    obj = _first_object(chunk)
    if obj is None:
        obj = _first_object(_relax(chunk))
    if not isinstance(obj, dict):
        raise ValueError("Модель не вернула JSON-объект после рассуждения.")
    return obj


def _relax(text: str) -> str:
    return re.sub(r",\s*([}\]])", r"\1", text)


def _first_object(chunk: str) -> dict | None:
    decoder = json.JSONDecoder()
    for index, char in enumerate(chunk):
        if char != "{":
            continue
        try:
            obj, _ = decoder.raw_decode(chunk[index:])
        except json.JSONDecodeError:
            continue
        if isinstance(obj, dict):
            return obj
    return None


def _piece(value: object) -> str:
    if isinstance(value, str):
        return value
    if isinstance(value, list):
        parts: list[str] = []
        for item in value:
            if isinstance(item, str):
                parts.append(item)
            elif isinstance(item, dict):
                text = item.get("text") or item.get("content") or ""
                if isinstance(text, str):
                    parts.append(text)
        return "".join(parts)
    return ""


async def stream_chat(config: LLMConfig, messages: list[dict[str, str]], max_tokens: int) -> AsyncIterator[str]:
    bodies = [
        {
            "model": config.model,
            "messages": messages,
            "temperature": 0.2,
            "stream": True,
            "max_tokens": max_tokens,
        },
        {"model": config.model, "messages": messages, "stream": True},
    ]
    last_error: LLMError | None = None
    for index, body in enumerate(bodies):
        try:
            async for token in _stream(config, body):
                yield token
            return
        except LLMError as exc:
            last_error = exc
            if exc.status == 400 and index == 0:
                continue
            raise
    if last_error:
        raise last_error


async def _stream(config: LLMConfig, body: dict) -> AsyncIterator[str]:
    headers = {
        "Authorization": f"Bearer {config.api_key}",
        "Content-Type": "application/json",
        "Accept": "text/event-stream",
    }
    timeout = httpx.Timeout(20.0, read=180.0)
    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            async with client.stream("POST", config.url, headers=headers, json=body) as response:
                if response.status_code >= 400:
                    raw = (await response.aread()).decode("utf-8", errors="replace")
                    message = _provider_message(raw) or f"API ответил {response.status_code}."
                    raise LLMError(_safe(message, config.api_key), response.status_code)
                content_type = response.headers.get("content-type", "")
                if "application/json" in content_type and "event-stream" not in content_type:
                    raw = (await response.aread()).decode("utf-8", errors="replace")
                    text = _json_content(raw)
                    if text:
                        yield text
                    return
                async for line in response.aiter_lines():
                    stripped = line.strip()
                    if stripped in {"data: [DONE]", "data:[DONE]"}:
                        return
                    token = _sse_token(line, config.api_key)
                    if token:
                        yield token
    except LLMError:
        raise
    except httpx.HTTPError as exc:
        host = urlsplit(config.url).netloc or "API"
        raise LLMError(f"Не удалось связаться с API ({host}): {exc.__class__.__name__}.") from exc


def _provider_message(raw: str) -> str:
    try:
        payload = json.loads(raw)
    except json.JSONDecodeError:
        return raw
    error = payload.get("error")
    if isinstance(error, dict):
        return str(error.get("message") or error)
    if isinstance(error, str):
        return error
    return raw


def _json_content(raw: str) -> str:
    try:
        payload = json.loads(raw)
    except json.JSONDecodeError:
        return ""
    choices = payload.get("choices") or []
    if not choices:
        return ""
    message = choices[0].get("message") or {}
    return _piece(message.get("content"))


def _sse_token(line: str, secret: str) -> str:
    stripped = line.strip()
    if not stripped.startswith("data:"):
        return ""
    data = stripped[5:].strip()
    if not data or data == "[DONE]":
        return ""
    try:
        payload = json.loads(data)
    except json.JSONDecodeError:
        return ""
    error = payload.get("error")
    if error:
        if isinstance(error, dict):
            message = str(error.get("message") or error)
        else:
            message = str(error)
        raise LLMError(_safe(message, secret))
    choices = payload.get("choices") or []
    if not choices:
        return ""
    delta = choices[0].get("delta") or {}
    content = _piece(delta.get("content"))
    if content:
        return content
    reasoning = delta.get("reasoning_content") or delta.get("reasoning")
    return _piece(reasoning)
