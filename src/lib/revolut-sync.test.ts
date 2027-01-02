import { describe, expect, it } from "vitest";
import { revolutAddedLabel } from "./revolut-sync";
import { planRevolutSync, type EbTransaction, type ExistingTx } from "../../supabase/functions/finance-revolut-sync/logic";

describe("revolutAddedLabel", () => {
  it("formats Czech pluralization", () => {
    expect(revolutAddedLabel(0)).toBe("nic nového");
    expect(revolutAddedLabel(1)).toBe("přibyla 1 platba z Revolutu");
    expect(revolutAddedLabel(3)).toBe("přibyly 3 platby z Revolutu");
    expect(revolutAddedLabel(5)).toBe("přibylo 5 plateb z Revolutu");
  });
});

describe("planRevolutSync", () => {
  const PERSONAL_CZK = "a10573dd-9c8c-4e76-81af-1e527835441d";
  const JOINT_CZK = "93d896a1-d9ed-46a9-9d7e-26cb05f435ca";

  it("skips personal top-ups from Trading 212 card *2897 without inserting or reviewing", () => {
    const txs: EbTransaction[] = [
      {
        entry_reference: "t212-topup-1",
        transaction_amount: { amount: "2000.00", currency: "CZK" },
        credit_debit_indicator: "CRDT",
        bank_transaction_code: { code: "TOPUP" },
        status: "BOOK",
        booking_date: "2026-12-06",
        remittance_information: ["Apple Pay Top-Up by *2897"],
      },
    ];
    const res = planRevolutSync({ [PERSONAL_CZK]: txs }, [], "2026-12-01");
    expect(res.inserts).toHaveLength(0);
    expect(res.review).toHaveLength(0);
  });

  it("skips personal top-ups matching ČSOB out transaction", () => {
    const existing: ExistingTx[] = [
      {
        id: "csob-1",
        booked_at: "2026-12-31T11:00:00+01:00",
        amount: 300,
        currency: "CZK",
        merchant: "Revolut**3978*",
        card_last4: null,
        account: "213293054",
        direction: "out",
        category: null,
        note: null,
        source: "csob_email",
        external_id: "csob-ext-1",
        kind: null,
        duplicate_of: null,
        possible_duplicate_of: null,
        split_parent_id: null,
      },
    ];
    const txs: EbTransaction[] = [
      {
        entry_reference: "csob-topup-1",
        transaction_amount: { amount: "300.00", currency: "CZK" },
        credit_debit_indicator: "CRDT",
        bank_transaction_code: { code: "TOPUP" },
        status: "BOOK",
        booking_date: "2026-12-31",
        remittance_information: ["Apple Pay Top-Up by *9120"],
      },
    ];
    const res = planRevolutSync({ [PERSONAL_CZK]: txs }, existing, "2026-12-20");
    expect(res.inserts).toHaveLength(0);
    expect(res.review).toHaveLength(0);
  });

  it("inserts joint card payment with owner note and never sets category", () => {
    const txs: EbTransaction[] = [
      {
        entry_reference: "joint-card-1",
        transaction_amount: { amount: "249.50", currency: "CZK" },
        credit_debit_indicator: "DBIT",
        bank_transaction_code: { code: "CARD_PAYMENT" },
        status: "BOOK",
        booking_date: "2027-01-02",
        creditor: { name: "Albert" },
        debtor_account_additional_identification: [{ scheme_name: "CPAN", identification: "8863" }],
      },
    ];
    const res = planRevolutSync({ [JOINT_CZK]: txs }, [], "2027-01-01");
    expect(res.inserts).toHaveLength(1);
    const row = res.inserts[0];
    expect(row.account).toBe("revolut visa");
    expect(row.category).toBeNull();
    expect(row.card_last4).toBe("8863");
    expect(row.note).toContain("karta *8863 (Klárka)");
    expect(row.source).toBe("revolut_api");
    expect(row.external_id).toBe("rev-CZK-joint-card-1");
    expect(row.booked_at).toBe("2027-01-02T12:00:00+01:00");
  });

  it("skips pending, EXCHANGE, and existing external_id", () => {
    const existing: ExistingTx[] = [
      {
        id: "old-1",
        booked_at: "2027-01-01T12:00:00+01:00",
        amount: 100,
        currency: "CZK",
        merchant: "Lidl",
        card_last4: "0984",
        account: "revolut visa",
        direction: "out",
        category: null,
        note: null,
        source: "revolut_api",
        external_id: "rev-CZK-already-1",
        kind: null,
        duplicate_of: null,
        possible_duplicate_of: null,
        split_parent_id: null,
      },
    ];
    const txs: EbTransaction[] = [
      {
        entry_reference: "already-1",
        transaction_amount: { amount: "100.00", currency: "CZK" },
        credit_debit_indicator: "DBIT",
        status: "BOOK",
        booking_date: "2027-01-01",
        creditor: { name: "Lidl" },
      },
      {
        entry_reference: "pend-1",
        transaction_amount: { amount: "50.00", currency: "CZK" },
        credit_debit_indicator: "DBIT",
        status: "PDNG",
        booking_date: "2027-01-02",
        creditor: { name: "Billa" },
      },
      {
        entry_reference: "exch-1",
        transaction_amount: { amount: "500.00", currency: "CZK" },
        credit_debit_indicator: "DBIT",
        bank_transaction_code: { code: "EXCHANGE" },
        status: "BOOK",
        booking_date: "2027-01-02",
      },
    ];
    const res = planRevolutSync({ [JOINT_CZK]: txs }, existing, "2027-01-01");
    expect(res.inserts).toHaveLength(0);
    expect(res.review).toHaveLength(0);
  });
});
