import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { applyImport } from "../import-transaction";
import type { Transaction } from "../types";
import { formatMoney } from "../format";
import {
  applePayTransaction,
  isApplePayCsobPair,
  isApplePayDoubleFire,
  parseApplePayAmount,
  richness,
} from "./parse";

const NOW = new Date("2026-12-09T14:00:00.000Z");

describe("parseApplePayAmount", () => {
  it("reads Czech crowns with spaces, nbsp and a comma decimal", () => {
    expect(parseApplePayAmount("1\u00a0234,50\u00a0Kč")).toEqual({
      amount: 1234.5,
      currency: "CZK",
      direction: "out",
    });
    expect(parseApplePayAmount("1 234,50 Kč")).toMatchObject({ amount: 1234.5, currency: "CZK", direction: "out" });
  });

  it("reads a signed English amount and keeps the currency", () => {
    expect(parseApplePayAmount("-12.30 EUR")).toEqual({
      amount: 12.3,
      currency: "EUR",
      direction: "in",
    });
    expect(parseApplePayAmount("EUR 12.30")).toMatchObject({ amount: 12.3, currency: "EUR", direction: "out" });
  });

  it("treats a thousands separator and a decimal separator in either order", () => {
    expect(parseApplePayAmount("1.234,50 CZK")?.amount).toBe(1234.5);
    expect(parseApplePayAmount("1,234.50 USD")?.amount).toBe(1234.5);
    expect(parseApplePayAmount("$12.30")?.currency).toBe("USD");
  });

  it("reads zloty, forint, francs and an unknown code", () => {
    expect(parseApplePayAmount("45,00 zł")).toEqual({ amount: 45, currency: "PLN", direction: "out" });
    expect(parseApplePayAmount("-12,30 PLN")).toEqual({ amount: 12.3, currency: "PLN", direction: "in" });
    expect(parseApplePayAmount("1 234,50 Kč")).toEqual({ amount: 1234.5, currency: "CZK", direction: "out" });
    expect(parseApplePayAmount("3 500 Ft")).toEqual({ amount: 3500, currency: "HUF", direction: "out" });
    expect(parseApplePayAmount("9,90 CHF")).toEqual({ amount: 9.9, currency: "CHF", direction: "out" });
    expect(parseApplePayAmount("12.00 XYZ")).toEqual({ amount: 12, currency: "XYZ", direction: "out" });
    expect(formatMoney(45, "PLN")).toBe("45,00\u00a0PLN");
  });

  it("keeps a payment when the currency text is unknown", () => {
    expect(parseApplePayAmount("45,00 zlotych")).toMatchObject({ amount: 45, currency: "XXX", direction: "out" });
    const row = applePayTransaction({ amount: "45,00 zlotych", merchant: "Sklep", card: "Trading 212" }, "id", NOW);
    expect(row?.currency).toBe("XXX");
    expect(row?.note).toBe("Apple Pay · 45,00 zlotych");
    expect(parseApplePayAmount("100 kr")).toMatchObject({ currency: "XXX" });
    expect(parseApplePayAmount("100 kr SEK")).toEqual({ amount: 100, currency: "SEK", direction: "out" });
  });

  it("rejects an empty amount", () => {
    expect(parseApplePayAmount("")).toBeNull();
    expect(parseApplePayAmount("Kč")).toBeNull();
    expect(parseApplePayAmount(0)).toBeNull();
  });
});

describe("apple pay dedupe", () => {
  const first = payment("2026-12-09T14:00:00.000Z", "Albert");
  const again = payment("2026-12-09T14:01:20.000Z", "albert");
  const later = payment("2026-12-09T14:05:00.000Z", "Albert");
  const otherShop = payment("2026-12-09T14:00:30.000Z", "Lidl");

  it("collapses a shortcut that fires twice within two minutes", () => {
    expect(isApplePayDoubleFire(first, again)).toBe(true);
    const applied = applyImport([tx(first, "a")], tx(again, "b"));
    expect(applied.outcome).toEqual({ status: "exists", id: "a" });
    expect(applied.rows).toHaveLength(1);
  });

  it("keeps a later payment and a different merchant", () => {
    expect(isApplePayDoubleFire(first, later)).toBe(false);
    expect(isApplePayDoubleFire(first, otherShop)).toBe(false);
    expect(applyImport([tx(first, "a")], tx(otherShop, "b")).outcome.status).toBe("inserted");
  });

  it("matches an empty merchant with another empty merchant", () => {
    const blank = payment("2026-12-09T14:00:00.000Z", null);
    const blankAgain = payment("2026-12-09T14:00:40.000Z", "  ");
    expect(isApplePayDoubleFire(blank, blankAgain)).toBe(true);
  });
});

describe("apple pay and ČSOB merge", () => {
  it("keeps the category and prefers the richer ČSOB row", () => {
    const apple = tx(payment("2026-12-09T14:00:00.000Z", "Albert"), "apple");
    apple.category = "nakupy";
    const csob = tx(payment("2026-12-09T15:00:00.000Z", "Albert"), "csob");
    csob.source = "csob_email";
    csob.kind = "account_notice";
    csob.note = "Odchozí úhrada kartou";
    csob.card_last4 = "2598";
    csob.account = "213293054";
    csob.external_id = "csob-1";
    expect(isApplePayCsobPair(apple, csob)).toBe(true);
    expect(richness(csob)).toBeGreaterThan(richness(apple));
    const applied = applyImport([apple], csob);
    expect(applied.outcome).toMatchObject({ status: "merged", canonical: "new", id: "csob" });
    const canonical = applied.rows.find((row) => row.id === "csob");
    const hidden = applied.rows.find((row) => row.id === "apple");
    expect(canonical?.category).toBe("nakupy");
    expect(canonical?.merchant).toBe("Albert");
    expect(canonical?.card_last4).toBe("2598");
    expect(hidden?.duplicate_of).toBe("csob");
  });

  it("does not auto-merge when the merchant is missing or different", () => {
    const apple = payment("2026-12-09T14:00:00.000Z", "Albert");
    const blank = { ...payment("2026-12-09T14:10:00.000Z", null), source: "csob_email" as const };
    const other = { ...payment("2026-12-09T14:10:00.000Z", "Lidl"), source: "csob_email" as const };
    expect(isApplePayCsobPair(apple, blank)).toBe(false);
    expect(isApplePayCsobPair(apple, other)).toBe(false);
    const applied = applyImport([tx(apple, "apple")], tx(blank, "csob"));
    expect(applied.outcome).toMatchObject({ status: "possible", possibleDuplicateOf: "apple" });
    expect(applied.rows.find((row) => row.id === "csob")?.duplicate_of).toBeNull();
  });

  it("does not merge a different amount or a payment two days later", () => {
    const apple = payment("2026-12-09T14:00:00.000Z", "Albert");
    const other = { ...payment("2026-12-09T14:10:00.000Z", "Albert"), amount: 50, source: "csob_email" as const };
    const far = {
      ...payment("2026-12-12T14:00:00.000Z", "Albert"),
      source: "csob_email" as const,
      kind: "account_notice" as const,
    };
    expect(isApplePayCsobPair(apple, other)).toBe(false);
    expect(isApplePayCsobPair(apple, far)).toBe(false);
  });
});

describe("vendored apple pay parser", () => {
  it("matches the module the edge function runs", () => {
    const source = readFileSync(path.join(process.cwd(), "src/lib/apple-pay/parse.ts"), "utf8");
    const vendored = readFileSync(
      path.join(process.cwd(), "supabase/functions/finance-apple-pay/parse.ts"),
      "utf8",
    );
    expect(vendored).toBe(source);
  });
});

function payment(booked_at: string, merchant: string | null) {
  const row = applePayTransaction(
    { amount: "120,00 Kč", merchant: merchant ?? "", card: "Trading 212", timestamp: booked_at },
    "tmp",
    NOW,
  );
  if (!row) throw new Error("amount");
  return row;
}

function tx(row: ReturnType<typeof payment>, id: string): Transaction {
  return { ...row, id };
}
