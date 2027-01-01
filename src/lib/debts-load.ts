import { DEMO_DEBTS, activeDebtItems, type SharedDebtItem } from "./shared-split";
import { getSupabase } from "./supabase";

/** Active monthly debt installments for the calculator. Sample list when signed out. */
export async function loadSharedDebts(signedIn: boolean): Promise<SharedDebtItem[]> {
  if (!signedIn) return DEMO_DEBTS.map((row) => ({ ...row }));
  const supabase = getSupabase();
  if (!supabase) return DEMO_DEBTS.map((row) => ({ ...row }));
  const [debtRes, installmentRes] = await Promise.all([
    supabase.from("finance_debts").select("id,creditor,label"),
    supabase.from("finance_debt_installments").select("debt_id,due_date,amount_czk,paid_at"),
  ]);
  if (debtRes.error || installmentRes.error) return [];
  return activeDebtItems(
    ((debtRes.data ?? []) as Array<{ id: string; creditor: string; label: string }>).map((row) => ({
      id: String(row.id),
      creditor: String(row.creditor ?? ""),
      label: String(row.label ?? ""),
    })),
    ((installmentRes.data ?? []) as Array<{ debt_id: string; due_date: string; amount_czk: number | string; paid_at: string | null }>).map((row) => ({
      debt_id: String(row.debt_id),
      due_date: String(row.due_date).slice(0, 10),
      amount_czk: Number(row.amount_czk) || 0,
      paid_at: row.paid_at == null ? null : String(row.paid_at),
    })),
  );
}
