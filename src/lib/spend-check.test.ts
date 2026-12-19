import { describe, expect, it } from "vitest";
import { affordPurchase, nextPayday, obligationsUntilPayday, parseSpendAmount, spendingVerdict } from "./spend-check";
import type { DebtInstallment, RecurringPayment } from "./wealth";

const NOW = new Date("2026-12-19T12:00:00+01:00");

const salary = {
  booked_at: "2026-12-04T11:00:00+00:00",
  category: "prijmy-vyplata",
  duplicate_of: null,
  direction: "in",
};

describe("payday window", () => {
  it("uses the recorded salary day and looks ahead to the next one", () => {
    expect(nextPayday([salary], NOW)).toBe("2027-01-04");
  });

  it("falls back to 30 days when no salary is stored", () => {
    const recurring: RecurringPayment[] = [
      { id: "1", name: "Hypotéka", amount_czk: 4878.8, day_of_month: 25, kind: "hypoteka", note: null, active: true },
    ];
    const result = obligationsUntilPayday(recurring, [], NOW, null);
    expect(result.horizonDays).toBe(30);
    expect(result.total).toBe(4878.8);
  });

  it("counts a debt installment only when it falls before the next payday", () => {
    const installments: Array<DebtInstallment & { name: string }> = [
      { id: "hc", debt_id: "d", due_date: "2027-01-20", amount_czk: 4861, paid_at: null, name: "Home Credit" },
    ];
    const untilPayday = obligationsUntilPayday([], installments, NOW, "2027-01-04");
    expect(untilPayday.total).toBe(0);
    const later = obligationsUntilPayday([], installments, NOW, "2027-01-20");
    expect(later.total).toBe(4861);
  });
});

describe("spending verdict", () => {
  it("is red when bills exceed cash", () => {
    const verdict = spendingVerdict({ totalCash: 4000, obligations: 5000, payday: "2027-01-04" });
    expect(verdict.tone).toBe("red");
    expect(verdict.pill).toBe("Brzdi — neutrácej!");
  });

  it("is orange while the reserve is still short", () => {
    const verdict = spendingVerdict({ totalCash: 20000, obligations: 5000, payday: "2027-01-04" });
    expect(verdict.tone).toBe("orange");
    expect(verdict.freeAfterBills).toBe(15000);
    expect(verdict.line).toContain("Volně po platbách");
  });

  it("is green when cash covers the reserve and bills", () => {
    const verdict = spendingVerdict({ totalCash: 120000, obligations: 8000, payday: "2027-01-04" });
    expect(verdict.tone).toBe("green");
    expect(verdict.pill).toBe("Můžeš utrácet");
  });
});

describe("afford calculator", () => {
  it("refuses a purchase that would miss the bills", () => {
    const verdict = affordPurchase({ amount: 20000, totalCash: 20000, obligations: 5000 });
    expect(verdict?.badge).toBe("NE — nekupuj to");
    expect(verdict?.line).toContain("chybělo");
  });

  it("warns when the reserve is still being built", () => {
    const verdict = affordPurchase({ amount: 1000, totalCash: 20000, obligations: 5000 });
    expect(verdict?.tone).toBe("careful");
    expect(verdict?.line).toContain("Zbude ti");
  });

  it("allows a purchase that keeps the reserve and a cushion", () => {
    const verdict = affordPurchase({ amount: 2000, totalCash: 130000, obligations: 8000 });
    expect(verdict?.tone).toBe("yes");
    expect(verdict?.badge).toBe("ANO — můžeš si to dovolit");
  });

  it("reads a crown amount typed with spaces", () => {
    expect(parseSpendAmount("2 500 Kč")).toBe(2500);
    expect(parseSpendAmount("")).toBeNull();
  });
});
