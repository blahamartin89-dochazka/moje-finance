import { describe, expect, it } from "vitest";
import {
  ACCOUNT_IDS,
  addMonths,
  balanceIsStale,
  bitcoinValueCzk,
  installmentDates,
  adjustedRevolutBalance,
  latestBalance,
  netWealth,
  fixationDate,
  leftAfterUpcoming,
  nextInstallment,
  parseSignedCrowns,
  showFixationReminder,
  upcomingItems,
  upcomingTotal,
  remainingDebt,
  reserveProgress,
  sumKnown,
  FREE_RESERVE_CZK,
  type AccountBalance,
  type DebtInstallment,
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

  it("keeps the credit card out of cash and nets unpaid installments", () => {
    expect(ACCOUNT_IDS).toEqual(["csob", "airbank", "revolut"]);
    expect(ACCOUNT_IDS).not.toContain("283445201");
    const free = sumKnown([9522.65, 1405.55, 6000, 1000]);
    const plan: DebtInstallment[] = installmentDates("2027-01-20", 4).map((due, index) => ({
      id: String(index),
      debt_id: "home",
      due_date: due,
      amount_czk: 4861,
      paid_at: index === 0 ? "2027-01-20T10:00:00Z" : null,
    }));
    expect(plan.map((row) => row.due_date)).toEqual(["2027-01-20", "2027-02-20", "2027-03-20", "2027-04-20"]);
    expect(remainingDebt(plan)).toBe(4861 * 3);
    expect(nextInstallment(plan)?.due_date).toBe("2027-02-20");
    expect(netWealth(free, remainingDebt(plan), true)).toBeCloseTo((free ?? 0) - 4861 * 3);
    expect(netWealth(null, 4861, true)).toBeNull();
    expect(netWealth(free, 0, false)).toBeNull();
    expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
  });

  it("lists the ČSOB inkaso mortgage on the 25th inside the next 30 days", () => {
    const now = new Date("2026-12-16T10:00:00+01:00");
    const items = upcomingItems(
      [
        { id: "tv", name: "Televizní poplatek", amount_czk: 150, day_of_month: 3, kind: "trvala", note: null, active: true },
        { id: "home-ins", name: "Životní pojištění", amount_czk: 2362, day_of_month: 15, kind: "trvala", note: null, active: true },
        { id: "mortgage", name: "Hypotéka", amount_czk: 4878.8, day_of_month: 25, kind: "hypoteka", note: "inkaso ČSOB", active: true },
      ],
      [
        { id: "hc", debt_id: "d", due_date: "2027-01-20", amount_czk: 4861, paid_at: null, name: "Home Credit" },
      ],
      now,
    );
    expect(items.map((item) => item.name)).toEqual(["Hypotéka", "Televizní poplatek", "Životní pojištění"]);
    expect(upcomingTotal(items)).toBe(7390.8);
    expect(leftAfterUpcoming(16928.2, 7390.8)).toBeCloseTo(9537.4);
    expect(showFixationReminder("2029-11-07", now)).toBe(false);
    expect(showFixationReminder("2027-06-01", now)).toBe(true);
    expect(fixationDate("Sazba 2,29 %. fixace:2029-11-07")).toBe("2029-11-07");
  });

  it("moves the saved Revolut balance by later card payments and bank top-ups", () => {
    const baseline = { balance_czk: 6000, taken_at: "2026-12-01T08:00:00Z", created_at: "2026-12-01T08:00:00Z" };
    const ok = (czk: number) => () => ({ status: "ok" as const, czk });
    const result = adjustedRevolutBalance(
      baseline,
      [
        { booked_at: "2026-11-30T10:00:00Z", amount: 500, account: "Revolut", merchant: "Shop", direction: "out", duplicate_of: null },
        { booked_at: "2026-12-02T10:00:00Z", amount: 100.1, account: "Revolut", merchant: "Shop", direction: "out", duplicate_of: null },
        { booked_at: "2026-12-03T10:00:00Z", amount: 40, account: "Revolut", merchant: "Refund", direction: "in", duplicate_of: null },
        { booked_at: "2026-12-04T10:00:00Z", amount: 20, account: "Revolut", merchant: "Hidden", direction: "out", duplicate_of: "other" },
        { booked_at: "2026-12-04T12:00:00Z", amount: 80, account: "Revolut Mastercard", merchant: "Shop", direction: "out", duplicate_of: null },
        { booked_at: "2026-12-04T18:00:00Z", amount: 900, account: "Revolut Visa", merchant: "Společné", direction: "out", duplicate_of: null },
        { booked_at: "2026-12-05T10:00:00Z", amount: 1000, account: "ČSOB", merchant: "Revolut**3978* Dublin IE", direction: "out", duplicate_of: null },
        { booked_at: "2026-12-06T10:00:00Z", amount: 50, account: "Air Bank", merchant: "Albert", direction: "out", duplicate_of: null },
      ],
      (tx) => ({ status: "ok", czk: tx.amount }),
    );
    expect(result.balance).toBe(Math.round((6000 - 100.1 + 40 - 80 + 1000) * 100) / 100);
    expect(result.pending).toBe(false);
    expect(adjustedRevolutBalance(null, [], ok(1)).balance).toBeNull();
    const waiting = adjustedRevolutBalance(
      baseline,
      [{ booked_at: "2026-12-02T10:00:00Z", amount: 10, account: "Revolut", merchant: "PLN", direction: "out", duplicate_of: null }],
      () => ({ status: "pending" }),
    );
    expect(waiting.balance).toBe(6000);
    expect(waiting.pending).toBe(true);
    const joint = adjustedRevolutBalance(
      { balance_czk: 3000, taken_at: "2026-12-01T08:00:00Z", created_at: "2026-12-01T08:00:00Z" },
      [
        { booked_at: "2026-12-02T10:00:00Z", amount: 80, account: "Revolut Mastercard", merchant: "Shop", direction: "out", duplicate_of: null },
        { booked_at: "2026-12-03T10:00:00Z", amount: 200, account: "revolut visa", merchant: "Společné", direction: "out", duplicate_of: null },
        { booked_at: "2026-12-04T10:00:00Z", amount: 30, account: "Revolut Visa", merchant: "Vratka", direction: "in", duplicate_of: null },
        { booked_at: "2026-12-05T10:00:00Z", amount: 1000, account: "ČSOB", merchant: "Revolut**3978* Dublin IE", direction: "out", duplicate_of: null },
      ],
      (tx) => ({ status: "ok", czk: tx.amount }),
      true,
    );
    expect(joint.balance).toBe(2830);
  });

  it("reads a typed crown amount, including a minus", () => {
    expect(parseSignedCrowns("1 234,5")).toBe(1234.5);
    expect(parseSignedCrowns("-20")).toBe(-20);
    expect(parseSignedCrowns("")).toBeNull();
    expect(parseSignedCrowns("abc")).toBeNull();
  });
});
