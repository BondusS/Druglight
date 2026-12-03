import { formatInt, formatPct, formatRub } from "./format";

export const HORIZON_YEAR = 2027;
export const THRESHOLD_REVENUE = 15_000_000;
export const THRESHOLD_YEAR = 2027;

export const TEACHING = {
  eligible: 1000,
  access: 0.6,
  share: 0.2,
  months: 6,
  packsPerMonth: 1,
  price: 40_000,
  launchYear: 2026,
} as const;

export type DemandInputs = {
  eligible: number;
  access: number;
  months: number;
  packsPerMonth: number;
  price: number;
  share: number;
  launchYear: number;
};

export type CalcResult = {
  treated: number;
  annualPacks: number;
  monthsInHorizon: number;
  packs: number;
  revenue: number;
  launchMonthNote: string;
};

export function monthsInHorizon(launchYear: number, horizonYear = HORIZON_YEAR): number {
  if (launchYear < horizonYear) return 12;
  if (launchYear > horizonYear) return 0;
  return 6;
}

export function calculate(input: DemandInputs, horizonYear = HORIZON_YEAR): CalcResult {
  const treated = input.eligible * input.access * input.share;
  const annualPacks = treated * input.months * input.packsPerMonth;
  const covered = monthsInHorizon(input.launchYear, horizonYear);
  const packs = annualPacks * (covered / 12);
  const revenue = packs * input.price;
  const launchMonthNote =
    input.launchYear < horizonYear
      ? `запуск до горизонта, в ${horizonYear} берётся полный год`
      : input.launchYear > horizonYear
        ? `запуск после ${horizonYear}, в горизонт не попадает`
        : `запуск в июле ${horizonYear}, в горизонт входят 6 месяцев из 12`;
  return {
    treated,
    annualPacks,
    monthsInHorizon: covered,
    packs,
    revenue,
    launchMonthNote,
  };
}

export type ScenarioId = "negative" | "positive" | "neutral";

export type ScenarioView = {
  id: ScenarioId;
  label: string;
  price: number;
  share: number;
  launchYear: number;
  result: CalcResult;
};

function clampShare(share: number): number {
  return Math.min(0.95, Math.max(0.01, share));
}

export function scenariosOf(input: DemandInputs): ScenarioView[] {
  const specs: Array<Omit<ScenarioView, "result">> = [
    {
      id: "negative",
      label: "Негативный",
      price: Math.round(input.price * 0.7),
      share: clampShare(input.share * 0.5),
      launchYear: input.launchYear + 1,
    },
    {
      id: "neutral",
      label: "Нейтральный",
      price: input.price,
      share: input.share,
      launchYear: input.launchYear,
    },
    {
      id: "positive",
      label: "Позитивный",
      price: Math.round(input.price * 1.25),
      share: clampShare(input.share * 1.5),
      launchYear: Math.max(2025, input.launchYear - 1),
    },
  ];
  return specs.map((spec) => ({
    ...spec,
    result: calculate({
      eligible: input.eligible,
      access: input.access,
      months: input.months,
      packsPerMonth: input.packsPerMonth,
      price: spec.price,
      share: spec.share,
      launchYear: spec.launchYear,
    }),
  }));
}

export function formulaLines(input: DemandInputs, result: CalcResult): string[] {
  const treated = `${formatInt(input.eligible)} × ${formatPct(input.access)} × ${formatPct(input.share)} = ${formatInt(result.treated)}`;
  const annual = `${formatInt(result.treated)} × ${formatInt(input.months)} × ${formatInt(input.packsPerMonth)} = ${formatInt(result.annualPacks)}`;
  const horizon =
    result.monthsInHorizon === 12
      ? `${formatInt(result.annualPacks)} × 12/12 = ${formatInt(result.packs)}`
      : `${formatInt(result.annualPacks)} × ${result.monthsInHorizon}/12 = ${formatInt(result.packs)}`;
  const revenue = `${formatInt(result.packs)} × ${formatRub(input.price)} = ${formatRub(result.revenue)}`;
  return [
    `Получат препарат = подходящие × доступ × доля назначений = ${treated}`,
    `Упаковки за полный год курса = получатели × месяцы лечения × упаковок в месяц = ${annual}`,
    `Упаковки в горизонте ${HORIZON_YEAR} = ${horizon}. ${result.launchMonthNote}. Год выхода не умножает цену.`,
    `Выручка компании = упаковки в горизонте × чистая цена = ${revenue}`,
  ];
}

export function thresholdTripped(revenue: number, launchYear: number): string | null {
  const low = revenue < THRESHOLD_REVENUE;
  const late = launchYear > THRESHOLD_YEAR;
  if (!low && !late) return null;
  const parts = [
    low ? `выручка нейтрального сценария ${formatRub(revenue)} ниже порога ${formatRub(THRESHOLD_REVENUE)}` : null,
    late ? `год выхода ${launchYear} позже ${THRESHOLD_YEAR}` : null,
  ].filter((part): part is string => part !== null);
  return parts.join("; ");
}
