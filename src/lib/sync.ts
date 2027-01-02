import type { AppState, IncomeRow, Settings, Transaction } from "./types";
import { DEFAULT_CATEGORIES } from "./categories";
import { getSupabase } from "./supabase";
import { pragueMonthKey } from "./format";
import { highestSeen } from "./news";
import { normalizeSharedSplit } from "./shared-split";

export type SyncResult =
  | { status: "ok"; state: AppState }
  | { status: "denied" }
  | { status: "offline"; message: string }
  | { status: "skipped" };

function asNumber(value: unknown): number {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value.trim()) return Number(value);
  return 0;
}

export function normalizeTransaction(row: Transaction): Transaction {
  return {
    ...row,
    amount: asNumber(row.amount),
    merchant: row.merchant ?? null,
    card_last4: row.card_last4 ?? null,
    account: row.account ?? null,
    category: row.category ?? null,
    note: row.note ?? null,
    external_id: row.external_id ?? null,
    split_parent_id: row.split_parent_id ?? null,
    duplicate_of: row.duplicate_of ?? null,
    possible_duplicate_of: row.possible_duplicate_of ?? null,
    kind: row.kind ?? null,
    subject: row.subject ?? null,
    client_updated_at: row.client_updated_at ?? null,
    user_id: row.user_id ?? null,
  };
}

function editStamp(row: Transaction): string {
  return row.client_updated_at || "";
}

export function mergeTransactions(
  local: Transaction[],
  remote: Transaction[],
  pendingDeletes: string[],
  dirtyIds: string[] = [],
  unmergedIds: string[] = [],
): Transaction[] {
  const deleted = new Set(pendingDeletes);
  const dirty = new Set(dirtyIds);
  const unmerged = new Set(unmergedIds);
  const map = new Map<string, Transaction>();
  for (const row of remote) {
    if (!deleted.has(row.id)) map.set(row.id, normalizeTransaction(row));
  }
  for (const row of local) {
    if (deleted.has(row.id)) continue;
    const other = map.get(row.id);
    if (!other) {
      map.set(row.id, normalizeTransaction(row));
      continue;
    }
    if (!dirty.has(row.id)) continue;
    const localWins = editStamp(row) >= editStamp(other);
    const chosen = normalizeTransaction(localWins ? row : other);
    if (other.duplicate_of && !unmerged.has(row.id)) chosen.duplicate_of = other.duplicate_of;
    map.set(row.id, chosen);
  }
  return [...map.values()];
}

export function mergeIncomes(local: IncomeRow[], remote: IncomeRow[]): IncomeRow[] {
  const map = new Map<string, IncomeRow>();
  for (const row of remote) map.set(row.month, { ...row, income: asNumber(row.income) });
  for (const row of local) {
    const other = map.get(row.month);
    if (!other || row.updated_at >= other.updated_at) map.set(row.month, row);
  }
  return [...map.values()];
}

export function mergeCategoryLists(primary: Settings["categories"], secondary: Settings["categories"]): Settings["categories"] {
  const map = new Map<string, Settings["categories"][number]>();
  for (const item of secondary) map.set(item.id, item);
  for (const item of primary) {
    const previous = map.get(item.id);
    map.set(
      item.id,
      previous
        ? {
            ...previous,
            ...item,
            hidden: item.hidden ?? previous.hidden,
            parent_id: item.parent_id ?? previous.parent_id,
            sort: item.sort ?? previous.sort,
          }
        : item,
    );
  }
  const seen = new Set<string>();
  const merged: Settings["categories"] = [];
  for (const item of primary) {
    const next = map.get(item.id);
    if (!next || seen.has(item.id)) continue;
    merged.push(next);
    seen.add(item.id);
  }
  for (const item of secondary) {
    const next = map.get(item.id);
    if (!next || seen.has(item.id)) continue;
    merged.push(next);
    seen.add(item.id);
  }
  return merged;
}

export function mergeSettings(local: Settings, remote: Settings | null): Settings {
  if (!remote) return local;
  const localWins = local.updated_at >= (remote.updated_at ?? "");
  const newer = localWins ? local : remote;
  const older = localWins ? remote : local;
  return {
    ...newer,
    living_budget: asNumber(newer.living_budget),
    fixed_costs: asNumber(newer.fixed_costs),
    credit_balance: asNumber(newer.credit_balance),
    reserve_target: asNumber(newer.reserve_target),
    reserve_current: asNumber(newer.reserve_current),
    categories: mergeCategoryLists(newer.categories ?? [], older.categories ?? []),
    changelog_seen: highestSeen(local.changelog_seen, remote.changelog_seen),
    shared_split: newer.shared_split ?? older.shared_split,
  };
}

function settingsFromRow(row: Record<string, unknown> | null, fallback: Settings): Settings | null {
  if (!row) return null;
  return {
    living_budget: asNumber(row.living_budget),
    fixed_costs: asNumber(row.fixed_costs),
    credit_balance: asNumber(row.credit_balance),
    reserve_target: asNumber(row.reserve_target),
    reserve_current: asNumber(row.reserve_current),
    categories:
      Array.isArray(row.categories) && row.categories.length
        ? (row.categories as Settings["categories"])
        : fallback.categories,
    updated_at: typeof row.updated_at === "string" ? row.updated_at : fallback.updated_at,
    changelog_seen: typeof row.changelog_seen === "string" ? row.changelog_seen : null,
    shared_split: row.shared_split == null ? undefined : normalizeSharedSplit(row.shared_split),
  };
}

async function currentUserId(): Promise<string | null> {
  const supabase = getSupabase();
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session) return null;
  return data.session.user.id;
}

export async function syncWithSupabase(state: AppState): Promise<SyncResult> {
  const supabase = getSupabase();
  if (!supabase) return { status: "skipped" };
  try {
    const userId = await currentUserId();
    if (!userId) return { status: "denied" };

    const [txRes, settingsRes, incomeRes] = await Promise.all([
      supabase.from("finance_transactions").select("*"),
      supabase.from("finance_settings").select("*").eq("user_id", userId).maybeSingle(),
      supabase.from("finance_month_incomes").select("*"),
    ]);
    if (txRes.error) return { status: "offline", message: txRes.error.message };
    if (settingsRes.error) return { status: "offline", message: settingsRes.error.message };
    if (incomeRes.error) return { status: "offline", message: incomeRes.error.message };

    const remoteTx = ((txRes.data ?? []) as Transaction[]).map(normalizeTransaction);
    const remoteSettings = settingsFromRow(settingsRes.data as Record<string, unknown> | null, state.settings);
    const remoteIncomes = ((incomeRes.data ?? []) as IncomeRow[]).map((row) => ({
      ...row,
      income: asNumber(row.income),
    }));

    // Sample payments never go to the database.
    if (state.demo) {
      return {
        status: "ok",
        state: {
          ...state,
          demo: false,
          transactions: remoteTx,
          settings: remoteSettings ?? {
            ...state.settings,
            categories: state.settings.categories.length ? state.settings.categories : DEFAULT_CATEGORIES,
          },
          incomes: remoteIncomes,
          pendingDeletes: [],
          dirtyIds: [],
          unmergedIds: [],
          month: state.month || pragueMonthKey(new Date()),
        },
      };
    }

    const next: AppState = {
      ...state,
      demo: false,
      transactions: mergeTransactions(state.transactions, remoteTx, state.pendingDeletes, state.dirtyIds ?? [], state.unmergedIds ?? []).map((row) => ({
        ...row,
        user_id: userId,
      })),
      settings: mergeSettings(state.settings, remoteSettings),
      incomes: mergeIncomes(state.incomes, remoteIncomes).map((row) => ({ ...row, user_id: userId })),
    };
    const pushed = await pushState(next);
    if (pushed.status !== "ok") return pushed;
    return { status: "ok", state: pushed.state };
  } catch (error) {
    return { status: "offline", message: error instanceof Error ? error.message : "offline" };
  }
}

export async function pushState(state: AppState): Promise<SyncResult> {
  const supabase = getSupabase();
  if (!supabase || state.demo) return { status: "skipped" };
  try {
    const userId = await currentUserId();
    if (!userId) return { status: "denied" };
    const dirty = new Set(state.dirtyIds ?? []);
    const changed = state.transactions.filter((row) => dirty.has(row.id));
    if (changed.length) {
      const upsert = await supabase.from("finance_transactions").upsert(
        changed.map((row) => ({ ...normalizeTransaction(row), user_id: userId })),
      );
      if (upsert.error) return { status: "offline", message: upsert.error.message };
    }
    const settingsPayload = {
      user_id: userId,
      ...state.settings,
      shared_split: state.settings.shared_split ?? {},
    };
    const settings = await supabase.from("finance_settings").upsert(settingsPayload);
    if (settings.error) {
      if (/shared_split/i.test(settings.error.message)) {
        const withoutSplit = { ...settingsPayload };
        delete (withoutSplit as { shared_split?: unknown }).shared_split;
        const retry = await supabase.from("finance_settings").upsert(withoutSplit);
        if (retry.error) return { status: "offline", message: retry.error.message };
      } else {
        return { status: "offline", message: settings.error.message };
      }
    }
    if (state.incomes.length) {
      const incomes = await supabase.from("finance_month_incomes").upsert(
        state.incomes.map((row) => ({ ...row, user_id: userId })),
      );
      if (incomes.error) return { status: "offline", message: incomes.error.message };
    }
    for (const id of state.pendingDeletes) {
      const removed = await supabase.from("finance_transactions").delete().eq("id", id);
      if (removed.error) return { status: "offline", message: removed.error.message };
    }
    return { status: "ok", state: { ...state, pendingDeletes: [], dirtyIds: [], unmergedIds: [] } };
  } catch (error) {
    return { status: "offline", message: error instanceof Error ? error.message : "offline" };
  }
}
