import { isIncomeCategory } from "./categories";
import { monthKeyOf, shiftMonth } from "./format";
import { crownQuote, type FxBook } from "./fx";
import { inferRecurringGroup, type RecurringPayRow } from "./pay-groups";
import { incomeFor } from "./select";
import type { AppState } from "./types";

export const SHARED_SPLIT_GROUPS = ["domov", "rodina"] as const;

export const CUSTOM_ITEM_SUGGESTIONS = ["Správa budov", "Elektřina", "Plyn", "Jídlo a drogerie"] as const;

export type IncomeMode = "month" | "average3";

export type SharedCustomItem = {
  id: string;
  name: string;
  amount: number;
  shared: boolean;
};

export type SharedSplitSettings = {
  partnerIncome: number | null;
  myIncomeOverride: number | null;
  incomeMode: IncomeMode;
  myName: string;
  partnerName: string;
  /** Recurring payment ids that are shared. Missing ids default to shared. */
  sharedRecurring: Record<string, boolean>;
  customItems: SharedCustomItem[];
};

export type IncomeHint = {
  amount: number | null;
  source: string;
};

export type SplitResult = {
  myPercent: number;
  partnerPercent: number;
  total: number;
  myPay: number;
  partnerPay: number;
};

export type SharedExpenseRow = {
  id: string;
  name: string;
  amount: number;
  shared: boolean;
  kind: "recurring" | "custom";
};

export const DEFAULT_SHARED_SPLIT: SharedSplitSettings = {
  partnerIncome: null,
  myIncomeOverride: null,
  incomeMode: "month",
  myName: "Já",
  partnerName: "Partnerka",
  sharedRecurring: {},
  customItems: [],
};

/** Sample calculator values. Round figures, not real household amounts. */
export const DEMO_SHARED_SPLIT: SharedSplitSettings = {
  partnerIncome: 28000,
  myIncomeOverride: null,
  incomeMode: "month",
  myName: "Já",
  partnerName: "Partnerka",
  sharedRecurring: {},
  customItems: [
    { id: "demo-sprava", name: "Správa budov", amount: 800, shared: true },
    { id: "demo-jidlo", name: "Jídlo a drogerie", amount: 6000, shared: true },
  ],
};

function asFiniteNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value.replace(",", "."));
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function cleanName(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  return trimmed || fallback;
}

export function normalizeSharedSplit(value: unknown): SharedSplitSettings {
  const row = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const partnerIncome = asFiniteNumber(row.partnerIncome);
  const myIncomeOverride = asFiniteNumber(row.myIncomeOverride);
  const sharedRecurring: Record<string, boolean> = {};
  if (row.sharedRecurring && typeof row.sharedRecurring === "object") {
    for (const [id, flag] of Object.entries(row.sharedRecurring as Record<string, unknown>)) {
      if (typeof flag === "boolean") sharedRecurring[id] = flag;
    }
  }
  const customItems: SharedCustomItem[] = [];
  if (Array.isArray(row.customItems)) {
    for (const item of row.customItems) {
      if (!item || typeof item !== "object") continue;
      const entry = item as Record<string, unknown>;
      const id = typeof entry.id === "string" && entry.id ? entry.id : null;
      const name = typeof entry.name === "string" ? entry.name.trim() : "";
      const amount = asFiniteNumber(entry.amount);
      if (!id || !name || amount == null || amount < 0) continue;
      customItems.push({
        id,
        name,
        amount: Math.round(amount),
        shared: entry.shared !== false,
      });
    }
  }
  return {
    partnerIncome: partnerIncome != null && partnerIncome >= 0 ? Math.round(partnerIncome) : null,
    myIncomeOverride: myIncomeOverride != null && myIncomeOverride >= 0 ? Math.round(myIncomeOverride) : null,
    incomeMode: row.incomeMode === "average3" ? "average3" : "month",
    myName: cleanName(row.myName, "Já"),
    partnerName: cleanName(row.partnerName, "Partnerka"),
    sharedRecurring,
    customItems,
  };
}

export function sharedSplitOf(state: Pick<AppState, "settings" | "demo">): SharedSplitSettings {
  if (state.settings.shared_split) return normalizeSharedSplit(state.settings.shared_split);
  return state.demo ? { ...DEMO_SHARED_SPLIT, customItems: DEMO_SHARED_SPLIT.customItems.map((item) => ({ ...item })) } : { ...DEFAULT_SHARED_SPLIT };
}

function splitParentIds(state: AppState): Set<string> {
  return new Set(state.transactions.map((row) => row.split_parent_id).filter((value): value is string => Boolean(value)));
}

/** Incoming payments assigned to Příjmy or its subcategories in one month. */
export function incomeFromCategory(state: AppState, month: string, fx: FxBook | null = null): number {
  const parents = splitParentIds(state);
  let total = 0;
  for (const row of state.transactions) {
    if (row.direction !== "in" || row.duplicate_of || parents.has(row.id)) continue;
    if (monthKeyOf(row.booked_at) !== month) continue;
    if (!isIncomeCategory(state.settings.categories, row.category)) continue;
    const quote = crownQuote(row.amount, row.currency, row.booked_at, fx);
    if (quote.status === "loading" || quote.status === "unknown") continue;
    total += quote.czk;
  }
  return Math.round(total);
}

function monthIncome(state: AppState, month: string, fx: FxBook | null): { amount: number; source: "payments" | "stored" } | null {
  const payments = incomeFromCategory(state, month, fx);
  if (payments > 0) return { amount: payments, source: "payments" };
  const stored = Math.round(incomeFor(state, month));
  if (stored > 0) return { amount: stored, source: "stored" };
  return null;
}

function monthWord(month: string, current: string): string {
  if (month === current) return "tento měsíc";
  if (month === shiftMonth(current, -1)) return "minulý měsíc";
  return month;
}

/** Suggested net income for the calculator. Empty when nothing is known. */
export function suggestedMyIncome(
  state: AppState,
  month: string,
  mode: IncomeMode,
  fx: FxBook | null = null,
): IncomeHint {
  if (mode === "average3") {
    const months = [month, shiftMonth(month, -1), shiftMonth(month, -2)];
    const found = months.map((key) => monthIncome(state, key, fx)).filter((item): item is NonNullable<typeof item> => Boolean(item));
    if (found.length === 0) return { amount: null, source: "Za poslední 3 měsíce nic nenašlo. Zadej částku." };
    const amount = Math.round(found.reduce((sum, item) => sum + item.amount, 0) / found.length);
    const fromPayments = found.every((item) => item.source === "payments");
    return {
      amount,
      source: fromPayments
        ? "Průměr za 3 měsíce z plateb v kategorii Příjmy."
        : "Průměr za 3 měsíce z plateb v kategorii Příjmy a uložené výplaty.",
    };
  }

  const current = monthIncome(state, month, fx);
  if (current) {
    return {
      amount: current.amount,
      source:
        current.source === "payments"
          ? "Z plateb v kategorii Příjmy za tento měsíc."
          : "Z uložené výplaty za tento měsíc.",
    };
  }

  const previousKey = shiftMonth(month, -1);
  const previous = monthIncome(state, previousKey, fx);
  if (previous) {
    return {
      amount: previous.amount,
      source:
        previous.source === "payments"
          ? `Z plateb v kategorii Příjmy za ${monthWord(previousKey, month)}.`
          : `Z uložené výplaty za ${monthWord(previousKey, month)}.`,
    };
  }

  return { amount: null, source: "Zatím nic nenašlo. Zadej částku." };
}

export function householdRecurring(rows: RecurringPayRow[]): RecurringPayRow[] {
  return rows
    .filter((row) => row.active !== false)
    .filter((row) => {
      const group = inferRecurringGroup(row);
      return group === "domov" || group === "rodina";
    })
    .sort((a, b) => a.name.localeCompare(b.name, "cs"));
}

export function isRecurringShared(settings: SharedSplitSettings, id: string): boolean {
  return settings.sharedRecurring[id] !== false;
}

export function sharedExpenseRows(recurring: RecurringPayRow[], settings: SharedSplitSettings): SharedExpenseRow[] {
  const fromPay = householdRecurring(recurring).map((row) => ({
    id: row.id,
    name: row.name,
    amount: Math.round(row.amount_czk),
    shared: isRecurringShared(settings, row.id),
    kind: "recurring" as const,
  }));
  const custom = settings.customItems.map((item) => ({
    id: item.id,
    name: item.name,
    amount: Math.round(item.amount),
    shared: item.shared,
    kind: "custom" as const,
  }));
  return [...fromPay, ...custom];
}

export function sharedExpenseTotal(rows: SharedExpenseRow[]): number {
  return rows.filter((row) => row.shared).reduce((sum, row) => sum + Math.round(row.amount), 0);
}

/** Split by income. Percents round to whole numbers; payments round to crowns and still add up to the total. */
export function splitByIncome(myIncome: number, partnerIncome: number, total: number): SplitResult | null {
  const mine = Math.max(0, myIncome);
  const partner = Math.max(0, partnerIncome);
  const sum = mine + partner;
  const expenses = Math.max(0, Math.round(total));
  if (sum <= 0) return null;
  const myPercent = Math.round((100 * mine) / sum);
  const partnerPercent = 100 - myPercent;
  const myPay = Math.round((expenses * mine) / sum);
  const partnerPay = expenses - myPay;
  return { myPercent, partnerPercent, total: expenses, myPay, partnerPay };
}

export function overviewSplitLine(
  myName: string,
  partnerName: string,
  result: SplitResult | null,
): string {
  const mine = myName.trim() || "já";
  const partner = partnerName.trim() || "partnerka";
  const mineLabel = mine === "Já" ? "já" : mine;
  const partnerLabel = partner === "Partnerka" ? "partnerka" : partner;
  if (!result) return "Společné výdaje tento měsíc: doplň příjmy";
  return `Společné výdaje tento měsíc: ${mineLabel} ${formatPlain(result.myPay)} · ${partnerLabel} ${formatPlain(result.partnerPay)}`;
}

function formatPlain(value: number): string {
  return `${new Intl.NumberFormat("cs-CZ", { maximumFractionDigits: 0 }).format(Math.round(value))}\u00a0Kč`;
}
