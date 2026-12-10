import { categoryRoot } from "./categories";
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
  const parentIds = splitParents(transactions);
  return transactions
    .filter((row) => !row.duplicate_of && !parentIds.has(row.id) && !row.category)
    .sort((a, b) => b.booked_at.localeCompare(a.booked_at));
}

/** An incoming payment assigned to a spending category, including a subcategory. */
export function isRefund(row: Pick<Transaction, "direction" | "category">, categories: Category[] = []): boolean {
  if (row.direction !== "in" || !row.category) return false;
  return categoryRoot(categories, row.category) !== "prevod";
}

function rollupId(categories: Category[], categoryId: string): string {
  return categoryRoot(categories, categoryId) ?? categoryId;
}

export function categoryTotals(state: AppState, month = state.month): { category: Category; total: number }[] {
  const sums = new Map<string, number>();
  const parentIds = splitParents(state.transactions);
  for (const row of state.transactions) {
    if (row.duplicate_of || parentIds.has(row.id) || !row.category) continue;
    if (!isCzk(row) || rollupId(state.settings.categories, row.category) === "prevod" || monthKeyOf(row.booked_at) !== month) continue;
    const bucket = rollupId(state.settings.categories, row.category);
    const sign = row.direction === "in" ? -1 : 1;
    sums.set(bucket, (sums.get(bucket) ?? 0) + sign * row.amount);
  }
  return state.settings.categories
    .filter((category) => !category.parent_id)
    .map((category) => ({ category, total: Math.round(sums.get(category.id) ?? 0) }))
    .filter((item) => item.total !== 0)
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

function splitParents(transactions: Transaction[]): Set<string> {
  return new Set(transactions.map((row) => row.split_parent_id).filter((value): value is string => Boolean(value)));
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

function inCategory(categories: Category[], rowCategory: string, selected: string): boolean {
  if (rowCategory === selected) return true;
  const selectedCategory = categories.find((item) => item.id === selected);
  if (selectedCategory?.parent_id) return false;
  return categories.find((item) => item.id === rowCategory)?.parent_id === selected;
}

export function categoryReport(state: AppState, categoryId: string, month: string) {
  const year = month.slice(0, 4);
  const parentIds = splitParents(state.transactions);
  const rows = state.transactions.filter(
    (row) => !row.duplicate_of && !parentIds.has(row.id) && row.category && inCategory(state.settings.categories, row.category, categoryId),
  );
  const sum = (list: Transaction[]) =>
    Math.round(
      list
        .filter((row) => (row.currency || "CZK").toUpperCase() === "CZK")
        .reduce((total, row) => total + (row.direction === "in" ? -row.amount : row.amount), 0),
    );
  const inMonth = rows.filter((row) => monthKeyOf(row.booked_at) === month);
  const inYear = rows.filter((row) => monthKeyOf(row.booked_at).startsWith(year));
  return {
    monthCzk: sum(inMonth),
    yearCzk: sum(inYear),
    payments: [...inYear].sort((a, b) => b.booked_at.localeCompare(a.booked_at)),
  };
}

export type CategoryBrowseRow = {
  category: Category;
  depth: 0 | 1;
  monthCzk: number;
  yearCzk: number;
  parentLabel: string | null;
};

/** Every category for the Kategorie list. Parents include their children. Hidden rows are separate. */
export function categoryBrowse(state: AppState, month = state.month): { visible: CategoryBrowseRow[]; hidden: CategoryBrowseRow[] } {
  const categories = state.settings.categories;
  const visible: CategoryBrowseRow[] = [];
  const hidden: CategoryBrowseRow[] = [];
  const row = (category: Category, depth: 0 | 1, parentLabel: string | null): CategoryBrowseRow => {
    const report = categoryReport(state, category.id, month);
    return { category, depth, monthCzk: report.monthCzk, yearCzk: report.yearCzk, parentLabel };
  };
  for (const root of categories.filter((item) => !item.parent_id)) {
    const children = categories.filter((item) => item.parent_id === root.id);
    if (root.hidden) {
      hidden.push(row(root, 0, null));
      for (const child of children) hidden.push(row(child, 1, root.label));
    } else {
      visible.push(row(root, 0, null));
      for (const child of children) {
        if (child.hidden) hidden.push(row(child, 1, root.label));
        else visible.push(row(child, 1, root.label));
      }
    }
  }
  return { visible, hidden };
}

export function incomeFor(state: AppState, month = state.month): number {
  return state.incomes.find((row) => row.month === month)?.income ?? 0;
}

const OWN_NAMES = new Set(["martin blaha", "blaha martin"]);
const OWN_ACCOUNTS = ["213293054/0300", "213293054", "3079675011/3030", "3079675011"];

function foldName(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function mentionsOwnAccount(text: string): boolean {
  const folded = foldName(text);
  const compact = folded.replace(/\s+/g, "");
  if (OWN_ACCOUNTS.some((account) => compact.includes(account.replace(/\s+/g, "")))) return true;
  return folded.includes("trading 212") || folded.includes("trading212") || folded.includes("revolut");
}

/** Incoming money that is just Martin moving his own funds. */
export function isOwnTransfer(
  row: Pick<Transaction, "direction" | "category" | "merchant" | "note">,
  categories: Category[] = [],
): boolean {
  if (row.direction !== "in") return false;
  if (categoryRoot(categories, row.category) === "prevod") return true;
  if (OWN_NAMES.has(foldName(row.merchant ?? ""))) return true;
  const note = foldName(row.note ?? "");
  const at = note.indexOf("protistrana");
  return at >= 0 && mentionsOwnAccount(note.slice(at));
}

export function incomeReceived(state: AppState, month = state.month): number {
  return Math.round(
    state.transactions
      .filter(
        (row) =>
          row.direction === "in" &&
          !row.duplicate_of &&
          (row.currency || "CZK").toUpperCase() === "CZK" &&
          monthKeyOf(row.booked_at) === month &&
          !isOwnTransfer(row, state.settings.categories) &&
          !isRefund(row, state.settings.categories),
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
