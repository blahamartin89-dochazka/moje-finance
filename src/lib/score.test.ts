import { describe, expect, it } from "vitest";
import { consumerDebtScore, financeScore } from "./score";

describe("finance score", () => {
  it("scores a full reserve, a surplus month, investments and no debt as strong", () => {
    const result = financeScore({
      freeCash: 100000,
      income: 80000,
      spent: 40000,
      livingBudget: 20000,
      invested: 70000,
      owed: 0,
    });
    expect(result.score).toBeGreaterThanOrEqual(80);
    expect(result.verdict).toBe("Skvěle");
    expect(result.pillars).toHaveLength(4);
  });

  it("does not call the month strong when cash is still unknown", () => {
    const result = financeScore({
      freeCash: null,
      income: 0,
      spent: 7798,
      livingBudget: 20000,
      invested: null,
      owed: 0,
    });
    expect(result.score).toBeNull();
    expect(result.verdict).toBe("Málo dat");
  });

  it("does not invent a score when cash is unknown and nothing else is known", () => {
    const result = financeScore({
      freeCash: null,
      income: 0,
      spent: 0,
      livingBudget: 0,
      invested: null,
      owed: null,
    });
    expect(result.score).toBeNull();
    expect(result.verdict).toBe("Málo dat");
  });

  it("marks an overspent month and a heavy debt as weak", () => {
    const result = financeScore({
      freeCash: 5000,
      income: 20000,
      spent: 30000,
      livingBudget: 20000,
      invested: 0,
      owed: 40000,
    });
    expect(result.verdict).toBe("Kritické");
    expect(result.pillars.find((pillar) => pillar.id === "rezerva")?.score).toBe(5);
    expect(result.pillars.find((pillar) => pillar.id === "dluhy")?.score).toBeLessThan(40);
  });
});

describe("consumer debt score", () => {
  it("gives 100 only when no consumer debt remains", () => {
    expect(consumerDebtScore(0, 20000)).toBe(100);
  });

  it("keeps about 19 000 Kč of debt against incomplete cash in the middle band", () => {
    for (const cash of [20000, 30000, 40000]) {
      const score = consumerDebtScore(19444, cash);
      expect(score).toBeGreaterThanOrEqual(45);
      expect(score).toBeLessThanOrEqual(60);
    }
  });

  it("stays below 75 when a small debt is covered by a full reserve", () => {
    const score = consumerDebtScore(15000, 120000);
    expect(score).toBeGreaterThanOrEqual(65);
    expect(score).toBeLessThanOrEqual(75);
  });

  it("drops below 40 when the debt is larger than cash", () => {
    const score = consumerDebtScore(40000, 12000);
    expect(score).toBeGreaterThanOrEqual(15);
    expect(score).toBeLessThan(40);
  });
});
