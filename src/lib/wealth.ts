export const ACCOUNT_IDS = ["csob", "airbank", "revolut"] as const;
export type AccountId = (typeof ACCOUNT_IDS)[number];

export const ACCOUNT_LABELS: Record<AccountId, string> = {
  csob: "ČSOB",
  airbank: "Air Bank",
  revolut: "Revolut",
};

export const FREE_RESERVE_CZK = 100_000;
export const BALANCE_STALE_MS = 7 * 24 * 60 * 60 * 1000;

export type AccountBalance = {
  account: string;
  balance_czk: number;
  taken_at: string;
  created_at: string;
};

export function latestBalance(rows: AccountBalance[], account: string): AccountBalance | null {
  let best: AccountBalance | null = null;
  for (const row of rows) {
    if (row.account !== account) continue;
    if (!best || row.taken_at > best.taken_at || (row.taken_at === best.taken_at && row.created_at > best.created_at)) best = row;
  }
  return best;
}

export function balanceIsStale(takenAt: string | null, now: Date): boolean {
  if (!takenAt) return false;
  const time = new Date(takenAt).getTime();
  if (Number.isNaN(time)) return false;
  return now.getTime() - time > BALANCE_STALE_MS;
}

/** Missing lines stay out of the sum. A dash is not zero. */
export function sumKnown(values: Array<number | null | undefined>): number | null {
  const known = values.filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  if (known.length === 0) return null;
  return Math.round(known.reduce((total, value) => total + value, 0) * 100) / 100;
}

export function reserveProgress(freeCzk: number | null): number {
  if (freeCzk == null || freeCzk <= 0) return 0;
  return Math.min(1, freeCzk / FREE_RESERVE_CZK);
}

export function parseSignedCrowns(raw: string): number | null {
  const text = raw.replace(/[\s\u00a0\u202f]/g, "").replace(",", ".");
  if (!/^-?\d+(\.\d{0,2})?$/.test(text)) return null;
  const value = Number(text);
  if (!Number.isFinite(value)) return null;
  return Math.round(value * 100) / 100;
}

export function bitcoinValueCzk(holdingBtc: number, priceCzk: number | null): number | null {
  if (priceCzk == null || !(holdingBtc > 0)) return null;
  return Math.round(holdingBtc * priceCzk);
}
