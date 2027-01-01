import { DEFAULT_CATEGORIES, ensureIncomeCategories, ensureTransferCategory } from "./categories";
import { daysAgoIso, hoursAgoIso, pragueMonthKey } from "./format";
import { DEMO_SHARED_SPLIT } from "./shared-split";
import type { AppState, Transaction } from "./types";

function id(n: number): string {
  return `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
}

function row(
  n: number,
  partial: Pick<Transaction, "booked_at" | "amount" | "merchant" | "account" | "category"> &
    Partial<Transaction>,
  stamp: string,
): Transaction {
  return {
    id: id(n),
    currency: "CZK",
    card_last4: null,
    direction: "out",
    note: null,
    source: "manual",
    external_id: null,
    split_parent_id: null,
    duplicate_of: null,
    kind: "manual",
    subject: null,
    created_at: stamp,
    updated_at: stamp,
    ...partial,
  };
}

/** Sample month that matches the approved screen: Listopad figures when `now` is 28 Nov 2026. */
export function createDemoState(now = new Date()): AppState {
  const stamp = now.toISOString();
  const month = pragueMonthKey(now);
  const transactions: Transaction[] = [
    row(1, {
      booked_at: hoursAgoIso(now, 2),
      amount: 1142,
      merchant: "H&M Hradec",
      account: "Společný",
      category: "nakupy",
      card_last4: "2598",
    }, stamp),
    row(2, {
      booked_at: hoursAgoIso(now, 5),
      amount: 169,
      merchant: "Pai Thai",
      account: "Společný",
      category: "restaurace",
      card_last4: "2598",
    }, stamp),
    row(3, {
      booked_at: daysAgoIso(now, 3, 18, 40),
      amount: 1495,
      merchant: "Shell Kudowa",
      account: "Společný",
      category: "auto",
      card_last4: "2598",
    }, stamp),
    row(4, {
      booked_at: daysAgoIso(now, 11, 11, 20),
      amount: 438,
      merchant: "Lidl Náchod",
      account: "Revolut",
      category: "nakupy",
    }, stamp),
    row(5, {
      booked_at: daysAgoIso(now, 16, 17, 5),
      amount: 1800,
      merchant: "Albert",
      account: "Společný",
      category: "nakupy",
    }, stamp),
    row(6, {
      booked_at: daysAgoIso(now, 20, 12, 10),
      amount: 900,
      merchant: "dm",
      account: "Společný",
      category: "drogerie",
    }, stamp),
    row(7, {
      booked_at: daysAgoIso(now, 14, 19, 30),
      amount: 520,
      merchant: "Pizza Nuova",
      account: "Společný",
      category: "restaurace",
    }, stamp),
    row(8, {
      booked_at: daysAgoIso(now, 18, 12, 40),
      amount: 377,
      merchant: "Oběd",
      account: "Společný",
      category: "restaurace",
    }, stamp),
    row(9, {
      booked_at: daysAgoIso(now, 15, 15, 0),
      amount: 640,
      merchant: "IKEA",
      account: "Společný",
      category: "domov",
    }, stamp),
    row(10, {
      booked_at: daysAgoIso(now, 21, 9, 15),
      amount: 317,
      merchant: "JYSK",
      account: "Společný",
      category: "domov",
    }, stamp),
    row(11, {
      booked_at: stamp,
      amount: 300,
      merchant: "Revolut",
      account: "Revolut",
      category: null,
      card_last4: "2598",
      source: "csob_email",
      kind: "card_auth",
      subject: "Moje info - Platba kartou",
      note: "Autorizace kartou",
    }, stamp),
    row(12, {
      booked_at: daysAgoIso(now, 1, 8, 20),
      amount: 189,
      merchant: "Bolt",
      account: "Společný",
      category: null,
      card_last4: "2598",
    }, stamp),
    row(13, {
      booked_at: daysAgoIso(now, 2, 16, 45),
      amount: 246,
      merchant: "Lékárna",
      account: "Společný",
      category: null,
    }, stamp),
    row(14, {
      booked_at: daysAgoIso(now, 4, 9, 0),
      amount: 42000,
      merchant: "Výplata",
      account: "Běžný účet",
      category: "prijmy-vyplata",
      direction: "in",
    }, stamp),
    row(15, {
      booked_at: daysAgoIso(now, 5, 11, 10),
      amount: 1500,
      merchant: "Převod",
      account: "Běžný účet",
      category: "prevod",
      direction: "in",
    }, stamp),
  ];

  return {
    demo: true,
    month,
    transactions,
    settings: {
      living_budget: 20000,
      fixed_costs: 15377,
      credit_balance: 3365,
      reserve_target: 30000,
      reserve_current: 3351,
      categories: ensureIncomeCategories(
        ensureTransferCategory([
          ...DEFAULT_CATEGORIES.map((category) => ({ ...category })),
          { id: "zdravi", label: "Péče a zdraví", icon: "heart", tint: "#FFE8E6", color: "#FF3B30" },
          { id: "drogerie", label: "Drogerie", icon: "bag", tint: "#E7F0FF", color: "#3478F6", parent_id: "nakupy" },
        ]),
      ),
      updated_at: stamp,
      shared_split: {
        ...DEMO_SHARED_SPLIT,
        customItems: DEMO_SHARED_SPLIT.customItems.map((item) => ({ ...item })),
      },
    },
    incomes: [{ month, income: 67000, updated_at: stamp }],
    pendingDeletes: [],
    dirtyIds: [],
    unmergedIds: [],
  };
}
