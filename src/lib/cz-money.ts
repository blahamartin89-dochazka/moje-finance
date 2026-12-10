import { pad2, pragueParts } from "./format";

export const CZECH_MONTHS = [
  "leden",
  "únor",
  "březen",
  "duben",
  "květen",
  "červen",
  "červenec",
  "srpen",
  "září",
  "říjen",
  "listopad",
  "prosinec",
] as const;

/** Under 1 000 Kč keep two decimals. Larger amounts are whole crowns, with a non-breaking space. */
export function formatAmountKc(value: number): string {
  const digits = Math.abs(value) < 1000 ? 2 : 0;
  const formatted = new Intl.NumberFormat("cs-CZ", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
    .format(value)
    .replace(/[\u00a0\u202f]/g, "\u00a0");
  return `${formatted}\u00a0Kč`;
}

export function formatPercent1(ratio: number): string {
  return new Intl.NumberFormat("cs-CZ", { minimumFractionDigits: 1, maximumFractionDigits: 1 })
    .format(ratio * 100)
    .replace(/[\u00a0\u202f]/g, "\u00a0");
}

export function czechMonthName(month: number): string {
  return CZECH_MONTHS[month - 1] ?? "";
}

export function formatCzechDate(iso: string): string {
  const parts = pragueParts(new Date(iso));
  return `${parts.day}. ${parts.month}. ${parts.year}`;
}

export function formatPragueStamp(iso: string): string {
  const parts = pragueParts(new Date(iso));
  return `${parts.day}. ${parts.month}. ${parts.year} v ${pad2(parts.hour)}:${pad2(parts.minute)}`;
}

export function holdingDaysLabel(days: number): string {
  const count = Math.round(days);
  const abs = Math.abs(count);
  const mod100 = abs % 100;
  const mod10 = abs % 10;
  const word = mod100 >= 5 && mod100 <= 20 ? "dní" : mod10 === 1 ? "den" : mod10 >= 2 && mod10 <= 4 ? "dny" : "dní";
  return `držen ${count} ${word}`;
}
