import { describe, expect, it } from "vitest";
import { budgetStatusLabel, monthSummary, savingsRateLabel } from "./month-summary";

describe("month summary", () => {
  it("counts savings rate from income and spending", () => {
    const summary = monthSummary(40000, 25000, 20000);
    expect(summary.saved).toBe(15000);
    expect(summary.savingsRate).toBe(38);
    expect(savingsRateLabel(summary.savingsRate)).toBe("38 %");
    expect(summary.overBudget).toBe(true);
    expect(budgetStatusLabel(summary)).toBe("přes rozpočet o 5000");
  });

  it("shows remaining budget and skips the rate without income", () => {
    const summary = monthSummary(0, 8000, 20000);
    expect(summary.savingsRate).toBeNull();
    expect(savingsRateLabel(null)).toBe("bez příjmu");
    expect(summary.budgetLeft).toBe(12000);
    expect(budgetStatusLabel(summary)).toBe("zbývá 12000");
  });
});
