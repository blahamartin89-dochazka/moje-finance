import { describe, expect, it } from "vitest";
import { buildInvestments, classify, isStatementRow } from "./investments";
import type { Transaction } from "./types";

const NOW = new Date("2026-12-10T12:00:00+01:00");

describe("investments", () => {
  it("splits Anycoin and Trading 212 and ignores statement deposits", () => {
    const report = buildInvestments(
      [
        row({ id: "k1", merchant: "Anycoin", amount: 1000, booked_at: "2026-12-02T10:00:00+01:00" }),
        row({ id: "a1", merchant: "Trading 212", amount: 5000, booked_at: "2026-12-03T10:00:00+01:00", category: "prevod" }),
        row({
          id: "stmt",
          merchant: "Trading 212",
          amount: 5000,
          booked_at: "2026-12-03T11:00:00+01:00",
          source: "manual",
          external_id: "t212_statement|vklad",
          direction: "in",
        }),
        row({ id: "old", merchant: "Anycoin.cz", amount: 200, booked_at: "2026-11-15T10:00:00+01:00" }),
        row({ id: "sale", merchant: "Anycoin", amount: 90000, booked_at: "2026-06-01T10:00:00+02:00", direction: "in" }),
        row({ id: "dup", merchant: "Anycoin", amount: 999, duplicate_of: "k1" }),
        row({ id: "shop", merchant: "Albert", amount: 80 }),
      ],
      NOW,
    );
    const krypto = report.buckets.find((bucket) => bucket.id === "krypto")!;
    const akcie = report.buckets.find((bucket) => bucket.id === "akcie")!;
    expect(krypto.thisMonth).toEqual([{ currency: "CZK", amount: 1000 }]);
    expect(krypto.previousMonth).toEqual([{ currency: "CZK", amount: 200 }]);
    expect(krypto.yearToDate).toEqual([{ currency: "CZK", amount: 1200 }]);
    expect(akcie.thisMonth).toEqual([{ currency: "CZK", amount: 5000 }]);
    expect(report.months[11]).toEqual({ month: "2026-12", krypto: 1000, akcie: 5000 });
    expect(report.salesCzk).toBe(90000);
    expect(report.saleWarning).toBe("blizko");
    expect(krypto.purchases.map((item) => item.id)).toEqual(["k1", "old"]);
    expect(isStatementRow(row({ source: "manual", external_id: "t212_statement|x" }))).toBe(true);
  });

  it("marks a purchase whose three-year test is within 30 days", () => {
    const bought = "2023-12-20T10:00:00+01:00";
    const [event] = classify(row({ merchant: "Anycoin", booked_at: bought }), NOW);
    expect(event.freeAt).toBe("2026-12-20");
    expect(event.freeSoon).toBe(true);
    expect(event.kind).toBe("nakup");
  });

  it("counts an incoming Trading 212 payment as a sale and warns over the limit", () => {
    const report = buildInvestments(
      [row({ merchant: "Trading 212", amount: 120000, direction: "in", booked_at: "2026-03-01T10:00:00+01:00" })],
      NOW,
    );
    expect(report.buckets.find((bucket) => bucket.id === "akcie")!.purchases).toHaveLength(0);
    expect(report.salesCzk).toBe(120000);
    expect(report.saleWarning).toBe("pres");
  });
});

function row(partial: Partial<Transaction> & { merchant?: string | null }): Transaction {
  return {
    id: partial.id ?? "id",
    booked_at: partial.booked_at ?? "2026-12-01T10:00:00+01:00",
    amount: partial.amount ?? 10,
    currency: partial.currency ?? "CZK",
    merchant: partial.merchant ?? null,
    card_last4: null,
    account: null,
    direction: partial.direction ?? "out",
    category: partial.category ?? null,
    note: null,
    source: partial.source ?? "csob_email",
    external_id: partial.external_id ?? null,
    split_parent_id: null,
    duplicate_of: partial.duplicate_of ?? null,
    kind: partial.kind ?? "account_notice",
    subject: null,
    created_at: partial.booked_at ?? "2026-12-01T10:00:00+01:00",
    updated_at: partial.booked_at ?? "2026-12-01T10:00:00+01:00",
  };
}
