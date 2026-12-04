from __future__ import annotations

import logging
import os
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

REPO_ROOT = Path(__file__).resolve().parents[2]
BACKEND_ROOT = Path(__file__).resolve().parents[1]


def load_local_env() -> None:
    for path in (REPO_ROOT / ".env", BACKEND_ROOT / ".env"):
        if not path.is_file():
            continue
        for raw in path.read_text(encoding="utf-8").splitlines():
            line = raw.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            key = key.strip()
            value = value.strip().strip('"').strip("'")
            if key and key not in os.environ:
                os.environ[key] = value


load_local_env()

log = logging.getLogger("druglight")

# Только петлевые адреса. Публичный хост не подменяется.
_LOOPBACK_HOSTS = frozenset({"localhost", "127.0.0.1", "::1"})

PRESET_MODELS = {
    "gpt-4.1": "gpt-4.1",
    "claude": "claude-sonnet-4-5",
    "qwen": "qwen-plus",
}


@dataclass
class LLMConfig:
    url: str
    api_key: str
    model: str
    error: str = ""

    @property
    def ok(self) -> bool:
        return self.error == ""


def catalog_path() -> Path:
    override = os.getenv("DRUGLIGHT_CATALOG_PATH", "").strip()
    if override:
        return Path(override).expanduser()
    named = REPO_ROOT / "Базы данных_БИОСБОРКА.xlsx"
    if named.is_file():
        return named
    matches = sorted(REPO_ROOT.glob("*БИОСБОРКА*.xlsx"))
    if matches:
        return matches[0]
    raise FileNotFoundError(
        "Файл источников БИОСБОРКА не лежит в корне проекта. Положите «Базы данных_БИОСБОРКА.xlsx» "
        "или задайте DRUGLIGHT_CATALOG_PATH."
    )


def running_in_docker() -> bool:
    flag = os.getenv("DRUGLIGHT_IN_DOCKER", "").strip().lower()
    if flag in {"1", "true", "yes", "on"}:
        return True
    return Path("/.dockerenv").is_file()


def _rewrite_loopback(url: str) -> str:
    """В контейнере localhost — это сам контейнер. Вызов уходит на хост."""
    if not url or not running_in_docker():
        return url
    parts = urlsplit(url)
    host = (parts.hostname or "").rstrip(".").lower()
    if host not in _LOOPBACK_HOSTS:
        return url
    port = parts.port
    auth = ""
    if parts.username:
        auth = parts.username
        if parts.password is not None:
            auth += ":" + parts.password
        auth += "@"
    netloc = f"{auth}host.docker.internal"
    if port is not None:
        netloc += f":{port}"
    rewritten = urlunsplit((parts.scheme, netloc, parts.path, parts.query, parts.fragment))
    if rewritten != url:
        log.info(
            "адрес модели: %s заменён на host.docker.internal%s",
            host,
            f":{port}" if port else "",
        )
    return rewritten


def resolve_url(endpoint: str) -> str:
    raw = (endpoint or "").strip() or os.getenv("DRUGLIGHT_API_BASE", "").strip()
    if not raw:
        return ""
    raw = raw.rstrip("/")
    if not raw.endswith("/chat/completions"):
        raw = raw + "/chat/completions"
    return _rewrite_loopback(raw)


def resolve_key(api_key: str) -> str:
    return (api_key or "").strip() or os.getenv("DRUGLIGHT_API_KEY", "").strip()


def resolve_model(model: str, custom_model: str) -> str:
    label = (model or "").strip()
    custom = (custom_model or "").strip()
    folded = label.lower()
    if label == "Своя":
        return custom or os.getenv("DRUGLIGHT_MODEL", "").strip()
    if folded in {"", "grok"}:
        return os.getenv("DRUGLIGHT_MODEL", "").strip() or "grok-3"
    if folded == "локальная":
        return os.getenv("DRUGLIGHT_LOCAL_MODEL", "").strip() or "local"
    if folded in PRESET_MODELS:
        return PRESET_MODELS[folded]
    return label


def resolve_llm(endpoint: str, model: str, custom_model: str, api_key: str) -> LLMConfig:
    url = resolve_url(endpoint)
    key = resolve_key(api_key)
    name = resolve_model(model, custom_model)
    if not url:
        return LLMConfig(
            "",
            key,
            name,
            "Не задан API-эндпоинт. Укажите его в пульте или в переменной DRUGLIGHT_API_BASE.",
        )
    if not key:
        return LLMConfig(
            url,
            "",
            name,
            "Не задан API-ключ. Укажите его в пульте или в переменной DRUGLIGHT_API_KEY.",
        )
    if not name:
        return LLMConfig(url, key, "", "Не задано имя модели. Выберите модель в пульте или задайте DRUGLIGHT_MODEL.")
    return LLMConfig(url, key, name, "")


def llm_is_configured() -> bool:
    return bool(resolve_url("") and resolve_key(""))
