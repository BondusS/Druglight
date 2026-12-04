from __future__ import annotations

import re
import zipfile
import xml.etree.ElementTree as ET
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from .config import catalog_path

NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
MAIN = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
URL_RE = re.compile(r"https?://[^\s<>\"']+")
TOKEN_RE = re.compile(r"[a-zа-я0-9]{4,}", re.IGNORECASE)

ALIAS_GROUPS = [
    ["CDE", "China Drug Trials / CDE", "China Drug Trials"],
    ["Verified Clinical Benefit (FDA)", "FDA — Verified Clinical Benefit", "FDA - Verified Clinical Benefit"],
    ["CNIPA", "CNIPA — China National Intellectual Property Administration"],
    ["CNKI", "CNKI — China National Knowledge Infrastructure"],
]

STOP = {
    "этот",
    "эта",
    "это",
    "для",
    "при",
    "или",
    "как",
    "что",
    "все",
    "после",
    "перед",
    "между",
    "только",
    "заболевание",
    "пациент",
    "пациентов",
    "терапия",
    "лечение",
}


def norm(value: str) -> str:
    text = value.lower().replace("ё", "е").replace("—", " ").replace("–", " ")
    text = re.sub(r"[^a-z0-9а-я]+", " ", text, flags=re.IGNORECASE)
    return re.sub(r"\s+", " ", text).strip()


def slugify(value: str) -> str:
    text = norm(value).replace(" ", "-").strip("-")
    return text[:48].strip("-") or "row"


def clip(text: str, limit: int) -> str:
    compact = " ".join(text.split())
    if len(compact) <= limit:
        return compact
    return compact[: limit - 1].rstrip() + "…"


def country_name(value: str) -> str:
    key = norm(value)
    return {
        "usa": "США",
        "сша": "США",
        "япония": "Япония",
        "китай": "Китай",
    }.get(key, value.strip())


def clean_url(url: str) -> str:
    trimmed = url.rstrip(").,;]")
    parts = urlsplit(trimmed)
    query = [(key, item) for key, item in parse_qsl(parts.query, keep_blank_values=True) if not key.lower().startswith("utm_")]
    return urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(query), ""))


def urls_from(text: str) -> list[str]:
    found: list[str] = []
    for raw in URL_RE.findall(text):
        url = clean_url(raw)
        if url and url not in found:
            found.append(url)
    return found


def same_source(left: str, right: str) -> bool:
    a, b = norm(left), norm(right)
    if not a or not b:
        return False
    if a == b:
        return True
    for group in ALIAS_GROUPS:
        names = [norm(item) for item in group]
        if a in names and b in names:
            return True
    shorter, longer = (a, b) if len(a) <= len(b) else (b, a)
    return len(shorter) >= 12 and longer.startswith(shorter)


def join_unique(parts: list[str]) -> str:
    seen: list[str] = []
    for part in parts:
        text = " ".join(part.split())
        if text and text not in seen:
            seen.append(text)
    return "; ".join(seen)


@dataclass
class FieldGuide:
    name: str
    what: str


@dataclass
class SourceRow:
    row_id: str
    country: str
    kind: str
    name: str
    role: str = ""
    priority: int | None = None
    why_include: str = ""
    contains: str = ""
    urls: list[str] = field(default_factory=list)
    notes: str = ""

    def compact(self) -> str:
        links = " ".join(self.urls)
        priority = "" if self.priority is None else str(self.priority)
        columns = [
            self.row_id,
            self.country,
            clip(self.kind, 80),
            self.name,
            clip(self.role, 120),
            priority,
            clip(self.contains, 420),
            clip(links, 320),
            clip(self.notes, 220),
        ]
        return "\t".join(columns)

    def prompt_block(self) -> str:
        links = "\n".join(f"  - {url}" for url in self.urls) or "  - прямой ссылки в строке нет"
        priority = "—" if self.priority is None else str(self.priority)
        return "\n".join(
            [
                f"row_id: {self.row_id}",
                f"СТРАНА: {self.country or '—'}",
                f"ТИП: {self.kind or '—'}",
                f"НАЗВАНИЕ: {self.name}",
                f"Роль в радаре: {self.role or '—'}",
                f"Приоритет: {priority}",
                f"Почему включить: {self.why_include or '—'}",
                f"Что можно найти: {clip(self.contains, 900) or '—'}",
                f"Примечание: {clip(self.notes, 400) or '—'}",
                f"ССЫЛКИ:\n{links}",
            ]
        )


@dataclass
class Catalog:
    path: Path
    rows: list[SourceRow]
    fields: list[FieldGuide]

    def __post_init__(self) -> None:
        self.by_id = {row.row_id: row for row in self.rows}

    def row_named(self, name: str) -> SourceRow | None:
        exact = [row for row in self.rows if norm(row.name) == norm(name)]
        if exact:
            return exact[0]
        partial = [row for row in self.rows if norm(name) in norm(row.name) or same_source(row.name, name)]
        partial.sort(key=lambda row: len(row.name))
        return partial[0] if partial else None


def _column(ref: str) -> tuple[int, int]:
    match = re.match(r"([A-Z]+)(\d+)", ref)
    if not match:
        return 0, 0
    column = 0
    for char in match.group(1):
        column = column * 26 + (ord(char) - 64)
    return column, int(match.group(2))


def _shared_strings(book: zipfile.ZipFile) -> list[str]:
    if "xl/sharedStrings.xml" not in book.namelist():
        return []
    root = ET.fromstring(book.read("xl/sharedStrings.xml"))
    values: list[str] = []
    for item in root.findall("m:si", NS):
        texts = [node.text or "" for node in item.iter(MAIN + "t")]
        values.append("".join(texts).replace("\u00a0", " "))
    return values


def _sheet_grid(book: zipfile.ZipFile, sheet: str, strings: list[str]) -> dict[int, dict[int, str]]:
    root = ET.fromstring(book.read(f"xl/worksheets/{sheet}"))
    rows: dict[int, dict[int, str]] = {}
    for cell in root.findall(".//m:c", NS):
        ref = cell.attrib.get("r")
        if not ref:
            continue
        column, row = _column(ref)
        kind = cell.attrib.get("t")
        value_node = cell.find("m:v", NS)
        inline = cell.find("m:is", NS)
        text = ""
        if kind == "s" and value_node is not None and value_node.text:
            index = int(value_node.text)
            text = strings[index] if 0 <= index < len(strings) else ""
        elif kind == "inlineStr" and inline is not None:
            text = "".join(node.text or "" for node in inline.iter(MAIN + "t"))
        elif value_node is not None and value_node.text and kind != "e":
            text = value_node.text
        text = text.replace("\u00a0", " ").strip()
        if text:
            rows.setdefault(row, {})[column] = text
    return rows


def _blank_row(country: str, kind: str, name: str) -> SourceRow:
    return SourceRow(row_id="", country=country_name(country), kind=kind.strip(), name=name.strip())


def _absorb_link(row: SourceRow, text: str, notes: list[str]) -> None:
    urls = urls_from(text)
    if urls:
        for url in urls:
            if url not in row.urls:
                row.urls.append(url)
        return
    cleaned = " ".join(text.split())
    if cleaned and norm(cleaned) not in {"открыть", "ссылки"}:
        notes.append(cleaned)


def _parse_sheet1(grid: dict[int, dict[int, str]]) -> list[SourceRow]:
    country = ""
    kind = ""
    current: SourceRow | None = None
    notes: list[str] = []
    finds: list[str] = []
    rows: list[SourceRow] = []

    def flush() -> None:
        nonlocal current, notes, finds
        if current and current.name:
            current.contains = join_unique(finds)
            current.notes = join_unique(notes)
            rows.append(current)
        current = None
        notes = []
        finds = []

    for index in sorted(grid):
        if index == 1:
            continue
        cells = grid[index]
        if 2 in cells:
            country = cells[2]
        if 4 in cells:
            kind = cells[4]
        if 6 in cells:
            flush()
            current = _blank_row(country, kind, cells[6])
        if current is None:
            continue
        if 8 in cells:
            _absorb_link(current, cells[8], notes)
        if 10 in cells:
            finds.append(cells[10])
        if 11 in cells:
            notes.append(cells[11])
    flush()
    return [row for row in rows if norm(row.name) not in {"название", ""}]


def _parse_sheet2_rows(grid: dict[int, dict[int, str]]) -> list[SourceRow]:
    country = ""
    rows: list[SourceRow] = []
    for index in range(3, 19):
        cells = grid.get(index, {})
        if 2 in cells:
            country = cells[2]
        name = cells.get(3, "").strip()
        if not name or norm(name) == "база данных":
            continue
        row = _blank_row(country, "", name)
        row.role = cells.get(6, "").strip()
        row.contains = cells.get(5, "").strip()
        _absorb_link(row, cells.get(4, ""), [])
        rows.append(row)
    return rows


def _parse_priorities(grid: dict[int, dict[int, str]]) -> list[tuple[int, str, str]]:
    items: list[tuple[int, str, str]] = []
    for index in range(22, 28):
        cells = grid.get(index, {})
        name = cells.get(3, "").strip()
        if not name:
            continue
        try:
            priority = int(float(cells.get(2, "")))
        except ValueError:
            continue
        items.append((priority, name, cells.get(4, "").strip()))
    return items


def _parse_fields(grid: dict[int, dict[int, str]]) -> list[FieldGuide]:
    fields: list[FieldGuide] = []
    for index in range(31, 42):
        cells = grid.get(index, {})
        name = cells.get(2, "").strip()
        what = cells.get(4, "").strip()
        if name and what and norm(name) != "поле":
            fields.append(FieldGuide(name, what))
    return fields


def _merge(base: list[SourceRow], extra: list[SourceRow]) -> list[SourceRow]:
    for incoming in extra:
        match = next((row for row in base if same_source(row.name, incoming.name)), None)
        if match is None:
            base.append(incoming)
            continue
        if not match.country:
            match.country = incoming.country
        if not match.kind:
            match.kind = incoming.kind
        if not match.role:
            match.role = incoming.role
        match.contains = join_unique([match.contains, incoming.contains])
        match.notes = join_unique([match.notes, incoming.notes])
        for url in incoming.urls:
            if url not in match.urls:
                match.urls.append(url)
    return base


def _apply_priorities(rows: list[SourceRow], priorities: list[tuple[int, str, str]]) -> None:
    for priority, name, why in priorities:
        parts = [part.strip() for part in name.split(",") if part.strip()]
        for part in parts:
            matches = [row for row in rows if same_source(row.name, part)]
            if not matches:
                continue
            matches.sort(key=lambda row: len(norm(row.name)))
            target = matches[0]
            if target.priority is None or priority < target.priority:
                target.priority = priority
                target.why_include = why


def _assign_ids(rows: list[SourceRow]) -> None:
    used: set[str] = set()
    for row in rows:
        base = slugify(row.name)
        ident = base
        number = 2
        while ident in used:
            ident = f"{base[:40].strip('-')}-{number}"
            number += 1
        used.add(ident)
        row.row_id = ident


def load_catalog(path: Path | None = None) -> Catalog:
    source = path or catalog_path()
    if not source.is_file():
        raise FileNotFoundError(f"Файл источников БИОСБОРКА не найден: {source}")
    with zipfile.ZipFile(source) as book:
        strings = _shared_strings(book)
        sheet1 = _sheet_grid(book, "sheet1.xml", strings)
        sheet2 = _sheet_grid(book, "sheet2.xml", strings)
    rows = _merge(_parse_sheet1(sheet1), _parse_sheet2_rows(sheet2))
    _apply_priorities(rows, _parse_priorities(sheet2))
    _assign_ids(rows)
    rows.sort(key=lambda row: (row.priority is None, row.priority or 99, row.country, row.name))
    fields = _parse_fields(sheet2)
    if not rows:
        raise RuntimeError(f"В {source.name} не разобрано ни одной строки источника.")
    return Catalog(source, rows, fields)


def context_for_query(catalog: Catalog, query: str, budget: int = 28000) -> tuple[list[SourceRow], str]:
    rows = catalog.rows
    blob = "\n".join(row.compact() for row in rows)
    if len(blob) <= budget:
        return (
            rows,
            "Таблица источников короткая, ключевой предфильтр её не режет. Источники и кандидатов выбирает модель.",
        )
    tokens = [token for token in TOKEN_RE.findall(norm(query)) if token not in STOP]

    def score(row: SourceRow) -> int:
        hay = norm(" ".join([row.country, row.kind, row.name, row.role, row.contains, row.notes, row.why_include]))
        return sum(1 for token in tokens if token in hay)

    def primary(row: SourceRow) -> bool:
        if row.priority is not None and row.priority <= 3:
            return True
        return "поиск кандидат" in norm(f"{row.role} {row.why_include}")

    picked: list[SourceRow] = []
    seen: set[str] = set()

    def take(row: SourceRow) -> None:
        if row.row_id not in seen:
            picked.append(row)
            seen.add(row.row_id)

    for row in rows:
        if primary(row):
            take(row)
    ranked = sorted(rows, key=score, reverse=True)
    for row in ranked:
        if score(row) > 0:
            take(row)
        if len(picked) >= 24:
            break
    if len(picked) < 8:
        for row in rows:
            take(row)
            if len(picked) >= 12:
                break
    note = (
        f"Ключевой предфильтр оставил {len(picked)} из {len(rows)} строк "
        "(приоритетные реестры и совпадение слов запроса). Итоговый отбор делает модель, не поиск по словам."
    )
    return picked, note
