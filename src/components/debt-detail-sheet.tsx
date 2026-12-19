"use client";

import { useState } from "react";
import { Sheet, SheetClose, SheetContent } from "./ui/sheet";
import { formatKc, pragueYmd } from "@/lib/format";
import { debtOverview, debtScoreExplanation, type DebtRecord } from "@/lib/debt-detail";
import { compactInstallments, planRepayment } from "@/lib/debt-repay";
import { defaultFirstDue, installmentPlan } from "@/lib/debt-schedule";
import { parseSpendAmount } from "@/lib/spend-check";
import { getSupabase } from "@/lib/supabase";
import { parseSignedCrowns, type DebtInstallment } from "@/lib/wealth";

export function DebtDetailSheet({
  open,
  onOpenChange,
  debts,
  installments,
  score,
  owed,
  signedIn,
  onChanged,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  debts: DebtRecord[];
  installments: DebtInstallment[];
  score: number | null;
  owed: number | null;
  signedIn: boolean;
  onChanged: () => void;
}) {
  const overview = debtOverview(debts, installments);
  const [adding, setAdding] = useState(false);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent title="Detail dluhů" description="Splátky, zbývající částka a datum doplacení.">
        <button type="button" onClick={() => setAdding((openForm) => !openForm)} className="mb-3 flex min-h-11 items-center text-[15px] font-semibold text-[#007AFF]">
          + Přidat dluh
        </button>
        {adding && <DebtForm signedIn={signedIn} onDone={() => { setAdding(false); onChanged(); }} />}
        {overview.cards.length === 0 ? (
          <p className="py-4 text-[16px] font-semibold">Žádné aktivní dluhy — čistý stůl.</p>
        ) : (
          <>
            <p className="text-[22px] font-bold tabular-nums">Zbývá celkem: {formatKc(overview.remainingCzk)}</p>
            <p className="mt-1 text-[15px]">Zbývá {overview.remainingCount} {overview.remainingCount === 1 ? "splátka" : overview.remainingCount < 5 ? "splátky" : "splátek"}</p>
            <p className="mt-1 text-[15px]">Doplaceno: {overview.payoffDate ? formatLong(overview.payoffDate) : "—"}</p>
            <p className="mt-3 text-[13px] leading-snug text-[#8e8e93]">
              {debtScoreExplanation({ score, owed, payoffDate: overview.payoffDate })}
            </p>
            <div className="mt-4 flex flex-col gap-3">
              {overview.cards.map((card) => (
                <DebtCardView
                  key={card.id}
                  card={card}
                  debt={debts.find((debt) => debt.id === card.id) ?? { id: card.id, creditor: card.title, label: "", note: null }}
                  signedIn={signedIn}
                  onChanged={onChanged}
                />
              ))}
            </div>
          </>
        )}
        {debts.filter((debt) => !overview.cards.some((card) => card.id === debt.id)).map((debt) => (
          <div key={debt.id} className="mt-3 flex items-center justify-between gap-3 rounded-2xl bg-[#f6f6f8] px-3 py-2">
            <span className="text-[15px] font-semibold">{debt.creditor} · {debt.label}</span>
            <button
              type="button"
              className="min-h-11 text-[15px] font-semibold text-[#ff3b30]"
              onClick={() => void deleteDebt(debt, signedIn, onChanged)}
            >
              Smazat
            </button>
          </div>
        ))}
        <SheetClose className="mt-4 flex min-h-11 w-full items-center justify-center rounded-2xl bg-[#f2f2f7] text-[16px] font-semibold text-[#007AFF]">
          Zavřít
        </SheetClose>
      </SheetContent>
    </Sheet>
  );
}

function DebtCardView({
  card,
  debt,
  signedIn,
  onChanged,
}: {
  card: ReturnType<typeof debtOverview>["cards"][number];
  debt: DebtRecord;
  signedIn: boolean;
  onChanged: () => void;
}) {
  const note = debt.note ?? "";
  const [text, setText] = useState(note);
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  const [noteMessage, setNoteMessage] = useState("");
  const [paying, setPaying] = useState(false);
  const [amount, setAmount] = useState(card.installments.find((row) => !row.paid_at)?.amount_czk?.toString() ?? "");
  const [payMessage, setPayMessage] = useState("");
  const [expanded, setExpanded] = useState(false);
  const visible = compactInstallments(card.installments, expanded);
  const hidden = card.installments.length - visible.length;

  async function saveNote() {
    if (!signedIn) {
      setNoteMessage("Nejdřív se přihlas.");
      return;
    }
    const supabase = getSupabase();
    if (!supabase) return;
    const next = text.trim();
    const updated = await supabase.from("finance_debts").update({ note: next || null }).eq("id", card.id);
    if (updated.error) {
      setNoteMessage("Poznámku se nepodařilo uložit.");
      return;
    }
    setSaved(true);
    setNoteMessage("");
    onChanged();
  }

  async function recordPayment() {
    if (!signedIn) {
      setPayMessage("Nejdřív se přihlas.");
      return;
    }
    const paid = parseSpendAmount(amount);
    if (paid == null) {
      setPayMessage("Napiš částku.");
      return;
    }
    const plan = planRepayment(card.installments, card.id, paid, new Date().toISOString(), pragueYmd(new Date()));
    if (!plan.ok) {
      setPayMessage(plan.message);
      return;
    }
    const supabase = getSupabase();
    if (!supabase) return;
    for (const update of plan.updates) {
      const result = await supabase
        .from("finance_debt_installments")
        .update({ amount_czk: update.amount_czk, paid_at: update.paid_at })
        .eq("id", update.id);
      if (result.error) {
        setPayMessage("Splátku se nepodařilo zapsat.");
        return;
      }
    }
    if (plan.insert) {
      const inserted = await supabase.from("finance_debt_installments").insert(plan.insert);
      if (inserted.error) {
        setPayMessage("Splátku se nepodařilo zapsat.");
        return;
      }
    }
    setPaying(false);
    setPayMessage("");
    onChanged();
  }

  return (
    <section className="rounded-2xl bg-[#f6f6f8] px-3 py-3">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[16px] font-semibold">{card.title}</p>
        <span className="flex shrink-0 gap-2">
          <button type="button" onClick={() => setEditing((open) => !open)} className="min-h-11 text-[14px] font-semibold text-[#007AFF]">Upravit</button>
          <button type="button" onClick={() => void deleteDebt(debt, signedIn, onChanged)} className="min-h-11 text-[14px] font-semibold text-[#ff3b30]">Smazat</button>
        </span>
      </div>
      {editing && (
        <DebtForm
          signedIn={signedIn}
          debt={debt}
          remaining={card.remainingCzk}
          monthly={card.installmentCzk ?? card.installments.find((row) => !row.paid_at)?.amount_czk ?? 0}
          firstDue={card.nextDue}
          installments={card.installments}
          onDone={() => { setEditing(false); onChanged(); }}
        />
      )}
      <p className="mt-1 text-[15px] font-bold tabular-nums">Zbývá {formatKc(card.remainingCzk)}</p>
      <p className="mt-1 text-[13px] text-[#8e8e93]">
        {card.paidCount} z {card.totalCount} zaplaceno
        {card.installmentCzk != null ? ` · splátka ${formatKc(card.installmentCzk)}` : ""}
      </p>
      <p className="text-[13px] text-[#8e8e93]">
        Další {card.nextDue ? formatShort(card.nextDue) : "—"} · doplaceno {card.payoffDate ? formatLong(card.payoffDate) : "—"}
      </p>

      <label className="mt-3 block text-[13px] font-semibold text-[#8e8e93]" htmlFor={`debt-note-${card.id}`}>
        Za co to je
      </label>
      <input
        id={`debt-note-${card.id}`}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setSaved(false);
        }}
        placeholder="Např. co jsem koupil nebo na co půjčka byla…"
        className="mt-1 h-11 w-full rounded-2xl bg-white px-3 text-[15px] outline-none"
      />
      <button type="button" onClick={() => void saveNote()} className="mt-2 flex min-h-11 items-center text-[15px] font-semibold text-[#007AFF]">
        Uložit
      </button>
      {saved && <p className="text-[13px] text-[#1f7a3a]">Uloženo</p>}
      {noteMessage && <p className="text-[13px] text-[#ff9f0a]">{noteMessage}</p>}

      <button type="button" onClick={() => setPaying((open) => !open)} className="mt-1 flex min-h-11 items-center text-[15px] font-semibold text-[#007AFF]">
        + Zapsat splátku
      </button>
      {paying && (
        <div className="mt-1">
          <label className="block text-[13px] font-semibold text-[#8e8e93]" htmlFor={`debt-pay-${card.id}`}>
            Částka v Kč
          </label>
          <input
            id={`debt-pay-${card.id}`}
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            inputMode="numeric"
            className="mt-1 h-11 w-full rounded-2xl bg-white px-3 text-[17px] font-semibold outline-none"
          />
          <button type="button" onClick={() => void recordPayment()} className="mt-2 flex min-h-11 w-full items-center justify-center rounded-2xl bg-[#007AFF] text-[15px] font-semibold text-white">
            Zapsat splátku
          </button>
          {payMessage && <p className="mt-1 text-[13px] text-[#ff9f0a]">{payMessage}</p>}
        </div>
      )}

      <ul className="mt-2">
        {visible.map((row) => (
          <li key={row.id} className="flex min-h-11 items-center justify-between gap-3 text-[15px]">
            <span>{formatShort(row.due_date)}</span>
            <span className="font-semibold tabular-nums">{formatKc(row.amount_czk)}</span>
            <span className={`rounded-full px-2 py-1 text-[12px] font-semibold ${row.paid_at ? "bg-[#e5f8ee] text-[#1f7a3a]" : "bg-white text-[#8e8e93]"}`}>
              {row.paid_at ? "Zaplaceno" : "Čeká"}
            </span>
          </li>
        ))}
      </ul>
      {hidden > 0 && (
        <button type="button" onClick={() => setExpanded(true)} className="mt-1 flex min-h-11 items-center text-[14px] font-semibold text-[#007AFF]">
          Zobrazit všech {card.installments.length} splátek
        </button>
      )}
      {expanded && card.installments.length > 6 && (
        <button type="button" onClick={() => setExpanded(false)} className="flex min-h-11 items-center text-[14px] font-semibold text-[#007AFF]">
          Ukázat jen nejbližší
        </button>
      )}
    </section>
  );
}

async function deleteDebt(debt: DebtRecord, signedIn: boolean, onChanged: () => void) {
  if (!signedIn) return;
  if (!window.confirm(`Opravdu smazat dluh „${debt.creditor} · ${debt.label}“?`)) return;
  const supabase = getSupabase();
  if (!supabase) return;
  const installments = await supabase.from("finance_debt_installments").delete().eq("debt_id", debt.id);
  if (installments.error) return;
  const removed = await supabase.from("finance_debts").delete().eq("id", debt.id);
  if (!removed.error) onChanged();
}

function DebtForm({
  signedIn,
  debt,
  remaining,
  monthly,
  firstDue,
  installments,
  onDone,
}: {
  signedIn: boolean;
  debt?: DebtRecord;
  remaining?: number;
  monthly?: number;
  firstDue?: string | null;
  installments?: DebtInstallment[];
  onDone: () => void;
}) {
  const [creditor, setCreditor] = useState(debt?.creditor ?? "");
  const [about, setAbout] = useState(debt?.note || debt?.label || "");
  const [left, setLeft] = useState(remaining != null ? String(remaining) : "");
  const [each, setEach] = useState(monthly ? String(monthly) : "");
  const [first, setFirst] = useState(firstDue || defaultFirstDue(new Date()));
  const [message, setMessage] = useState("");

  async function save() {
    if (!signedIn) {
      setMessage("Nejdřív se přihlas.");
      return;
    }
    const remainingCzk = parseSignedCrowns(left);
    const monthlyCzk = parseSignedCrowns(each);
    if (!creditor.trim() || !about.trim() || remainingCzk == null || remainingCzk <= 0 || monthlyCzk == null || monthlyCzk <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(first)) {
      setMessage("Vyplň věřitele, za co to je, částky a datum.");
      return;
    }
    const plan = installmentPlan(remainingCzk, monthlyCzk, first);
    if (plan.length === 0) {
      setMessage("Splátky se nepodařilo spočítat.");
      return;
    }
    const supabase = getSupabase();
    if (!supabase) return;
    if (!debt) {
      const created = await supabase.from("finance_debts").insert({
        creditor: creditor.trim(),
        label: about.trim(),
        note: about.trim(),
        principal_czk: remainingCzk,
      }).select("id").single();
      if (created.error || !created.data) {
        setMessage("Dluh se nepodařilo zapsat.");
        return;
      }
      const inserted = await supabase.from("finance_debt_installments").insert(plan.map((row) => ({ ...row, debt_id: created.data.id })));
      if (inserted.error) {
        setMessage("Splátky se nepodařilo zapsat.");
        return;
      }
      onDone();
      return;
    }
    const updated = await supabase.from("finance_debts").update({
      creditor: creditor.trim(),
      label: about.trim(),
      note: about.trim(),
    }).eq("id", debt.id);
    if (updated.error) {
      setMessage("Dluh se nepodařilo uložit.");
      return;
    }
    const unpaid = (installments ?? []).filter((row) => !row.paid_at && row.amount_czk > 0);
    const same = unpaid.length === plan.length && unpaid.every((row, index) => row.amount_czk === plan[index].amount_czk && row.due_date === plan[index].due_date);
    if (!same) {
      const cleared = await supabase.from("finance_debt_installments").delete().eq("debt_id", debt.id).is("paid_at", null);
      if (cleared.error) {
        setMessage("Starý plán splátek se nepodařilo nahradit.");
        return;
      }
      const inserted = await supabase.from("finance_debt_installments").insert(plan.map((row) => ({ ...row, debt_id: debt.id })));
      if (inserted.error) {
        setMessage("Nové splátky se nepodařilo zapsat.");
        return;
      }
    }
    onDone();
  }

  return (
    <div className="mb-3 space-y-2 rounded-2xl bg-[#f6f6f8] px-3 py-3">
      <input value={creditor} onChange={(event) => setCreditor(event.target.value)} aria-label="Komu dlužím" placeholder="Komu dlužím" className="h-11 w-full rounded-xl bg-white px-3 text-base" />
      <input value={about} onChange={(event) => setAbout(event.target.value)} aria-label="Za co to je" placeholder="Za co to je" className="h-11 w-full rounded-xl bg-white px-3 text-base" />
      <input value={left} onChange={(event) => setLeft(event.target.value)} inputMode="decimal" aria-label="Zbývající částka (Kč)" placeholder="Zbývající částka (Kč)" className="h-11 w-full rounded-xl bg-white px-3 text-base" />
      <input value={each} onChange={(event) => setEach(event.target.value)} inputMode="decimal" aria-label="Měsíční splátka (Kč)" placeholder="Měsíční splátka (Kč)" className="h-11 w-full rounded-xl bg-white px-3 text-base" />
      <label className="block text-[13px] font-semibold text-[#8e8e93]">
        Datum první splátky
        <input value={first} onChange={(event) => setFirst(event.target.value)} type="date" className="mt-1 h-11 w-full rounded-xl bg-white px-3 text-base font-normal text-[#1c1c1e]" />
      </label>
      <button type="button" onClick={() => void save()} className="flex min-h-11 w-full items-center justify-center rounded-2xl bg-[#007AFF] text-[15px] font-semibold text-white">
        Uložit
      </button>
      {message && <p className="text-[13px] text-[#ff9f0a]">{message}</p>}
    </div>
  );
}

function formatShort(ymd: string): string {
  const [, month, day] = ymd.split("-");
  return `${Number(day)}. ${Number(month)}.`;
}

function formatLong(ymd: string): string {
  const [year, month, day] = ymd.split("-");
  return `${Number(day)}. ${Number(month)}. ${year}`;
}
