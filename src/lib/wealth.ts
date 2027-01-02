import { pad2, pragueParts, pragueYmd } from "./format";

/** Current accounts only. The ČSOB credit card (283445201) is not one of these and is not cash. */
export const ACCOUNT_IDS = ["csob", "airbank", "revolut"] as const;
export const JOINT_REVOLUT_ID = "revolut_joint" as const;
export type AccountId = (typeof ACCOUNT_IDS)[number] | typeof JOINT_REVOLUT_ID;

export const ACCOUNT_LABELS: Record<AccountId, string> = {
  csob: "ČSOB",
  airbank: "Air Bank",
  revolut: "Revolut (osobní)",
  revolut_joint: "Revolut (společný)",
};

export const FREE_RESERVE_CZK = 100_000;
export const BALANCE_STALE_MS = 7 * 24 * 60 * 60 * 1000;

export type AccountBalance = {
  account: string;
  balance_czk: number;
  taken_at: string;
  created_at: string;
  source?: string | null;
};

export type RevolutMove = {
  source?: string | null;
  external_id?: string | null;
  booked_at: string;
  amount: number;
  currency?: string | null;
  account: string | null;
  merchant: string | null;
  direction: string;
  duplicate_of: string | null;
};

export type RevolutQuote = { status: "ok"; czk: number } | { status: "pending" } | { status: "skip" };

function isPersonalRevolut(account: string): boolean {
  return account.includes("revolut") && !account.includes("visa");
}

function isJointRevolut(account: string): boolean {
  return account.includes("revolut") && account.includes("visa");
}

function touchesRevolut(tx: Pick<RevolutMove, "account" | "merchant" | "direction">, joint: boolean): boolean {
  const account = (tx.account || "").toLowerCase();
  const merchant = (tx.merchant || "").toLowerCase();
  if (joint) return isJointRevolut(account) && (tx.direction === "in" || tx.direction === "out");
  if (isPersonalRevolut(account)) return tx.direction === "in" || tx.direction === "out";
  return tx.direction === "out" && merchant.includes("revolut") && !account.includes("revolut");
}

/** Personal card, or the shared Visa when `joint` is set. Top-ups from another bank count only for the personal balance. */
export function revolutSignedCzk(tx: Pick<RevolutMove, "account" | "merchant" | "direction">, czk: number, joint = false): number {
  const account = (tx.account || "").toLowerCase();
  const card = joint ? isJointRevolut(account) : isPersonalRevolut(account);
  if (card) {
    if (tx.direction === "out") return -czk;
    if (tx.direction === "in") return czk;
    return 0;
  }
  if (!joint && tx.direction === "out" && (tx.merchant || "").toLowerCase().includes("revolut") && !account.includes("revolut")) return czk;
  return 0;
}

export function adjustedRevolutBalance(
  baseline: Pick<AccountBalance, "balance_czk" | "taken_at" | "source"> | null,
  transactions: RevolutMove[],
  quote: (tx: RevolutMove) => RevolutQuote,
  joint = false,
): { balance: number | null; pending: boolean } {
  if (!baseline) return { balance: null, pending: false };
  const since = new Date(baseline.taken_at).getTime();
  let balance = baseline.balance_czk;
  let pending = false;
  for (const tx of transactions) {
    if (tx.duplicate_of) continue;
    // Revolut API and imported statements store only the day (as 12:00).
    // An automatic balance already contains the bank's current state. Every Revolut
    // sync stores transactions and balances together, so only later days add these.
    const dateOnly = tx.source === "revolut_api" || (tx.external_id ?? "").startsWith("rev-") || (tx.external_id ?? "").startsWith("revsp-");
    if (baseline.source === "revolut_api" && dateOnly) {
      if (!(pragueYmd(new Date(tx.booked_at)) > pragueYmd(new Date(baseline.taken_at)))) continue;
    } else if (!(new Date(tx.booked_at).getTime() > since)) continue;
    if (!touchesRevolut(tx, joint)) continue;
    const rated = quote(tx);
    if (rated.status === "pending") {
      pending = true;
      continue;
    }
    if (rated.status === "skip") continue;
    balance = Math.round((balance + revolutSignedCzk(tx, rated.czk, joint)) * 100) / 100;
  }
  return { balance: Math.round(balance * 100) / 100, pending };
}

export function latestBalance(rows: AccountBalance[], account: string): AccountBalance | null {
  let best: AccountBalance | null = null;
  for (const row of rows) {
    if (row.account !== account) continue;
    if (!best || row.taken_at > best.taken_at || (row.taken_at === best.taken_at && row.created_at > best.created_at)) best = row;
  }
  return best;
}

export function balanceIsStale(takenAt: string | null, now: Date): boolean {
  if (!takenAt) return false;
  const time = new Date(takenAt).getTime();
  if (Number.isNaN(time)) return false;
  return now.getTime() - time > BALANCE_STALE_MS;
}

/** Missing lines stay out of the sum. A dash is not zero. */
export function sumKnown(values: Array<number | null | undefined>): number | null {
  const known = values.filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  if (known.length === 0) return null;
  return Math.round(known.reduce((total, value) => total + value, 0) * 100) / 100;
}

export function reserveProgress(freeCzk: number | null): number {
  if (freeCzk == null || freeCzk <= 0) return 0;
  return Math.min(1, freeCzk / FREE_RESERVE_CZK);
}

export type DebtInstallment = {
  id: string;
  debt_id: string;
  due_date: string;
  amount_czk: number;
  paid_at: string | null;
};

export function unpaidInstallments(rows: DebtInstallment[]): DebtInstallment[] {
  return rows
    .filter((row) => !row.paid_at && row.amount_czk > 0)
    .sort((a, b) => a.due_date.localeCompare(b.due_date) || a.id.localeCompare(b.id));
}

export function remainingDebt(rows: DebtInstallment[]): number {
  return Math.round(unpaidInstallments(rows).reduce((total, row) => total + row.amount_czk, 0) * 100) / 100;
}

export function nextInstallment(rows: DebtInstallment[]): DebtInstallment | null {
  return unpaidInstallments(rows)[0] ?? null;
}

/** Assets minus what is still to be paid. Unknown assets stay unknown instead of showing only the debt. */
export function netWealth(gross: number | null, remaining: number, debtsKnown: boolean): number | null {
  if (gross == null || !debtsKnown) return null;
  return Math.round((gross - remaining) * 100) / 100;
}

export function addMonths(ymd: string, months: number): string {
  const [year, month, day] = ymd.split("-").map(Number);
  const cursor = new Date(Date.UTC(year, month - 1 + months, 1));
  const last = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 0)).getUTCDate();
  const clamped = Math.min(day, last);
  const y = cursor.getUTCFullYear();
  const m = String(cursor.getUTCMonth() + 1).padStart(2, "0");
  const d = String(clamped).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function installmentDates(firstDue: string, count: number): string[] {
  return Array.from({ length: count }, (_, index) => addMonths(firstDue, index));
}

export function parseSignedCrowns(raw: string): number | null {
  const text = raw.replace(/[\s\u00a0\u202f]/g, "").replace(",", ".");
  if (!/^-?\d+(\.\d{0,2})?$/.test(text)) return null;
  const value = Number(text);
  if (!Number.isFinite(value)) return null;
  return Math.round(value * 100) / 100;
}

export function bitcoinValueCzk(holdingBtc: number, priceCzk: number | null): number | null {
  if (priceCzk == null || !(holdingBtc > 0)) return null;
  return Math.round(holdingBtc * priceCzk);
}

export const UPCOMING_DAYS = 30;

export type RecurringPayment = {
  id: string;
  name: string;
  amount_czk: number;
  day_of_month: number | null;
  kind: string;
  note: string | null;
  active: boolean;
};

export type UpcomingItem = {
  id: string;
  date: string;
  name: string;
  amount_czk: number;
};

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function ymd(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

export function nextDueDate(day: number, now: Date): string {
  const parts = pragueParts(now);
  const thisDay = Math.min(day, daysInMonth(parts.year, parts.month));
  if (thisDay >= parts.day) return ymd(parts.year, parts.month, thisDay);
  const year = parts.month === 12 ? parts.year + 1 : parts.year;
  const month = parts.month === 12 ? 1 : parts.month + 1;
  return ymd(year, month, Math.min(day, daysInMonth(year, month)));
}

export function daysUntil(date: string, now: Date): number {
  const parts = pragueParts(now);
  const today = Date.UTC(parts.year, parts.month - 1, parts.day);
  const [year, month, day] = date.split("-").map(Number);
  return Math.round((Date.UTC(year, month - 1, day) - today) / 86_400_000);
}

export function upcomingItems(
  recurring: RecurringPayment[],
  installments: Array<DebtInstallment & { name: string }>,
  now: Date,
  horizon = UPCOMING_DAYS,
): UpcomingItem[] {
  const items: UpcomingItem[] = [];
  for (const row of recurring) {
    if (!row.active || row.day_of_month == null) continue;
    const date = nextDueDate(row.day_of_month, now);
    if (daysUntil(date, now) <= horizon) {
      items.push({ id: row.id, date, name: row.name, amount_czk: row.amount_czk });
    }
  }
  for (const row of unpaidInstallments(installments)) {
    const named = installments.find((item) => item.id === row.id);
    if (daysUntil(row.due_date, now) >= 0 && daysUntil(row.due_date, now) <= horizon) {
      items.push({ id: row.id, date: row.due_date, name: named?.name ?? "Splátka", amount_czk: row.amount_czk });
    }
  }
  return items.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name, "cs"));
}

export function upcomingTotal(items: UpcomingItem[]): number {
  return Math.round(items.reduce((total, item) => total + item.amount_czk, 0) * 100) / 100;
}

export function leftAfterUpcoming(freeCzk: number | null, total: number): number | null {
  if (freeCzk == null) return null;
  return Math.round((freeCzk - total) * 100) / 100;
}

export function fixationDate(note: string | null): string | null {
  const match = note?.match(/fixace:(\d{4}-\d{2}-\d{2})/);
  return match?.[1] ?? null;
}

/** A fixation reminder only during the last 12 months. */
export function showFixationReminder(fixOn: string, now: Date): boolean {
  const left = daysUntil(fixOn, now);
  return left >= 0 && left < 365;
}
