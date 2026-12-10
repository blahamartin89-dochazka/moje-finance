import { czechMonthName } from "./cz-money";
import { pragueParts } from "./format";

export const AUTO_SNAPSHOT_NOTE = "auto Trading 212 API";
export const STALE_AFTER_MS = 36 * 60 * 60 * 1000;
export const SALE_LIMIT_CZK = 100_000;
export const PAGE_SIZE = 1000;

export const HISTORY_INTEREST_COLUMNS = "amount_czk,occurred_at";
export const HISTORY_DIVIDEND_COLUMNS = "occurred_at,name,ticker,amount_czk,gross_amount_czk,withholding_tax_czk";
export const SALE_LOT_COLUMNS =
  "sell_id,sold_at,name,ticker,bought_at,quantity,proceeds_czk,cost_czk,holding_days,time_test_passes_after,time_test_passed";
export const YEAR_COLUMNS = "tax_year";

export type SnapshotStamp = {
  kind: string;
  created_at: string;
  taken_at?: string;
  value_czk: number;
  note?: string | null;
};

export function newestSnapshot<T extends SnapshotStamp>(rows: T[], kind: string): T | null {
  let best: T | null = null;
  for (const row of rows) {
    if (row.kind !== kind) continue;
    if (!best || row.created_at > best.created_at || (row.created_at === best.created_at && (row.taken_at ?? "") > (best.taken_at ?? ""))) {
      best = row;
    }
  }
  return best;
}

export function isSnapshotStale(createdAt: string, now: Date): boolean {
  const stamp = new Date(createdAt).getTime();
  if (Number.isNaN(stamp)) return false;
  return now.getTime() - stamp > STALE_AFTER_MS;
}

export type InterestMonth = { month: number; label: string; amount: number };

export function interestReport(rows: Array<{ amount_czk: unknown; occurred_at: string }>): { total: number; months: InterestMonth[] } {
  const byMonth = new Map<number, number>();
  let total = 0;
  for (const row of rows) {
    const amount = asNumber(row.amount_czk);
    total += amount;
    const month = pragueParts(new Date(row.occurred_at)).month;
    byMonth.set(month, (byMonth.get(month) ?? 0) + amount);
  }
  const months = [...byMonth.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([month, amount]) => ({ month, label: czechMonthName(month), amount: roundMoney(amount) }));
  return { total: roundMoney(total), months };
}

export type DividendRow = {
  occurred_at: string;
  name: string | null;
  ticker: string | null;
  amount_czk: number;
  gross_amount_czk: number;
  withholding_tax_czk: number;
};

export function dividendReport(rows: Array<Record<string, unknown>>): {
  gross: number;
  tax: number;
  net: number;
  payments: DividendRow[];
} {
  const payments = rows
    .map((row) => ({
      occurred_at: String(row.occurred_at ?? ""),
      name: textOrNull(row.name),
      ticker: textOrNull(row.ticker),
      amount_czk: asNumber(row.amount_czk),
      gross_amount_czk: asNumber(row.gross_amount_czk),
      withholding_tax_czk: asNumber(row.withholding_tax_czk),
    }))
    .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at));
  return {
    gross: roundMoney(payments.reduce((sum, row) => sum + row.gross_amount_czk, 0)),
    tax: roundMoney(payments.reduce((sum, row) => sum + row.withholding_tax_czk, 0)),
    net: roundMoney(payments.reduce((sum, row) => sum + row.amount_czk, 0)),
    payments,
  };
}

export type SaleLot = {
  sell_id: string;
  sold_at: string;
  name: string | null;
  ticker: string | null;
  bought_at: string;
  quantity: number;
  proceeds_czk: number;
  cost_czk: number;
  holding_days: number;
  time_test_passes_after: string;
  time_test_passed: boolean;
};

export type SaleBadge = "osvobozeno" | "nesplnen" | "castecne";

export type SaleGroup = {
  sellId: string;
  name: string;
  soldAt: string;
  proceeds: number;
  cost: number;
  profit: number;
  badge: SaleBadge;
  lots: SaleLot[];
};

export function salesReport(rows: Array<Record<string, unknown>>): {
  sales: SaleGroup[];
  taxableProceeds: number;
  allProceeds: number;
  ratio: number;
  level: "ok" | "blizko" | "pres";
} {
  const lots = rows.map(normalizeLot);
  const groups = new Map<string, SaleLot[]>();
  for (const lot of lots) {
    const list = groups.get(lot.sell_id) ?? [];
    list.push(lot);
    groups.set(lot.sell_id, list);
  }
  const sales = [...groups.values()]
    .map((group) => {
      const proceeds = roundMoney(group.reduce((sum, lot) => sum + lot.proceeds_czk, 0));
      const cost = roundMoney(group.reduce((sum, lot) => sum + lot.cost_czk, 0));
      const passed = group.filter((lot) => lot.time_test_passed).length;
      const badge: SaleBadge = passed === group.length ? "osvobozeno" : passed === 0 ? "nesplnen" : "castecne";
      const first = [...group].sort((a, b) => a.bought_at.localeCompare(b.bought_at))[0];
      return {
        sellId: first.sell_id,
        name: first.name?.trim() || first.ticker?.trim() || "Prodej",
        soldAt: first.sold_at,
        proceeds,
        cost,
        profit: roundMoney(proceeds - cost),
        badge,
        lots: [...group].sort((a, b) => a.bought_at.localeCompare(b.bought_at)),
      };
    })
    .sort((a, b) => b.soldAt.localeCompare(a.soldAt));

  const taxableProceeds = roundMoney(lots.filter((lot) => !lot.time_test_passed).reduce((sum, lot) => sum + lot.proceeds_czk, 0));
  const allProceeds = roundMoney(lots.reduce((sum, lot) => sum + lot.proceeds_czk, 0));
  const ratio = taxableProceeds / SALE_LIMIT_CZK;
  const level = ratio > 1 ? "pres" : ratio >= 0.8 ? "blizko" : "ok";
  return { sales, taxableProceeds, allProceeds, ratio, level };
}

export function taxYears(rows: Array<{ tax_year: unknown }>, now = new Date()): number[] {
  const years = new Set<number>([pragueParts(now).year]);
  for (const row of rows) {
    const year = Number(row.tax_year);
    if (Number.isInteger(year) && year >= 2000 && year <= 2100) years.add(year);
  }
  return [...years].sort((a, b) => b - a);
}

export type PageResult<T> = { data: T[] | null; error: { message: string } | null };

export async function fetchAllPages<T>(load: (from: number, to: number) => PromiseLike<PageResult<T>>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await load(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    const chunk = data ?? [];
    rows.push(...chunk);
    if (chunk.length < PAGE_SIZE) return rows;
  }
}

function normalizeLot(row: Record<string, unknown>): SaleLot {
  return {
    sell_id: String(row.sell_id ?? ""),
    sold_at: String(row.sold_at ?? ""),
    name: textOrNull(row.name),
    ticker: textOrNull(row.ticker),
    bought_at: String(row.bought_at ?? ""),
    quantity: asNumber(row.quantity),
    proceeds_czk: asNumber(row.proceeds_czk),
    cost_czk: asNumber(row.cost_czk),
    holding_days: asNumber(row.holding_days),
    time_test_passes_after: String(row.time_test_passes_after ?? "").slice(0, 10),
    time_test_passed: row.time_test_passed === true,
  };
}

function asNumber(value: unknown): number {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : 0;
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function textOrNull(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}
