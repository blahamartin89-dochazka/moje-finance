import { describe, expect, it } from "vitest";
import { planRevolutSync, type EbTransaction, type ExistingTx } from "../../supabase/functions/finance-revolut-sync/logic";

const JOINT = "93d896a1-d9ed-46a9-9d7e-26cb05f435ca";
const PERSONAL = "a10573dd-9c8c-4e76-81af-1e527835441d";
const appleId = "apple_pay|2026-12-28T11:19|388.50|CZK|out|albert";

function row(id: string, amount: number, extra: Partial<ExistingTx> = {}): ExistingTx {
  return {
    id, booked_at: "2026-12-28T11:19:59.649Z", amount, currency: "CZK", merchant: "Albert",
    card_last4: null, account: "revolut visa", direction: "out", category: null, note: null,
    source: "apple_pay", external_id: null, kind: null, duplicate_of: null,
    possible_duplicate_of: null, split_parent_id: null, ...extra,
  };
}

function tx(extra: { amount?: string; currency?: string; direction?: "in" | "out"; date?: string; merchant?: string; ref?: string } = {}): EbTransaction {
  const merchant = extra.merchant ?? "Albert";
  return {
    entry_reference: extra.ref ?? "test",
    transaction_amount: { amount: extra.amount ?? "388.50", currency: extra.currency ?? "CZK" },
    credit_debit_indicator: extra.direction === "in" ? "CRDT" : "DBIT",
    bank_transaction_code: { code: "CARD_PAYMENT" },
    status: "BOOK",
    booking_date: extra.date ?? "2026-12-28",
    creditor: { name: merchant },
    debtor: { name: merchant },
  };
}

const a = row("a", 190, { external_id: appleId });
const b = row("b", 199);
const ma = row("a", 190, { source: "manual" });
const mb = row("b", 199, { source: "manual" });

const cases: Array<[string, ExistingTx[], EbTransaction, string, "skip" | "insert" | "review"]> = [
  ["ordinary matching payment", [row("a", 388.5)], tx(), JOINT, "skip"],
  ["Apple Pay original amount alone", [a], tx(), JOINT, "skip"],
  ["Apple Pay split payment", [a, b], tx(), JOINT, "skip"],
  ["original amount within one crown", [a], tx({ amount: "389.50" }), JOINT, "skip"],
  ["sum of split rows", [ma, mb], tx(), JOINT, "skip"],
  ["three split rows", [row("a", 100), row("b", 100), row("c", 189)], tx(), JOINT, "skip"],
  ["personal Revolut split", [{ ...a, account: "Revolut Mastercard" }, { ...b, account: "Revolut Mastercard" }], tx(), PERSONAL, "skip"],
  ["sum outside tolerance", [ma, { ...mb, amount: 196 }], tx(), JOINT, "insert"],
  ["different booked times", [ma, { ...mb, booked_at: "2026-12-28T12:19:59.649Z" }], tx(), JOINT, "insert"],
  ["different merchants in rows", [ma, { ...mb, merchant: "Lidl" }], tx(), JOINT, "insert"],
  ["different accounts in rows", [ma, { ...mb, account: "Revolut Mastercard" }], tx(), JOINT, "insert"],
  ["other account", [a, b], tx(), PERSONAL, "insert"],
  ["different currency", [a, b], tx({ currency: "PLN" }), JOINT, "insert"],
  ["different direction", [a, b], tx({ direction: "in" }), JOINT, "insert"],
  ["outside date window", [a, b], tx({ date: "2027-01-01" }), JOINT, "insert"],
  ["marked duplicate ignored", [ma, { ...mb, duplicate_of: "a" }], tx(), JOINT, "insert"],
  ["malformed Apple Pay id", [row("a", 190, { external_id: "apple_pay|2026-12-28T11:19|bad|CZK|out|albert" })], tx(), JOINT, "insert"],
  ["different incoming merchant", [a, b], tx({ merchant: "Zcela jiny obchod" }), JOINT, "review"],
  ["already imported external id", [row("a", 10, { source: "revolut_api", external_id: "rev-CZK-test" })], tx(), JOINT, "skip"],
];

describe("Revolut deduplication of split payments", () => {
  it.each(cases)("%s", (_name, existing, incoming, uid, expected) => {
    const result = planRevolutSync({ [uid]: [incoming] }, existing, "2026-12-20");
    const decision = result.inserts.length ? "insert" : result.review.length ? "review" : "skip";
    expect(decision).toBe(expected);
  });

  it("consumes all parts of a matched split payment", () => {
    const result = planRevolutSync(
      { [JOINT]: [tx({ ref: "first" }), tx({ ref: "second", amount: "199.00" })] },
      [a, b],
      "2026-12-20",
    );
    expect(result.inserts.map((r) => r.external_id)).toEqual(["rev-CZK-second"]);
  });
});
