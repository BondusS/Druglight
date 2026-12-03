import type { Period } from "./types";

export const SNAPSHOTS = {
  a: "21.11.2025",
  b: "21.11.2026",
} as const;

export const PERIODS: Period[] = [
  {
    id: "a-b",
    label: "A → B",
    range: `${SNAPSHOTS.a} — ${SNAPSHOTS.b}`,
  },
  {
    id: "b",
    label: "только срез B",
    range: SNAPSHOTS.b,
  },
];

export function periodById(id: string): Period {
  return PERIODS.find((item) => item.id === id) ?? PERIODS[0];
}
