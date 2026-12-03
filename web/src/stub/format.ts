export function formatInt(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return new Intl.NumberFormat("ru-RU", {
    maximumFractionDigits: Number.isInteger(rounded) ? 0 : 1,
  }).format(rounded);
}

export function formatRub(value: number): string {
  return `${formatInt(Math.round(value))} ₽`;
}

export function formatMillions(value: number): string {
  const millions = value / 1_000_000;
  const digits = millions >= 10 ? 1 : 2;
  return `${new Intl.NumberFormat("ru-RU", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(millions)} млн ₽`;
}

export function formatPct(share: number): string {
  return `${formatInt(share * 100)}%`;
}

export function slug(value: string): string {
  const cleaned = value
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^a-z0-9а-я]+/gi, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
  return cleaned || "zapros";
}

export function todayStamp(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}
