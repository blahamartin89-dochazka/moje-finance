import { monthKeyOf } from "./format";
import type { AppState, Category, Transaction } from "./types";

export function spendingRows(transactions: Transaction[]): Transaction[] {
  const parentIds = new Set(
    transactions.map((row) => row.split_parent_id).filter((value): value is string => Boolean(value)),
  );
  return transactions.filter(
    (row) => row.direction === "out" && !row.duplicate_of && !parentIds.has(row.id),
  );
}

export function unassignedPayments(transactions: Transaction[]): Transaction[] {
  return spendingRows(transactions)
    .filter((row) => !row.category)
    .sort((a, b) => b.booked_at.localeCompare(a.booked_at));
}

export function categoryTotals(state: AppState, month = state.month): { category: Category; total: number }[] {
  const sums = new Map<string, number>();
  for (const row of spendingRows(state.transactions)) {
    if (!isCzk(row) || !row.category || row.category === "prevod" || monthKeyOf(row.booked_at) !== month) continue;
    sums.set(row.category, (sums.get(row.category) ?? 0) + row.amount);
  }
  return state.settings.categories
    .map((category) => ({ category, total: Math.round(sums.get(category.id) ?? 0) }))
    .filter((item) => item.total > 0)
    .sort((a, b) => b.total - a.total || a.category.label.localeCompare(b.category.label, "cs"));
}

export function spentInMonth(state: AppState, month = state.month): number {
  return categoryTotals(state, month).reduce((sum, item) => sum + item.total, 0);
}

/** Outgoing payments in another currency this month. They stay out of the crown totals. */
export function foreignSpending(state: AppState, month = state.month): Array<{ currency: string; amount: number }> {
  const sums = new Map<string, number>();
  for (const row of spendingRows(state.transactions)) {
    const code = currencyOf(row);
    if (code === "CZK" || monthKeyOf(row.booked_at) !== month) continue;
    sums.set(code, (sums.get(code) ?? 0) + row.amount);
  }
  return [...sums.entries()]
    .map(([currency, amount]) => ({ currency, amount: Math.round(amount * 100) / 100 }))
    .sort((a, b) => a.currency.localeCompare(b.currency));
}

function isCzk(row: Transaction): boolean {
  return currencyOf(row) === "CZK";
}

function currencyOf(row: Transaction): string {
  return (row.currency || "CZK").toUpperCase();
}

export function recentPayments(state: AppState): Transaction[] {
  return spendingRows(state.transactions)
    .filter((row) => row.category && monthKeyOf(row.booked_at) === state.month)
    .sort((a, b) => b.booked_at.localeCompare(a.booked_at));
}

export function incomeFor(state: AppState, month = state.month): number {
  return state.incomes.find((row) => row.month === month)?.income ?? 0;
}

export function incomeReceived(state: AppState, month = state.month): number {
  return Math.round(
    state.transactions
      .filter(
        (row) =>
          row.direction === "in" &&
          !row.duplicate_of &&
          (row.currency || "CZK").toUpperCase() === "CZK" &&
          monthKeyOf(row.booked_at) === month,
      )
      .reduce((sum, row) => sum + row.amount, 0),
  );
}

export function monthActivity(state: AppState): Transaction[] {
  const parentIds = new Set(
    state.transactions.map((row) => row.split_parent_id).filter((value): value is string => Boolean(value)),
  );
  return state.transactions
    .filter((row) => !row.duplicate_of && !parentIds.has(row.id) && monthKeyOf(row.booked_at) === state.month)
    .sort((a, b) => b.booked_at.localeCompare(a.booked_at));
}
