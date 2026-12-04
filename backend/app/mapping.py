from __future__ import annotations

import re
from typing import Any

from .catalog import Catalog, SourceRow, norm, slugify

ACTIONS = {"develop", "license", "manufacture", "watch", "lower"}
ACTION_ALIASES = {
    "собственная разработка": "develop",
    "разработка": "develop",
    "develop": "develop",
    "лицензирование": "license",
    "лицензия": "license",
    "license": "license",
    "производство": "manufacture",
    "manufacture": "manufacture",
    "наблюдать": "watch",
    "watch": "watch",
    "снизить приоритет": "lower",
    "lower": "lower",
}
STANCES = {"держит", "ограничивает", "пусто", "снижает"}
AXIS_TITLES = [
    "Клинические данные",
    "Конкуренты",
    "Российская практика",
    "Возможности компании",
]
REVISION = (
    "Если выручка нейтрального сценария ниже 15 млн ₽ или год выхода позже 2027, "
    "разработка, лицензия или производство становятся «наблюдать». Порог считает калькулятор."
)

TEACHING = {
    "eligible": 1000,
    "access": 0.6,
    "months": 6,
    "packsPerMonth": 1,
    "price": 40000,
    "share": 0.2,
    "launchYear": 2026,
}


def pick(data: dict[str, Any], *keys: str, default: Any = None) -> Any:
    for key in keys:
        if key in data and data[key] is not None:
            return data[key]
    return default


def string_list(value: Any, limit: int = 8) -> list[str]:
    if value is None:
        return []
    if isinstance(value, str):
        items = [value]
    elif isinstance(value, list):
        items = value
    else:
        return []
    out: list[str] = []
    for item in items:
        if isinstance(item, str) and item.strip():
            out.append(clip_text(item, 500))
        elif isinstance(item, dict):
            text = item.get("text") or item.get("note") or item.get("label") or item.get("finding")
            if isinstance(text, str) and text.strip():
                out.append(clip_text(text, 500))
    return out[:limit]


def clip_text(value: Any, limit: int) -> str:
    text = " ".join(str(value).split())
    if len(text) <= limit:
        return text
    return text[: limit - 1].rstrip() + "…"


def as_number(value: Any, default: float) -> float:
    if isinstance(value, bool) or value is None:
        return default
    if isinstance(value, (int, float)):
        return float(value)
    text = str(value).strip().replace(" ", "").replace(",", ".").replace("%", "")
    match = re.search(r"-?\d+(?:\.\d+)?", text)
    if not match:
        return default
    return float(match.group(0))


def fraction(value: Any, default: float, upper: float = 1.0) -> float:
    number = as_number(value, default)
    if number > 1:
        number = number / 100
    return min(upper, max(0.0, number))


def modality_of(value: Any, name: str) -> str:
    text = norm(f"{value or ''} {name}")
    if "клеточ" in text or "cell" in text or "car-t" in text or "car t" in text:
        return "Клеточный продукт"
    return "Молекула"


def action_of(value: Any) -> str:
    text = norm(str(value or ""))
    if text in ACTION_ALIASES:
        return ACTION_ALIASES[text]
    for alias, action in ACTION_ALIASES.items():
        if alias in text:
            return action
    return "watch"


def stance_of(value: Any) -> str:
    text = norm(str(value or ""))
    if text in STANCES:
        return text
    if "сниж" in text:
        return "снижает"
    if "огранич" in text:
        return "ограничивает"
    if "держ" in text or "поддерж" in text:
        return "держит"
    return "пусто"


def empty_dossier() -> dict[str, Any]:
    return {
        "cohort": "Досье соберётся после выбора карточки.",
        "regimen": "Схема ещё не разобрана.",
        "evidence": "Эффект и номера исследований появятся после разбора. Идентификатор не подставляется, пока его нет в выбранном источнике.",
        "demandNote": "Входы спроса задаст разбор. Упаковки и выручку считает калькулятор.",
        "hypothesis": "Гипотеза появится после разбора.",
        "gaps": ["Разбор кандидата ещё не выполнен."],
        "assumptions": [],
        "axes": [
            {"title": title, "finding": "Разбор ещё не выполнен.", "stance": "пусто"} for title in AXIS_TITLES
        ],
        "aliasNote": "Повтор имени схлопывается на выдаче.",
        "studyQuestion": "Пока не разобрано, повтор это записи или другое исследование.",
        "patientsQuestion": "Пока не разобрано, для какой группы результат и какие альтернативы есть в РФ.",
        "rightsQuestion": "Пока не разобрано, кому принадлежат права и когда возможен запуск.",
        "baseAction": "watch",
        "basis": "Карточка собрана моделью по выбранным источникам. Рекомендация ещё не сформулирована.",
        "risk": "Эффект, права и идентификаторы ещё не разобраны.",
        "revisionText": REVISION,
    }


def teaching_demand(note: str) -> dict[str, Any]:
    return {
        **TEACHING,
        "eligibleNote": note,
    }


def _source_ref(row: SourceRow) -> dict[str, str]:
    if row.urls:
        return {"kind": "link", "label": row.name, "url": row.urls[0]}
    return {"kind": "gap", "label": row.name, "note": "Прямой ссылки в строке источника нет."}


def _rows_by_ids(catalog: Catalog, raw_ids: Any) -> list[SourceRow]:
    if isinstance(raw_ids, str):
        raw_ids = [raw_ids]
    if not isinstance(raw_ids, list):
        return []
    rows: list[SourceRow] = []
    for item in raw_ids:
        row = catalog.by_id.get(str(item).strip())
        if row and row not in rows:
            rows.append(row)
    return rows


def candidates_from_llm(payload: dict[str, Any], catalog: Catalog) -> tuple[list[dict[str, Any]], str]:
    raw_candidates = pick(payload, "candidates", "кандидаты", default=[])
    if isinstance(raw_candidates, dict):
        raw_candidates = [raw_candidates]
    if not isinstance(raw_candidates, list):
        raw_candidates = []
    reasons = pick(payload, "reasons", "причины", default={})
    if not isinstance(reasons, dict):
        reasons = {}
    picked_ids = pick(payload, "picked_row_ids", "pickedRowIds", "row_ids", "sources", default=[])
    picked_rows = _rows_by_ids(catalog, picked_ids)
    unknown = []
    if isinstance(picked_ids, list):
        unknown = [str(item) for item in picked_ids if str(item) not in catalog.by_id]

    cards: list[dict[str, Any]] = []
    used_ids: set[str] = set()
    seen_names: set[str] = set()
    for raw in raw_candidates:
        if not isinstance(raw, dict):
            continue
        name = clip_text(pick(raw, "name", "имя", default=""), 160)
        if not name or norm(name) in seen_names:
            continue
        seen_names.add(norm(name))
        source_rows = _rows_by_ids(catalog, pick(raw, "source_row_ids", "sourceRowIds", "row_ids", default=[]))
        if not source_rows:
            source_rows = picked_rows[:1]
        gap_note = clip_text(pick(raw, "gap_note", "gapNote", default=""), 400)
        source: dict[str, str]
        extra: list[dict[str, str]] = []
        if source_rows:
            source = _source_ref(source_rows[0])
            extra = [_source_ref(row) for row in source_rows[1:3]]
        else:
            source = {
                "kind": "gap",
                "label": "Источник не указан",
                "note": gap_note or "Модель не привязала кандидата к строке источника.",
            }
        if gap_note and source_rows:
            extra.append({"kind": "gap", "label": "Что проверить", "note": gap_note})
        ident = slugify(name) or "candidate"
        base = ident
        number = 2
        while ident in used_ids:
            ident = f"{base[:40].strip('-')}-{number}"
            number += 1
        used_ids.add(ident)
        code = pick(raw, "code", "код", default=None)
        code_text = clip_text(code, 80) if isinstance(code, str) and code.strip() else None
        badge = pick(raw, "badge", default=None)
        badge_text = clip_text(badge, 80) if isinstance(badge, str) and badge.strip() else None
        cards.append(
            {
                "id": ident,
                "rank": len(cards) + 1,
                "name": name,
                "code": code_text,
                "modality": modality_of(pick(raw, "modality", "модальность"), name),
                "mechanism": clip_text(pick(raw, "mechanism", "механизм", default="Механизм нужно уточнить по выбранному источнику."), 300),
                "mechanismNote": clip_text(
                    pick(
                        raw,
                        "mechanism_note",
                        "mechanismNote",
                        default="Что взято из знания модели, а что нужно сверить в источнике, модель не разделила.",
                    ),
                    500,
                ),
                "phase": clip_text(pick(raw, "phase", "фаза", default="Фазу нужно проверить в выбранном источнике."), 180),
                "geography": clip_text(pick(raw, "geography", "география", default=source_rows[0].country if source_rows else "—"), 80),
                "cohortLine": clip_text(pick(raw, "cohort_line", "cohortLine", default="Когорта запроса. Критерии включения нужно сверить в источнике."), 300),
                "signal": clip_text(
                    pick(
                        raw,
                        "signal",
                        "сигнал",
                        default="Приоритет задан по заболеванию и выбранному источнику.",
                    ),
                    400,
                ),
                "why": clip_text(pick(raw, "why", "почему", default="Модель предложила кандидата и указала, где его искать."), 500),
                "badge": badge_text,
                "source": source,
                "extraSources": extra,
                "sourceRowIds": [row.row_id for row in source_rows],
                "demand": teaching_demand(
                    "Черновые входы до разбора досье. Это допущение, не наблюдение регистра."
                ),
                "dossier": empty_dossier(),
            }
        )
        if len(cards) == 5:
            break

    reason_bits: list[str] = []
    for row in picked_rows[:8]:
        because = reasons.get(row.row_id) or reasons.get(row.name) or row.role
        reason_bits.append(f"{row.name}: {clip_text(because, 140)}".strip())
    if unknown:
        reason_bits.append("Неизвестные row_id отброшены: " + ", ".join(unknown[:6]))
    summary = " ".join(reason_bits).strip() or "Модель не назвала источники."
    summary = clip_text(f"{summary} Кандидатов: {len(cards)}.", 700)
    return cards, summary


def rows_for_candidate(catalog: Catalog, candidate: dict[str, Any]) -> list[SourceRow]:
    rows = _rows_by_ids(catalog, candidate.get("sourceRowIds"))
    if rows:
        return rows
    labels: list[str] = []
    source = candidate.get("source")
    if isinstance(source, dict):
        labels.append(str(source.get("label") or ""))
    extras = candidate.get("extraSources")
    if isinstance(extras, list):
        for extra in extras:
            if isinstance(extra, dict):
                labels.append(str(extra.get("label") or ""))
    for label in labels:
        for row in catalog.rows:
            if row.name and row.name in label and row not in rows:
                rows.append(row)
                break
    return rows


def _axis(raw: Any, title: str) -> dict[str, str]:
    if isinstance(raw, dict):
        finding = clip_text(pick(raw, "finding", "вывод", "text", default=""), 500)
        stance = stance_of(pick(raw, "stance", "позиция", default=""))
        found_title = clip_text(pick(raw, "title", "ось", default=title), 80)
        if not finding:
            finding = "Модель не заполнила ось."
            stance = "пусто"
        return {"title": found_title or title, "finding": finding, "stance": stance}
    if isinstance(raw, str) and raw.strip():
        return {"title": title, "finding": clip_text(raw, 500), "stance": "пусто"}
    return {"title": title, "finding": "Модель не заполнила ось.", "stance": "пусто"}


def _align_axes(raw: Any) -> list[dict[str, str]]:
    items = raw if isinstance(raw, list) else []
    by_title: dict[str, Any] = {}
    ordered: list[Any] = []
    for item in items:
        if isinstance(item, dict):
            title = norm(str(item.get("title") or item.get("ось") or ""))
            by_title[title] = item
        ordered.append(item)
    axes: list[dict[str, str]] = []
    for title in AXIS_TITLES:
        key = norm(title)
        match = by_title.get(key)
        if match is None:
            for raw_title, item in by_title.items():
                if key in raw_title or raw_title in key:
                    match = item
                    break
        axes.append(_axis(match, title))
    return axes


def dossier_from_llm(payload: dict[str, Any]) -> tuple[dict[str, Any], dict[str, Any]]:
    assumptions = string_list(pick(payload, "assumptions", "допущения"))
    demand_raw = pick(payload, "demand", "спрос", default={})
    if not isinstance(demand_raw, dict):
        demand_raw = {}
    eligible = int(round(as_number(pick(demand_raw, "eligible", "подходящие", default=TEACHING["eligible"]), TEACHING["eligible"])))
    eligible = min(1_000_000, max(10, eligible))
    months = int(round(as_number(pick(demand_raw, "months", "месяцы", default=TEACHING["months"]), TEACHING["months"])))
    months = min(24, max(1, months))
    packs = as_number(
        pick(demand_raw, "packs_per_month", "packsPerMonth", default=TEACHING["packsPerMonth"]),
        float(TEACHING["packsPerMonth"]),
    )
    packs = min(4.0, max(0.25, packs))
    price = int(round(as_number(pick(demand_raw, "price", "цена", default=TEACHING["price"]), TEACHING["price"])))
    price = min(500_000, max(1_000, price))
    year_raw = as_number(pick(demand_raw, "launch_year", "launchYear", "год", default=TEACHING["launchYear"]), TEACHING["launchYear"])
    year = int(round(year_raw))
    if year < 2025 or year > 2030:
        assumptions.append(f"Модель указала год выхода {year}. В слайдер поставлен край диапазона 2025–2030.")
        year = min(2030, max(2025, year))
    note = clip_text(pick(demand_raw, "eligible_note", "eligibleNote", default=""), 400)
    if "допущ" not in note.lower():
        suffix = "Численность — допущение учебного контура. В выбранном источнике её нужно проверить отдельно."
        note = f"{note} {suffix}".strip()
    demand = {
        "eligible": eligible,
        "access": fraction(pick(demand_raw, "access", "доступ", default=TEACHING["access"]), TEACHING["access"]),
        "months": months,
        "packsPerMonth": packs if packs != int(packs) else int(packs),
        "price": price,
        "share": fraction(pick(demand_raw, "share", "доля", default=TEACHING["share"]), TEACHING["share"], upper=0.95),
        "launchYear": year,
        "eligibleNote": note,
    }
    gaps = string_list(pick(payload, "gaps", "пробелы"))
    action = action_of(pick(payload, "base_action", "baseAction", "action", default="watch"))
    if action not in ACTIONS:
        action = "watch"
    dossier = {
        "cohort": clip_text(pick(payload, "cohort", "когорта", default=""), 900) or "Когорту нужно сверить в выбранном источнике.",
        "regimen": clip_text(pick(payload, "regimen", "схема", default=""), 900) or "Схему нужно смотреть в выбранном источнике.",
        "evidence": clip_text(pick(payload, "evidence", "доказательства", default=""), 900)
        or "Числовой эффект нужно проверить в выбранном источнике. Пустота здесь — не ноль.",
        "demandNote": clip_text(pick(payload, "demand_note", "demandNote", default=""), 700)
        or "Годовой объём ниже задан как допущение. Упаковки и выручку считает калькулятор.",
        "hypothesis": clip_text(pick(payload, "hypothesis", "гипотеза", default=""), 900) or "Наблюдать, пока эффект и права не проверены в источнике.",
        "gaps": gaps[:8],
        "assumptions": assumptions[:8] or ["Входы спроса — допущение учебного контура. Численность нужно сверить отдельно."],
        "axes": _align_axes(pick(payload, "axes", "оси", default=[])),
        "aliasNote": clip_text(pick(payload, "alias_note", "aliasNote", default=""), 400)
        or "Второе имя в строке источника не приведено. Известный алиас — один кандидат.",
        "studyQuestion": clip_text(pick(payload, "study_question", "studyQuestion", default=""), 500)
        or "Повтор записи или другое исследование различают по номеру в выбранном источнике.",
        "patientsQuestion": clip_text(pick(payload, "patients_question", "patientsQuestion", default=""), 500)
        or "Группу и альтернативы в РФ нужно сверять в источнике и в практике РФ.",
        "rightsQuestion": clip_text(pick(payload, "rights_question", "rightsQuestion", default=""), 500)
        or "Правообладателя, территорию и срок запуска нужно выяснить. В ответ их не подставляют.",
        "baseAction": action,
        "basis": clip_text(pick(payload, "basis", "основание", default=""), 700)
        or "Основание опирается на роль выбранного источника, не на выдуманный номер реестра.",
        "risk": clip_text(pick(payload, "risk", "риск", default=""), 500) or "Идентификатор, численность и права выбранным источником не подтверждены.",
        "revisionText": clip_text(pick(payload, "revision_text", "revisionText", default=""), 500) or REVISION,
    }
    return dossier, demand


def card_for_prompt(candidate: dict[str, Any]) -> dict[str, Any]:
    keep = [
        "id",
        "name",
        "code",
        "modality",
        "mechanism",
        "mechanismNote",
        "phase",
        "geography",
        "cohortLine",
        "signal",
        "why",
        "badge",
        "source",
        "extraSources",
        "sourceRowIds",
    ]
    card: dict[str, Any] = {}
    for key in keep:
        value = candidate.get(key)
        if value not in (None, "", [], {}):
            card[key] = value
    return card
