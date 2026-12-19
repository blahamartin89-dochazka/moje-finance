import { describe, expect, it } from "vitest";
import { buildTrend, cashOnDay } from "./wealth-trend";
import type { AccountBalance } from "./wealth";

const balances: AccountBalance[] = [
  { account: "csob", balance_czk: 10000, taken_at: "2026-12-10T06:00:00+00:00", created_at: "2026-12-10T06:00:00+00:00" },
  { account: "csob", balance_czk: 8000, taken_at: "2026-12-12T06:00:00+00:00", created_at: "2026-12-12T06:00:00+00:00" },
  { account: "airbank", balance_czk: 1000, taken_at: "2026-12-11T06:00:00+00:00", created_at: "2026-12-11T06:00:00+00:00" },
];

describe("wealth trend", () => {
  it("sums only accounts that already have a snapshot and carries the last balance forward", () => {
    expect(cashOnDay(balances, "2026-12-10")).toBe(10000);
    expect(cashOnDay(balances, "2026-12-11")).toBe(11000);
    expect(cashOnDay(balances, "2026-12-12")).toBe(9000);
  });

  it("keeps a short history and says the curve is still filling in", () => {
    const series = buildTrend({
      mode: "hotovost",
      balances,
      snapshots: [],
      today: "2026-12-12",
    });
    expect(series.points.length).toBeGreaterThan(1);
    expect(series.points.at(-1)?.value).toBe(9000);
    expect(series.sparse).toBe(true);
    expect(series.note).toContain("denních snímků");
  });

  it("adds bitcoin only on the latest investment point", () => {
    const series = buildTrend({
      mode: "investice",
      balances: [],
      snapshots: [
        { kind: "akcie", taken_at: "2026-12-10", created_at: "2026-12-10T10:00:00Z", value_czk: 66000 },
        { kind: "akcie", taken_at: "2026-12-18", created_at: "2026-12-18T10:00:00Z", value_czk: 69000 },
      ],
      today: "2026-12-19",
      liveInvestments: 50000,
      btcOnlyToday: true,
    });
    expect(series.points[0]?.value).toBe(66000);
    expect(series.points.at(-1)?.value).toBe(119000);
    expect(series.note).toContain("Bitcoin");
  });
});
