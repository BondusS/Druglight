import { formulaLines, scenariosOf, type DemandInputs } from "./calc";
import { formatRub } from "./format";
import { SNAPSHOTS } from "./periods";
import { ACTION_LABEL, type Decision } from "./recommend";
import type { Candidate, Period, ScenarioBundle } from "./types";

export type ScriptStep =
  | { kind: "reasoning"; id: string; act: 1 | 2; text: string }
  | {
      kind: "tool";
      id: string;
      act: 1 | 2;
      name: string;
      detail: string;
      result: string;
      runMs: number;
    }
  | { kind: "prompt"; id: string; blocks: number };

export function buildAct1(bundle: ScenarioBundle, period: Period): ScriptStep[] {
  const windowText =
    period.id === "b"
      ? `Окно — только срез B, ${SNAPSHOTS.b}. Сравнение со срезом A не запускаю: событие между срезами в этом окне будет пробелом, не догадкой.`
      : `Окно ${period.range}. Срезы датированы отдельно: ${SNAPSHOTS.a} и ${SNAPSHOTS.b}.`;

  const names = bundle.candidates.map((item) => `${item.rank}. ${item.name}`).join("; ");

  return [
    {
      kind: "reasoning",
      id: "a1-think",
      act: 1,
      text: `Запрос: ${bundle.disease}. ${windowText} Ищу не сырой реестр, а карточки методологий, подходов и решений. Записи испытаний подтяну после поиска, по связям.`,
    },
    {
      kind: "tool",
      id: "a1-embed",
      act: 1,
      name: "embed_query",
      detail: "заболевание → вектор карточек",
      result: "Вектор запроса собран. Размерность учебного индекса обозначена, сам вектор не показывается.",
      runMs: 1100,
    },
    {
      kind: "tool",
      id: "a1-search",
      act: 1,
      name: "vector_search",
      detail: "три корпуса: методологии, подходы, решения",
      result:
        "Методологии: связать досье, четыре оси перспективности, упаковки и выручка. Подходы: механизм, модальность, линия, биомаркер. Решения: разработка, лицензия, производство, наблюдать, снизить приоритет.",
      runMs: 1600,
    },
    {
      kind: "tool",
      id: "a1-attach",
      act: 1,
      name: "attach_records",
      detail: period.id === "b" ? "только срез B, без дельты приоритета" : "срезы США, Японии и Китая, затем алиасы",
      result: `${bundle.searchNote} ${bundle.aliasNote} ${bundle.japanNote}`,
      runMs: 1500,
    },
    {
      kind: "tool",
      id: "a1-rank",
      act: 1,
      name: "rank_candidates",
      detail: "топ-5 после схлопывания алиасов",
      result: `${names}. ${bundle.rankNote}`,
      runMs: 1200,
    },
    {
      kind: "reasoning",
      id: "a1-close",
      act: 1,
      text: `${bundle.rankNote} Карточки ниже. Где запись реестра подтверждена, есть ссылка. Где её нет, это сказано прямо, без выдуманного номера.`,
    },
  ];
}

export function buildAct2(
  candidate: Candidate,
  instructions: string,
  blocks: number,
  input: DemandInputs,
  decision: Decision,
): ScriptStep[] {
  const neutral = scenariosOf(input).find((item) => item.id === "neutral");
  const lines = neutral ? formulaLines(input, neutral.result) : [];
  const revenue = neutral ? formatRub(neutral.result.revenue) : "—";
  const noted = instructions.trim().length > 0;
  const shift = decision.keywordShift
    ? ` Указания сдвинули гипотезу к «${ACTION_LABEL[decision.keywordShift]}».`
    : "";
  const axes = candidate.dossier.axes
    .map((axis) => `${axis.title}: ${axis.stance}. ${axis.finding}`)
    .join(" ");

  return [
    {
      kind: "prompt",
      id: "a2-prompt",
      blocks,
    },
    {
      kind: "reasoning",
      id: "a2-open",
      act: 2,
      text: `Беру ${candidate.name}. Системный промпт собран, в ленту он не раскрывается.${noted ? " Особые указания из боковой панели учтены, текст указаний сюда не копирую." : " Особых указаний нет."} Сначала три вопроса связывания: повтор это или другое исследование, для какой группы результат, кому принадлежат права.`,
    },
    {
      kind: "tool",
      id: "a2-link",
      act: 2,
      name: "link_dossier",
      detail: "исследование, пациенты, возможность",
      result: `Исследование. ${candidate.dossier.studyQuestion} Пациенты. ${candidate.dossier.patientsQuestion} Возможность. ${candidate.dossier.rightsQuestion}`,
      runMs: 1500,
    },
    {
      kind: "tool",
      id: "a2-axes",
      act: 2,
      name: "assess_prospects",
      detail: "четыре оси, без единого балла",
      result: axes,
      runMs: 1400,
    },
    {
      kind: "tool",
      id: "a2-demand",
      act: 2,
      name: "calculate_demand",
      detail: "калькулятор, не модель",
      result: `${lines.join(" ")} Нейтральная выручка ${revenue}. Эти числа модель не переписывает.`,
      runMs: 1300,
    },
    {
      kind: "reasoning",
      id: "a2-read",
      act: 2,
      text: `Нейтральная выручка уже посчитана: ${revenue}. Я её не округляю и не заменяю рассказом.${shift} Дальше — действие, основание, риск и условие пересмотра. Если порог калькулятора пройден, действие берётся из него.`,
    },
    {
      kind: "tool",
      id: "a2-recommend",
      act: 2,
      name: "recommend",
      detail: "действие, основание, риск, условие",
      result: `Действие: ${ACTION_LABEL[decision.action]}. Основание: ${decision.basis} Риск: ${decision.risk} Условие пересмотра: ${decision.revision}`,
      runMs: 1100,
    },
  ];
}

export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}
