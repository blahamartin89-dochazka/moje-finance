import { monthKeyOf, pragueMonthKey, pragueParts, shiftMonth } from "./format";
import type { Transaction } from "./types";

/** Merchant names can be added here later. Matching ignores case and spaces. */
export const INVESTMENT_BUCKETS = [{ id: "krypto", label: "Krypto", merchants: ["anycoin"] }] as const;

export const CASH_DEPOSIT_LABEL = "Hotovost Trading 212 – vklady";
export const HOLDING_KINDS = ["akcie", "hotovost_t212", "krypto"] as const;
export type HoldingKind = (typeof HOLDING_KINDS)[number];

export type BucketId = (typeof INVESTMENT_BUCKETS)[number]["id"];

export const STATEMENT_SOURCE = "manual";
export const STATEMENT_EXTERNAL_PREFIX = "t212_statement|";
export const TAX_FREE_YEARS = 3;
export const TAX_FREE_SOON_DAYS = 30;
export const SALE_EXEMPTION_CZK = 100_000;
export const SALE_NEAR_CZK = 80_000;

export type InvestmentEvent = {
  id: string;
  bucket: BucketId;
  kind: "nakup" | "prodej";
  booked_at: string;
  amount: number;
  currency: string;
  merchant: string;
  freeAt: string | null;
  freeSoon: boolean;
};

export type MoneyTotal = { currency: string; amount: number };

export type CashDeposit = {
  id: string;
  booked_at: string;
  amount: number;
  currency: string;
  merchant: string;
};

export type HoldingSnapshot = {
  kind: string;
  taken_at: string;
  created_at: string;
  value_czk: number;
};

export type InvestmentReport = {
  buckets: Array<{
    id: BucketId;
    label: string;
    thisMonth: MoneyTotal[];
    previousMonth: MoneyTotal[];
    yearToDate: MoneyTotal[];
    purchases: InvestmentEvent[];
  }>;
  cashDeposits: {
    label: typeof CASH_DEPOSIT_LABEL;
    thisMonth: MoneyTotal[];
    previousMonth: MoneyTotal[];
    yearToDate: MoneyTotal[];
    deposits: CashDeposit[];
  };
  months: Array<{ month: string; krypto: number; vklady: number }>;
  salesCzk: number;
  saleWarning: "ok" | "blizko" | "pres";
};

type Row = Pick<
  Transaction,
  "id" | "booked_at" | "amount" | "currency" | "merchant" | "direction" | "category" | "source" | "external_id" | "duplicate_of"
>;

export function latestHolding<T extends HoldingSnapshot>(rows: T[], kind: HoldingKind): T | null {
  let best: T | null = null;
  for (const row of rows) {
    if (row.kind !== kind) continue;
    if (!best || row.taken_at > best.taken_at || (row.taken_at === best.taken_at && row.created_at > best.created_at)) {
      best = row;
    }
  }
  return best;
}

export function buildInvestments(rows: Row[], now = new Date()): InvestmentReport {
  const events = rows.flatMap((row) => classify(row, now));
  const deposits = rows.flatMap((row) => cashDeposit(row));
  const thisMonth = pragueMonthKey(now);
  const previousMonth = shiftMonth(thisMonth, -1);
  const year = thisMonth.slice(0, 4);

  const buckets = INVESTMENT_BUCKETS.map((bucket) => {
    const mine = events.filter((event) => event.bucket === bucket.id);
    const purchases = mine
      .filter((event) => event.kind === "nakup")
      .sort((a, b) => b.booked_at.localeCompare(a.booked_at));
    return {
      id: bucket.id,
      label: bucket.label,
      thisMonth: sum(purchases.filter((event) => monthKeyOf(event.booked_at) === thisMonth)),
      previousMonth: sum(purchases.filter((event) => monthKeyOf(event.booked_at) === previousMonth)),
      yearToDate: sum(purchases.filter((event) => monthKeyOf(event.booked_at).startsWith(year))),
      purchases,
    };
  });

  const months = Array.from({ length: 12 }, (_, index) => {
    const month = `${year}-${String(index + 1).padStart(2, "0")}`;
    const inMonth = events.filter((event) => event.kind === "nakup" && event.currency === "CZK" && monthKeyOf(event.booked_at) === month);
    const deposited = deposits.filter((event) => event.currency === "CZK" && monthKeyOf(event.booked_at) === month);
    return {
      month,
      krypto: total(inMonth.filter((event) => event.bucket === "krypto")),
      vklady: total(deposited),
    };
  });

  const salesCzk = total(
    events.filter(
      (event) => event.kind === "prodej" && event.currency === "CZK" && monthKeyOf(event.booked_at).startsWith(year),
    ),
  );

  const sortedDeposits = [...deposits].sort((a, b) => b.booked_at.localeCompare(a.booked_at));
  return {
    buckets,
    cashDeposits: {
      label: CASH_DEPOSIT_LABEL,
      thisMonth: sum(sortedDeposits.filter((event) => monthKeyOf(event.booked_at) === thisMonth)),
      previousMonth: sum(sortedDeposits.filter((event) => monthKeyOf(event.booked_at) === previousMonth)),
      yearToDate: sum(sortedDeposits.filter((event) => monthKeyOf(event.booked_at).startsWith(year))),
      deposits: sortedDeposits,
    },
    months,
    salesCzk,
    saleWarning: salesCzk >= SALE_EXEMPTION_CZK ? "pres" : salesCzk >= SALE_NEAR_CZK ? "blizko" : "ok",
  };
}

export function classify(row: Row, now = new Date()): InvestmentEvent[] {
  if (row.duplicate_of) return [];
  if (isStatementRow(row)) return [];
  const merchant = fold(row.merchant ?? "");
  if (!merchant) return [];
  const bucket = INVESTMENT_BUCKETS.find((item) => item.merchants.some((name) => merchant.includes(name)));
  if (!bucket) return [];
  const kind = row.direction === "in" ? "prodej" : "nakup";
  const freeAt = kind === "nakup" ? addYearsIso(row.booked_at, TAX_FREE_YEARS) : null;
  return [
    {
      id: row.id,
      bucket: bucket.id,
      kind,
      booked_at: row.booked_at,
      amount: row.amount,
      currency: (row.currency || "CZK").toUpperCase(),
      merchant: row.merchant?.trim() || bucket.label,
      freeAt,
      freeSoon: freeAt ? daysUntil(freeAt, now) >= 0 && daysUntil(freeAt, now) <= TAX_FREE_SOON_DAYS : false,
    },
  ];
}

export function isStatementRow(row: Pick<Row, "source" | "external_id">): boolean {
  return row.source === STATEMENT_SOURCE && (row.external_id ?? "").startsWith(STATEMENT_EXTERNAL_PREFIX);
}

function cashDeposit(row: Row): CashDeposit[] {
  if (row.duplicate_of || row.direction === "in" || isStatementRow(row)) return [];
  if (!isTrading212(row.merchant)) return [];
  return [
    {
      id: row.id,
      booked_at: row.booked_at,
      amount: row.amount,
      currency: (row.currency || "CZK").toUpperCase(),
      merchant: row.merchant?.trim() || "Trading 212",
    },
  ];
}

function isTrading212(merchant: string | null | undefined): boolean {
  return fold(merchant ?? "").replace(/ /g, "").includes("trading212");
}

function sum(events: Array<{ currency: string; amount: number }>): MoneyTotal[] {
  const map = new Map<string, number>();
  for (const event of events) map.set(event.currency, (map.get(event.currency) ?? 0) + event.amount);
  return [...map.entries()]
    .map(([currency, amount]) => ({ currency, amount: Math.round(amount * 100) / 100 }))
    .sort((a, b) => a.currency.localeCompare(b.currency));
}

function total(events: Array<{ amount: number }>): number {
  return Math.round(events.reduce((sum, event) => sum + event.amount, 0) * 100) / 100;
}

function addYearsIso(iso: string, years: number): string {
  const parts = pragueParts(new Date(iso));
  const day = Math.min(parts.day, daysInMonth(parts.year + years, parts.month));
  return `${parts.year + years}-${String(parts.month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function daysUntil(ymd: string, now: Date): number {
  const today = pragueParts(now);
  const start = Date.UTC(today.year, today.month - 1, today.day);
  const [y, m, d] = ymd.split("-").map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - start) / 86_400_000);
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function fold(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[\s\u00a0]+/g, " ")
    .trim();
}
