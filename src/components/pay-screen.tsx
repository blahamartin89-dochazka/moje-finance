"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Car, Ellipsis, Heart, House, Repeat } from "lucide-react";
import { Button } from "./ui/button";
import { Sheet, SheetContent } from "./ui/sheet";
import { formatKc } from "@/lib/format";
import {
  PAY_GROUPS,
  buildPayItems,
  groupPayItems,
  kindForGroup,
  payGroupLabel,
  payTotals,
  type PayGroupId,
  type PayItem,
  type RecurringPayRow,
  type ContractPayRow,
} from "@/lib/pay-groups";
import { loadLocalContracts, loadLocalRecurring, saveLocalRecurring } from "@/lib/pay-store";
import { getSupabase } from "@/lib/supabase";

const ICONS = {
  domov: House,
  auto: Car,
  predplatne: Repeat,
  rodina: Heart,
  ostatni: Ellipsis,
} as const;

type Draft = {
  id: string | null;
  name: string;
  amount: string;
  day: string;
  account: string;
  note: string;
  group: PayGroupId;
};

const EMPTY_DRAFT: Draft = { id: null, name: "", amount: "", day: "", account: "", note: "", group: "domov" };

export function PayScreen({
  signedIn,
  active,
  onOpenContracts,
}: {
  signedIn: boolean;
  active: boolean;
  onOpenContracts?: () => void;
}) {
  const [recurring, setRecurring] = useState<RecurringPayRow[]>([]);
  const [contracts, setContracts] = useState<ContractPayRow[]>([]);
  const [message, setMessage] = useState("");
  const [openGroup, setOpenGroup] = useState<PayGroupId | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [confirmReady, setConfirmReady] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!confirmId) {
      setConfirmReady(false);
      return;
    }
    setConfirmReady(false);
    const timer = window.setTimeout(() => setConfirmReady(true), 700);
    return () => window.clearTimeout(timer);
  }, [confirmId]);

  const refresh = useCallback(async () => {
    if (!signedIn) {
      setRecurring(loadLocalRecurring());
      setContracts(loadLocalContracts());
      setMessage("");
      return;
    }
    const supabase = getSupabase();
    if (!supabase) {
      setRecurring(loadLocalRecurring());
      setContracts(loadLocalContracts());
      return;
    }
    const payments = await supabase
      .from("finance_recurring_payments")
      .select("id,name,amount_czk,day_of_month,account,kind,note,active,pay_group");
    const paymentRows = payments.error
      ? await supabase.from("finance_recurring_payments").select("id,name,amount_czk,day_of_month,account,kind,note,active")
      : payments;
    const contractRes = await supabase
      .from("finance_contracts")
      .select("id,type,title,finance_contract_terms(monthly_payment,premium_amount,premium_frequency,notes,extracted_at)");
    if (paymentRows.error) {
      setMessage("Platby se nepodařilo načíst.");
      return;
    }
    setMessage(contractRes.error ? "Smlouvy se nepodařilo načíst." : "");
    setRecurring(
      ((paymentRows.data ?? []) as Array<Record<string, unknown>>).map((row) => ({
        id: String(row.id),
        name: String(row.name),
        amount_czk: Number(row.amount_czk) || 0,
        day_of_month: row.day_of_month == null ? null : Number(row.day_of_month),
        account: row.account == null ? null : String(row.account),
        kind: String(row.kind ?? "trvala"),
        note: row.note == null ? null : String(row.note),
        active: row.active !== false,
        pay_group: row.pay_group == null ? null : String(row.pay_group),
      })),
    );
    setContracts(
      ((contractRes.data ?? []) as Array<{
        id: string;
        type: string;
        title: string;
        finance_contract_terms: Array<{
          monthly_payment: number | string | null;
          premium_amount: number | string | null;
          premium_frequency: string | null;
          notes: string | null;
          extracted_at: string;
        }>;
      }>).map((row) => {
        const terms = [...(row.finance_contract_terms ?? [])].sort((a, b) => b.extracted_at.localeCompare(a.extracted_at))[0];
        return {
          id: row.id,
          type: row.type,
          title: row.title,
          monthly_payment: terms?.monthly_payment == null ? null : Number(terms.monthly_payment),
          premium_amount: terms?.premium_amount == null ? null : Number(terms.premium_amount),
          premium_frequency: terms?.premium_frequency ?? null,
          notes: terms?.notes ?? null,
        };
      }),
    );
  }, [signedIn]);

  useEffect(() => {
    if (active) void refresh();
  }, [active, refresh]);

  const items = useMemo(() => buildPayItems(recurring, contracts), [recurring, contracts]);
  const groups = useMemo(() => groupPayItems(items), [items]);
  const totals = payTotals(items);
  const opened = openGroup
    ? {
        id: openGroup,
        label: payGroupLabel(openGroup),
        items: items.filter((item) => item.group === openGroup),
      }
    : null;

  async function saveDraft() {
    if (!draft) return;
    const name = draft.name.trim();
    const amount = Number(draft.amount.replace(",", "."));
    const day = draft.day.trim() ? Number(draft.day) : null;
    if (!name) {
      setMessage("Zadej název.");
      return;
    }
    if (!Number.isFinite(amount) || amount < 0) {
      setMessage("Zadej částku.");
      return;
    }
    if (day != null && (!Number.isInteger(day) || day < 1 || day > 31)) {
      setMessage("Den platby musí být 1 až 31.");
      return;
    }
    setSaving(true);
    setMessage("");
    const row: RecurringPayRow = {
      id: draft.id ?? crypto.randomUUID(),
      name,
      amount_czk: Math.round(amount * 100) / 100,
      day_of_month: day,
      account: draft.account.trim() || null,
      kind: kindForGroup(draft.group, name),
      note: draft.note.trim() || null,
      active: true,
      pay_group: draft.group,
    };
    try {
      if (!signedIn) {
        const next = draft.id ? recurring.map((item) => (item.id === draft.id ? row : item)) : [...recurring, row];
        saveLocalRecurring(next);
        setRecurring(next);
      } else {
        const supabase = getSupabase();
        if (!supabase) throw new Error("offline");
        if (draft.id) {
          const updated = await supabase
            .from("finance_recurring_payments")
            .update({
              name: row.name,
              amount_czk: row.amount_czk,
              day_of_month: row.day_of_month,
              account: row.account,
              kind: row.kind,
              note: row.note,
              pay_group: row.pay_group,
            })
            .eq("id", draft.id);
          if (updated.error) {
            const fallback = await supabase
              .from("finance_recurring_payments")
              .update({
                name: row.name,
                amount_czk: row.amount_czk,
                day_of_month: row.day_of_month,
                account: row.account,
                kind: row.kind,
                note: row.note,
              })
              .eq("id", draft.id);
            if (fallback.error) throw fallback.error;
          }
        } else {
          const inserted = await supabase.from("finance_recurring_payments").insert({
            name: row.name,
            amount_czk: row.amount_czk,
            day_of_month: row.day_of_month,
            account: row.account,
            kind: row.kind,
            note: row.note,
            pay_group: row.pay_group,
            active: true,
          });
          if (inserted.error) {
            const fallback = await supabase.from("finance_recurring_payments").insert({
              name: row.name,
              amount_czk: row.amount_czk,
              day_of_month: row.day_of_month,
              account: row.account,
              kind: row.kind,
              note: row.note,
              active: true,
            });
            if (fallback.error) throw fallback.error;
          }
        }
        await refresh();
      }
      setDraft(null);
    } catch {
      setMessage("Platbu se nepodařilo uložit.");
    } finally {
      setSaving(false);
    }
  }

  async function removeItem(id: string) {
    setSaving(true);
    setMessage("");
    try {
      if (!signedIn) {
        const next = recurring.filter((item) => item.id !== id);
        saveLocalRecurring(next);
        setRecurring(next);
      } else {
        const supabase = getSupabase();
        if (!supabase) throw new Error("offline");
        const removed = await supabase.from("finance_recurring_payments").delete().eq("id", id);
        if (removed.error) throw removed.error;
        await refresh();
      }
      setConfirmId(null);
    } catch {
      setMessage("Platbu se nepodařilo smazat.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="px-5 pb-8">
      <h1 className="text-[34px] leading-none font-bold tracking-[-0.03em]">Co platím</h1>
      <p className="mt-2 text-[14px] text-[#8e8e93]">Pravidelné platby a roční smlouvy</p>
      <section className="surface mt-4 px-4 py-4">
        <p className="text-[13px] font-semibold text-[#8e8e93]">Celkem</p>
        <p className="mt-1 text-[28px] leading-none font-bold tabular-nums">{formatKc(totals.monthlyCzk)}</p>
        <p className="mt-1 text-[14px] text-[#8e8e93] tabular-nums">{formatKc(totals.yearlyCzk)} za rok</p>
      </section>
      {message && <p className="mt-3 px-1 text-[13px] text-[#ff3b30]">{message}</p>}
      <div className="mt-3 grid grid-cols-2 gap-2">
        {PAY_GROUPS.map((group) => {
          const current = groups.find((item) => item.id === group.id);
          const Icon = ICONS[group.id];
          return (
            <button
              key={group.id}
              type="button"
              data-testid={`pay-tile-${group.id}`}
              onClick={() => setOpenGroup(group.id)}
              className="press surface flex min-h-[132px] flex-col items-start px-3 py-3 text-left"
            >
              <span className="grid h-10 w-10 place-items-center rounded-2xl bg-[#f2f2f7] text-[#1c1c1e]">
                <Icon size={20} />
              </span>
              <span className="mt-3 text-[15px] font-semibold">{group.label}</span>
              <span className="mt-1 text-[16px] font-bold tabular-nums">{formatKc(current?.monthlyCzk ?? 0)}</span>
              <span className="text-[12px] text-[#8e8e93] tabular-nums">{formatKc(current?.yearlyCzk ?? 0)} / rok</span>
            </button>
          );
        })}
      </div>
      <button
        type="button"
        className="press mt-4 flex min-h-11 w-full items-center justify-center rounded-2xl bg-white text-[16px] font-semibold text-[#007AFF]"
        onClick={() => setDraft({ ...EMPTY_DRAFT })}
      >
        + Přidat platbu
      </button>

      <Sheet open={Boolean(opened)} onOpenChange={(open) => { if (!open) { setOpenGroup(null); setConfirmId(null); } }}>
        {opened && (
          <SheetContent
            title={opened.label}
            description="Částka, den platby, účet a poznámka."
            headerAction={
              <button type="button" className="min-h-11 px-1 text-[15px] font-semibold text-[#007AFF]" onClick={() => { setOpenGroup(null); setConfirmId(null); }}>
                Zavřít
              </button>
            }
          >
            {opened.items.length === 0 ? (
              <p className="text-[15px] text-[#8e8e93]">V téhle skupině zatím nic není.</p>
            ) : (
              opened.items.map((item) => (
                <PayItemRow
                  key={`${item.source}-${item.id}`}
                  item={item}
                  confirming={confirmId === item.id}
                  onEdit={() =>
                    setDraft({
                      id: item.id,
                      name: item.name,
                      amount: String(item.amountCzk).replace(".", ","),
                      day: item.dayOfMonth == null ? "" : String(item.dayOfMonth),
                      account: item.account ?? "",
                      note: item.note ?? "",
                      group: item.group,
                    })
                  }
                  confirmReady={confirmReady}
                  onAskDelete={() => setConfirmId(item.id)}
                  onCancelDelete={() => setConfirmId(null)}
                  onDelete={() => {
                    if (!confirmReady) return;
                    void removeItem(item.id);
                  }}
                  onOpenContracts={onOpenContracts}
                />
              ))
            )}
            <button
              type="button"
              className="mt-3 flex min-h-11 items-center text-[15px] font-semibold text-[#007AFF]"
              onClick={() => setDraft({ ...EMPTY_DRAFT, group: opened.id })}
            >
              + Přidat do {opened.label}
            </button>
          </SheetContent>
        )}
      </Sheet>

      <Sheet open={Boolean(draft)} onOpenChange={(open) => { if (!open) setDraft(null); }}>
        {draft && (
          <SheetContent
            title={draft.id ? "Upravit platbu" : "Nová platba"}
            description="Skupina se uloží k položce."
            headerAction={
              <button type="button" className="min-h-11 px-1 text-[15px] font-semibold text-[#007AFF]" onClick={() => setDraft(null)}>
                Zavřít
              </button>
            }
          >
            <label className="block text-[13px] font-semibold text-[#8e8e93]">
              Název
              <input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} className="mt-1 h-11 w-full rounded-xl bg-[#f2f2f7] px-3 text-base font-normal text-[#1c1c1e] outline-none" />
            </label>
            <label className="mt-3 block text-[13px] font-semibold text-[#8e8e93]">
              Částka
              <input value={draft.amount} onChange={(event) => setDraft({ ...draft, amount: event.target.value })} inputMode="decimal" className="mt-1 h-11 w-full rounded-xl bg-[#f2f2f7] px-3 text-base font-normal text-[#1c1c1e] outline-none" />
            </label>
            <label className="mt-3 block text-[13px] font-semibold text-[#8e8e93]">
              Den platby
              <input value={draft.day} onChange={(event) => setDraft({ ...draft, day: event.target.value })} inputMode="numeric" className="mt-1 h-11 w-full rounded-xl bg-[#f2f2f7] px-3 text-base font-normal text-[#1c1c1e] outline-none" />
            </label>
            <label className="mt-3 block text-[13px] font-semibold text-[#8e8e93]">
              Účet
              <input value={draft.account} onChange={(event) => setDraft({ ...draft, account: event.target.value })} className="mt-1 h-11 w-full rounded-xl bg-[#f2f2f7] px-3 text-base font-normal text-[#1c1c1e] outline-none" />
            </label>
            <label className="mt-3 block text-[13px] font-semibold text-[#8e8e93]">
              Poznámka
              <input value={draft.note} onChange={(event) => setDraft({ ...draft, note: event.target.value })} className="mt-1 h-11 w-full rounded-xl bg-[#f2f2f7] px-3 text-base font-normal text-[#1c1c1e] outline-none" />
            </label>
            <p className="mt-3 text-[13px] font-semibold text-[#8e8e93]">Skupina</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {PAY_GROUPS.map((group) => (
                <button
                  key={group.id}
                  type="button"
                  onClick={() => setDraft({ ...draft, group: group.id })}
                  className={`min-h-11 rounded-full px-3 text-[14px] font-semibold ${draft.group === group.id ? "bg-[#007AFF] text-white" : "bg-[#f2f2f7]"}`}
                >
                  {group.label}
                </button>
              ))}
            </div>
            <Button type="button" className="mt-4 w-full" disabled={saving} onClick={() => void saveDraft()}>
              {saving ? "Ukládám…" : "Uložit"}
            </Button>
          </SheetContent>
        )}
      </Sheet>
    </div>
  );
}

function PayItemRow({
  item,
  confirming,
  confirmReady,
  onEdit,
  onAskDelete,
  onCancelDelete,
  onDelete,
  onOpenContracts,
}: {
  item: PayItem;
  confirming: boolean;
  confirmReady: boolean;
  onEdit: () => void;
  onAskDelete: () => void;
  onCancelDelete: () => void;
  onDelete: () => void;
  onOpenContracts?: () => void;
}) {
  return (
    <div className="border-b border-black/[0.04] py-3 last:border-b-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[16px] font-semibold">{item.name}</p>
          <p className="mt-0.5 text-[13px] text-[#8e8e93]">
            {item.annual ? `${formatKc(item.amountCzk)} ročně · ${formatKc(item.monthlyCzk)} měsíčně` : formatKc(item.amountCzk)}
            {item.dayOfMonth ? ` · ${item.dayOfMonth}. v měsíci` : ""}
            {item.account ? ` · ${item.account}` : ""}
          </p>
          {item.note && <p className="mt-0.5 text-[13px] text-[#8e8e93]">{item.note}</p>}
          {item.source === "contract" && (
            <p className="mt-0.5 text-[12px] text-[#8e8e93]">
              {item.annual ? "Roční smlouva" : "Smlouva"} · {payGroupLabel(item.group)}
            </p>
          )}
        </div>
      </div>
      {item.editable ? (
        confirming ? (
          <div className="mt-2 rounded-2xl bg-[#fff1f0] px-3 py-3">
            <p className="text-[14px] font-semibold text-[#1c1c1e]">Opravdu smazat {item.name}?</p>
            <div className="mt-2 flex flex-col gap-2">
              <button type="button" className="min-h-11 rounded-full bg-[#f2f2f7] px-4 text-[15px] font-semibold" onClick={onCancelDelete}>
                Nechat být
              </button>
              <button
                type="button"
                className="min-h-11 rounded-full bg-[#ff3b30] px-4 text-[15px] font-semibold text-white disabled:opacity-40"
                disabled={!confirmReady}
                onClick={onDelete}
              >
                {confirmReady ? "Opravdu smazat" : "Potvrď smazání"}
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-1 flex gap-3">
            <button type="button" className="min-h-11 text-[15px] font-semibold text-[#007AFF]" onClick={onEdit}>
              Upravit
            </button>
            <button type="button" className="min-h-11 text-[15px] font-semibold text-[#ff3b30]" onClick={onAskDelete}>
              Smazat
            </button>
          </div>
        )
      ) : (
        <button type="button" className="mt-1 min-h-11 text-[15px] font-semibold text-[#007AFF]" onClick={onOpenContracts}>
          Otevřít ve Smlouvách
        </button>
      )}
    </div>
  );
}

export function usePayTotals(signedIn: boolean, active: boolean, reloadKey = 0) {
  const [monthly, setMonthly] = useState<number | null>(null);
  const [yearly, setYearly] = useState<number | null>(null);
  const [pending, setPending] = useState(true);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    async function load() {
      setPending(true);
      if (!signedIn) {
        const items = buildPayItems(loadLocalRecurring(), loadLocalContracts());
        const totals = payTotals(items);
        if (!cancelled) {
          setMonthly(totals.monthlyCzk);
          setYearly(totals.yearlyCzk);
          setPending(false);
        }
        return;
      }
      const supabase = getSupabase();
      if (!supabase) {
        if (!cancelled) setPending(false);
        return;
      }
      const payments = await supabase.from("finance_recurring_payments").select("id,name,amount_czk,day_of_month,account,kind,note,active,pay_group");
      const paymentRows = payments.error
        ? await supabase.from("finance_recurring_payments").select("id,name,amount_czk,day_of_month,account,kind,note,active")
        : payments;
      const contractRes = await supabase
        .from("finance_contracts")
        .select("id,type,title,finance_contract_terms(monthly_payment,premium_amount,premium_frequency,notes,extracted_at)");
      if (cancelled) return;
      const recurring = ((paymentRows.data ?? []) as Array<Record<string, unknown>>).map((row) => ({
        id: String(row.id),
        name: String(row.name),
        amount_czk: Number(row.amount_czk) || 0,
        day_of_month: row.day_of_month == null ? null : Number(row.day_of_month),
        account: row.account == null ? null : String(row.account),
        kind: String(row.kind ?? "trvala"),
        note: row.note == null ? null : String(row.note),
        active: row.active !== false,
        pay_group: row.pay_group == null ? null : String(row.pay_group),
      }));
      const contracts = ((contractRes.data ?? []) as Array<{
        id: string;
        type: string;
        title: string;
        finance_contract_terms: Array<{
          monthly_payment: number | string | null;
          premium_amount: number | string | null;
          premium_frequency: string | null;
          notes: string | null;
          extracted_at: string;
        }>;
      }>).map((row) => {
        const terms = [...(row.finance_contract_terms ?? [])].sort((a, b) => b.extracted_at.localeCompare(a.extracted_at))[0];
        return {
          id: row.id,
          type: row.type,
          title: row.title,
          monthly_payment: terms?.monthly_payment == null ? null : Number(terms.monthly_payment),
          premium_amount: terms?.premium_amount == null ? null : Number(terms.premium_amount),
          premium_frequency: terms?.premium_frequency ?? null,
          notes: terms?.notes ?? null,
        };
      });
      const totals = payTotals(buildPayItems(recurring, contracts));
      setMonthly(totals.monthlyCzk);
      setYearly(totals.yearlyCzk);
      setPending(false);
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [signedIn, active, reloadKey]);

  return { monthly, yearly, pending };
}
