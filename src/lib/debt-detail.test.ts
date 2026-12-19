import { describe, expect, it } from "vitest";
import { debtOverview, debtPillDetail, debtScoreExplanation, formatPoints } from "./debt-detail";

const debt = { id: "hc", creditor: "Home Credit", label: "Nákup na 1/4", note: null };
const installments = [
  { id: "1", debt_id: "hc", due_date: "2027-01-20", amount_czk: 4861, paid_at: null },
  { id: "2", debt_id: "hc", due_date: "2027-02-20", amount_czk: 4861, paid_at: null },
  { id: "3", debt_id: "hc", due_date: "2027-03-20", amount_czk: 4861, paid_at: null },
  { id: "4", debt_id: "hc", due_date: "2027-04-20", amount_czk: 4861, paid_at: null },
];

describe("debt detail", () => {
  it("formats a score as points, never as a bare number", () => {
    expect(formatPoints(90)).toBe("90/100 b.");
    expect(formatPoints(null)).toBe("—");
  });

  it("summarizes remaining installments and the payoff date", () => {
    const overview = debtOverview([debt], installments);
    expect(overview.remainingCount).toBe(4);
    expect(overview.remainingCzk).toBe(19444);
    expect(overview.payoffDate).toBe("2027-04-20");
    expect(overview.cards[0]?.title).toBe("Home Credit · Nákup na 1/4");
    expect(overview.cards[0]?.paidCount).toBe(0);
    expect(overview.cards[0]?.nextDue).toBe("2027-01-20");
    expect(debtPillDetail(overview, 19444)).toBe(`4 splátky • zbývá ${(19444).toLocaleString("cs-CZ")} Kč`);
  });

  it("explains the debt score with the remaining amount", () => {
    const text = debtScoreExplanation({ score: 52, owed: 19444, payoffDate: "2027-04-20" });
    expect(text).toContain("100 bodů je bez spotřebních dluhů");
    expect(text).toContain("v dubnu 2027");
    expect(text).toContain("100/100");
  });

  it("treats a fully paid debt as no active debt", () => {
    const paid = installments.map((row) => ({ ...row, paid_at: "2027-01-21T00:00:00Z" }));
    expect(debtOverview([debt], paid).cards).toEqual([]);
  });
});
