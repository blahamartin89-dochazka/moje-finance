import { describe, expect, it } from "vitest";
import { splitPayment } from "./actions";
import { applyImport } from "./import-transaction";
import { createDemoState } from "./sample";
import { monthActivity, unassignedPayments } from "./select";
import {
  canSplitAmount,
  formatSplitMoney,
  originalSplitCategoryLabel,
  parseSplitAmount,
  roundHalere,
  splitAmountError,
  splitCategoryHeading,
  splitConfirmLabel,
  splitParts,
} from "./split-payment";
import type { AppState, Transaction } from "./types";

const NOW = new Date("2026-11-28T18:00:00+01:00");

function payment(partial: Partial<Transaction> = {}): Transaction {
  return {
    id: "pay-1",
    booked_at: "2026-11-28T12:00:00+01:00",
    amount: 250.5,
    currency: "CZK",
    merchant: "Lidl",
    card_last4: "2598",
    account: "Společný",
    direction: "out",
    category: "nakupy",
    note: "účtenka",
    source: "csob_email",
    external_id: "csob-lidl-250",
    split_parent_id: null,
    duplicate_of: null,
    kind: "card_auth",
    subject: "Moje info - Platba kartou",
    created_at: NOW.toISOString(),
    updated_at: NOW.toISOString(),
    client_updated_at: NOW.toISOString(),
    ...partial,
  };
}

function stateWith(row: Transaction): AppState {
  const demo = createDemoState(NOW);
  return { ...demo, demo: false, transactions: [row], dirtyIds: [], pendingDeletes: [], unmergedIds: [] };
}

describe("split amounts", () => {
  it("keeps haléře and makes the two parts add up to the original", () => {
    expect(splitParts(250.5, 40.25)).toEqual({ first: 210.25, second: 40.25 });
    expect(roundHalere(0.1 + 0.2)).toBe(0.3);
    expect(splitParts(10.1, 3.33)).toEqual({ first: 6.77, second: 3.33 });
    expect(splitParts(0.03, 0.01)).toEqual({ first: 0.02, second: 0.01 });
  });

  it("rejects a second part that is not strictly between zero and the total", () => {
    expect(splitParts(100, 0)).toBeNull();
    expect(splitParts(100, -5)).toBeNull();
    expect(splitParts(100, 100)).toBeNull();
    expect(splitParts(100, 100.01)).toBeNull();
    expect(splitParts(100, 0.001)).toBeNull();
    expect(canSplitAmount(0.01)).toBe(false);
    expect(canSplitAmount(0.02)).toBe(true);
    expect(splitAmountError(100, null)).toBe("Zadej částku oddělené části.");
    expect(splitAmountError(100, 0)).toBe("Částka oddělené části musí být větší než nula.");
    expect(splitAmountError(100, 100)).toBe("Částka oddělené části musí být menší než původní částka.");
    expect(splitAmountError(100, 40)).toBeNull();
  });

  it("names the split part in the category heading and confirm button", () => {
    expect(splitCategoryHeading(null, "CZK")).toBe("Vyber kategorii pro oddělenou část");
    expect(splitCategoryHeading(250, "CZK")).toBe("Vyber kategorii pro oddělenou část (250\u00a0Kč)");
    expect(splitConfirmLabel(null, null, "CZK")).toBe("Rozdělit platbu");
    expect(splitConfirmLabel(250, null, "CZK")).toBe("Rozdělit platbu");
    expect(splitConfirmLabel(250, "Alkohol", "CZK")).toBe("Oddělit 250\u00a0Kč do Alkohol");
    expect(originalSplitCategoryLabel([{ id: "jidlo", label: "Jídlo" }], "jidlo")).toBe("Jídlo");
    expect(originalSplitCategoryLabel([{ id: "jidlo", label: "Jídlo" }], null)).toBe("Bez kategorie");
    expect(
      originalSplitCategoryLabel(
        [
          { id: "auto", label: "Auto" },
          { id: "nafta", label: "Nafta", parent_id: "auto" },
        ],
        "nafta",
      ),
    ).toBe("Auto · Nafta");
  });

  it("parses Czech decimals without rounding away haléře", () => {
    expect(parseSplitAmount("40,25")).toBe(40.25);
    expect(parseSplitAmount("40.2")).toBe(40.2);
    expect(parseSplitAmount("")).toBeNull();
    expect(parseSplitAmount("12,345")).toBeNull();
    expect(formatSplitMoney(40.25, "CZK")).toContain("40,25");
  });
});

describe("splitPayment", () => {
  it("reduces the original payment and creates a second row with the chosen category", () => {
    const original = payment();
    const next = splitPayment(stateWith(original), original.id, 40.25, "restaurace", "pivo", NOW);
    const first = next.transactions.find((row) => row.id === original.id);
    const second = next.transactions.find((row) => row.id !== original.id);
    expect(first).toMatchObject({
      amount: 210.25,
      category: "nakupy",
      booked_at: original.booked_at,
      merchant: "Lidl",
      account: "Společný",
      currency: "CZK",
      direction: "out",
      note: "účtenka",
      external_id: "csob-lidl-250",
      card_last4: "2598",
    });
    expect(second).toMatchObject({
      amount: 40.25,
      category: "restaurace",
      note: "pivo",
      booked_at: original.booked_at,
      merchant: "Lidl",
      account: "Společný",
      currency: "CZK",
      direction: "out",
      card_last4: "2598",
      source: "csob_email",
      external_id: null,
      split_parent_id: null,
      duplicate_of: null,
    });
    expect(second?.id).not.toBe(original.id);
    expect(roundHalere((first?.amount ?? 0) + (second?.amount ?? 0))).toBe(250.5);
    expect(next.dirtyIds).toEqual(expect.arrayContaining([original.id, second!.id]));
    expect(next.transactions).toHaveLength(2);
  });

  it("keeps the original note when the second note is omitted", () => {
    const original = payment();
    const next = splitPayment(stateWith(original), original.id, 50, "auto", undefined, NOW);
    const second = next.transactions.find((row) => row.id !== original.id);
    expect(second?.note).toBe("účtenka");
  });

  it("leaves the state unchanged when the split is invalid", () => {
    const original = payment({ amount: 100 });
    const state = stateWith(original);
    expect(splitPayment(state, original.id, 0, "auto", null, NOW)).toBe(state);
    expect(splitPayment(state, original.id, 100, "auto", null, NOW)).toBe(state);
    expect(splitPayment(state, original.id, 40, "", null, NOW)).toBe(state);
    expect(splitPayment(state, "missing", 40, "auto", null, NOW)).toBe(state);
  });

  it("shows both parts in the payment list and does not hide the original", () => {
    const original = payment({ amount: 300, category: "nakupy" });
    const next = splitPayment(stateWith(original), original.id, 80, "restaurace", null, NOW);
    const listed = monthActivity(next).map((row) => row.amount).sort((a, b) => a - b);
    expect(listed).toEqual([80, 220]);
    expect(unassignedPayments(next.transactions)).toHaveLength(0);
  });

  it("does not collide on external_id and still finds the original import", () => {
    const original = payment();
    const next = splitPayment(stateWith(original), original.id, 40.25, "restaurace", null, NOW);
    const incoming = payment({ id: "incoming", amount: 250.5, category: null });
    const applied = applyImport(next.transactions, incoming);
    expect(applied.outcome).toEqual({ status: "exists", id: original.id });
    expect(applied.rows).toHaveLength(2);
    expect(next.transactions.filter((row) => row.external_id === original.external_id)).toHaveLength(1);
  });
});
