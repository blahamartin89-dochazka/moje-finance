import { loadLocalRecurring } from "./pay-store";
import type { RecurringPayRow } from "./pay-groups";
import { getSupabase } from "./supabase";

function mapRecurring(row: Record<string, unknown>): RecurringPayRow {
  return {
    id: String(row.id),
    name: String(row.name),
    amount_czk: Number(row.amount_czk) || 0,
    day_of_month: row.day_of_month == null ? null : Number(row.day_of_month),
    account: row.account == null ? null : String(row.account),
    kind: String(row.kind ?? "trvala"),
    note: row.note == null ? null : String(row.note),
    active: row.active !== false,
    pay_group: row.pay_group == null ? null : String(row.pay_group),
  };
}

/** Recurring payments for the signed-in account, or the phone sample list. */
export async function loadRecurringPayments(signedIn: boolean): Promise<RecurringPayRow[]> {
  if (!signedIn) return loadLocalRecurring();
  const supabase = getSupabase();
  if (!supabase) return loadLocalRecurring();
  const payments = await supabase
    .from("finance_recurring_payments")
    .select("id,name,amount_czk,day_of_month,account,kind,note,active,pay_group");
  const paymentRows = payments.error
    ? await supabase.from("finance_recurring_payments").select("id,name,amount_czk,day_of_month,account,kind,note,active")
    : payments;
  if (paymentRows.error) return [];
  return ((paymentRows.data ?? []) as Array<Record<string, unknown>>).map(mapRecurring);
}
