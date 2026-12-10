import { fillFromOther, isApplePayCsobPair, isApplePayDoubleFire, isPossibleApplePayCsobPair, richness } from "./apple-pay/parse";
import { isLikelyDuplicate, type ParsedEmail } from "./csob/parse";
import type { Transaction } from "./types";

export type ImportOutcome =
  | { status: "exists"; id: string }
  | { status: "inserted"; id: string }
  | { status: "merged"; id: string; duplicateOf: string; canonical: "new" | "existing" }
  | { status: "possible"; id: string; possibleDuplicateOf: string };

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

  const double = rows.find((row) => !row.duplicate_of && isApplePayDoubleFire(row, incoming));
  if (double) return { rows, outcome: { status: "exists", id: double.id } };

  const openRows = rows.filter((row) => {
    if (row.duplicate_of || row.split_parent_id) return false;
    if (rows.some((child) => child.split_parent_id === row.id)) return false;
    return true;
  });
  const cardMatch = openRows
    .filter((row) => isLikelyDuplicate(row, incoming))
    .sort((a, b) => a.booked_at.localeCompare(b.booked_at))[0];
  const pairMatch = openRows
    .filter((row) => isApplePayCsobPair(row, incoming))
    .sort(
      (a, b) =>
        Math.abs(Date.parse(a.booked_at) - Date.parse(incoming.booked_at)) -
        Math.abs(Date.parse(b.booked_at) - Date.parse(incoming.booked_at)),
    )[0];
  const match = cardMatch ?? pairMatch;

  if (!match) {
    const possible = openRows
      .filter((row) => isPossibleApplePayCsobPair(row, incoming))
      .sort(
        (a, b) =>
          Math.abs(Date.parse(a.booked_at) - Date.parse(incoming.booked_at)) -
          Math.abs(Date.parse(b.booked_at) - Date.parse(incoming.booked_at)),
      )[0];
    if (possible) {
      return {
        rows: [...rows, { ...incoming, possible_duplicate_of: possible.id }],
        outcome: { status: "possible", id: incoming.id, possibleDuplicateOf: possible.id },
      };
    }
    return { rows: [...rows, incoming], outcome: { status: "inserted", id: incoming.id } };
  }

  if (isApplePayCsobPair(match, incoming)) {
    const stamp = incoming.updated_at;
    const category = match.category ?? incoming.category;
    if (richness(incoming) > richness(match)) {
      const canonical = { ...fillFromOther(incoming, match, stamp), category };
      const hidden: Transaction = { ...match, duplicate_of: incoming.id, updated_at: stamp };
      return {
        rows: rows.map((row) => (row.id === match.id ? hidden : row)).concat(canonical),
        outcome: { status: "merged", id: incoming.id, duplicateOf: match.id, canonical: "new" },
      };
    }
    const canonical = { ...fillFromOther(match, incoming, stamp), category };
    const hidden: Transaction = {
      ...incoming,
      duplicate_of: match.id,
      category,
      updated_at: stamp,
    };
    return {
      rows: rows.map((row) => (row.id === match.id ? canonical : row)).concat(hidden),
      outcome: { status: "merged", id: incoming.id, duplicateOf: match.id, canonical: "existing" },
    };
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
    category: parsed.category,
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
