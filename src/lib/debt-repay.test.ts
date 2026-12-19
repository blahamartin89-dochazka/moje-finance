import { describe, expect, it } from "vitest";
import { compactInstallments, planRepayment } from "./debt-repay";
import { debtOverview } from "./debt-detail";
import { remainingDebt, unpaidInstallments } from "./wealth";
import type { DebtInstallment } from "./wealth";

const helenka: DebtInstallment[] = [
  { id: "h1", debt_id: "helenka", due_date: "2027-01-20", amount_czk: 3000, paid_at: null },
  { id: "h2", debt_id: "helenka", due_date: "2027-02-20", amount_czk: 3000, paid_at: null },
  { id: "h3", debt_id: "helenka", due_date: "2027-03-20", amount_czk: 3000, paid_at: null },
  { id: "tail", debt_id: "helenka", due_date: "2027-04-20", amount_czk: 700, paid_at: null },
];

function apply(rows: DebtInstallment[], plan: ReturnType<typeof planRepayment>): DebtInstallment[] {
  if (!plan.ok) throw new Error(plan.message);
  const next = rows.map((row) => {
    const update = plan.updates.find((item) => item.id === row.id);
    return update ? { ...row, amount_czk: update.amount_czk, paid_at: update.paid_at } : row;
  });
  if (plan.insert) {
    next.push({ id: "paid-slice", debt_id: plan.insert.debt_id, due_date: plan.insert.due_date, amount_czk: plan.insert.amount_czk, paid_at: plan.insert.paid_at });
  }
  return next;
}

describe("debt repayment", () => {
  it("marks the next installment paid when the amount matches", () => {
    const plan = planRepayment(helenka, "helenka", 3000, "2026-12-19T12:00:00Z", "2026-12-19");
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.updates).toEqual([{ id: "h1", amount_czk: 3000, paid_at: "2026-12-19T12:00:00Z" }]);
    expect(remainingDebt(apply(helenka, plan))).toBe(6700);
  });

  it("trims Helenka's tail when 6 000 Kč is paid against a 3 000 Kč installment", () => {
    const plan = planRepayment(helenka, "helenka", 6000, "2026-12-19T12:00:00Z", "2026-12-19");
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    const after = apply(helenka, plan);
    expect(after.find((row) => row.id === "h1")).toMatchObject({ amount_czk: 6000, paid_at: "2026-12-19T12:00:00Z" });
    expect(after.find((row) => row.id === "tail")).toMatchObject({ amount_czk: 0, paid_at: "2026-12-19T12:00:00Z" });
    expect(after.find((row) => row.id === "h3")).toMatchObject({ amount_czk: 700, paid_at: null });
    expect(remainingDebt(after)).toBe(3700);
    const overview = debtOverview([{ id: "helenka", creditor: "Helenka", label: "Půjčka", note: null }], after);
    expect(overview.payoffDate).toBe("2027-03-20");
    expect(overview.cards[0]?.installments.some((row) => row.amount_czk <= 0)).toBe(false);
  });

  it("records a partial payment and keeps the rest of the next installment open", () => {
    const plan = planRepayment(helenka, "helenka", 1000, "2026-12-19T12:00:00Z", "2026-12-19");
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    const after = apply(helenka, plan);
    expect(after.find((row) => row.id === "h1")).toMatchObject({ amount_czk: 2000, paid_at: null });
    expect(plan.insert).toMatchObject({ amount_czk: 1000, due_date: "2026-12-19", paid_at: "2026-12-19T12:00:00Z" });
    expect(remainingDebt(after)).toBe(8700);
  });

  it("ignores retired zero installments in counts and upcoming rows", () => {
    const rows: DebtInstallment[] = [
      ...helenka,
      { id: "gone", debt_id: "helenka", due_date: "2027-05-20", amount_czk: 0, paid_at: "2026-12-19T12:00:00Z" },
      { id: "open-zero", debt_id: "helenka", due_date: "2027-06-20", amount_czk: 0, paid_at: null },
    ];
    expect(unpaidInstallments(rows).map((row) => row.id)).toEqual(["h1", "h2", "h3", "tail"]);
    expect(remainingDebt(rows)).toBe(9700);
    const overview = debtOverview([{ id: "helenka", creditor: "Helenka", label: "Půjčka", note: null }], rows);
    expect(overview.remainingCount).toBe(4);
    expect(overview.cards[0]?.totalCount).toBe(4);
  });

  it("shows the next four unpaid rows and the latest paid rows until expanded", () => {
    const rows: DebtInstallment[] = Array.from({ length: 8 }, (_, index) => ({
      id: String(index),
      debt_id: "helenka",
      due_date: `2027-${String(index + 1).padStart(2, "0")}-20`,
      amount_czk: 3000,
      paid_at: index < 2 ? `2026-12-0${index + 1}T12:00:00Z` : null,
    }));
    const compact = compactInstallments(rows, false);
    expect(compact.map((row) => row.id)).toEqual(["0", "1", "2", "3", "4", "5"]);
    expect(compactInstallments(rows, true)).toHaveLength(8);
  });
});
