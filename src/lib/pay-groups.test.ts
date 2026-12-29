import { describe, expect, it } from "vitest";
import {
  buildPayItems,
  contractPayAmounts,
  groupPayItems,
  inferContractGroup,
  inferRecurringGroup,
  payTotals,
  samePayment,
} from "./pay-groups";

describe("pay groups", () => {
  it("puts household bills, including a phone plan, into Domov", () => {
    expect(inferRecurringGroup({ name: "Hypotéka", kind: "hypoteka" })).toBe("domov");
    expect(inferRecurringGroup({ name: "O2", kind: "predplatne" })).toBe("domov");
    expect(inferRecurringGroup({ name: "Rozhlasový poplatek", kind: "trvala" })).toBe("domov");
    expect(inferRecurringGroup({ name: "Televizní poplatek", kind: "trvala" })).toBe("domov");
  });

  it("puts subscriptions and family insurance into their groups", () => {
    expect(inferRecurringGroup({ name: "Telly", kind: "predplatne" })).toBe("predplatne");
    expect(inferRecurringGroup({ name: "YouTube Premium", kind: "predplatne" })).toBe("predplatne");
    expect(inferRecurringGroup({ name: "iCloud+", kind: "predplatne" })).toBe("predplatne");
    expect(inferRecurringGroup({ name: "Grok / xAI", kind: "predplatne" })).toBe("predplatne");
    expect(inferRecurringGroup({ name: "Životní pojištění", kind: "trvala" })).toBe("rodina");
    expect(inferRecurringGroup({ name: "Rizikové pojištění Max", kind: "trvala" })).toBe("rodina");
    expect(inferRecurringGroup({ name: "Max strava", kind: "trvala" })).toBe("rodina");
  });

  it("keeps a saved group and sends unknown rows to Ostatní", () => {
    expect(inferRecurringGroup({ name: "Nová platba", kind: "trvala", pay_group: "auto" })).toBe("auto");
    expect(inferRecurringGroup({ name: "Jiný poplatek", kind: "trvala" })).toBe("ostatni");
  });

  it("reads yearly contracts as a monthly share and keeps the yearly amount", () => {
    expect(inferContractGroup({ type: "auto", title: "Povinné ručení" })).toBe("auto");
    expect(inferContractGroup({ type: "energie", title: "Elektřina" })).toBe("domov");
    expect(contractPayAmounts({ monthly_payment: null, premium_amount: 1200, premium_frequency: "ročně" })).toEqual({
      monthlyCzk: 100,
      yearlyCzk: 1200,
      annual: true,
      amountCzk: 1200,
    });
  });

  it("does not count the same bill twice", () => {
    expect(samePayment("Hypotéka", "Hypotéka byt")).toBe(true);
    const items = buildPayItems(
      [{ id: "1", name: "Hypotéka", amount_czk: 1000, day_of_month: 20, account: "účet", kind: "hypoteka", note: null, active: true }],
      [{ id: "c1", type: "hypoteka", title: "Hypotéka", monthly_payment: 1000, premium_amount: null, premium_frequency: null, notes: null }],
    );
    expect(items).toHaveLength(1);
    expect(items[0]?.source).toBe("recurring");
  });

  it("keeps unmatched items in Ostatní and totals monthly shares", () => {
    const items = buildPayItems(
      [{ id: "2", name: "Jiný poplatek", amount_czk: 80, day_of_month: 4, account: null, kind: "trvala", note: null, active: true }],
      [{ id: "c2", type: "auto", title: "Povinné ručení", monthly_payment: null, premium_amount: 2400, premium_frequency: "ročně", notes: null }],
    );
    const groups = groupPayItems(items);
    expect(groups.map((group) => group.id)).toEqual(["auto", "ostatni"]);
    expect(payTotals(items)).toEqual({ monthlyCzk: 280, yearlyCzk: 3360 });
  });
});
