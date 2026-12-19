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

  it("is green when the daily amount until payday is comfortable, even below the reserve", () => {
    const verdict = spendingVerdict({ totalCash: 20000, obligations: 5000, payday: "2027-01-04", now: NOW });
    expect(verdict.tone).toBe("green");
    expect(verdict.pill).toBe("Můžeš utrácet v rámci rozpočtu");
    expect(verdict.freeAfterBills).toBe(15000);
    expect(verdict.line).toContain("Volně po platbách");
    expect(verdict.line).toContain("/den");
  });

  it("is orange when less than 250 Kč a day remains until payday", () => {
    const verdict = spendingVerdict({ totalCash: 8000, obligations: 5000, payday: "2027-01-04", now: NOW });
    expect(verdict.tone).toBe("orange");
    expect(verdict.pill).toBe("Opatrně — do výplaty na těsno");
  });
});

describe("afford calculator", () => {
  it("refuses a purchase that would miss the bills", () => {
    const verdict = affordPurchase({ amount: 20000, totalCash: 20000, obligations: 5000, daysUntilPayday: 16 });
    expect(verdict?.badge).toBe("NE — nekupuj to");
    expect(verdict?.line).toContain("chybělo");
  });

  it("allows a small purchase even while the reserve is still short", () => {
    const verdict = affordPurchase({ amount: 100, totalCash: 20000, obligations: 5000, daysUntilPayday: 16 });
    expect(verdict?.tone).toBe("yes");
    expect(verdict?.badge).toBe("ANO — můžeš si to dovolit");
    expect(verdict?.line).toContain("Kč/den");
  });

  it("warns when a purchase drops a met reserve", () => {
    const verdict = affordPurchase({ amount: 2000, totalCash: 101000, obligations: 5000, daysUntilPayday: 16 });
    expect(verdict?.tone).toBe("careful");
    expect(verdict?.badge).toBe("OPATRNĚ — sáhneš do rezervy");
  });

  it("warns when the purchase uses more than half of what is free", () => {
    const verdict = affordPurchase({ amount: 8000, totalCash: 20000, obligations: 5000, daysUntilPayday: 16 });
    expect(verdict?.badge).toBe("OPATRNĚ — bude to na těsno");
  });

  it("reads a crown amount typed with spaces", () => {
    expect(parseSpendAmount("2 500 Kč")).toBe(2500);
    expect(parseSpendAmount("")).toBeNull();
  });
});
