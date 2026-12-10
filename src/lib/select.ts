import { categoryRoot, INCOME_CATEGORY_ID, isIncomeCategory } from "./categories";
import { crownQuote, type FxBook } from "./fx";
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
  const root = categoryRoot(categories, row.category);
  return root !== "prevod" && root !== INCOME_CATEGORY_ID;
}

function rollupId(categories: Category[], categoryId: string): string {
  return categoryRoot(categories, categoryId) ?? categoryId;
}

export function categoryTotals(state: AppState, month = state.month, fx: FxBook | null = null): { category: Category; total: number; approx: boolean; pending: boolean }[] {
  const sums = new Map<string, { total: number; approx: boolean; pending: boolean }>();
  const parentIds = splitParents(state.transactions);
  for (const row of state.transactions) {
    if (row.duplicate_of || parentIds.has(row.id) || !row.category) continue;
    const bucket = rollupId(state.settings.categories, row.category);
    if (bucket === "prevod" || bucket === INCOME_CATEGORY_ID || monthKeyOf(row.booked_at) !== month) continue;
    const slot = sums.get(bucket) ?? { total: 0, approx: false, pending: false };
    addCrown(slot, row, fx, state.settings.categories);
    sums.set(bucket, slot);
  }
  return state.settings.categories
    .filter((category) => !category.parent_id)
    .map((category) => {
      const slot = sums.get(category.id) ?? { total: 0, approx: false, pending: false };
      return { category, ...slot, total: Math.round(slot.total) };
    })
    .filter((item) => item.total !== 0 || item.pending)
    .sort((a, b) => b.total - a.total || a.category.label.localeCompare(b.category.label, "cs"));
}

export function spentInMonth(state: AppState, month = state.month, fx: FxBook | null = null): number {
  return categoryTotals(state, month, fx).reduce((sum, item) => sum + item.total, 0);
}

export function spentMeta(state: AppState, month = state.month, fx: FxBook | null = null): { approx: boolean; pending: boolean } {
  const totals = categoryTotals(state, month, fx);
  return { approx: totals.some((item) => item.approx), pending: totals.some((item) => item.pending) || fxPending(state, month, fx) };
}

/** Currencies that cannot be turned into crowns, such as an unread XXX amount. */
export function foreignSpending(state: AppState, month = state.month, fx: FxBook | null = null): Array<{ currency: string; amount: number }> {
  const sums = new Map<string, number>();
  for (const row of spendingRows(state.transactions)) {
    if (monthKeyOf(row.booked_at) !== month) continue;
    if (crownQuote(row.amount, row.currency, row.booked_at, fx).status !== "unknown") continue;
    const code = currencyOf(row);
    sums.set(code, (sums.get(code) ?? 0) + row.amount);
  }
  return [...sums.entries()]
    .map(([currency, amount]) => ({ currency, amount: Math.round(amount * 100) / 100 }))
    .sort((a, b) => a.currency.localeCompare(b.currency));
}

export function fxPending(state: AppState, month = state.month, fx: FxBook | null = null): boolean {
  const parentIds = splitParents(state.transactions);
  return state.transactions.some(
    (row) =>
      !row.duplicate_of &&
      !parentIds.has(row.id) &&
      monthKeyOf(row.booked_at) === month &&
      crownQuote(row.amount, row.currency, row.booked_at, fx).status === "loading",
  );
}

function splitParents(transactions: Transaction[]): Set<string> {
  return new Set(transactions.map((row) => row.split_parent_id).filter((value): value is string => Boolean(value)));
}

function currencyOf(row: Transaction): string {
  return (row.currency || "CZK").toUpperCase();
}

function addCrown(slot: { total: number; approx: boolean; pending: boolean }, row: Transaction, fx: FxBook | null, categories: Category[] | null) {
  const quote = crownQuote(row.amount, row.currency, row.booked_at, fx);
  if (quote.status === "loading") {
    slot.pending = true;
    return;
  }
  if (quote.status === "unknown") return;
  const sign = categories && isRefund(row, categories) ? -1 : 1;
  slot.total += sign * quote.czk;
  if (quote.status === "converted") slot.approx = true;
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

export function categoryReport(state: AppState, categoryId: string, month: string, fx: FxBook | null = null) {
  const year = month.slice(0, 4);
  const parentIds = splitParents(state.transactions);
  const rows = state.transactions.filter(
    (row) => !row.duplicate_of && !parentIds.has(row.id) && row.category && inCategory(state.settings.categories, row.category, categoryId),
  );
  const sum = (list: Transaction[]) => {
    const slot = { total: 0, approx: false, pending: false };
    for (const row of list) addCrown(slot, row, fx, state.settings.categories);
    return { czk: Math.round(slot.total), approx: slot.approx, pending: slot.pending };
  };
  const inMonth = rows.filter((row) => monthKeyOf(row.booked_at) === month);
  const inYear = rows.filter((row) => monthKeyOf(row.booked_at).startsWith(year));
  const monthSum = sum(inMonth);
  const yearSum = sum(inYear);
  return {
    monthCzk: monthSum.czk,
    yearCzk: yearSum.czk,
    monthApprox: monthSum.approx,
    yearApprox: yearSum.approx,
    monthPending: monthSum.pending,
    yearPending: yearSum.pending,
    payments: [...inYear].sort((a, b) => b.booked_at.localeCompare(a.booked_at)),
  };
}

export type CategoryBrowseRow = {
  category: Category;
  depth: 0 | 1;
  monthCzk: number;
  yearCzk: number;
  monthApprox: boolean;
  yearApprox: boolean;
  pending: boolean;
  parentLabel: string | null;
};

/** Every category for the Kategorie list. Parents include their children. Hidden rows are separate. */
export function categoryBrowse(state: AppState, month = state.month, fx: FxBook | null = null): { visible: CategoryBrowseRow[]; hidden: CategoryBrowseRow[] } {
  const categories = state.settings.categories;
  const visible: CategoryBrowseRow[] = [];
  const hidden: CategoryBrowseRow[] = [];
  const row = (category: Category, depth: 0 | 1, parentLabel: string | null): CategoryBrowseRow => {
    const report = categoryReport(state, category.id, month, fx);
    return {
      category,
      depth,
      monthCzk: report.monthCzk,
      yearCzk: report.yearCzk,
      monthApprox: report.monthApprox,
      yearApprox: report.yearApprox,
      pending: report.monthPending || report.yearPending,
      parentLabel,
    };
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

export type PaymentRole = "transfer" | "refund" | "income" | "spend";

/** How an incoming payment should be labeled. Transfers win over refunds. */
export function paymentRole(
  row: Pick<Transaction, "direction" | "category" | "merchant" | "note">,
  categories: Category[] = [],
): PaymentRole {
  if (row.direction !== "in") return "spend";
  if (isOwnTransfer(row, categories)) return "transfer";
  if (isRefund(row, categories)) return "refund";
  return "income";
}

export function paymentRoleLabel(
  role: PaymentRole,
  categoryLabel?: string | null,
  options?: { incomeDetail?: string | null },
): string {
  if (role === "transfer") return "Převod";
  if (role === "refund") return "vráceno";
  if (role === "income") return options?.incomeDetail ? `Příjem · ${options.incomeDetail}` : "Příjem";
  return categoryLabel || "Nepřiřazeno";
}

export function incomeDetailLabel(
  row: Pick<Transaction, "category">,
  categories: Category[],
): string | null {
  if (!isIncomeCategory(categories, row.category)) return null;
  const category = categories.find((item) => item.id === row.category);
  if (!category?.parent_id) return null;
  return category.label;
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

export function incomeReceived(state: AppState, month = state.month, fx: FxBook | null = null): number {
  const slot = { total: 0, approx: false, pending: false };
  for (const row of state.transactions) {
    if (row.direction !== "in" || row.duplicate_of || monthKeyOf(row.booked_at) !== month) continue;
    if (isOwnTransfer(row, state.settings.categories) || isRefund(row, state.settings.categories)) continue;
    addCrown(slot, row, fx, null);
  }
  return Math.round(slot.total);
}

export function monthActivity(state: AppState): Transaction[] {
  const parentIds = new Set(
    state.transactions.map((row) => row.split_parent_id).filter((value): value is string => Boolean(value)),
  );
  return state.transactions
    .filter((row) => !row.duplicate_of && !parentIds.has(row.id) && monthKeyOf(row.booked_at) === state.month)
    .sort((a, b) => b.booked_at.localeCompare(a.booked_at));
}
