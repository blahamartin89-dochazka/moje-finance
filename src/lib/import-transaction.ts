import { isLikelyDuplicate, type ParsedEmail } from "./csob/parse";
import type { Transaction } from "./types";

export type ImportOutcome =
  | { status: "exists"; id: string }
  | { status: "inserted"; id: string }
  | { status: "merged"; id: string; duplicateOf: string; canonical: "new" | "existing" };

/**
 * Idempotent insert by external_id, then the same duplicate rule as
 * public.import_transaction: same amount, same card, within 48 hours.
 * A later account booking (Avízo) becomes canonical and the card auth is marked duplicate.
 */
export function applyImport(
  rows: Transaction[],
  incoming: Transaction,
): { rows: Transaction[]; outcome: ImportOutcome } {
  if (incoming.external_id) {
    const existing = rows.find((row) => row.external_id === incoming.external_id);
    if (existing) return { rows, outcome: { status: "exists", id: existing.id } };
  }

  const match = rows
    .filter((row) => {
      if (row.duplicate_of || row.split_parent_id) return false;
      if (rows.some((child) => child.split_parent_id === row.id)) return false;
      return isLikelyDuplicate(row, incoming);
    })
    .sort((a, b) => a.booked_at.localeCompare(b.booked_at))[0];

  if (!match) {
    return { rows: [...rows, incoming], outcome: { status: "inserted", id: incoming.id } };
  }

  if (incoming.kind === "account_notice" && match.kind === "card_auth") {
    const canonical: Transaction = {
      ...incoming,
      category: incoming.category ?? match.category,
    };
    const marked: Transaction = {
      ...match,
      duplicate_of: incoming.id,
      updated_at: incoming.updated_at,
    };
    return {
      rows: rows.map((row) => (row.id === match.id ? marked : row)).concat(canonical),
      outcome: { status: "merged", id: incoming.id, duplicateOf: match.id, canonical: "new" },
    };
  }

  const markedNew: Transaction = {
    ...incoming,
    duplicate_of: match.id,
    category: incoming.category ?? match.category,
  };
  const updatedMatch =
    incoming.category && !match.category
      ? { ...match, category: incoming.category, updated_at: incoming.updated_at }
      : match;
  return {
    rows: rows.map((row) => (row.id === match.id ? updatedMatch : row)).concat(markedNew),
    outcome: { status: "merged", id: incoming.id, duplicateOf: match.id, canonical: "existing" },
  };
}

export function parsedToTransaction(parsed: ParsedEmail, id: string, now = new Date()): Transaction {
  const stamp = now.toISOString();
  return {
    id,
    booked_at: parsed.booked_at,
    amount: parsed.amount,
    currency: parsed.currency,
    merchant: parsed.merchant,
    card_last4: parsed.card_last4,
    account: parsed.account,
    direction: parsed.direction,
    category: null,
    note: parsed.note,
    source: "csob_email",
    external_id: parsed.external_id,
    split_parent_id: null,
    duplicate_of: null,
    kind: parsed.kind,
    subject: parsed.subject,
    created_at: stamp,
    updated_at: stamp,
  };
}
