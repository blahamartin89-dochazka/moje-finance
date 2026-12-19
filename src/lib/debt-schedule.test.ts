import { describe, expect, it } from "vitest";
import { defaultFirstDue, installmentPlan } from "./debt-schedule";

describe("debt schedule", () => {
  it("puts the remainder on the last installment", () => {
    const rows = installmentPlan(126700, 3000, "2027-01-20");
    expect(rows).toHaveLength(43);
    expect(rows.slice(0, 42).every((row) => row.amount_czk === 3000)).toBe(true);
    expect(rows[42]).toEqual({ due_date: "2030-07-20", amount_czk: 700 });
  });

  it("defaults the first due date to the 20th of next month", () => {
    expect(defaultFirstDue(new Date("2026-12-19T12:00:00+01:00"))).toBe("2027-01-20");
  });
});
