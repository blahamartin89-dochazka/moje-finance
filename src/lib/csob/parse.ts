/**
 * ČSOB notification email → transaction row.
 * Self-contained (no app imports) so the Supabase Edge Function can vendor this file.
 *
 * Two messages often describe one card payment:
 *   1. subject "Moje info - Platba kartou" — authorization
 *   2. subject "Moje info - Avízo" — later booking
 * Callers should mark/merge likely duplicates (same amount, card, close time).
 */

export const DUPLICATE_WINDOW_MS = 48 * 60 * 60 * 1000;

export type ParsedEmail = {
  booked_at: string;
  amount: number;
  currency: string;
  merchant: string | null;
  card_last4: string | null;
  account: string | null;
  direction: "in" | "out";
  category: string | null;
  note: string | null;
  source: "csob_email";
  external_id: string;
  kind: "card_auth" | "account_notice";
  subject: string;
};

export type ParseInput = {
  subject: string;
  body: string;
  /** Fallback when the body has no date. Use the email Date header. */
  receivedAt?: string;
};

const NEXT_LABEL =
  "číslo\\s+karty|částka|místo|účet\\s+protistrany|název\\s+protistrany|variabilní\\s+symbol|datum|zůstatek|disponibiln|zpráva\\s+pro";

export function parseCsobEmail(input: ParseInput): ParsedEmail | null {
  const subject = (input.subject ?? "").replace(/\s+/g, " ").trim();
  const body = normalize(input.body ?? "");
  if (!subject && !body) return null;

  const subjectKey = fold(subject);
  const cardSubject = subjectKey.includes("platba kartou");
  const noticeSubject = subjectKey.includes("avizo");
  const cardBody = /autorizov[aá]na transakce platebn[ií] kartou/i.test(body);
  const noticeBody = /za[uú]čtov[aá]na transakce/i.test(body);

  const kind: ParsedEmail["kind"] | null = cardSubject
    ? "card_auth"
    : noticeSubject
      ? "account_notice"
      : cardBody && !noticeBody
        ? "card_auth"
        : noticeBody
          ? "account_notice"
          : null;
  if (!kind) return null;

  const amount = findAmount(body);
  if (!amount) return null;

  const when = findDate(body);
  const booked = when
    ? pragueLocalToIso(when.y, when.mo, when.d, when.h, when.mi, when.s)
    : input.receivedAt
      ? new Date(input.receivedAt).toISOString()
      : null;
  if (!booked || Number.isNaN(Date.parse(booked))) return null;

  const card = findCard(body);
  const account = findOwnAccount(body);
  const counterparty = field(body, "účet\\s+protistrany");
  const counterpartyName = field(body, "název\\s+protistrany");
  const place = field(body, "místo");
  const txType = field(body, "transakce\\s+typu");
  const variableSymbol = field(body, "variabilní\\s+symbol");

  const typeKey = fold(txType ?? "");
  let direction: "in" | "out";
  if (typeKey.includes("prichozi")) direction = "in";
  else if (typeKey.includes("odchozi")) direction = "out";
  else if (kind === "card_auth") direction = amount.signed < 0 ? "in" : "out";
  else direction = amount.signed < 0 ? "out" : "in";

  const merchant =
    cleanMerchant(place) ??
    cleanMerchant(counterpartyName) ??
    (counterparty ? counterparty.replace(/\s+/g, "") : null);

  const note =
    kind === "card_auth"
      ? "Autorizace kartou"
      : txType
        ? txType
        : null;

  const merchantKey = fold(merchant ?? "");
  const category =
    kind === "account_notice" &&
    direction === "out" &&
    (merchantKey.includes("trading 212") || merchantKey.includes("trading212"))
      ? "prevod"
      : null;

  const external_id = [
    "csob",
    kind,
    booked,
    Math.abs(amount.value).toFixed(2),
    amount.currency,
    direction,
    card ?? "",
    account ?? "",
    fold(merchant ?? ""),
    variableSymbol ?? "",
  ].join("|");

  return {
    booked_at: booked,
    amount: Math.abs(amount.value),
    currency: amount.currency,
    merchant,
    card_last4: card,
    account,
    direction,
    category,
    note,
    source: "csob_email",
    external_id,
    kind,
    subject,
  };
}

export type DuplicateFields = {
  amount: number;
  currency: string;
  direction: "in" | "out";
  card_last4: string | null;
  booked_at: string;
};

/** Same amount, same card, within 48 hours. Missing card never matches. */
export function isLikelyDuplicate(a: DuplicateFields, b: DuplicateFields): boolean {
  if (!a.card_last4 || !b.card_last4) return false;
  if (a.card_last4 !== b.card_last4) return false;
  if (a.currency.toUpperCase() !== b.currency.toUpperCase()) return false;
  if (a.direction !== b.direction) return false;
  if (Math.abs(a.amount - b.amount) > 0.009) return false;
  const dt = Math.abs(Date.parse(a.booked_at) - Date.parse(b.booked_at));
  if (!Number.isFinite(dt)) return false;
  return dt <= DUPLICATE_WINDOW_MS;
}

export function pragueLocalToIso(
  y: number,
  mo: number,
  d: number,
  h: number,
  mi: number,
  s: number,
): string {
  const wanted = Date.UTC(y, mo - 1, d, h, mi, s);
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Prague",
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const asUtcFields = (ms: number) => {
    const parts = fmt.formatToParts(new Date(ms));
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
    return Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  };
  let ms = wanted;
  for (let i = 0; i < 4; i++) {
    const shown = asUtcFields(ms);
    const diff = shown - wanted;
    if (diff === 0) break;
    ms -= diff;
  }
  const offsetMin = Math.round((wanted - ms) / 60000);
  const sign = offsetMin >= 0 ? "+" : "-";
  const abs = Math.abs(offsetMin);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${y}-${pad(mo)}-${pad(d)}T${pad(h)}:${pad(mi)}:${pad(s)}${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

function normalize(input: string): string {
  return input
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&#160;/g, " ")
    .replace(/&amp;/gi, "&")
    .replace(/\u00a0/g, " ")
    .replace(/\r/g, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]*\n[ \t]*/g, "\n")
    .trim();
}

function fold(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function field(body: string, label: string): string | null {
  const re = new RegExp(`${label}\\s*:?\\s*(.+?)(?=\\s+(?:${NEXT_LABEL})\\b|\\s+\\.\\.\\.|\\n|$)`, "i");
  const match = body.match(re);
  if (!match) return null;
  const value = match[1].replace(/\s*\.{2,}.*$/, "").replace(/[.\s]+$/, "").trim();
  return value || null;
}

function findAmount(body: string): { signed: number; value: number; currency: string } | null {
  const re =
    /částka(?:\s+transakce)?\s*:?\s*(-?\s*(?:\d{1,3}(?:[ \u00a0\u202f]\d{3})+|\d+)(?:[.,]\d{1,2})?)\s*(CZK|EUR|USD|Kč)/i;
  const match = body.match(re);
  if (!match) return null;
  const signed = parseCzechNumber(match[1]);
  if (signed == null) return null;
  const currency = /^kč$/i.test(match[2]) ? "CZK" : match[2].toUpperCase();
  return { signed, value: Math.round(Math.abs(signed) * 100) / 100, currency };
}

function parseCzechNumber(raw: string): number | null {
  let s = raw.replace(/[\s\u00a0\u202f]/g, "").replace("−", "-").replace("–", "-");
  const neg = s.startsWith("-");
  if (neg) s = s.slice(1);
  if (!s) return null;
  if (s.includes(",") && s.includes(".")) {
    if (s.lastIndexOf(",") > s.lastIndexOf(".")) s = s.replace(/\./g, "").replace(",", ".");
    else s = s.replace(/,/g, "");
  } else if (s.includes(",")) {
    s = s.replace(",", ".");
  }
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return neg ? -n : n;
}

function findDate(body: string): { y: number; mo: number; d: number; h: number; mi: number; s: number } | null {
  const re =
    /(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/;
  const match = body.match(re);
  if (!match) return null;
  const d = Number(match[1]);
  const mo = Number(match[2]);
  const y = Number(match[3]);
  const h = match[4] != null ? Number(match[4]) : 12;
  const mi = match[5] != null ? Number(match[5]) : 0;
  const s = match[6] != null ? Number(match[6]) : 0;
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || s > 59) return null;
  return { y, mo, d, h, mi, s };
}

function findCard(body: string): string | null {
  const match = body.match(/číslo\s+karty\s*:?\s*\*{0,8}\s*(\d{4})/i);
  return match ? match[1] : null;
}

function findOwnAccount(body: string): string | null {
  const match = body.match(/na\s+účtu\s+(\d{6,})/i);
  return match ? match[1] : null;
}

function cleanMerchant(value: string | null): string | null {
  if (!value) return null;
  const trimmed = value.replace(/\s+/g, " ").trim();
  if (!trimmed || trimmed === "..." || trimmed === "…") return null;
  return trimmed;
}
