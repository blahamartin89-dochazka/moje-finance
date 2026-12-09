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

export function categoryTotals(state: AppState): { category: Category; total: number }[] {
  const sums = new Map<string, number>();
  for (const row of spendingRows(state.transactions)) {
    if (!row.category || row.category === "prevod" || monthKeyOf(row.booked_at) !== state.month) continue;
    sums.set(row.category, (sums.get(row.category) ?? 0) + row.amount);
  }
  return state.settings.categories
    .map((category) => ({ category, total: Math.round(sums.get(category.id) ?? 0) }))
    .filter((item) => item.total > 0)
    .sort((a, b) => b.total - a.total || a.category.label.localeCompare(b.category.label, "cs"));
}

export function spentInMonth(state: AppState): number {
  return categoryTotals(state).reduce((sum, item) => sum + item.total, 0);
}

export function recentPayments(state: AppState): Transaction[] {
  return spendingRows(state.transactions)
    .filter((row) => row.category && monthKeyOf(row.booked_at) === state.month)
    .sort((a, b) => b.booked_at.localeCompare(a.booked_at));
}

export function incomeFor(state: AppState, month = state.month): number {
  return state.incomes.find((row) => row.month === month)?.income ?? 0;
}
