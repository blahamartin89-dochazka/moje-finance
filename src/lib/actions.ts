import { applyImport, parsedToTransaction } from "./import-transaction";
import { parseCsobEmail } from "./csob/parse";
import { pragueMonthKey } from "./format";
import { createDemoState } from "./sample";
import type { AppState, Settings, Transaction } from "./types";

function touch(row: Transaction, patch: Partial<Transaction>, now: Date): Transaction {
  return { ...row, ...patch, updated_at: now.toISOString() };
}

export function assignCategory(state: AppState, id: string, categoryId: string, now = new Date()): AppState {
  return {
    ...state,
    demo: false,
    transactions: state.transactions.map((row) =>
      row.id === id ? touch(row, { category: categoryId }, now) : row,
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
  });
  return {
    ...state,
    demo: false,
    transactions: [
      ...state.transactions.map((row) => (row.id === id ? touch(row, { category: null }, now) : row)),
      child(first, category1),
      child(second, category2),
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
  };
  return { ...state, demo: false, transactions: [row, ...state.transactions] };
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
  };
}

export function restoreTransactions(state: AppState, rows: Transaction[]): AppState {
  const ids = new Set(rows.map((row) => row.id));
  const missing = rows.filter((row) => !state.transactions.some((item) => item.id === row.id));
  return {
    ...state,
    transactions: [...missing, ...state.transactions],
    pendingDeletes: state.pendingDeletes.filter((item) => !ids.has(item)),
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
    state: { ...state, demo: false, transactions: applied.rows },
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
  };
}

export function restoreDemo(now = new Date()): AppState {
  return createDemoState(now);
}
