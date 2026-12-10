import { pragueYmd } from "./format";

/** ČNB year file: one row per business day, column headers like "1 PLN" or "100 HUF". */
export type FxTable = {
  dates: string[];
  /** ISO date → currency → crowns for one unit of that currency. */
  perUnit: Record<string, Record<string, number>>;
  currencies: string[];
};

export type FxBook = {
  loadedYears: string[];
  table: FxTable;
};

export type CrownQuote =
  | { status: "czk"; czk: number }
  | { status: "converted"; czk: number }
  | { status: "loading" }
  | { status: "unknown" };

export function emptyTable(): FxTable {
  return { dates: [], perUnit: {}, currencies: [] };
}

export function parseCnbYear(text: string): FxTable {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const header = lines[0]?.split("|") ?? [];
  const columns = header.slice(1).map((cell) => {
    const match = cell.trim().match(/^(\d+)\s+([A-Z]{3})$/);
    if (!match) return null;
    return { amount: Number(match[1]), code: match[2] };
  });
  const perUnit: Record<string, Record<string, number>> = {};
  const currencies = new Set<string>();
  for (const line of lines.slice(1)) {
    const cells = line.split("|");
    const date = czechDate(cells[0] ?? "");
    if (!date) continue;
    const row: Record<string, number> = {};
    columns.forEach((column, index) => {
      if (!column || !column.amount) return;
      const raw = (cells[index + 1] ?? "").trim().replace(",", ".");
      if (!raw) return;
      const rate = Number(raw);
      if (!Number.isFinite(rate)) return;
      row[column.code] = rate / column.amount;
      currencies.add(column.code);
    });
    perUnit[date] = row;
  }
  return { dates: Object.keys(perUnit).sort(), perUnit, currencies: [...currencies].sort() };
}

export function mergeFx(tables: FxTable[]): FxTable {
  const perUnit: Record<string, Record<string, number>> = {};
  const currencies = new Set<string>();
  for (const table of tables) {
    for (const code of table.currencies) currencies.add(code);
    for (const date of table.dates) perUnit[date] = { ...perUnit[date], ...table.perUnit[date] };
  }
  return { dates: Object.keys(perUnit).sort(), perUnit, currencies: [...currencies].sort() };
}

/** Last published rate on or before the date. Weekends and holidays use the previous business day. */
export function perUnitOn(table: FxTable, currency: string, isoDate: string): number | null {
  if (!table.currencies.includes(currency)) return null;
  let found: number | null = null;
  for (const date of table.dates) {
    if (date > isoDate) break;
    const value = table.perUnit[date]?.[currency];
    if (value != null) found = value;
  }
  return found;
}

export function crownQuote(
  amount: number,
  currency: string | null | undefined,
  bookedAt: string,
  book: FxBook | null,
): CrownQuote {
  const code = (currency || "CZK").toUpperCase();
  if (code === "CZK") return { status: "czk", czk: amount };
  if (code === "XXX") return { status: "unknown" };
  if (!book) return { status: "loading" };
  const day = pragueYmd(new Date(bookedAt));
  const year = day.slice(0, 4);
  if (!book.loadedYears.includes(year)) return { status: "loading" };
  if (!book.table.currencies.includes(code)) return { status: "unknown" };
  const rate = perUnitOn(book.table, code, day);
  if (rate == null) {
    const first = book.table.dates.find((date) => date.startsWith(year));
    if (first && day < first && !book.loadedYears.includes(String(Number(year) - 1))) return { status: "loading" };
    return { status: "unknown" };
  }
  return { status: "converted", czk: Math.round(amount * rate) };
}

function czechDate(value: string): string | null {
  const match = value.trim().match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
  if (!match) return null;
  return `${match[3]}-${match[2]}-${match[1]}`;
}
