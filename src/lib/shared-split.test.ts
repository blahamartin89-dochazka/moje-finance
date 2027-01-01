import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createDemoState } from "./sample";
import {
  DEMO_SHARED_SPLIT,
  householdRecurring,
  incomeFromCategory,
  normalizeSharedSplit,
  overviewSplitLine,
  sharedExpenseRows,
  sharedExpenseTotal,
  sharedSplitOf,
  splitByIncome,
  suggestedMyIncome,
} from "./shared-split";
import type { RecurringPayRow } from "./pay-groups";

const NOW = new Date("2026-11-28T18:00:00+01:00");

const recurring: RecurringPayRow[] = [
  { id: "h", name: "Hypotéka", amount_czk: 4500, day_of_month: 20, account: null, kind: "hypoteka", note: null, active: true, pay_group: "domov" },
  { id: "i", name: "Internet", amount_czk: 600, day_of_month: 12, account: null, kind: "trvala", note: null, active: true, pay_group: "domov" },
  { id: "p", name: "Pojištění", amount_czk: 350, day_of_month: 15, account: null, kind: "trvala", note: null, active: true, pay_group: "rodina" },
  { id: "a", name: "Auto", amount_czk: 900, day_of_month: 8, account: null, kind: "trvala", note: null, active: true, pay_group: "auto" },
];

describe("shared split math", () => {
  it("rounds percents and keeps the crown payments equal to the total", () => {
    const result = splitByIncome(42000, 28000, 12250);
    expect(result).toEqual({
      myPercent: 60,
      partnerPercent: 40,
      total: 12250,
      myPay: 7350,
      partnerPay: 4900,
    });
    expect(result!.myPay + result!.partnerPay).toBe(result!.total);
  });

  it("gives the leftover crown to the partner so the sum still matches", () => {
    const result = splitByIncome(1, 1, 1);
    expect(result?.myPay).toBe(1);
    expect(result?.partnerPay).toBe(0);
    expect((result?.myPay ?? 0) + (result?.partnerPay ?? 0)).toBe(1);
    expect((result?.myPercent ?? 0) + (result?.partnerPercent ?? 0)).toBe(100);
  });

  it("returns nothing when both incomes are empty", () => {
    expect(splitByIncome(0, 0, 1000)).toBeNull();
  });
});

describe("suggested income", () => {
  it("prefills from incoming payments in the Příjmy category", () => {
    const state = createDemoState(NOW);
    expect(incomeFromCategory(state, state.month)).toBe(42000);
    expect(suggestedMyIncome(state, state.month, "month")).toEqual({
      amount: 42000,
      source: "Z plateb v kategorii Příjmy za tento měsíc.",
    });
  });

  it("falls back to the stored month income when no income payments exist", () => {
    const state = createDemoState(NOW);
    state.transactions = state.transactions.filter((row) => row.direction !== "in");
    state.incomes = [{ month: state.month, income: 31000, updated_at: NOW.toISOString() }];
    expect(suggestedMyIncome(state, state.month, "month")).toEqual({
      amount: 31000,
      source: "Z uložené výplaty za tento měsíc.",
    });
  });

  it("stays empty when nothing is known", () => {
    const state = createDemoState(NOW);
    state.transactions = [];
    state.incomes = [];
    expect(suggestedMyIncome(state, state.month, "month")).toEqual({
      amount: null,
      source: "Zatím nic nenašlo. Zadej částku.",
    });
  });

  it("averages the last three months that have income", () => {
    const state = createDemoState(NOW);
    state.month = "2026-11";
    state.incomes = [
      { month: "2026-11", income: 30000, updated_at: NOW.toISOString() },
      { month: "2026-10", income: 33000, updated_at: NOW.toISOString() },
      { month: "2026-09", income: 36000, updated_at: NOW.toISOString() },
    ];
    state.transactions = [];
    expect(suggestedMyIncome(state, "2026-11", "average3").amount).toBe(33000);
  });
});

describe("shared expenses", () => {
  it("prefills Domov and Rodina a pojištění and skips other groups", () => {
    expect(householdRecurring(recurring).map((row) => row.name)).toEqual(["Hypotéka", "Internet", "Pojištění"]);
  });

  it("counts only checked items, including custom calculator rows", () => {
    const settings = normalizeSharedSplit({
      ...DEMO_SHARED_SPLIT,
      sharedRecurring: { i: false },
      customItems: [
        { id: "c1", name: "Elektřina", amount: 1400, shared: true },
        { id: "c2", name: "Plyn", amount: 900, shared: false },
      ],
    });
    const rows = sharedExpenseRows(recurring, settings);
    expect(sharedExpenseTotal(rows)).toBe(4500 + 350 + 1400);
  });

  it("uses sample calculator data in demo mode", () => {
    const state = createDemoState(NOW);
    const settings = sharedSplitOf(state);
    expect(settings.partnerIncome).toBe(28000);
    expect(settings.customItems.map((item) => item.name)).toEqual(["Správa budov", "Jídlo a drogerie"]);
  });

  it("writes a short overview line", () => {
    expect(overviewSplitLine("Já", "Partnerka", splitByIncome(42000, 28000, 12250))).toBe(
      "Společné výdaje tento měsíc: já 7\u00a0350\u00a0Kč · partnerka 4\u00a0900\u00a0Kč",
    );
  });
});

describe("shared split migration", () => {
  it("only adds a finance_settings column and keeps owner access", () => {
    const sql = readFileSync(
      path.join(process.cwd(), "supabase/migrations/20270101100000_finance_shared_split.sql"),
      "utf8",
    ).toLowerCase();
    expect(sql).toContain("alter table public.finance_settings");
    expect(sql).toContain("shared_split jsonb");
    for (const forbidden of ["user_data", "drop table", "auth.users"]) {
      expect(sql).not.toContain(forbidden);
    }
  });
});
