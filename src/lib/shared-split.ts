import { isIncomeCategory } from "./categories";
import { monthKeyOf, shiftMonth } from "./format";
import { crownQuote, type FxBook } from "./fx";
import { inferRecurringGroup, type RecurringPayRow } from "./pay-groups";
import { incomeFor } from "./select";
import type { AppState } from "./types";
import type { DebtInstallment } from "./wealth";

export const SHARED_SPLIT_GROUPS = ["domov", "rodina"] as const;

export const CUSTOM_ITEM_SUGGESTIONS = ["Správa budov", "Elektřina", "Plyn", "Jídlo a drogerie"] as const;

export const SETTLE_TOLERANCE_CZK = 100;

export type IncomeMode = "month" | "average3";

export type PaidBy = "me" | "partner" | "joint";

export type SharedCustomItem = {
  id: string;
  name: string;
  amount: number;
  shared: boolean;
  paidBy: PaidBy;
};

export type SharedDebtItem = {
  id: string;
  name: string;
  monthlyCzk: number;
};

export type SharedSplitSettings = {
  partnerIncome: number | null;
  myIncomeOverride: number | null;
  incomeMode: IncomeMode;
  myName: string;
  partnerName: string;
  /** Recurring payment ids that are shared. Missing ids default to shared. */
  sharedRecurring: Record<string, boolean>;
  paidByRecurring: Record<string, PaidBy>;
  /** Debt ids that are shared. Missing ids default to not shared. */
  sharedDebts: Record<string, boolean>;
  paidByDebts: Record<string, PaidBy>;
  /** Calculator-only amounts for recurring payments and debts. The original records stay unchanged. */
  amountOverrides: Record<string, number>;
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
  paidBy: PaidBy;
  kind: "recurring" | "custom" | "debt";
};

export type SettleResult = SplitResult & {
  myDirect: number;
  partnerDirect: number;
  jointTotal: number;
  myJointSend: number;
  partnerJointSend: number;
  /** Positive: partner should send this to me. Negative: I should send this to partner. */
  balance: number;
  settled: boolean;
};

export const DEFAULT_SHARED_SPLIT: SharedSplitSettings = {
  partnerIncome: null,
  myIncomeOverride: null,
  incomeMode: "month",
  myName: "Já",
  partnerName: "Partnerka",
  sharedRecurring: {},
  paidByRecurring: {},
  sharedDebts: {},
  paidByDebts: {},
  amountOverrides: {},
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
  paidByRecurring: {
    "demo-hypoteka": "me",
    "demo-internet": "joint",
    "demo-pojisteni": "me",
  },
  sharedDebts: { "demo-pujcka": true },
  paidByDebts: { "demo-pujcka": "me" },
  amountOverrides: {},
  customItems: [
    { id: "demo-sprava", name: "Správa budov", amount: 800, shared: true, paidBy: "partner" },
    { id: "demo-energie", name: "Energie", amount: 1400, shared: true, paidBy: "partner" },
    { id: "demo-jidlo", name: "Jídlo a drogerie", amount: 6000, shared: true, paidBy: "joint" },
  ],
};

export const DEMO_DEBTS: SharedDebtItem[] = [{ id: "demo-pujcka", name: "Ukázková splátka", monthlyCzk: 1500 }];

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

export function isPaidBy(value: unknown): value is PaidBy {
  return value === "me" || value === "partner" || value === "joint";
}

export function paidByOf(value: unknown): PaidBy {
  return isPaidBy(value) ? value : "me";
}

function readFlagMap(value: unknown): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  if (!value || typeof value !== "object") return out;
  for (const [id, flag] of Object.entries(value as Record<string, unknown>)) {
    if (typeof flag === "boolean") out[id] = flag;
  }
  return out;
}

function readAmountMap(value: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!value || typeof value !== "object") return out;
  for (const [id, amount] of Object.entries(value as Record<string, unknown>)) {
    const parsed = asFiniteNumber(amount);
    if (parsed != null && parsed >= 0) out[id] = Math.round(parsed);
  }
  return out;
}

function readPaidByMap(value: unknown): Record<string, PaidBy> {
  const out: Record<string, PaidBy> = {};
  if (!value || typeof value !== "object") return out;
  for (const [id, payer] of Object.entries(value as Record<string, unknown>)) {
    if (isPaidBy(payer)) out[id] = payer;
  }
  return out;
}

export function normalizeSharedSplit(value: unknown): SharedSplitSettings {
  const row = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const partnerIncome = asFiniteNumber(row.partnerIncome);
  const myIncomeOverride = asFiniteNumber(row.myIncomeOverride);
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
        paidBy: paidByOf(entry.paidBy),
      });
    }
  }
  return {
    partnerIncome: partnerIncome != null && partnerIncome >= 0 ? Math.round(partnerIncome) : null,
    myIncomeOverride: myIncomeOverride != null && myIncomeOverride >= 0 ? Math.round(myIncomeOverride) : null,
    incomeMode: row.incomeMode === "average3" ? "average3" : "month",
    myName: cleanName(row.myName, "Já"),
    partnerName: cleanName(row.partnerName, "Partnerka"),
    sharedRecurring: readFlagMap(row.sharedRecurring),
    paidByRecurring: readPaidByMap(row.paidByRecurring),
    sharedDebts: readFlagMap(row.sharedDebts),
    paidByDebts: readPaidByMap(row.paidByDebts),
    amountOverrides: readAmountMap(row.amountOverrides),
    customItems,
  };
}

export function sharedSplitOf(state: Pick<AppState, "settings" | "demo">): SharedSplitSettings {
  if (state.settings.shared_split) return normalizeSharedSplit(state.settings.shared_split);
  return state.demo
    ? {
        ...DEMO_SHARED_SPLIT,
        paidByRecurring: { ...DEMO_SHARED_SPLIT.paidByRecurring },
        sharedDebts: { ...DEMO_SHARED_SPLIT.sharedDebts },
        paidByDebts: { ...DEMO_SHARED_SPLIT.paidByDebts },
        amountOverrides: { ...DEMO_SHARED_SPLIT.amountOverrides },
        customItems: DEMO_SHARED_SPLIT.customItems.map((item) => ({ ...item })),
      }
    : { ...DEFAULT_SHARED_SPLIT };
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

/** Active debts keep the next unpaid monthly installment. */
export function activeDebtItems(
  debts: Array<{ id: string; creditor: string; label: string }>,
  installments: Array<Pick<DebtInstallment, "debt_id" | "due_date" | "amount_czk" | "paid_at">>,
): SharedDebtItem[] {
  const items: SharedDebtItem[] = [];
  for (const debt of debts) {
    const unpaid = installments
      .filter((row) => row.debt_id === debt.id && !row.paid_at && row.amount_czk > 0)
      .sort((a, b) => a.due_date.localeCompare(b.due_date));
    if (unpaid.length === 0) continue;
    const name = [debt.label, debt.creditor].map((part) => part.trim()).filter(Boolean).join(" · ") || "Splátka";
    items.push({ id: debt.id, name, monthlyCzk: Math.round(unpaid[0].amount_czk) });
  }
  return items.sort((a, b) => a.name.localeCompare(b.name, "cs"));
}

export function isRecurringShared(settings: SharedSplitSettings, id: string): boolean {
  return settings.sharedRecurring[id] !== false;
}

export function isDebtShared(settings: SharedSplitSettings, id: string): boolean {
  return settings.sharedDebts[id] === true;
}

export function sharedExpenseRows(
  recurring: RecurringPayRow[],
  debts: SharedDebtItem[],
  settings: SharedSplitSettings,
): SharedExpenseRow[] {
  const fromPay = householdRecurring(recurring).map((row) => ({
    id: row.id,
    name: row.name,
    amount: settings.amountOverrides[row.id] ?? Math.round(row.amount_czk),
    shared: isRecurringShared(settings, row.id),
    paidBy: paidByOf(settings.paidByRecurring[row.id]),
    kind: "recurring" as const,
  }));
  const fromDebts = debts.map((row) => ({
    id: row.id,
    name: row.name,
    amount: settings.amountOverrides[row.id] ?? Math.round(row.monthlyCzk),
    shared: isDebtShared(settings, row.id),
    paidBy: paidByOf(settings.paidByDebts[row.id]),
    kind: "debt" as const,
  }));
  const custom = settings.customItems.map((item) => ({
    id: item.id,
    name: item.name,
    amount: Math.round(item.amount),
    shared: item.shared,
    paidBy: paidByOf(item.paidBy),
    kind: "custom" as const,
  }));
  return [...fromPay, ...fromDebts, ...custom];
}

export function sharedExpenseTotal(rows: SharedExpenseRow[]): number {
  return rows.filter((row) => row.shared).reduce((sum, row) => sum + Math.round(row.amount), 0);
}

export function sharedCheckedRows(rows: SharedExpenseRow[]): SharedExpenseRow[] {
  return rows.filter((row) => row.shared);
}

export function sharedPaidTotals(rows: SharedExpenseRow[]): { total: number; me: number; partner: number; joint: number } {
  const checked = sharedCheckedRows(rows);
  return {
    total: sharedExpenseTotal(checked),
    me: paidDirect(checked, "me"),
    partner: paidDirect(checked, "partner"),
    joint: paidDirect(checked, "joint"),
  };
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

export function paidDirect(rows: SharedExpenseRow[], payer: PaidBy): number {
  return rows.filter((row) => row.shared && row.paidBy === payer).reduce((sum, row) => sum + Math.round(row.amount), 0);
}

/**
 * Fair shares cover every shared item. Direct payments stay with whoever paid them.
 * Joint-account items are funded by income ratio. The leftover after those transfers is the settlement.
 */
export function settleShared(
  myIncome: number,
  partnerIncome: number,
  rows: SharedExpenseRow[],
): SettleResult | null {
  const total = sharedExpenseTotal(rows);
  const split = splitByIncome(myIncome, partnerIncome, total);
  if (!split) return null;
  const myDirect = paidDirect(rows, "me");
  const partnerDirect = paidDirect(rows, "partner");
  const jointTotal = paidDirect(rows, "joint");
  const joint = splitByIncome(myIncome, partnerIncome, jointTotal);
  const myJointSend = joint?.myPay ?? 0;
  const partnerJointSend = joint?.partnerPay ?? 0;
  const balance = myDirect + myJointSend - split.myPay;
  return {
    ...split,
    myDirect,
    partnerDirect,
    jointTotal,
    myJointSend,
    partnerJointSend,
    balance,
    settled: Math.abs(balance) <= SETTLE_TOLERANCE_CZK,
  };
}

function personLabel(name: string, fallback: string, lowerDefault: string): string {
  const clean = name.trim() || fallback;
  return clean === fallback ? lowerDefault : clean;
}

export function settlementSentence(myName: string, partnerName: string, result: SettleResult | null): string {
  if (!result) return "Doplň oba čisté příjmy a vyrovnání se spočítá samo.";
  if (result.settled) return "Je to vyrovnané.";
  const partner = personLabel(partnerName, "Partnerka", "Partnerka");
  const partnerTo = partnerName.trim() === "Partnerka" || !partnerName.trim() ? "partnerce" : partnerName.trim();
  const amount = formatPlain(Math.abs(result.balance));
  if (result.balance > 0) return `${partner} ti má poslat ${amount}.`;
  return `Ty máš poslat ${partnerTo} ${amount}.`;
}

export function overviewSplitLine(myName: string, partnerName: string, result: SettleResult | null): string {
  if (!result) return "Společné výdaje: doplň příjmy";
  if (result.settled) return "Společné výdaje: vyrovnané";
  const amount = formatPlain(Math.abs(result.balance));
  if (result.balance > 0) {
    const partner = personLabel(partnerName, "Partnerka", "partnerka");
    return `Společné výdaje: ${partner} ti pošle ${amount}`;
  }
  const partnerTo = partnerName.trim() === "Partnerka" || !partnerName.trim() ? "partnerce" : partnerName.trim();
  void myName;
  return `Společné výdaje: pošleš ${partnerTo} ${amount}`;
}

export function paidByLabel(paidBy: PaidBy, myName: string, partnerName: string): string {
  if (paidBy === "partner") return partnerName.trim() || "Partnerka";
  if (paidBy === "joint") return "Společný účet";
  return myName.trim() || "Já";
}

function formatPlain(value: number): string {
  return `${new Intl.NumberFormat("cs-CZ", { maximumFractionDigits: 0 }).format(Math.round(value))}\u00a0Kč`;
}
