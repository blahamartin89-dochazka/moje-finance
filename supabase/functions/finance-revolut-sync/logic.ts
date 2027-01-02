export const ALLOWED_USER_ID = "0ad9f1b3-ad97-4c32-9a49-195793111cfb";

export type AccountGroup = "personal" | "joint";

export const ACCOUNTS: Record<string, { group: AccountGroup; currency: string; label: string }> = {
  "a10573dd-9c8c-4e76-81af-1e527835441d": { group: "personal", currency: "CZK", label: "osobní CZK" },
  "41f273cc-e60e-4c18-9fc8-16ccdfb6b7ec": { group: "personal", currency: "PLN", label: "osobní PLN" },
  "78397662-8d30-47be-bd02-7c7f630db0c3": { group: "personal", currency: "EUR", label: "osobní EUR" },
  "07b41ab0-7328-4448-9a9a-5b19e565864b": { group: "personal", currency: "CZK", label: "osobní Úspory" },
  "93d896a1-d9ed-46a9-9d7e-26cb05f435ca": { group: "joint", currency: "CZK", label: "společný CZK" },
  "cd569169-db7b-4e82-9db9-606cb962a23d": { group: "joint", currency: "PLN", label: "společný PLN" },
};

export const APP_ACCOUNT: Record<AccountGroup, string> = {
  personal: "Revolut Mastercard",
  joint: "revolut visa",
};

const JOINT_IBAN_SUFFIX = "5394";
const PERSONAL_IBAN_SUFFIX = "3453";
const CARD_OWNER: Record<string, string> = { "0984": "Martin", "8863": "Klárka" };
const ALIASES: string[][] = [
  ["decathlon", "decasport"],
  ["dmdekuje", "dmdrogerie"],
];

export type ExistingTx = {
  id: string;
  booked_at: string;
  amount: number | string;
  currency: string | null;
  merchant: string | null;
  card_last4: string | null;
  account: string | null;
  direction: string;
  category: string | null;
  note: string | null;
  source: string | null;
  external_id: string | null;
  kind: string | null;
  duplicate_of: string | null;
  possible_duplicate_of: string | null;
  split_parent_id: string | null;
};

export type EbTransaction = {
  transaction_amount: { amount: string | number; currency: string };
  credit_debit_indicator: "DBIT" | "CRDT" | string;
  bank_transaction_code?: { code?: string | null } | null;
  booking_date?: string | null;
  transaction_date?: string | null;
  value_date?: string | null;
  remittance_information?: string[] | null;
  creditor?: { name?: string | null } | null;
  debtor?: { name?: string | null } | null;
  creditor_account?: { iban?: string | null } | null;
  debtor_account?: { iban?: string | null } | null;
  debtor_account_additional_identification?: Array<{ scheme_name?: string | null; identification?: string | null }> | null;
  creditor_account_additional_identification?: Array<{ scheme_name?: string | null; identification?: string | null }> | null;
  transaction_id?: string | null;
  entry_reference?: string | null;
  status?: string | null;
};

export type InsertRow = {
  user_id: string;
  booked_at: string;
  amount: number;
  currency: string;
  merchant: string;
  card_last4: string | null;
  account: string;
  direction: "in" | "out";
  category: null;
  note: string;
  source: "revolut_api";
  external_id: string;
  subject: string;
};

export type SyncItemSummary = {
  date: string;
  amount: number;
  currency: string;
  direction: "in" | "out";
  merchant: string;
  account: string;
  account_label: string;
  card_last4: string | null;
  external_id: string;
};

export type ReviewItem = {
  date: string;
  amount: number;
  currency: string;
  direction: "in" | "out";
  merchant: string;
  account: string;
  account_label: string;
  card_last4: string | null;
  reason: string;
};

export function norm(s: string | null | undefined): string {
  return (s ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function merchantCompatible(a: string | null | undefined, b: string | null | undefined): boolean {
  const na = norm(a);
  const nb = norm(b);
  if (!na || !nb) return true;
  if (na.includes(nb) || nb.includes(na)) return true;
  const ta = new Set(na.split(" ").filter((t) => t.length >= 3));
  const tb = new Set(nb.split(" ").filter((t) => t.length >= 3));
  for (const t of ta) {
    if (tb.has(t)) return true;
  }
  const ca = na.replace(/ /g, "");
  const cb = nb.replace(/ /g, "");
  if (ca.slice(0, 5) === cb.slice(0, 5)) return true;
  for (const group of ALIASES) {
    if (group.some((g) => ca.includes(g)) && group.some((g) => cb.includes(g))) return true;
  }
  return false;
}

export function pragueDate(ts: string | Date): string {
  const d = typeof ts === "string" ? new Date(ts) : ts;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Prague",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const y = parts.find((p) => p.type === "year")?.value ?? "1970";
  const m = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${y}-${m}-${day}`;
}

export function pragueNoonIso(ymd: string): string {
  const probe = new Date(`${ymd}T12:00:00Z`);
  const tzPart =
    new Intl.DateTimeFormat("en-US", {
      timeZone: "Europe/Prague",
      timeZoneName: "shortOffset",
    })
      .formatToParts(probe)
      .find((p) => p.type === "timeZoneName")?.value ?? "GMT+1";
  const m = tzPart.match(/GMT([+-])(\d{1,2})(?::?(\d{2}))?/);
  const offset = m ? `${m[1]}${m[2].padStart(2, "0")}:${(m[3] ?? "00").padStart(2, "0")}` : "+01:00";
  return `${ymd}T12:00:00${offset}`;
}

export function daysBetweenYmd(a: string, b: string): number {
  const da = Date.UTC(Number(a.slice(0, 4)), Number(a.slice(5, 7)) - 1, Number(a.slice(8, 10)));
  const db = Date.UTC(Number(b.slice(0, 4)), Number(b.slice(5, 7)) - 1, Number(b.slice(8, 10)));
  return Math.round((da - db) / 86_400_000);
}

export function shiftYmd(ymd: string, deltaDays: number): string {
  const ms = Date.UTC(Number(ymd.slice(0, 4)), Number(ymd.slice(5, 7)) - 1, Number(ymd.slice(8, 10)) + deltaDays);
  return new Date(ms).toISOString().slice(0, 10);
}

export function extractCardLast4(t: EbTransaction): string | null {
  for (const list of [t.debtor_account_additional_identification, t.creditor_account_additional_identification]) {
    for (const x of list ?? []) {
      if (x?.scheme_name === "CPAN" && /^\d{4}$/.test(x.identification ?? "")) {
        return x.identification!;
      }
    }
  }
  return null;
}

// Apple Pay external_id: apple_pay|<date>|<original amount>|<currency>|<direction>|<merchant>
// The original amount survives when Martin splits the payment in the app.
function applePayOriginalAmount(e: ExistingTx, currency: string): number | null {
  if (e.source !== "apple_pay" || !e.external_id) return null;
  const parts = e.external_id.split("|");
  if (parts.length < 4 || parts[0] !== "apple_pay") return null;
  if (parts[3].toUpperCase() !== currency) return null;
  const raw = parts[2].trim().replace(",", ".");
  if (!/^[+-]?\d+(?:\.\d+)?$/.test(raw)) return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

function splitMatchGroups(existing: ExistingTx[], e: ExistingTx): ExistingTx[] {
  return existing.filter(
    (x) =>
      !x.duplicate_of &&
      (x.account ?? "") === (e.account ?? "") &&
      (x.currency || "CZK").toUpperCase() === (e.currency || "CZK").toUpperCase() &&
      x.direction === e.direction &&
      x.booked_at === e.booked_at &&
      (x.merchant ?? null) === (e.merchant ?? null),
  );
}

export function isRevolutAccount(acc: string | null | undefined, group: AccountGroup): boolean {
  const a = (acc ?? "").toLowerCase();
  if (!a.includes("revolut")) return false;
  const joint = a.includes("visa");
  return group === "joint" ? joint : !joint;
}

export function computeDefaultSince(existing: ExistingTx[], now = new Date()): string {
  const today = pragueDate(now);
  let latestRevolutApi: string | null = null;
  for (const e of existing) {
    if (e.source === "revolut_api" && e.booked_at) {
      const d = pragueDate(e.booked_at);
      if (!latestRevolutApi || d > latestRevolutApi) latestRevolutApi = d;
    }
  }
  if (!latestRevolutApi) return shiftYmd(today, -10);
  const candidate = shiftYmd(latestRevolutApi, -3);
  const floor = shiftYmd(today, -90);
  return candidate < floor ? floor : candidate;
}

export function planRevolutSync(
  rawByUid: Record<string, EbTransaction[]>,
  existingAll: ExistingTx[],
  since: string,
  userId = ALLOWED_USER_ID,
): { inserts: InsertRow[]; items: SyncItemSummary[]; review: ReviewItem[]; fetched: number } {
  const existing = existingAll.filter((e) => !e.split_parent_id);
  const extIds = new Set(existing.map((e) => e.external_id).filter((x): x is string => Boolean(x)));
  const used = new Set<string>();

  type Entry = { uid: string; group: AccountGroup; label: string; t: EbTransaction };
  const entries: Entry[] = [];
  for (const [uid, txs] of Object.entries(rawByUid)) {
    const meta = ACCOUNTS[uid];
    if (!meta) continue;
    for (const t of txs ?? []) {
      entries.push({ uid, group: meta.group, label: meta.label, t });
    }
  }
  entries.sort((a, b) => {
    const da = a.t.booking_date ?? "";
    const db = b.t.booking_date ?? "";
    if (da !== db) return da < db ? -1 : 1;
    return a.label.localeCompare(b.label);
  });

  const inserts: InsertRow[] = [];
  const items: SyncItemSummary[] = [];
  const review: ReviewItem[] = [];

  for (const { group, label, t } of entries) {
    const amount = Math.round(Number(t.transaction_amount.amount) * 100) / 100;
    const currency = String(t.transaction_amount.currency || "CZK").toUpperCase();
    const direction: "in" | "out" = t.credit_debit_indicator === "DBIT" ? "out" : "in";
    const code = t.bank_transaction_code?.code ?? "";
    const bdate = t.booking_date || t.transaction_date || t.value_date || "";
    const vdate = t.value_date || null;
    const rem = (t.remittance_information ?? []).filter(Boolean).join(" / ");
    const cp = (direction === "out" ? t.creditor?.name : t.debtor?.name) ?? null;
    const ref = t.transaction_id || t.entry_reference || "";
    const ext = `rev-${currency}-${ref}`;
    const last4 = extractCardLast4(t);

    if (!bdate || bdate < since) continue;
    if ((t.status || "BOOK") !== "BOOK") continue;
    if (extIds.has(ext)) continue;
    if (code === "EXCHANGE") continue;

    const appAcc = APP_ACCOUNT[group];
    const notes: string[] = [`Revolut (${label})`];
    let merchant: string;

    if (code === "TOPUP") {
      merchant = rem || "Dobití Revolutu";
      if (group === "personal") {
        // Trading 212 own card (*2897) via Apple Pay -> skip, own-money transfer
        if (last4 === "2897" || /\*2897\b/.test(rem)) {
          continue;
        }
        // Matching ČSOB side already stored -> skip
        const hasCsob = existing.some(
          (e) =>
            (e.account ?? "") === "213293054" &&
            e.direction === "out" &&
            (e.merchant ?? "").toLowerCase().includes("revolut") &&
            !e.duplicate_of &&
            Math.abs(Number(e.amount) - amount) < 0.005 &&
            Math.abs(daysBetweenYmd(pragueDate(e.booked_at), bdate)) <= 2,
        );
        if (hasCsob) continue;
        review.push({
          date: bdate,
          amount,
          currency,
          direction,
          merchant,
          account: appAcc,
          account_label: label,
          card_last4: last4,
          reason: "osobní dobití mimo ČSOB / *2897 – nevloženo",
        });
        continue;
      }
      notes.push("vypadá jako převod");
      notes.push("dobití společného účtu");
    } else if (code === "TRANSFER") {
      merchant = cp || rem || "Převod";
      const ibans = [t.creditor_account?.iban ?? "", t.debtor_account?.iban ?? ""].join(" ");
      const tail = ibans.slice(-8);
      const cpUpper = (cp ?? "").toUpperCase();
      const own =
        tail.includes(JOINT_IBAN_SUFFIX) ||
        tail.includes(PERSONAL_IBAN_SUFFIX) ||
        cpUpper.includes("BLAHA") ||
        cpUpper.includes("PHILIPPOVA");
      if (own || (group === "joint" && direction === "in")) {
        notes.push("vypadá jako převod");
      }
      if (rem) notes.push(rem);
    } else if (code === "CHARGE") {
      merchant = rem || "Revolut poplatek";
    } else {
      merchant = cp || rem || "Revolut";
      if (rem && cp && norm(rem) !== norm(cp)) notes.push(rem);
    }

    if (last4) {
      const owner = CARD_OWNER[last4];
      notes.push(`karta *${last4}${owner ? ` (${owner})` : ""}`);
    }
    if (vdate && vdate !== bdate) {
      notes.push(`zaúčtováno ${vdate}`);
    }
    notes.push("Enable Banking");
    const note = notes.join("; ");

    // Dedupe against existing rows on the same Revolut account
    const cands: Array<{ dd: number; diff: number; e: ExistingTx }> = [];
    for (const e of existing) {
      if (used.has(e.id) || e.duplicate_of) continue;
      if (!isRevolutAccount(e.account, group)) continue;
      if (e.direction !== direction || (e.currency || "CZK").toUpperCase() !== currency) continue;
      const diff = Math.abs(Number(e.amount) - amount);
      if (diff > 1.0 + 1e-9) continue;
      const ed = pragueDate(e.booked_at);
      const dd = Math.min(
        Math.abs(daysBetweenYmd(ed, bdate)),
        vdate ? Math.abs(daysBetweenYmd(ed, vdate)) : 99,
      );
      if (dd > 2) continue;
      cands.push({ dd, diff, e });
    }
    cands.sort((a, b) => a.dd - b.dd || a.diff - b.diff);
    const dup = cands.find((c) => merchantCompatible(merchant, c.e.merchant) || code === "TOPUP");
    if (dup) {
      used.add(dup.e.id);
      continue;
    }

    // Split payments: original Apple Pay amount, or the sum of the split rows.
    const splitCands: Array<{ dd: number; diff: number; e: ExistingTx; members: ExistingTx[] }> = [];
    const seenGroups = new Set<string>();
    for (const e of existing) {
      if (used.has(e.id) || e.duplicate_of) continue;
      if (!isRevolutAccount(e.account, group)) continue;
      if (e.direction !== direction || (e.currency || "CZK").toUpperCase() !== currency) continue;
      const ed = pragueDate(e.booked_at);
      const dd = Math.min(
        Math.abs(daysBetweenYmd(ed, bdate)),
        vdate ? Math.abs(daysBetweenYmd(ed, vdate)) : 99,
      );
      if (dd > 2) continue;
      const groupMembers = splitMatchGroups(existing, e).filter((x) => !used.has(x.id));
      const original = applePayOriginalAmount(e, currency);
      if (original !== null && Math.abs(original - amount) <= 1.0 + 1e-9) {
        const members = [e, ...groupMembers.filter((x) => x.id !== e.id && !x.external_id && Number(e.amount) !== original)];
        splitCands.push({ dd, diff: Math.abs(original - amount), e, members });
      }
      if (!seenGroups.has(e.id)) {
        for (const x of groupMembers) seenGroups.add(x.id);
        if (groupMembers.length >= 2) {
          const sum = groupMembers.reduce((s, x) => s + Number(x.amount), 0);
          const diff = Math.abs(Math.round(sum * 100) / 100 - amount);
          if (diff <= 1.0 + 1e-9) splitCands.push({ dd, diff, e, members: groupMembers });
        }
      }
    }
    splitCands.sort((a, b) => a.dd - b.dd || a.diff - b.diff);
    const splitDup = splitCands.find((c) => merchantCompatible(merchant, c.e.merchant) || code === "TOPUP");
    if (splitDup) {
      for (const x of splitDup.members) used.add(x.id);
      continue;
    }
    if (cands.length === 0 && splitCands.length > 0) {
      const e = splitCands[0].e;
      review.push({
        date: bdate,
        amount,
        currency,
        direction,
        merchant,
        account: appAcc,
        account_label: label,
        card_last4: last4,
        reason: `možná duplicita k ${e.merchant ?? "platbě"} (${pragueDate(e.booked_at)}, rozdělená platba)`,
      });
      continue;
    }
    if (cands.length > 0) {
      const e = cands[0].e;
      review.push({
        date: bdate,
        amount,
        currency,
        direction,
        merchant,
        account: appAcc,
        account_label: label,
        card_last4: last4,
        reason: `možná duplicita k ${e.merchant ?? "platbě"} (${pragueDate(e.booked_at)}, ${e.amount})`,
      });
      continue;
    }

    extIds.add(ext);
    inserts.push({
      user_id: userId,
      booked_at: pragueNoonIso(bdate),
      amount,
      currency,
      merchant,
      card_last4: last4,
      account: appAcc,
      direction,
      category: null,
      note,
      source: "revolut_api",
      external_id: ext,
      subject: `Revolut přes Enable Banking – ${label}`,
    });
    items.push({
      date: bdate,
      amount,
      currency,
      direction,
      merchant,
      account: appAcc,
      account_label: label,
      card_last4: last4,
      external_id: ext,
    });
  }

  return { inserts, items, review, fetched: entries.length };
}
