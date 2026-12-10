export const APPLE_PAY_DEDUPE_MS = 2 * 60 * 1000;
export const APPLE_PAY_CSOB_WINDOW_MS = 48 * 60 * 60 * 1000;

export type ParsedAmount = {
  amount: number;
  currency: string;
  direction: "in" | "out";
  /** Original amount text when it contained a currency we could not fully read. */
  raw?: string;
};

export type ApplePayRow = {
  id: string;
  booked_at: string;
  amount: number;
  currency: string;
  merchant: string | null;
  card_last4: string | null;
  account: string | null;
  direction: "in" | "out";
  category: string | null;
  note: string | null;
  source: "apple_pay";
  external_id: string;
  split_parent_id: null;
  duplicate_of: null;
  kind: "apple_pay";
  subject: string | null;
  created_at: string;
  updated_at: string;
};

const NAMED_CURRENCIES: Array<[RegExp, string]> = [
  [/kč|kc\b|czk\b|korun(?:a|y)?/i, "CZK"],
  [/€|eur\b/i, "EUR"],
  [/\$|usd\b/i, "USD"],
  [/£|gbp\b/i, "GBP"],
  [/zł|\bzl\b|\bpln\b/i, "PLN"],
  [/\bft\b|\bhuf\b/i, "HUF"],
  [/\bchf\b/i, "CHF"],
];

/** Wallet amounts arrive as text: "1 234,50 Kč", "45,00 zł", "-12.30 EUR", or a bare number. */
export function parseApplePayAmount(raw: unknown): ParsedAmount | null {
  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw === 0) return null;
    return {
      amount: roundMoney(Math.abs(raw)),
      currency: "CZK",
      direction: raw < 0 ? "in" : "out",
    };
  }
  if (typeof raw !== "string") return null;
  const original = raw
    .normalize("NFKC")
    .replace(/[\u00a0\u202f\u2007\u2009]/g, " ")
    .replace(/[−–—]/g, "-")
    .trim();
  if (!original) return null;

  let text = original;
  let currency: string | null = null;
  for (const [pattern, code] of NAMED_CURRENCIES) {
    if (pattern.test(text)) {
      currency = code;
      text = text.replace(pattern, " ");
      break;
    }
  }

  const nordic = text.match(/\b(sek|nok|dkk)\b/i);
  if (nordic && !currency) {
    currency = nordic[1].toUpperCase();
    text = text.replace(/\b(sek|nok|dkk)\b/gi, " ").replace(/\bkr\.?\b/gi, " ");
  }

  const generic = text.match(/\b[a-z]{3}\b/i);
  if (generic && !currency) {
    currency = generic[0].toUpperCase();
    text = text.replace(new RegExp(`\\b${generic[0]}\\b`, "gi"), " ");
  }

  const leftover = /\p{L}/u.test(text);
  text = text.replace(/[^\d.,+\-\s]/g, " ").replace(/\s+/g, " ").trim();
  const negative = text.startsWith("-");
  text = text.replace(/^[+-]/, "").replace(/ /g, "");
  if (!/^[\d.,]+$/.test(text)) return null;
  const value = parseFlexibleNumber(text);
  if (value == null || value <= 0) return null;

  const hadLetters = /\p{L}/u.test(original);
  const code = currency ?? (hadLetters ? "XXX" : "CZK");
  const unknown = leftover || (hadLetters && !currency);
  return {
    amount: roundMoney(value),
    currency: code,
    direction: negative ? "in" : "out",
    ...(unknown ? { raw: original } : {}),
  };
}

export function parseCardLabel(raw: unknown): { card_last4: string | null; account: string | null } {
  if (typeof raw !== "string") return { card_last4: null, account: null };
  const label = raw.replace(/[\s\u00a0\u202f]+/g, " ").trim();
  if (!label) return { card_last4: null, account: null };
  const match = label.match(/(\d{4})\s*$/);
  return {
    card_last4: match ? match[1] : null,
    account: /^\d{4}$/.test(label) ? null : label,
  };
}

export function cleanLabel(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const text = raw.replace(/[\s\u00a0\u202f]+/g, " ").trim();
  return text || null;
}

export function normalizeMerchant(value: string | null | undefined): string {
  return (value ?? "").replace(/[\s\u00a0\u202f]+/g, " ").trim().toLowerCase();
}

export function parseApplePayWhen(raw: unknown, now: Date): string {
  if (typeof raw !== "string" || !raw.trim()) return now.toISOString();
  const parsed = Date.parse(raw.trim());
  if (Number.isFinite(parsed)) return new Date(parsed).toISOString();
  return now.toISOString();
}

export type ApplePayBody = {
  amount?: unknown;
  merchant?: unknown;
  card?: unknown;
  name?: unknown;
  timestamp?: unknown;
};

export function applePayTransaction(body: ApplePayBody, id: string, now = new Date()): ApplePayRow | null {
  const money = parseApplePayAmount(body.amount);
  if (!money) return null;
  const card = parseCardLabel(body.card);
  const merchant = cleanLabel(body.merchant) ?? cleanLabel(body.name);
  const booked_at = parseApplePayWhen(body.timestamp, now);
  const stamp = now.toISOString();
  const minute = booked_at.slice(0, 16);
  return {
    id,
    booked_at,
    amount: money.amount,
    currency: money.currency,
    merchant,
    card_last4: card.card_last4,
    account: card.account,
    direction: money.direction,
    category: null,
    note: money.raw ? `Apple Pay · ${money.raw}` : "Apple Pay",
    source: "apple_pay",
    external_id: [
      "apple_pay",
      minute,
      money.amount.toFixed(2),
      money.currency,
      money.direction,
      normalizeMerchant(merchant),
    ].join("|"),
    split_parent_id: null,
    duplicate_of: null,
    kind: "apple_pay",
    subject: cleanLabel(body.name),
    created_at: stamp,
    updated_at: stamp,
  };
}

type DedupeRow = {
  source: "apple_pay" | "csob_email" | "manual";
  amount: number;
  currency: string;
  direction: "in" | "out";
  merchant: string | null;
  booked_at: string;
  card_last4: string | null;
  account: string | null;
  note: string | null;
  subject: string | null;
  kind: string | null;
  category: string | null;
};

export function isApplePayDoubleFire(a: DedupeRow, b: DedupeRow): boolean {
  if (a.source !== "apple_pay" || b.source !== "apple_pay") return false;
  if (a.direction !== b.direction || a.currency.toUpperCase() !== b.currency.toUpperCase()) return false;
  if (Math.abs(a.amount - b.amount) > 0.009) return false;
  if (normalizeMerchant(a.merchant) !== normalizeMerchant(b.merchant)) return false;
  const delta = Math.abs(Date.parse(a.booked_at) - Date.parse(b.booked_at));
  return Number.isFinite(delta) && delta <= APPLE_PAY_DEDUPE_MS;
}

export function foldMerchant(value: string | null | undefined): string {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** same = safe to merge, ambiguous = ask, different = leave both. */
export function merchantRelation(a: string | null | undefined, b: string | null | undefined): "same" | "ambiguous" | "different" {
  const left = foldMerchant(a);
  const right = foldMerchant(b);
  if (!left || !right) return "ambiguous";
  if (left === right) return "same";
  const shorter = left.length <= right.length ? left : right;
  const longer = left.length <= right.length ? right : left;
  if (shorter.length >= 4 && longer.includes(shorter)) return "same";
  const leftTokens = new Set(left.split(" ").filter((token) => token.length >= 3));
  const rightTokens = right.split(" ").filter((token) => token.length >= 3);
  const shared = rightTokens.filter((token) => leftTokens.has(token));
  if (shared.length > 0 && (shared.length === leftTokens.size || shared.length === rightTokens.length)) return "same";
  if (shared.length > 0) return "ambiguous";
  if (shorter.length >= 5 && longer.startsWith(shorter.slice(0, 5))) return "ambiguous";
  return "different";
}

function sameMoneyWindow(a: DedupeRow, b: DedupeRow): boolean {
  const sources = new Set([a.source, b.source]);
  if (!sources.has("apple_pay") || !sources.has("csob_email")) return false;
  if (a.direction !== b.direction || a.currency.toUpperCase() !== b.currency.toUpperCase()) return false;
  if (Math.abs(a.amount - b.amount) > 0.009) return false;
  const delta = Math.abs(Date.parse(a.booked_at) - Date.parse(b.booked_at));
  return Number.isFinite(delta) && delta <= APPLE_PAY_CSOB_WINDOW_MS;
}

export function isApplePayCsobPair(a: DedupeRow, b: DedupeRow): boolean {
  return sameMoneyWindow(a, b) && merchantRelation(a.merchant, b.merchant) === "same";
}

export function isPossibleApplePayCsobPair(a: DedupeRow, b: DedupeRow): boolean {
  return sameMoneyWindow(a, b) && merchantRelation(a.merchant, b.merchant) === "ambiguous";
}

export function richness(row: DedupeRow): number {
  let score = 0;
  if (normalizeMerchant(row.merchant)) score += 2;
  if (row.card_last4) score += 2;
  if (row.account?.trim()) score += 1;
  if (row.note?.trim()) score += 1;
  if (row.subject?.trim()) score += 1;
  if (row.kind === "account_notice") score += 1;
  return score;
}

export function fillFromOther<T extends DedupeRow & { updated_at: string }>(canonical: T, other: DedupeRow, now: string): T {
  return {
    ...canonical,
    category: canonical.category ?? other.category,
    merchant: canonical.merchant ?? other.merchant,
    card_last4: canonical.card_last4 ?? other.card_last4,
    account: canonical.account ?? other.account,
    note: canonical.note ?? other.note,
    subject: canonical.subject ?? other.subject,
    updated_at: now,
  };
}

function parseFlexibleNumber(raw: string): number | null {
  let text = raw;
  if (text.includes(",") && text.includes(".")) {
    if (text.lastIndexOf(",") > text.lastIndexOf(".")) text = text.replace(/\./g, "").replace(",", ".");
    else text = text.replace(/,/g, "");
  } else if (text.includes(",")) {
    const parts = text.split(",");
    text = parts.length === 2 && parts[1].length === 3 ? parts.join("") : text.replace(",", ".");
  } else if (text.includes(".")) {
    const parts = text.split(".");
    if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3)) text = parts.join("");
  }
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}
