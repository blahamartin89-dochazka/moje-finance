export const PAY_GROUPS = [
  { id: "domov", label: "Domov" },
  { id: "auto", label: "Auto" },
  { id: "predplatne", label: "Předplatné" },
  { id: "rodina", label: "Rodina a pojištění" },
  { id: "ostatni", label: "Ostatní" },
] as const;

export type PayGroupId = (typeof PAY_GROUPS)[number]["id"];

export type PaySource = "recurring" | "contract";

export type PayItem = {
  id: string;
  source: PaySource;
  name: string;
  group: PayGroupId;
  monthlyCzk: number;
  yearlyCzk: number;
  annual: boolean;
  amountCzk: number;
  dayOfMonth: number | null;
  account: string | null;
  note: string | null;
  kind: string | null;
  editable: boolean;
};

export type RecurringPayRow = {
  id: string;
  name: string;
  amount_czk: number;
  day_of_month: number | null;
  account: string | null;
  kind: string;
  note: string | null;
  active: boolean;
  pay_group?: string | null;
};

export type ContractPayRow = {
  id: string;
  type: string;
  title: string;
  monthly_payment: number | null;
  premium_amount: number | null;
  premium_frequency: string | null;
  notes: string | null;
};

export function isPayGroup(value: string | null | undefined): value is PayGroupId {
  return PAY_GROUPS.some((group) => group.id === value);
}

export function payGroupLabel(id: PayGroupId): string {
  return PAY_GROUPS.find((group) => group.id === id)?.label ?? "Ostatní";
}

export function foldPayName(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Existing standing payments keep their known groups even when kind is generic. */
export function inferRecurringGroup(row: Pick<RecurringPayRow, "name" | "kind" | "pay_group">): PayGroupId {
  if (isPayGroup(row.pay_group)) return row.pay_group;
  const name = foldPayName(row.name);
  if (row.kind === "hypoteka" || name.includes("hypotek")) return "domov";
  if (name === "o2" || name.startsWith("o2 ") || name.includes(" o2") || name.includes("rozhlas") || name.includes("televiz")) {
    return "domov";
  }
  if (name.includes("cez") || name.includes("elektr") || name.includes("plyn") || name.includes("energie")) return "domov";
  if (name.includes("octavia") || name.includes("povinne ruceni") || name.includes("povinné")) return "auto";
  if (
    name.includes("telly") ||
    name.includes("youtube") ||
    name.includes("icloud") ||
    name.includes("grok") ||
    name.includes("xai") ||
    row.kind === "predplatne"
  ) {
    return "predplatne";
  }
  if (name.includes("pojist") || name.includes("max strava") || name.includes("zivotni")) return "rodina";
  return "ostatni";
}

export function inferContractGroup(row: Pick<ContractPayRow, "type" | "title">): PayGroupId {
  const title = foldPayName(row.title);
  if (row.type === "auto" || title.includes("octavia") || title.includes("povinne ruceni") || title.includes("ruceni")) return "auto";
  if (row.type === "energie" || row.type === "hypoteka" || row.type === "dum" || title.includes("cez") || title.includes("elektr") || title.includes("plyn")) {
    return "domov";
  }
  if (row.type === "telefon" || title.includes("o2")) return "domov";
  if (row.type === "zivot" || title.includes("pojist")) return "rodina";
  return "ostatni";
}

export function yearlyFrequency(frequency: string | null | undefined): boolean {
  const value = foldPayName(frequency ?? "");
  return value.includes("roc") || value.includes("year") || value.includes("annual");
}

export function monthlyFrequency(frequency: string | null | undefined): boolean {
  const value = foldPayName(frequency ?? "");
  return value.includes("mesic") || value.includes("month");
}

export function quarterlyFrequency(frequency: string | null | undefined): boolean {
  const value = foldPayName(frequency ?? "");
  return value.includes("ctvrt") || value.includes("quarter");
}

export function contractPayAmounts(row: Pick<ContractPayRow, "monthly_payment" | "premium_amount" | "premium_frequency">): {
  monthlyCzk: number;
  yearlyCzk: number;
  annual: boolean;
  amountCzk: number;
} | null {
  if (row.monthly_payment != null && Number.isFinite(row.monthly_payment)) {
    const monthly = roundMoney(row.monthly_payment);
    return { monthlyCzk: monthly, yearlyCzk: roundMoney(monthly * 12), annual: false, amountCzk: monthly };
  }
  if (row.premium_amount == null || !Number.isFinite(row.premium_amount)) return null;
  const amount = roundMoney(row.premium_amount);
  if (monthlyFrequency(row.premium_frequency)) {
    return { monthlyCzk: amount, yearlyCzk: roundMoney(amount * 12), annual: false, amountCzk: amount };
  }
  if (quarterlyFrequency(row.premium_frequency)) {
    return { monthlyCzk: roundMoney(amount / 3), yearlyCzk: roundMoney(amount * 4), annual: false, amountCzk: amount };
  }
  if (yearlyFrequency(row.premium_frequency) || !row.premium_frequency) {
    return { monthlyCzk: roundMoney(amount / 12), yearlyCzk: amount, annual: true, amountCzk: amount };
  }
  return { monthlyCzk: roundMoney(amount / 12), yearlyCzk: amount, annual: true, amountCzk: amount };
}

export function samePayment(left: string, right: string): boolean {
  const a = foldPayName(left);
  const b = foldPayName(right);
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.includes(b) || b.includes(a)) return true;
  const tokens = ["hypotek", "o2", "cez", "octavia", "ruceni", "elektr", "plyn", "telly", "youtube", "icloud", "grok"];
  return tokens.some((token) => a.includes(token) && b.includes(token));
}

export function recurringToItem(row: RecurringPayRow): PayItem {
  const monthly = roundMoney(row.amount_czk);
  return {
    id: row.id,
    source: "recurring",
    name: row.name,
    group: inferRecurringGroup(row),
    monthlyCzk: monthly,
    yearlyCzk: roundMoney(monthly * 12),
    annual: false,
    amountCzk: monthly,
    dayOfMonth: row.day_of_month,
    account: row.account,
    note: row.note,
    kind: row.kind,
    editable: true,
  };
}

export function contractToItem(row: ContractPayRow): PayItem | null {
  const amounts = contractPayAmounts(row);
  if (!amounts) return null;
  return {
    id: row.id,
    source: "contract",
    name: row.title,
    group: inferContractGroup(row),
    monthlyCzk: amounts.monthlyCzk,
    yearlyCzk: amounts.yearlyCzk,
    annual: amounts.annual,
    amountCzk: amounts.amountCzk,
    dayOfMonth: null,
    account: null,
    note: row.notes,
    kind: row.type,
    editable: false,
  };
}

/** Standing payments win. A contract that is the same bill is left out of the totals. */
export function buildPayItems(recurring: RecurringPayRow[], contracts: ContractPayRow[]): PayItem[] {
  const items = recurring.filter((row) => row.active !== false).map(recurringToItem);
  for (const contract of contracts) {
    const item = contractToItem(contract);
    if (!item) continue;
    if (items.some((existing) => samePayment(existing.name, item.name))) continue;
    items.push(item);
  }
  return items.sort((a, b) => a.name.localeCompare(b.name, "cs"));
}

export function groupPayItems(items: PayItem[]): Array<{ id: PayGroupId; label: string; items: PayItem[]; monthlyCzk: number; yearlyCzk: number }> {
  return PAY_GROUPS.map((group) => {
    const rows = items.filter((item) => item.group === group.id);
    return {
      id: group.id,
      label: group.label,
      items: rows,
      monthlyCzk: roundMoney(rows.reduce((sum, item) => sum + item.monthlyCzk, 0)),
      yearlyCzk: roundMoney(rows.reduce((sum, item) => sum + item.yearlyCzk, 0)),
    };
  }).filter((group) => group.items.length > 0);
}

export function payTotals(items: PayItem[]): { monthlyCzk: number; yearlyCzk: number } {
  return {
    monthlyCzk: roundMoney(items.reduce((sum, item) => sum + item.monthlyCzk, 0)),
    yearlyCzk: roundMoney(items.reduce((sum, item) => sum + item.yearlyCzk, 0)),
  };
}

export function kindForGroup(group: PayGroupId, name: string): string {
  if (foldPayName(name).includes("hypotek")) return "hypoteka";
  if (group === "predplatne") return "predplatne";
  return "trvala";
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}
