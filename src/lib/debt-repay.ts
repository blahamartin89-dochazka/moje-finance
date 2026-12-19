import type { DebtInstallment } from "./wealth";

export type InstallmentUpdate = {
  id: string;
  amount_czk: number;
  paid_at: string | null;
};

export type InstallmentInsert = {
  debt_id: string;
  due_date: string;
  amount_czk: number;
  paid_at: string;
};

export type RepaymentPlan =
  | { ok: true; updates: InstallmentUpdate[]; insert: InstallmentInsert | null; paidCzk: number }
  | { ok: false; message: string };

function cents(value: number): number {
  return Math.round(value * 100);
}

function crowns(value: number): number {
  return Math.round(value) / 100;
}

/** Unpaid rows that still carry an amount. Retired zero rows stay out. */
export function openInstallments(rows: DebtInstallment[], debtId: string): DebtInstallment[] {
  return rows
    .filter((row) => row.debt_id === debtId && !row.paid_at && row.amount_czk > 0)
    .sort((a, b) => a.due_date.localeCompare(b.due_date) || a.id.localeCompare(b.id));
}

/**
 * Plan one repayment without deleting rows.
 * Equal payment marks the next installment paid.
 * A larger payment marks the next installment paid at the paid amount and trims the tail.
 * A smaller payment shrinks the next installment and records the paid slice as a new paid row.
 */
export function planRepayment(
  rows: DebtInstallment[],
  debtId: string,
  paidAmount: number,
  nowIso: string,
  today: string,
): RepaymentPlan {
  const unpaid = openInstallments(rows, debtId);
  if (unpaid.length === 0) return { ok: false, message: "U tohoto dluhu už nic nezbývá." };
  const remaining = unpaid.reduce((sum, row) => sum + cents(row.amount_czk), 0);
  const paid = Math.min(cents(paidAmount), remaining);
  if (!(paid > 0)) return { ok: false, message: "Napiš částku." };

  const next = unpaid[0];
  const nextAmount = cents(next.amount_czk);
  if (paid === nextAmount) {
    return {
      ok: true,
      paidCzk: crowns(paid),
      insert: null,
      updates: [{ id: next.id, amount_czk: next.amount_czk, paid_at: nowIso }],
    };
  }

  if (paid < nextAmount) {
    return {
      ok: true,
      paidCzk: crowns(paid),
      updates: [{ id: next.id, amount_czk: crowns(nextAmount - paid), paid_at: null }],
      insert: { debt_id: debtId, due_date: today, amount_czk: crowns(paid), paid_at: nowIso },
    };
  }

  const updates: InstallmentUpdate[] = [{ id: next.id, amount_czk: crowns(paid), paid_at: nowIso }];
  let extra = paid - nextAmount;
  for (let index = unpaid.length - 1; index >= 1 && extra > 0; index -= 1) {
    const tail = unpaid[index];
    const amount = cents(tail.amount_czk);
    if (extra >= amount) {
      updates.push({ id: tail.id, amount_czk: 0, paid_at: nowIso });
      extra -= amount;
    } else {
      updates.push({ id: tail.id, amount_czk: crowns(amount - extra), paid_at: null });
      extra = 0;
    }
  }
  return { ok: true, paidCzk: crowns(paid), insert: null, updates };
}

/** Next unpaid rows plus the latest paid rows, unless the full list is requested. */
export function compactInstallments<T extends DebtInstallment>(rows: T[], expanded: boolean, upcoming = 4): T[] {
  const live = rows.filter((row) => row.amount_czk > 0);
  if (expanded || live.length <= upcoming + 2) return live;
  const unpaid = live.filter((row) => !row.paid_at).slice(0, upcoming);
  const paid = live
    .filter((row) => row.paid_at)
    .sort((a, b) => (b.paid_at ?? "").localeCompare(a.paid_at ?? "") || b.due_date.localeCompare(a.due_date))
    .slice(0, 2);
  const keep = new Set([...unpaid, ...paid].map((row) => row.id));
  return live.filter((row) => keep.has(row.id));
}
