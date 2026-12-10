import { describe, expect, it } from "vitest";
import {
  balanceIsStale,
  bitcoinValueCzk,
  latestBalance,
  parseSignedCrowns,
  reserveProgress,
  sumKnown,
  FREE_RESERVE_CZK,
  type AccountBalance,
} from "./wealth";

const rows: AccountBalance[] = [
  { account: "csob", balance_czk: 12000, taken_at: "2026-12-01T08:00:00Z", created_at: "2026-12-01T08:00:00Z" },
  { account: "csob", balance_czk: 15000, taken_at: "2026-12-09T08:00:00Z", created_at: "2026-12-09T08:00:00Z" },
  { account: "airbank", balance_czk: -500, taken_at: "2026-12-08T08:00:00Z", created_at: "2026-12-08T08:00:00Z" },
  { account: "revolut", balance_czk: 2000, taken_at: "2026-12-02T08:00:00Z", created_at: "2026-12-02T08:00:00Z" },
];

describe("account balances", () => {
  it("uses the latest row per account and keeps a negative balance", () => {
    expect(latestBalance(rows, "csob")?.balance_czk).toBe(15000);
    expect(latestBalance(rows, "airbank")?.balance_czk).toBe(-500);
    expect(latestBalance([], "revolut")).toBeNull();
  });

  it("sums only known amounts into free cash, investments and total wealth", () => {
    const csob = latestBalance(rows, "csob")?.balance_czk ?? null;
    const airbank = latestBalance(rows, "airbank")?.balance_czk ?? null;
    const revolut = latestBalance(rows, "revolut")?.balance_czk ?? null;
    const free = sumKnown([csob, airbank, revolut, 30000]);
    const invested = sumKnown([80000, bitcoinValueCzk(0.06830303, 1_000_000)]);
    expect(free).toBe(46500);
    expect(invested).toBe(80000 + 68303);
    expect(sumKnown([free, invested])).toBe(46500 + 80000 + 68303);
    expect(sumKnown([null, undefined])).toBeNull();
    expect(bitcoinValueCzk(0, 1_000_000)).toBeNull();
  });

  it("marks a balance orange only when it is older than seven days", () => {
    const now = new Date("2026-12-10T12:00:00Z");
    expect(balanceIsStale("2026-12-03T12:00:00Z", now)).toBe(false);
    expect(balanceIsStale("2026-12-03T11:59:59Z", now)).toBe(true);
    expect(balanceIsStale(null, now)).toBe(false);
  });

  it("measures free cash against a 100 000 Kč reserve", () => {
    expect(FREE_RESERVE_CZK).toBe(100000);
    expect(reserveProgress(57000)).toBeCloseTo(0.57);
    expect(reserveProgress(150000)).toBe(1);
    expect(reserveProgress(-100)).toBe(0);
    expect(reserveProgress(null)).toBe(0);
  });

  it("reads a typed crown amount, including a minus", () => {
    expect(parseSignedCrowns("1 234,5")).toBe(1234.5);
    expect(parseSignedCrowns("-20")).toBe(-20);
    expect(parseSignedCrowns("")).toBeNull();
    expect(parseSignedCrowns("abc")).toBeNull();
  });
});
