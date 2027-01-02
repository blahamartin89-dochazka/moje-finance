import { describe, expect, it } from "vitest";
import { adjustedRevolutBalance, type RevolutMove } from "./wealth";

describe("automatic Revolut balance", () => {
  const baseline = { balance_czk: 1000, taken_at: "2027-01-02T08:00:00Z", source: "revolut_api" };
  const tx = (booked_at: string, amount: number, extra: Partial<RevolutMove> = {}): RevolutMove => ({
    booked_at, amount, account: "Revolut Mastercard", merchant: "Obchod", direction: "out", duplicate_of: null, ...extra,
  });
  const quote = (t: RevolutMove) => ({ status: "ok" as const, czk: t.amount });

  it("does not count same-day date-only transactions twice", () => {
    const rows = [
      tx("2027-01-02T11:00:00Z", 100, { source: "revolut_api", external_id: "rev-CZK-1" }),
      tx("2027-01-02T11:00:00Z", 200, { source: "manual", external_id: "revsp-2027-01-02-1" }),
      tx("2027-01-02T09:00:00Z", 30, { source: "apple_pay" }),
      tx("2027-01-03T11:00:00Z", 40, { source: "revolut_api", external_id: "rev-CZK-2" }),
      { booked_at: "2027-01-02T10:00:00Z", amount: 500, account: "213293054", merchant: "Revolut**3978*", direction: "out", duplicate_of: null, source: "csob_email" },
    ];
    expect(adjustedRevolutBalance(baseline, rows, quote).balance).toBe(1430);
  });

  it("keeps the behavior of manual balances", () => {
    const rows = [tx("2027-01-02T11:00:00Z", 100, { source: "revolut_api" })];
    expect(adjustedRevolutBalance({ ...baseline, source: "manual" }, rows, quote).balance).toBe(900);
  });
});
