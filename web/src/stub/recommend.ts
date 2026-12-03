import type { Action } from "./types";
import { thresholdTripped, type DemandInputs, scenariosOf } from "./calc";

export const ACTION_LABEL: Record<Action, string> = {
  develop: "Собственная разработка",
  license: "Лицензирование",
  manufacture: "Производство",
  watch: "Наблюдать",
  lower: "Снизить приоритет",
};

export type Decision = {
  baseAction: Action;
  action: Action;
  tripped: boolean;
  tripReason: string | null;
  keywordShift: Action | null;
  basis: string;
  risk: string;
  revision: string;
};

export function biasFromInstructions(text: string): Action | null {
  const normalized = text.toLowerCase().replace(/ё/g, "е");
  if (/дженерик|производств/.test(normalized)) return "manufacture";
  if (/лиценз/.test(normalized)) return "license";
  if (/разработ/.test(normalized)) return "develop";
  return null;
}

export function decide(
  baseAction: Action,
  basis: string,
  risk: string,
  revisionText: string,
  input: DemandInputs,
  instructions: string,
): Decision {
  const keywordShift = biasFromInstructions(instructions);
  const shifted = keywordShift ?? baseAction;
  const neutral = scenariosOf(input).find((item) => item.id === "neutral");
  const revenue = neutral?.result.revenue ?? 0;
  const tripReason = thresholdTripped(revenue, input.launchYear);
  const canTake = shifted === "develop" || shifted === "license" || shifted === "manufacture";
  const blocksGo = tripReason !== null && canTake;
  const action: Action = blocksGo ? "watch" : shifted;
  const shiftNote = keywordShift
    ? ` Особые указания сдвинули гипотезу к «${ACTION_LABEL[keywordShift]}».`
    : "";
  const tripNote = blocksGo
    ? ` Порог калькулятора сработал (${tripReason}). Действие взято из калькулятора, не из формулировки.`
    : "";
  return {
    baseAction,
    action,
    tripped: blocksGo,
    tripReason,
    keywordShift,
    basis: `${basis}${shiftNote}${tripNote}`.trim(),
    risk,
    revision: revisionText,
  };
}
