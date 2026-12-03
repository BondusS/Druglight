import { HORIZON_YEAR, THRESHOLD_REVENUE, THRESHOLD_YEAR, formulaLines, scenariosOf, type DemandInputs } from "./calc";
import { formatPct, formatRub, slug, todayStamp } from "./format";
import { SNAPSHOTS } from "./periods";
import { ACTION_LABEL, type Decision } from "./recommend";
import type { Candidate, Period, SliderState, TranscriptItem } from "./types";

function quote(text: string): string {
  return text
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");
}

function sourceLine(candidate: Candidate): string[] {
  const refs = [candidate.source, ...candidate.extraSources];
  return refs.map((ref) => {
    if (ref.kind === "link") return `- [${ref.label}](${ref.url})`;
    return `- ${ref.label}: ${ref.note}`;
  });
}

export function buildReport(input: {
  disease: string;
  period: Period;
  candidate: Candidate;
  modelLabel: string;
  instructions: string;
  items: TranscriptItem[];
  demand: DemandInputs;
  defaults: SliderState;
  sliders: SliderState;
  decision: Decision;
}): string {
  const scenarios = scenariosOf(input.demand);
  const neutral = scenarios.find((item) => item.id === "neutral");
  const lines = neutral ? formulaLines(input.demand, neutral.result) : [];
  const recalculated =
    input.sliders.price !== input.defaults.price ||
    input.sliders.share !== input.defaults.share ||
    input.sliders.launchYear !== input.defaults.launchYear;

  const dialogue = input.items
    .map((item) => {
      if (item.kind === "reasoning") return `**Рассуждение**\n\n${item.text}`;
      if (item.kind === "tool") {
        const body = item.status === "done" ? item.result : "шаг не завершён";
        return `**Инструмент \`${item.name}\`**\n\n${item.detail}\n\n${body}`;
      }
      return "**Системный промпт**\n\nСобран структурированный JSON. Содержимое в отчёт не включается.";
    })
    .join("\n\n");

  const scenarioTable = [
    "| | Негативный | Нейтральный | Позитивный |",
    "| --- | --- | --- | --- |",
    `| Чистая цена | ${scenarios.map((item) => formatRub(item.price)).join(" | ")} |`,
    `| Доля назначений | ${scenarios.map((item) => formatPct(item.share)).join(" | ")} |`,
    `| Год выхода | ${scenarios.map((item) => String(item.launchYear)).join(" | ")} |`,
    `| Получат препарат | ${scenarios.map((item) => String(Math.round(item.result.treated * 10) / 10)).join(" | ")} |`,
    `| Упаковки в горизонте | ${scenarios.map((item) => String(Math.round(item.result.packs * 10) / 10)).join(" | ")} |`,
    `| Выручка компании | ${scenarios.map((item) => formatRub(item.result.revenue)).join(" | ")} |`,
  ].join("\n");

  const sections = [
    ["Когорта пациентов", input.candidate.dossier.cohort],
    ["Препарат и схема", input.candidate.dossier.regimen],
    ["Клинические доказательства", input.candidate.dossier.evidence],
    ["Годовая потребность в РФ", `${input.candidate.dossier.demandNote}\n\n${input.candidate.demand.eligibleNote}`],
    ["Продуктовая гипотеза", input.candidate.dossier.hypothesis],
  ];

  const axes = input.candidate.dossier.axes
    .map((axis) => `- **${axis.title}** (${axis.stance}). ${axis.finding}`)
    .join("\n");

  const instructionBlock = input.instructions.trim()
    ? `## Особые указания\n\nТекст из боковой панели, не содержимое скрытого JSON.\n\n${quote(input.instructions.trim())}`
    : "## Особые указания\n\nНе заданы.";

  return [
    "# Druglight — отчёт прогона",
    "",
    "Статус: завершён. Учебный контур, запрос в модель не отправлялся.",
    "",
    `- Заболевание: ${input.disease}`,
    `- Период: ${input.period.label}, ${input.period.range}`,
    `- Срезы: ${SNAPSHOTS.a} и ${SNAPSHOTS.b}`,
    `- Кандидат: ${input.candidate.name}${input.candidate.code ? ` (${input.candidate.code})` : ""}`,
    `- Модель, указанная в пульте: ${input.modelLabel}`,
    "",
    instructionBlock,
    "",
    "## Ход прогона",
    "",
    dialogue,
    "",
    "## Досье",
    "",
    ...sections.flatMap(([title, body]) => [`### ${title}`, "", body, ""]),
    "### Источники",
    "",
    ...sourceLine(input.candidate),
    "",
    "## Перспективность",
    "",
    "Оси не сложены в один балл.",
    "",
    axes,
    "",
    "## Потребность и выручка",
    "",
    `Горизонт: ${HORIZON_YEAR}. Год выхода не умножает цену.`,
    recalculated
      ? "Таблица ниже — текущий пересчёт слайдеров. Строка инструмента `calculate_demand` в ходе прогона — расчёт на исходных входах."
      : "Таблица совпадает с расчётом прогона.",
    "",
    ...lines.map((line) => `- ${line}`),
    "",
    scenarioTable,
    "",
    `Порог: выручка нейтрального сценария ниже ${formatRub(THRESHOLD_REVENUE)} или год выхода позже ${THRESHOLD_YEAR} переводит разработку, лицензию или производство в «наблюдать». Уже сниженный приоритет порог не поднимает.`,
    "",
    "## Рекомендация",
    "",
    `- Действие: ${ACTION_LABEL[input.decision.action]}`,
    `- Основание: ${input.decision.basis}`,
    `- Основной риск: ${input.decision.risk}`,
    `- Условие пересмотра: ${input.decision.revision}`,
    input.decision.tripped && input.decision.tripReason
      ? `- Порог сработал: ${input.decision.tripReason}`
      : "- Порог не сработал.",
    "",
    "## Пробелы",
    "",
    ...input.candidate.dossier.gaps.map((gap) => `- ${gap}`),
    "",
    "## Допущения",
    "",
    ...input.candidate.dossier.assumptions.map((item) => `- ${item}`),
    "",
  ].join("\n");
}

export function reportFilename(disease: string, candidate: string): string {
  return `druglight-${slug(disease)}-${slug(candidate)}-${todayStamp()}.md`;
}

export function downloadMarkdown(markdown: string, filename: string): void {
  const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
