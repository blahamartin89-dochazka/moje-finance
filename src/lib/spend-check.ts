import { monthKeyOf, pragueParts, pragueYmd } from "./format";
import { daysUntil, upcomingItems, upcomingTotal, type DebtInstallment, type RecurringPayment } from "./wealth";

/** Same reserve the Přehled bar uses. The older settings field is a different paycheck split. */
export const SPEND_RESERVE_CZK = 100_000;
export const THIN_CUSHION_CZK = 10_000;
export const FALLBACK_HORIZON_DAYS = 30;

export type SpendTone = "green" | "orange" | "red" | "unknown";

export type SpendVerdict = {
  tone: SpendTone;
  pill: string;
  line: string;
  freeAfterBills: number | null;
  obligations: number;
  payday: string | null;
};

export type AffordVerdict = {
  tone: "yes" | "careful" | "no";
  badge: string;
  line: string;
};

const SALARY_CATEGORY = "prijmy-vyplata";

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function ymd(year: number, month: number, day: number): string {
  const clamped = Math.min(day, daysInMonth(year, month));
  return `${year}-${String(month).padStart(2, "0")}-${String(clamped).padStart(2, "0")}`;
}

/** Latest salary day from real výplata rows. Null when none is recorded. */
export function salaryDayOfMonth(
  transactions: Array<{ booked_at: string; category: string | null; duplicate_of: string | null; direction: string }>,
): number | null {
  let latest: string | null = null;
  for (const row of transactions) {
    if (row.duplicate_of || row.direction !== "in" || row.category !== SALARY_CATEGORY) continue;
    if (!latest || row.booked_at > latest) latest = row.booked_at;
  }
  if (!latest) return null;
  return pragueParts(new Date(latest)).day;
}

/**
 * Next payday from the recorded salary day.
 * If this month's salary is already in, the next one is next month.
 */
export function nextPayday(
  transactions: Array<{ booked_at: string; category: string | null; duplicate_of: string | null; direction: string }>,
  now: Date,
): string | null {
  const day = salaryDayOfMonth(transactions);
  if (day == null) return null;
  const parts = pragueParts(now);
  const monthKey = `${parts.year}-${String(parts.month).padStart(2, "0")}`;
  const paidThisMonth = transactions.some(
    (row) =>
      !row.duplicate_of &&
      row.direction === "in" &&
      row.category === SALARY_CATEGORY &&
      monthKeyOf(row.booked_at) === monthKey,
  );
  const thisMonth = ymd(parts.year, parts.month, day);
  const today = pragueYmd(now);
  if (!paidThisMonth && thisMonth >= today) return thisMonth;
  const year = parts.month === 12 ? parts.year + 1 : parts.year;
  const month = parts.month === 12 ? 1 : parts.month + 1;
  return ymd(year, month, day);
}

export function obligationHorizonDays(payday: string | null, now: Date): number {
  if (!payday) return FALLBACK_HORIZON_DAYS;
  return Math.max(0, daysUntil(payday, now));
}

export function obligationsUntilPayday(
  recurring: RecurringPayment[],
  installments: Array<DebtInstallment & { name: string }>,
  now: Date,
  payday: string | null,
): { total: number; horizonDays: number } {
  const horizonDays = obligationHorizonDays(payday, now);
  const items = upcomingItems(recurring, installments, now, horizonDays);
  return { total: upcomingTotal(items), horizonDays };
}

export function freeAfterBills(totalCash: number | null, obligations: number): number | null {
  if (totalCash == null || !Number.isFinite(totalCash)) return null;
  return Math.round((totalCash - obligations) * 100) / 100;
}

export function spendingVerdict(input: {
  totalCash: number | null;
  obligations: number;
  payday: string | null;
  pending?: boolean;
  reserveTarget?: number;
}): SpendVerdict {
  const reserve = input.reserveTarget ?? SPEND_RESERVE_CZK;
  const free = freeAfterBills(input.totalCash, input.obligations);
  if (input.pending || free == null || input.totalCash == null) {
    return {
      tone: "unknown",
      pill: "Ještě počítám",
      line: input.pending ? "Kurz se načítá, verdikt zatím neukazuju." : "Chybí zůstatek účtu, verdikt zatím nejde spočítat.",
      freeAfterBills: free,
      obligations: input.obligations,
      payday: input.payday,
    };
  }
  if (free <= 0) {
    return {
      tone: "red",
      pill: "Brzdi — neutrácej!",
      line: "Účty a splátky do výplaty převyšují hotovost. Počkej na výplatu.",
      freeAfterBills: free,
      obligations: input.obligations,
      payday: input.payday,
    };
  }
  if (input.totalCash < reserve) {
    return {
      tone: "orange",
      pill: "Opatrně — jen nutné",
      line: `Volně po platbách: ${Math.round(free).toLocaleString("cs-CZ")} Kč. Rezerva ještě není ${reserve.toLocaleString("cs-CZ")} Kč, další útrata spoření zpomalí.`,
      freeAfterBills: free,
      obligations: input.obligations,
      payday: input.payday,
    };
  }
  return {
    tone: "green",
    pill: "Můžeš utrácet",
    line: `Volně po platbách: ${Math.round(free).toLocaleString("cs-CZ")} Kč. Rezerva je splněná.`,
    freeAfterBills: free,
    obligations: input.obligations,
    payday: input.payday,
  };
}

export function parseSpendAmount(raw: string): number | null {
  const text = raw.replace(/kč/gi, "").replace(/[\s\u00a0\u202f]/g, "").replace(",", ".");
  if (!text) return null;
  if (!/^\d+(\.\d{0,2})?$/.test(text)) return null;
  const value = Number(text);
  if (!Number.isFinite(value) || value <= 0) return null;
  return Math.round(value * 100) / 100;
}

export function affordPurchase(input: {
  amount: number;
  totalCash: number | null;
  obligations: number;
  reserveTarget?: number;
}): AffordVerdict | null {
  const free = freeAfterBills(input.totalCash, input.obligations);
  if (free == null || input.totalCash == null || !(input.amount > 0)) return null;
  const reserve = input.reserveTarget ?? SPEND_RESERVE_CZK;
  const left = Math.round((free - input.amount) * 100) / 100;
  if (input.amount > free) {
    const shortfall = Math.round((input.amount - free) * 100) / 100;
    return {
      tone: "no",
      badge: "NE — nekupuj to",
      line: `Po pevných platbách by ti chybělo ${Math.round(shortfall).toLocaleString("cs-CZ")} Kč`,
    };
  }
  const reserveMet = input.totalCash >= reserve;
  if (!reserveMet || left < THIN_CUSHION_CZK) {
    return {
      tone: "careful",
      badge: "OPATRNĚ — sáhneš do rezervy / zpomalíš spoření",
      line: `Zbude ti ${Math.round(left).toLocaleString("cs-CZ")} Kč po platbách do výplaty`,
    };
  }
  return {
    tone: "yes",
    badge: "ANO — můžeš si to dovolit",
    line: `Po nákupu a platbách ti zbude ${Math.round(left).toLocaleString("cs-CZ")} Kč`,
  };
}
