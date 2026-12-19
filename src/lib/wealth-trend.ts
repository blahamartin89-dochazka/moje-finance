import { pragueYmd } from "./format";
import type { AccountBalance } from "./wealth";

export type TrendMode = "celkem" | "hotovost" | "investice";

export type TrendPoint = {
  date: string;
  value: number;
};

export type TrendSeries = {
  points: TrendPoint[];
  sparse: boolean;
  note: string | null;
};

const BANK_ACCOUNTS = ["csob", "airbank", "revolut", "revolut_joint"] as const;

export type SnapshotPoint = {
  kind: string;
  taken_at: string;
  created_at: string;
  value_czk: number;
};

function dayOf(stamp: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(stamp)) return stamp;
  const date = new Date(stamp);
  if (Number.isNaN(date.getTime())) return stamp.slice(0, 10);
  return pragueYmd(date);
}

function addDays(ymd: string, days: number): string {
  const [year, month, day] = ymd.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + days));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-${String(next.getUTCDate()).padStart(2, "0")}`;
}

function eachDay(from: string, to: string): string[] {
  const days: string[] = [];
  let cursor = from;
  while (cursor <= to) {
    days.push(cursor);
    cursor = addDays(cursor, 1);
    if (days.length > 400) break;
  }
  return days;
}

/** Latest balance of each bank account on or before the day. An account counts only after its first snapshot. */
export function cashOnDay(rows: AccountBalance[], day: string): number | null {
  let total = 0;
  let known = 0;
  for (const account of BANK_ACCOUNTS) {
    let best: AccountBalance | null = null;
    for (const row of rows) {
      if (row.account !== account) continue;
      const rowDay = dayOf(row.taken_at);
      if (rowDay > day) continue;
      if (!best || row.taken_at > best.taken_at || (row.taken_at === best.taken_at && row.created_at > best.created_at)) best = row;
    }
    if (!best) continue;
    total += best.balance_czk;
    known += 1;
  }
  if (known === 0) return null;
  return Math.round(total * 100) / 100;
}

function snapshotOnDay(rows: SnapshotPoint[], kind: string, day: string): number | null {
  let best: SnapshotPoint | null = null;
  for (const row of rows) {
    if (row.kind !== kind) continue;
    const rowDay = dayOf(row.taken_at);
    if (rowDay > day) continue;
    if (!best || rowDay > dayOf(best.taken_at) || (rowDay === dayOf(best.taken_at) && row.created_at > best.created_at)) best = row;
  }
  return best ? best.value_czk : null;
}

export function buildTrend(input: {
  mode: TrendMode;
  balances: AccountBalance[];
  snapshots: SnapshotPoint[];
  today: string;
  liveCash?: number | null;
  liveInvestments?: number | null;
  btcOnlyToday?: boolean;
}): TrendSeries {
  const days = new Set<string>();
  for (const row of input.balances) days.add(dayOf(row.taken_at));
  for (const row of input.snapshots) days.add(dayOf(row.taken_at));
  if (days.size === 0 && input.liveCash == null && input.liveInvestments == null) {
    return { points: [], sparse: true, note: "Křivka se postupně doplňuje z denních snímků" };
  }
  const start = [...days].sort()[0] ?? input.today;
  const points: TrendPoint[] = [];
  for (const day of eachDay(start, input.today)) {
    const cash = day === input.today && input.liveCash != null ? input.liveCash : cashOnDay(input.balances, day);
    const shares = snapshotOnDay(input.snapshots, "akcie", day);
    const t212 = snapshotOnDay(input.snapshots, "hotovost_t212", day);
    const btcToday = day === input.today ? input.liveInvestments : null;
    let value: number | null = null;
    if (input.mode === "hotovost") value = cash;
    if (input.mode === "investice") {
      if (shares == null && btcToday == null) value = null;
      else value = Math.round(((shares ?? 0) + (btcToday ?? 0)) * 100) / 100;
    }
    if (input.mode === "celkem") {
      if (cash == null && shares == null && t212 == null && btcToday == null) value = null;
      else value = Math.round(((cash ?? 0) + (t212 ?? 0) + (shares ?? 0) + (btcToday ?? 0)) * 100) / 100;
    }
    if (value == null) continue;
    points.push({ date: day, value });
  }
  const sparse = points.length < 4;
  const notes = ["Křivka se postupně doplňuje z denních snímků"];
  if (input.btcOnlyToday && (input.mode === "investice" || input.mode === "celkem")) {
    notes.push("Bitcoin je jen v dnešním bodě, podle aktuálního kurzu");
  }
  return { points, sparse, note: sparse || input.btcOnlyToday ? notes.join(". ") : null };
}

export function trendExtent(points: TrendPoint[]): { min: TrendPoint; max: TrendPoint; latest: TrendPoint } | null {
  if (points.length === 0) return null;
  let min = points[0];
  let max = points[0];
  for (const point of points) {
    if (point.value < min.value) min = point;
    if (point.value > max.value) max = point;
  }
  return { min, max, latest: points[points.length - 1] };
}
