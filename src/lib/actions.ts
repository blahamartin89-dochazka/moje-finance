import { applyCategoryOrder, reparentSubcategory } from "./categories";
import { applyImport, parsedToTransaction } from "./import-transaction";
import { parseCsobEmail } from "./csob/parse";
import { pragueMonthKey } from "./format";
import { createDemoState } from "./sample";
import { splitParts } from "./split-payment";
import type { AppState, Settings, Transaction } from "./types";

function touch(row: Transaction, patch: Partial<Transaction>, now: Date): Transaction {
  const stamp = now.toISOString();
  return { ...row, ...patch, updated_at: stamp, client_updated_at: stamp };
}

function dirty(state: AppState, ids: string[]): string[] {
  return [...new Set([...(state.dirtyIds ?? []), ...ids])];
}

export function assignCategory(state: AppState, id: string, categoryId: string, now = new Date()): AppState {
  return assignCategories(state, [id], categoryId, now);
}

export function assignCategories(state: AppState, ids: string[], categoryId: string, now = new Date()): AppState {
  const chosen = new Set(ids);
  if (chosen.size === 0) return state;
  return {
    ...state,
    demo: false,
    dirtyIds: dirty(state, ids),
    transactions: state.transactions.map((row) =>
      chosen.has(row.id) ? touch(row, { category: categoryId }, now) : row,
    ),
  };
}

export function splitTransaction(
  state: AppState,
  id: string,
  part1: number,
  category1: string,
  category2: string,
  now = new Date(),
): AppState {
  const parent = state.transactions.find((row) => row.id === id);
  if (!parent) return state;
  const total = Math.round(parent.amount * 100) / 100;
  const first = Math.round(part1 * 100) / 100;
  if (!(first > 0) || first >= total) return state;
  const second = Math.round((total - first) * 100) / 100;
  const stamp = now.toISOString();
  const child = (amount: number, category: string): Transaction => ({
    ...parent,
    id: crypto.randomUUID(),
    amount,
    category,
    split_parent_id: parent.id,
    duplicate_of: null,
    external_id: null,
    created_at: stamp,
    updated_at: stamp,
    client_updated_at: stamp,
  });
  const children = [child(first, category1), child(second, category2)];
  return {
    ...state,
    demo: false,
    dirtyIds: dirty(state, [id, ...children.map((row) => row.id)]),
    transactions: [
      ...state.transactions.map((row) => (row.id === id ? touch(row, { category: null }, now) : row)),
      ...children,
    ],
  };
}

/**
 * Split one payment into two standalone rows.
 * The original keeps its id, category, date, merchant, account, currency, direction and external_id.
 * The new row gets a fresh id, the chosen category, and no external_id so Supabase cannot collide.
 */
export function splitPayment(
  state: AppState,
  id: string,
  secondAmount: number,
  secondCategory: string,
  secondNote?: string | null,
  now = new Date(),
): AppState {
  const parent = state.transactions.find((row) => row.id === id);
  if (!parent || !secondCategory) return state;
  const parts = splitParts(parent.amount, secondAmount);
  if (!parts) return state;
  const stamp = now.toISOString();
  const child: Transaction = {
    ...parent,
    id: crypto.randomUUID(),
    amount: parts.second,
    category: secondCategory,
    note: secondNote === undefined ? parent.note : secondNote?.trim() || null,
    external_id: null,
    split_parent_id: null,
    duplicate_of: null,
    possible_duplicate_of: null,
    created_at: stamp,
    updated_at: stamp,
    client_updated_at: stamp,
  };
  return {
    ...state,
    demo: false,
    dirtyIds: dirty(state, [id, child.id]),
    transactions: [
      ...state.transactions.map((row) => (row.id === id ? touch(row, { amount: parts.first }, now) : row)),
      child,
    ],
  };
}

export function addCash(state: AppState, amount: number, categoryId: string, now = new Date()): AppState {
  const rounded = Math.round(amount);
  if (!(rounded > 0)) return state;
  const stamp = now.toISOString();
  const row: Transaction = {
    id: crypto.randomUUID(),
    booked_at: stamp,
    amount: rounded,
    currency: "CZK",
    merchant: "Hotovost",
    card_last4: null,
    account: "Hotovost",
    direction: "out",
    category: categoryId,
    note: null,
    source: "manual",
    external_id: null,
    split_parent_id: null,
    duplicate_of: null,
    kind: "manual",
    subject: null,
    created_at: stamp,
    updated_at: stamp,
    client_updated_at: stamp,
  };
  return { ...state, demo: false, dirtyIds: dirty(state, [row.id]), transactions: [row, ...state.transactions] };
}

export function updateTransaction(
  state: AppState,
  id: string,
  patch: Partial<Pick<Transaction, "amount" | "merchant" | "account" | "note" | "category" | "booked_at">>,
  now = new Date(),
): AppState {
  return {
    ...state,
    demo: false,
    dirtyIds: dirty(state, [id]),
    transactions: state.transactions.map((row) => (row.id === id ? touch(row, patch, now) : row)),
  };
}

export function deletedIds(state: AppState, id: string): string[] {
  return state.transactions.filter((row) => row.id === id || row.split_parent_id === id).map((row) => row.id);
}

export function deleteTransaction(state: AppState, id: string): AppState {
  const ids = new Set(deletedIds(state, id));
  return {
    ...state,
    demo: false,
    transactions: state.transactions.filter((row) => !ids.has(row.id)),
    pendingDeletes: [...state.pendingDeletes, ...ids],
    dirtyIds: (state.dirtyIds ?? []).filter((item) => !ids.has(item)),
  };
}

export function restoreTransactions(state: AppState, rows: Transaction[]): AppState {
  const ids = new Set(rows.map((row) => row.id));
  const missing = rows.filter((row) => !state.transactions.some((item) => item.id === row.id));
  return {
    ...state,
    transactions: [...missing, ...state.transactions],
    pendingDeletes: state.pendingDeletes.filter((item) => !ids.has(item)),
    dirtyIds: dirty(state, [...ids]),
  };
}

export function setIncome(state: AppState, month: string, amount: number, now = new Date()): AppState {
  const income = Math.max(0, Math.round(amount));
  const stamp = now.toISOString();
  const incomes = state.incomes.some((row) => row.month === month)
    ? state.incomes.map((row) => (row.month === month ? { ...row, income, updated_at: stamp } : row))
    : [...state.incomes, { month, income, updated_at: stamp }];
  return { ...state, demo: false, incomes };
}

export function addCategory(state: AppState, category: Settings["categories"][number], now = new Date()): AppState {
  return addCategories(state, [category], now);
}

/** Add the category that was just typed and put the open payment on it. A child wins over its parent. */
export function assignCreatedCategory(
  state: AppState,
  paymentIds: string[],
  category: Settings["categories"][number],
  child?: Settings["categories"][number],
  now = new Date(),
): AppState {
  const created = child ? [category, child] : [category];
  const withCategories = addCategories(state, created, now);
  const target = child?.id ?? category.id;
  const ids = paymentIds.filter(Boolean);
  if (!target || ids.length === 0) return withCategories;
  return assignCategories(withCategories, ids, target, now);
}

export function addCategories(state: AppState, categories: Settings["categories"], now = new Date()): AppState {
  const known = new Set(state.settings.categories.map((item) => item.id));
  const extra = categories.filter((item) => item.id && !known.has(item.id));
  if (extra.length === 0) return state;
  return updateSettings(state, { categories: [...state.settings.categories, ...extra] }, now);
}

export function setCategoryHidden(state: AppState, id: string, hidden: boolean, now = new Date()): AppState {
  return updateSettings(
    state,
    { categories: state.settings.categories.map((item) => (item.id === id ? { ...item, hidden } : item)) },
    now,
  );
}

/** Saves the manual tile order for the listed category ids. */
export function reorderCategories(state: AppState, orderedIds: string[], now = new Date()): AppState {
  if (orderedIds.length < 2) return state;
  return updateSettings(state, { categories: applyCategoryOrder(state.settings.categories, orderedIds) }, now);
}

/** Same settings sync as a rename: only the subcategory row changes, payments keep their category id. */
export function moveSubcategory(state: AppState, subcategoryId: string, newParentId: string, now = new Date()): AppState {
  const categories = reparentSubcategory(state.settings.categories, subcategoryId, newParentId);
  if (!categories) return state;
  return updateSettings(state, { categories }, now);
}

export function updateSettings(state: AppState, patch: Partial<Settings>, now = new Date()): AppState {
  return {
    ...state,
    demo: false,
    settings: { ...state.settings, ...patch, updated_at: now.toISOString() },
  };
}

export function importEmail(
  state: AppState,
  subject: string,
  body: string,
  receivedAt?: string,
  now = new Date(),
): { state: AppState; message: string; ok: boolean } {
  const parsed = parseCsobEmail({ subject, body, receivedAt });
  if (!parsed) {
    return { state, ok: false, message: "Tomuhle e-mailu nerozumím. Zkontroluj předmět a text." };
  }
  const row = parsedToTransaction(parsed, crypto.randomUUID(), now);
  const applied = applyImport(state.transactions, row);
  if (applied.outcome.status === "exists") {
    return { state, ok: true, message: "Tahle platba už v seznamu je." };
  }
  const merged = applied.outcome.status === "merged";
  return {
    ok: true,
    message: merged ? "Načteno a sloučeno s podobnou platbou." : "Platba je v seznamu k přiřazení.",
    state: {
      ...state,
      demo: false,
      transactions: applied.rows,
      dirtyIds: dirty(
        state,
        applied.rows.filter((row) => !state.transactions.some((old) => old.id === row.id && old.updated_at === row.updated_at)).map((row) => row.id),
      ),
    },
  };
}

export function unmergePair(state: AppState, id: string, now = new Date()): AppState {
  const row = state.transactions.find((item) => item.id === id);
  const otherId = row?.duplicate_of;
  if (!otherId) return state;
  const stamp = now.toISOString();
  const ids = [id, otherId];
  return {
    ...state,
    dirtyIds: dirty(state, ids),
    unmergedIds: [...new Set([...(state.unmergedIds ?? []), ...ids])],
    transactions: state.transactions.map((item) =>
      ids.includes(item.id) ? { ...item, duplicate_of: null, updated_at: stamp, client_updated_at: stamp } : item,
    ),
  };
}

export function startFresh(state: AppState, now = new Date()): AppState {
  return {
    demo: false,
    month: pragueMonthKey(now),
    transactions: [],
    settings: state.settings,
    incomes: [],
    pendingDeletes: [...state.pendingDeletes, ...state.transactions.map((row) => row.id)],
    dirtyIds: [],
    unmergedIds: state.unmergedIds ?? [],
  };
}

export function restoreDemo(now = new Date()): AppState {
  return createDemoState(now);
}
