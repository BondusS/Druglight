"""Druglight API.

Запуск из каталога backend:
  python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
"""

from __future__ import annotations

import json
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from . import config  # noqa: F401  — подхватывает .env
from .catalog import Catalog, context_for_query, load_catalog
from .config import llm_is_configured, resolve_llm
from .llm import LLMError, extract_json_object, stream_chat
from .mapping import candidates_from_llm, card_for_prompt, dossier_from_llm, rows_for_candidate
from .prompts import analysis_messages, search_messages

log = logging.getLogger("druglight")


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    logging.basicConfig(level=logging.INFO)
    catalog = load_catalog()
    _app.state.catalog = catalog
    log.info("источники БИОСБОРКА: %s строк из %s", len(catalog.rows), catalog.path.name)
    yield


app = FastAPI(title="Druglight", version="0.2.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=r"https?://(localhost|127\.0\.0\.1)(:\d+)?",
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


class SearchIn(BaseModel):
    disease: str
    endpoint: str = ""
    model: str = "Grok"
    custom_model: str = ""
    api_key: str = ""
    instructions: str = ""


class AnalyzeIn(SearchIn):
    candidate: dict[str, Any] = Field(default_factory=dict)


def sse(event: str, data: object) -> str:
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    return f"event: {event}\ndata: {payload}\n\n"


def stream(generator: AsyncIterator[str]) -> StreamingResponse:
    return StreamingResponse(
        generator,
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@app.get("/")
def root() -> dict[str, object]:
    return {
        "ok": True,
        "service": "Druglight API",
        "message": (
            "API запущен. Это не интерфейс. "
            "Docker: http://127.0.0.1:8080 . "
            "Локальный Vite: http://127.0.0.1:5173 ."
        ),
        "ui": "http://127.0.0.1:8080",
        "health": "/api/health",
    }


@app.get("/api/health")
def health() -> dict[str, object]:
    catalog: Catalog = app.state.catalog
    return {
        "ok": True,
        "catalog_rows": len(catalog.rows),
        "catalog_file": catalog.path.name,
        "llm_configured": llm_is_configured(),
    }


@app.post("/api/search")
def search(body: SearchIn) -> StreamingResponse:
    return stream(_search(body, app.state.catalog))


@app.post("/api/analyze")
def analyze(body: AnalyzeIn) -> StreamingResponse:
    return stream(_analyze(body, app.state.catalog))


async def _search(body: SearchIn, catalog: Catalog) -> AsyncIterator[str]:
    yield _pad()
    disease = body.disease.strip()
    rows, note = context_for_query(catalog, disease)
    yield sse(
        "tool",
        {
            "id": "load-catalog",
            "act": 1,
            "name": "load_catalog",
            "detail": "БИОСБОРКА, без эмбеддингов",
            "status": "running",
            "result": "",
        },
    )
    yield sse(
        "tool",
        {
            "id": "load-catalog",
            "act": 1,
            "name": "load_catalog",
            "detail": "БИОСБОРКА, без эмбеддингов",
            "status": "done",
            "result": f"Файл «{catalog.path.name}». Строк источников: {len(catalog.rows)}, в запрос уходит {len(rows)}. {note}",
        },
    )
    if not disease:
        yield sse("error", {"message": "Введите заболевание."})
        yield sse("done", {})
        return
    llm = resolve_llm(body.endpoint, body.model, body.custom_model, body.api_key)
    if not llm.ok:
        yield sse("error", {"message": llm.error})
        yield sse("done", {})
        return
    yield sse(
        "tool",
        {
            "id": "match-candidates",
            "act": 1,
            "name": "match_candidates",
            "detail": f"модель {llm.model} выбирает row_id и кандидатов",
            "status": "running",
            "result": "",
        },
    )
    messages = search_messages(catalog, rows, disease, body.instructions)
    chunks: list[str] = []
    try:
        async for token in stream_chat(llm, messages, max_tokens=2800):
            chunks.append(token)
            yield sse("token", {"id": "search-reason", "act": 1, "text": token})
    except LLMError as exc:
        log.warning("поиск: %s", exc)
        yield sse(
            "tool",
            {
                "id": "match-candidates",
                "act": 1,
                "name": "match_candidates",
                "detail": f"модель {llm.model} выбирает row_id и кандидатов",
                "status": "done",
                "result": "Вызов модели не удался.",
            },
        )
        yield sse("error", {"message": str(exc)})
        yield sse("done", {})
        return
    try:
        payload = extract_json_object("".join(chunks))
        candidates, summary = candidates_from_llm(payload, catalog)
    except ValueError as exc:
        yield sse(
            "tool",
            {
                "id": "match-candidates",
                "act": 1,
                "name": "match_candidates",
                "detail": f"модель {llm.model} выбирает row_id и кандидатов",
                "status": "done",
                "result": "Ответ не разобран как JSON.",
            },
        )
        yield sse("error", {"message": str(exc)})
        yield sse("done", {})
        return
    yield sse(
        "tool",
        {
            "id": "match-candidates",
            "act": 1,
            "name": "match_candidates",
            "detail": f"модель {llm.model} выбирает row_id и кандидатов",
            "status": "done",
            "result": summary,
        },
    )
    yield sse("candidates", {"candidates": candidates})
    yield sse("done", {})


async def _analyze(body: AnalyzeIn, catalog: Catalog) -> AsyncIterator[str]:
    yield _pad()
    candidate = body.candidate if isinstance(body.candidate, dict) else {}
    name = str(candidate.get("name") or "").strip()
    if not name:
        yield sse("error", {"message": "Не передан выбранный кандидат."})
        yield sse("done", {})
        return
    rows = rows_for_candidate(catalog, candidate)
    yield sse("prompt", {"id": "analysis-prompt", "act": 2, "blocks": 5})
    yield sse(
        "tool",
        {
            "id": "assemble-context",
            "act": 2,
            "name": "assemble_context",
            "detail": "карточка, строки источников, схема JSON",
            "status": "done",
            "result": (
                f"В промпт вошли карточка «{name}», строк источников: {len(rows)}, "
                "схема досье и два примера JSON. Упаковки и выручку считает калькулятор, не модель."
            ),
        },
    )
    llm = resolve_llm(body.endpoint, body.model, body.custom_model, body.api_key)
    if not llm.ok:
        yield sse("error", {"message": llm.error})
        yield sse("done", {})
        return
    yield sse(
        "tool",
        {
            "id": "analyze-candidate",
            "act": 2,
            "name": "analyze_candidate",
            "detail": f"модель {llm.model}, направленное рассуждение и JSON",
            "status": "running",
            "result": "",
        },
    )
    messages = analysis_messages(
        catalog,
        rows,
        body.disease,
        body.instructions,
        card_for_prompt(candidate),
    )
    chunks: list[str] = []
    try:
        async for token in stream_chat(llm, messages, max_tokens=3600):
            chunks.append(token)
            yield sse("token", {"id": "analysis-reason", "act": 2, "text": token})
    except LLMError as exc:
        log.warning("разбор: %s", exc)
        yield sse(
            "tool",
            {
                "id": "analyze-candidate",
                "act": 2,
                "name": "analyze_candidate",
                "detail": f"модель {llm.model}, направленное рассуждение и JSON",
                "status": "done",
                "result": "Вызов модели не удался.",
            },
        )
        yield sse("error", {"message": str(exc)})
        yield sse("done", {})
        return
    try:
        payload = extract_json_object("".join(chunks))
        dossier, demand = dossier_from_llm(payload)
    except ValueError as exc:
        yield sse(
            "tool",
            {
                "id": "analyze-candidate",
                "act": 2,
                "name": "analyze_candidate",
                "detail": f"модель {llm.model}, направленное рассуждение и JSON",
                "status": "done",
                "result": "Ответ не разобран как JSON.",
            },
        )
        yield sse("error", {"message": str(exc)})
        yield sse("done", {})
        return
    action = dossier.get("baseAction", "watch")
    yield sse(
        "tool",
        {
            "id": "analyze-candidate",
            "act": 2,
            "name": "analyze_candidate",
            "detail": f"модель {llm.model}, направленное рассуждение и JSON",
            "status": "done",
            "result": f"Досье собрано. Предложенное действие до порога калькулятора: {action}.",
        },
    )
    yield sse("dossier", {"dossier": dossier, "demand": demand})
    yield sse("done", {})


def _pad() -> str:
    return ": " + (" " * 2048) + "\n\n"
