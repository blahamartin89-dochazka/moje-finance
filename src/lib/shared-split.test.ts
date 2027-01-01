import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createDemoState } from "./sample";
import {
  DEMO_DEBTS,
  DEMO_SHARED_SPLIT,
  activeDebtItems,
  householdRecurring,
  incomeFromCategory,
  normalizeSharedSplit,
  overviewSplitLine,
  settleShared,
  settlementSentence,
  sharedExpenseRows,
  sharedExpenseTotal,
  sharedSplitOf,
  splitByIncome,
  suggestedMyIncome,
  type SharedExpenseRow,
} from "./shared-split";
import type { RecurringPayRow } from "./pay-groups";

const NOW = new Date("2026-11-28T18:00:00+01:00");

const recurring: RecurringPayRow[] = [
  { id: "h", name: "Hypotéka", amount_czk: 4500, day_of_month: 20, account: null, kind: "hypoteka", note: null, active: true, pay_group: "domov" },
  { id: "i", name: "Internet", amount_czk: 600, day_of_month: 12, account: null, kind: "trvala", note: null, active: true, pay_group: "domov" },
  { id: "p", name: "Pojištění", amount_czk: 350, day_of_month: 15, account: null, kind: "trvala", note: null, active: true, pay_group: "rodina" },
  { id: "a", name: "Auto", amount_czk: 900, day_of_month: 8, account: null, kind: "trvala", note: null, active: true, pay_group: "auto" },
];

function row(partial: Partial<SharedExpenseRow> & Pick<SharedExpenseRow, "id" | "amount" | "paidBy">): SharedExpenseRow {
  return {
    name: partial.name ?? partial.id,
    shared: partial.shared ?? true,
    kind: partial.kind ?? "custom",
    ...partial,
  };
}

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

describe("settlement", () => {
  it("asks the partner to send the rest when I paid every shared item", () => {
    const result = settleShared(42000, 28000, [
      row({ id: "a", amount: 7350, paidBy: "me" }),
      row({ id: "b", amount: 4900, paidBy: "me" }),
    ]);
    expect(result?.total).toBe(12250);
    expect(result?.myFair ?? result?.myPay).toBe(7350);
    expect(result?.myDirect).toBe(12250);
    expect(result?.partnerDirect).toBe(0);
    expect(result?.balance).toBe(4900);
    expect(result?.myDirect + (result?.partnerDirect ?? 0) + (result?.jointTotal ?? 0)).toBe(result?.total);
    expect(settlementSentence("Já", "Partnerka", result)).toBe("Partnerka ti má poslat 4\u00a0900\u00a0Kč.");
  });

  it("asks me to send money when the partner paid more than their share", () => {
    const result = settleShared(50000, 50000, [
      row({ id: "a", amount: 1000, paidBy: "partner" }),
      row({ id: "b", amount: 1000, paidBy: "partner" }),
    ]);
    expect(result?.myPay).toBe(1000);
    expect(result?.partnerPay).toBe(1000);
    expect(result?.balance).toBe(-1000);
    expect(settlementSentence("Já", "Partnerka", result)).toBe("Ty máš poslat partnerce 1\u00a0000\u00a0Kč.");
  });

  it("treats a difference of 100 Kč as settled and 101 Kč as not", () => {
    const even = settleShared(50000, 50000, [
      row({ id: "a", amount: 1100, paidBy: "me" }),
      row({ id: "b", amount: 900, paidBy: "partner" }),
    ]);
    expect(even?.balance).toBe(100);
    expect(even?.settled).toBe(true);
    expect(settlementSentence("Já", "Partnerka", even)).toBe("Je to vyrovnané.");

    const uneven = settleShared(50000, 50000, [
      row({ id: "a", amount: 1101, paidBy: "me" }),
      row({ id: "b", amount: 899, paidBy: "partner" }),
    ]);
    expect(uneven?.balance).toBe(101);
    expect(uneven?.settled).toBe(false);
  });

  it("splits joint-account items by income and keeps both sends equal to the joint total", () => {
    const result = settleShared(42000, 28000, [
      row({ id: "food", amount: 6001, paidBy: "joint" }),
      row({ id: "rent", amount: 4000, paidBy: "me" }),
    ]);
    expect(result?.jointTotal).toBe(6001);
    expect((result?.myJointSend ?? 0) + (result?.partnerJointSend ?? 0)).toBe(6001);
    expect(result?.myJointSend).toBe(Math.round(6001 * 42000 / 70000));
    expect(result?.myDirect).toBe(4000);
    expect(result?.myPay + result!.partnerPay).toBe(result?.total);
    expect(result?.balance).toBe(4000 + result!.myJointSend - result!.myPay);
  });

  it("keeps fair shares, direct payments and the settlement consistent after rounding", () => {
    const result = settleShared(33333, 16667, [
      row({ id: "a", amount: 1001, paidBy: "me" }),
      row({ id: "b", amount: 502, paidBy: "partner" }),
      row({ id: "c", amount: 333, paidBy: "joint" }),
    ]);
    expect(result!.myPay + result!.partnerPay).toBe(result!.total);
    expect(result!.myDirect + result!.partnerDirect + result!.jointTotal).toBe(result!.total);
    expect(result!.myJointSend + result!.partnerJointSend).toBe(result!.jointTotal);
    expect(result!.balance).toBe(result!.myDirect + result!.myJointSend - result!.myPay);
    expect(result!.partnerDirect + result!.partnerJointSend - result!.partnerPay).toBe(-result!.balance);
  });

  it("writes the overview settlement line", () => {
    const result = settleShared(42000, 28000, [row({ id: "a", amount: 10000, paidBy: "me" })]);
    expect(overviewSplitLine("Já", "Partnerka", result)).toBe("Společné výdaje: partnerka ti pošle 4\u00a0000\u00a0Kč");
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
    expect(householdRecurring(recurring).map((item) => item.name)).toEqual(["Hypotéka", "Internet", "Pojištění"]);
  });

  it("counts only checked items, including custom calculator rows and shared debts", () => {
    const settings = normalizeSharedSplit({
      ...DEMO_SHARED_SPLIT,
      sharedRecurring: { i: false },
      sharedDebts: { d1: true },
      customItems: [
        { id: "c1", name: "Elektřina", amount: 1400, shared: true, paidBy: "partner" },
        { id: "c2", name: "Plyn", amount: 900, shared: false },
      ],
    });
    const rows = sharedExpenseRows(recurring, [{ id: "d1", name: "Splátka", monthlyCzk: 1500 }], settings);
    expect(sharedExpenseTotal(rows)).toBe(4500 + 350 + 1400 + 1500);
    expect(rows.find((item) => item.id === "c1")?.paidBy).toBe("partner");
    expect(rows.find((item) => item.id === "h")?.paidBy).toBe("me");
  });

  it("uses a calculator amount override without changing the source payment", () => {
    const settings = normalizeSharedSplit({
      ...DEMO_SHARED_SPLIT,
      amountOverrides: { h: 4700, d1: 1600 },
    });
    const rows = sharedExpenseRows(recurring, [{ id: "d1", name: "Splátka", monthlyCzk: 1500 }], settings);
    expect(rows.find((item) => item.id === "h")?.amount).toBe(4700);
    expect(rows.find((item) => item.id === "d1")?.amount).toBe(1600);
    expect(recurring.find((item) => item.id === "h")?.amount_czk).toBe(4500);
    const checked = rows.filter((item) => item.shared);
    expect(checked.every((item) => item.shared)).toBe(true);
    expect(checked.some((item) => item.id === "i" && item.shared)).toBe(true);
  });

  it("defaults a missing payer to Já", () => {
    const settings = normalizeSharedSplit({ customItems: [{ id: "c1", name: "Plyn", amount: 100, shared: true }] });
    expect(settings.customItems[0]?.paidBy).toBe("me");
  });

  it("takes the next unpaid installment of an active debt", () => {
    expect(
      activeDebtItems(
        [{ id: "d1", creditor: "Banka", label: "Půjčka" }],
        [
          { debt_id: "d1", due_date: "2026-10-10", amount_czk: 2000, paid_at: "2026-10-10" },
          { debt_id: "d1", due_date: "2026-12-10", amount_czk: 1800, paid_at: null },
          { debt_id: "d1", due_date: "2026-11-10", amount_czk: 1800, paid_at: null },
        ],
      ),
    ).toEqual([{ id: "d1", name: "Půjčka · Banka", monthlyCzk: 1800 }]);
  });

  it("uses sample calculator data in demo mode", () => {
    const state = createDemoState(NOW);
    const settings = sharedSplitOf(state);
    expect(settings.partnerIncome).toBe(28000);
    expect(settings.customItems.map((item) => item.name)).toEqual(["Správa budov", "Energie", "Jídlo a drogerie"]);
    expect(DEMO_DEBTS[0]?.monthlyCzk).toBe(1500);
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
