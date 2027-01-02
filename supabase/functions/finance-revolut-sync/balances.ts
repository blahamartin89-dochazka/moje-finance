import { ACCOUNTS, ALLOWED_USER_ID, pragueDate, type AccountGroup } from "./logic.ts";

export const CNB_DAILY_URL =
  "https://www.cnb.cz/cs/financni-trhy/devizovy-trh/kurzy-devizoveho-trhu/kurzy-devizoveho-trhu/denni_kurz.txt";

type EbBalance = {
  balance_type?: string;
  balance_amount?: { amount?: string | number; currency?: string };
};

export type BalanceRow = {
  user_id: string;
  account: "revolut" | "revolut_joint";
  balance_czk: number;
  taken_at: string;
  source: "revolut_api";
  external_id: string;
  note: string;
};

// Revolut reports ITAV, the available balance shown in the Revolut app.
const PREFERRED_TYPES = [
  "ITAV", "interimAvailable",
  "CLBD", "closingBooked",
  "ITBD", "interimBooked",
  "CLAV", "closingAvailable",
  "XPCD", "expected",
];

export function selectBalance(data: unknown, currency: string): number {
  const list = (data as { balances?: EbBalance[] } | null)?.balances;
  if (!Array.isArray(list)) throw new Error("missing balances");
  for (const type of PREFERRED_TYPES) {
    const b = list.find((x) => x?.balance_type === type);
    if (!b) continue;
    const raw = b.balance_amount?.amount;
    if (b.balance_amount?.currency?.toUpperCase() !== currency) throw new Error("currency mismatch");
    if (raw === undefined || raw === null || String(raw).trim() === "") throw new Error("missing amount");
    const value = Number(raw);
    if (!Number.isFinite(value)) throw new Error("invalid amount");
    return value;
  }
  throw new Error("no supported balance");
}

export function parseCnbDaily(text: string): { date: string; rates: Record<string, number> } {
  const lines = text.replace(/^\uFEFF/, "").trim().split(/\r?\n/);
  const m = (lines[0] ?? "").match(/^(\d{2})\.(\d{2})\.(\d{4})/);
  if (!m) throw new Error("invalid CNB data");
  const rates: Record<string, number> = { CZK: 1 };
  for (const line of lines.slice(1)) {
    const p = line.split("|");
    if (p.length < 5) continue;
    const quantity = Number(p[2].replace(",", "."));
    const rate = Number(p[4].replace(",", "."));
    if (quantity > 0 && rate > 0 && Number.isFinite(quantity) && Number.isFinite(rate)) {
      rates[p[3].trim()] = rate / quantity;
    }
  }
  return { date: m[1] + ". " + Number(m[2]) + ". " + m[3], rates };
}

function round2(n: number): number {
  return Math.sign(n) * Math.round((Math.abs(n) + Number.EPSILON) * 100) / 100;
}

function cz(n: number): string {
  return new Intl.NumberFormat("cs-CZ", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
}

export async function collectBalances(
  ebJwt: string,
  psuHeaders: Record<string, string>,
): Promise<{ rows: BalanceRow[]; error: string | null }> {
  const uids = Object.keys(ACCOUNTS);
  const fetched = await Promise.all(
    uids.map(async (uid) => {
      try {
        const res = await fetch("https://api.enablebanking.com/accounts/" + uid + "/balances", {
          method: "GET",
          headers: { Authorization: "Bearer " + ebJwt, "Content-Type": "application/json", ...psuHeaders },
          signal: AbortSignal.timeout(15000),
        });
        if (!res.ok) {
          await res.body?.cancel();
          return { uid, value: null as number | null, session: res.status === 401 || res.status === 403 };
        }
        const value = selectBalance(await res.json(), ACCOUNTS[uid].currency);
        return { uid, value: value as number | null, session: false };
      } catch {
        return { uid, value: null as number | null, session: false };
      }
    }),
  );
  const now = new Date();
  const values = new Map(fetched.map((f) => [f.uid, f.value]));

  let cnb: ReturnType<typeof parseCnbDaily> | null = null;
  const needsCnb = fetched.some((f) => f.value !== null && f.value !== 0 && ACCOUNTS[f.uid].currency !== "CZK");
  if (needsCnb) {
    try {
      const res = await fetch(CNB_DAILY_URL, { signal: AbortSignal.timeout(10000) });
      if (res.ok) cnb = parseCnbDaily(await res.text());
    } catch {
      cnb = null;
    }
  }

  const time = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Prague", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    }).formatToParts(now).map((p) => [p.type, p.value]),
  );
  const stamp = pragueDate(now) + "T" + time.hour + ":" + time.minute;
  const runId = time.second + "-" + crypto.randomUUID().slice(0, 8);

  const rows: BalanceRow[] = [];
  let failed = false;
  for (const group of ["personal", "joint"] as AccountGroup[]) {
    const key = group === "personal" ? "revolut" : "revolut_joint";
    let total = 0;
    let complete = true;
    let converted = false;
    const parts: string[] = [];
    for (const uid of uids) {
      const meta = ACCOUNTS[uid];
      if (meta.group !== group) continue;
      const value = values.get(uid);
      if (value === undefined || value === null) {
        complete = false;
        continue;
      }
      if (meta.currency === "CZK") {
        total += round2(value);
        parts.push((uid === "07b41ab0-7328-4448-9a9a-5b19e565864b" ? "Úspory" : "Hlavní účet") + " " + cz(value) + " CZK");
      } else if (value === 0) {
        parts.push("0,00 " + meta.currency);
      } else {
        const rate = cnb?.rates[meta.currency];
        if (!rate) {
          complete = false;
          continue;
        }
        const c = round2(value * rate);
        total += c;
        converted = true;
        parts.push(cz(value) + " " + meta.currency + " = " + cz(c) + " CZK");
      }
    }
    // Never store a partial sum: it would understate the account balance.
    if (!complete) {
      failed = true;
      continue;
    }
    const note =
      (group === "personal" ? "Revolut (osobní)" : "Revolut (společný)") +
      " přes Enable Banking – dostupný zůstatek. " + parts.join("; ") + "." +
      (converted && cnb ? " Cizí měny přepočteny kurzem ČNB z " + cnb.date + "." : "");
    rows.push({
      user_id: ALLOWED_USER_ID,
      account: key,
      balance_czk: round2(total),
      taken_at: now.toISOString(),
      source: "revolut_api",
      external_id: "rev-bal-" + key + "-" + stamp + ":" + runId,
      note,
    });
  }
  return {
    rows,
    error: failed
      ? fetched.some((f) => f.session)
        ? "Napojení na Revolut vypršelo nebo bylo zrušeno. Zůstatky Revolutu se nepodařilo úplně aktualizovat."
        : "Některé zůstatky Revolutu se nepodařilo aktualizovat. Zkus to prosím později."
      : null,
  };
}
