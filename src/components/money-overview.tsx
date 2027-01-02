"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Button } from "./ui/button";
import { Sheet, SheetContent } from "./ui/sheet";
import { useBtcPrice } from "./use-btc-price";
import { formatCzechDate } from "@/lib/cz-money";
import { formatKc } from "@/lib/format";
import { crownQuote } from "@/lib/fx";
import { useFx } from "./fx-provider";
import type { Transaction } from "@/lib/types";
import { bitcoinReport, type CryptoHolding, type CryptoTrade } from "@/lib/crypto-trades";
import { newestSnapshot, type SnapshotStamp } from "@/lib/t212-tax";
import { getSupabase } from "@/lib/supabase";
import {
  ACCOUNT_IDS,
  ACCOUNT_LABELS,
  JOINT_REVOLUT_ID,
  FREE_RESERVE_CZK,
  balanceIsStale,
  bitcoinValueCzk,
  fixationDate,
  leftAfterUpcoming,
  adjustedRevolutBalance,
  type RevolutMove,
  latestBalance,
  netWealth,
  parseSignedCrowns,
  remainingDebt,
  reserveProgress,
  showFixationReminder,
  sumKnown,
  installmentDates,
  upcomingItems,
  upcomingTotal,
  type AccountBalance,
  type AccountId,
  type DebtInstallment,
  type RecurringPayment,
  type UpcomingItem,
} from "@/lib/wealth";

const BALANCE_COLUMNS = "account,balance_czk,taken_at,created_at,source";

export type MoneyPicture = {
  bankCash: number | null;
  freeCash: number | null;
  invested: number | null;
  bitcoinCzk: number | null;
  owed: number | null;
  debtsKnown: boolean;
  pending: boolean;
  balances: AccountBalance[];
  recurring: RecurringPayment[];
  debts: Array<{ id: string; creditor: string; label: string; note: string | null }>;
  installments: Array<DebtInstallment & { name: string }>;
};

export function MoneyOverview({
  now,
  signedIn,
  active,
  snapshots,
  transactions,
  trades,
  cryptoHoldings,
  month,
  reloadKey = 0,
  onPicture,
  chart,
  onOpenDebts,
  onOpenInvestice,
}: {
  now: Date;
  signedIn: boolean;
  active: boolean;
  snapshots: SnapshotStamp[];
  transactions: Transaction[];
  trades: CryptoTrade[];
  cryptoHoldings: CryptoHolding[];
  month: string;
  reloadKey?: number;
  onPicture?: (picture: MoneyPicture) => void;
  chart?: ReactNode;
  onOpenDebts?: () => void;
  onOpenInvestice: () => void;
}) {
  const balances = useAccountBalances(active && signedIn, reloadKey);
  const fx = useFx();
  const plan = useUpcoming(active && signedIn, reloadKey);
  const price = useBtcPrice(reloadKey);
  const report = bitcoinReport(trades, cryptoHoldings, month);
  const bitcoinCzk = bitcoinValueCzk(report.holdingBtc, price?.czk ?? null);
  const [editing, setEditing] = useState<AccountId | null>(null);

  const lines = ACCOUNT_IDS.map((account) => {
    const row = latestBalance(balances.rows, account);
    return { account, row };
  });
  const revolutRow = lines.find((line) => line.account === "revolut")?.row ?? null;
  const quoteTx = (tx: RevolutMove) => {
    const quote = crownQuote(tx.amount, tx.currency, tx.booked_at, fx);
    if (quote.status === "loading") return { status: "pending" as const };
    if (quote.status === "unknown") return { status: "skip" as const };
    return { status: "ok" as const, czk: quote.czk };
  };
  const revolut = adjustedRevolutBalance(revolutRow, transactions, quoteTx);
  const jointRow = latestBalance(balances.rows, JOINT_REVOLUT_ID);
  const joint = adjustedRevolutBalance(jointRow, transactions, quoteTx, true);
  const cash = newestSnapshot(snapshots, "hotovost_t212");
  const shares = newestSnapshot(snapshots, "akcie");
  const free = sumKnown([
    ...lines.map((line) => (line.account === "revolut" ? revolut.balance : line.row?.balance_czk ?? null)),
    joint.balance,
    cash?.value_czk ?? null,
  ]);
  const invested = sumKnown([shares?.value_czk ?? null, bitcoinCzk]);
  const gross = sumKnown([free, invested]);
  const owed = remainingDebt(plan.installments);
  const wealth = netWealth(gross, owed, !plan.error);
  const progress = reserveProgress(free);
  const namedInstallments = useMemo(
    () =>
      plan.installments.map((row) => ({
        ...row,
        name: plan.debts.find((debt) => debt.id === row.debt_id)?.label ?? "Splátka",
      })),
    [plan.installments, plan.debts],
  );
  const soon = upcomingItems(plan.recurring, namedInstallments, now);
  const soonTotal = upcomingTotal(soon);
  const stays = leftAfterUpcoming(free, soonTotal);
  const bankCash = sumKnown([
    ...lines.map((line) => (line.account === "revolut" ? revolut.balance : line.row?.balance_czk ?? null)),
    joint.balance,
  ]);

  useEffect(() => {
    onPicture?.({
      bankCash,
      freeCash: free,
      invested,
      bitcoinCzk,
      owed: plan.error ? null : owed,
      debtsKnown: !plan.error,
      pending: revolut.pending || joint.pending,
      balances: balances.rows,
      recurring: plan.recurring,
      debts: plan.debts,
      installments: namedInstallments,
    });
  }, [bankCash, free, invested, bitcoinCzk, owed, plan.error, plan.recurring, plan.debts, namedInstallments, revolut.pending, joint.pending, balances.rows, onPicture]);

  return (
    <>
    <section className="surface px-4 py-4">
      <h2 className="text-[15px] font-semibold text-[#8e8e93]">Kolik mám</h2>
      {balances.error && <p className="mt-1 text-[12px] text-[#ff9f0a]">{balances.error}</p>}
      <div className="mt-2">
        {lines.map((line) => (
          <AccountLine
            key={line.account}
            account={line.account}
            amount={line.account === "revolut" ? revolut.balance : line.row?.balance_czk ?? null}
            updatedAt={line.row?.taken_at ?? null}
            now={now}
            detail={line.account === "revolut" && revolut.pending ? "kurz se načítá" : undefined}
            onEdit={() => setEditing(line.account)}
          />
        ))}
        <AccountLine
          account={JOINT_REVOLUT_ID}
          amount={joint.balance}
          updatedAt={jointRow?.taken_at ?? null}
          now={now}
          detail={joint.pending ? "kurz se načítá" : undefined}
          emptyLabel="Zadat"
          onEdit={() => setEditing(JOINT_REVOLUT_ID)}
        />
        <AmountLine label="Trading 212 hotovost" amount={cash?.value_czk ?? null} updatedAt={cash?.taken_at ?? cash?.created_at ?? null} now={now} />
      </div>
      <p className="mt-3 flex min-h-11 items-center justify-between gap-3 text-[16px] font-bold">
        <span>Volné peníze celkem</span>
        <span className="tabular-nums">{money(free)}</span>
      </p>
      <div className="mt-3 rounded-2xl bg-[#f6f6f8] px-3 py-3">
        <p className="text-[13px] font-semibold text-[#8e8e93]">Rezerva do 100 000 Kč</p>
        <p className="mt-1 text-[22px] leading-none font-bold tabular-nums">
          {free == null ? "—" : formatKc(free, false)} z {formatKc(FREE_RESERVE_CZK)}
        </p>
        <div
          className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#e5e5ea]"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={FREE_RESERVE_CZK}
          aria-valuenow={free == null ? 0 : Math.round(free)}
          aria-label="Rezerva"
        >
          <div className="h-full rounded-full bg-[#34C759]" style={{ width: `${progress * 100}%` }} />
        </div>
      </div>

      <button type="button" onClick={onOpenInvestice} className="mt-4 flex min-h-11 w-full items-center justify-between gap-3 text-left">
        <span>
          <span className="block text-[15px] font-semibold text-[#007AFF]">Investice</span>
          <span className="block text-[12px] text-[#8e8e93]">Akcie, ETF a Bitcoin jsou na záložce Investice</span>
        </span>
        <span className="text-[17px] font-semibold tabular-nums">{money(invested)}</span>
      </button>
      <p className="mt-3 flex min-h-11 items-center justify-between gap-3 border-t border-black/[0.06] text-[17px] font-bold">
        <span>Čistý majetek</span>
        <span className="tabular-nums">{money(wealth)}</span>
      </p>
      {plan.error && <p className="mt-2 text-[12px] text-[#ff9f0a]">{plan.error}</p>}
      <button type="button" onClick={onOpenDebts} className="mt-1 flex min-h-11 w-full items-center text-left text-[13px] text-[#8e8e93]">
        Dluhy zbývá {formatKc(owed)}. Kreditka se do hotovosti nepočítá.
      </button>

      <Sheet open={editing != null} onOpenChange={(open) => !open && setEditing(null)}>
        <SheetContent title={editing ? ACCOUNT_LABELS[editing] : "Účet"} description="Nový zůstatek. Starší řádek zůstane.">
          {editing && (
            <BalanceForm
              signedIn={signedIn}
              onSaved={() => {
                setEditing(null);
                void balances.refresh();
              }}
              account={editing}
            />
          )}
        </SheetContent>
      </Sheet>
    </section>
    {chart}
    <ComingUp
      items={soon}
      total={soonTotal}
      stays={stays}
      recurring={plan.recurring}
      installments={namedInstallments}
      debts={plan.debts}
      owed={owed}
      now={now}
      signedIn={signedIn}
      onOpenDebts={onOpenDebts}
      onChanged={() => void plan.refresh()}
    />
    </>
  );
}

function AccountLine({
  account,
  amount,
  updatedAt,
  now,
  onEdit,
  detail,
  emptyLabel = "—",
}: {
  account: AccountId;
  amount: number | null;
  updatedAt: string | null;
  now: Date;
  onEdit: () => void;
  detail?: string;
  emptyLabel?: string;
}) {
  if (account === "revolut" || account === JOINT_REVOLUT_ID) {
    return (
      <button type="button" onClick={onEdit} className="flex min-h-11 w-full items-center justify-between gap-3 py-1 text-left">
        <LineText label={ACCOUNT_LABELS[account]} updatedAt={updatedAt} now={now} detail={detail} />
        <span className="flex items-center gap-2">
          <span className="text-[17px] font-semibold tabular-nums">{amount == null ? emptyLabel : money(amount)}</span>
          <span className="text-[14px] font-semibold text-[#007AFF]">{account === JOINT_REVOLUT_ID && amount == null ? "Zadat" : "Upravit"}</span>
        </span>
      </button>
    );
  }
  return (
    <div className="flex min-h-11 items-center justify-between gap-3 py-1">
      <LineText label={ACCOUNT_LABELS[account]} updatedAt={updatedAt} now={now} detail={detail} />
      <span className="flex items-center gap-2">
        <span className="text-[17px] font-semibold tabular-nums">{money(amount)}</span>
        <button type="button" onClick={onEdit} className="min-h-11 px-1 text-[14px] font-semibold text-[#007AFF]">
          Upravit
        </button>
      </span>
    </div>
  );
}

function AmountLine({
  label,
  amount,
  updatedAt,
  now,
  detail,
}: {
  label: string;
  amount: number | null;
  updatedAt: string | null;
  now: Date;
  detail?: string;
}) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3 py-1">
      <LineText label={label} updatedAt={updatedAt} now={now} detail={detail} />
      <span className="text-[17px] font-semibold tabular-nums">{money(amount)}</span>
    </div>
  );
}

function LineText({ label, updatedAt, now, detail }: { label: string; updatedAt: string | null; now: Date; detail?: string }) {
  const stale = balanceIsStale(updatedAt, now);
  return (
    <span className="min-w-0">
      <span className="block text-[16px] font-semibold">{label}</span>
      <span className={`block text-[12px] ${stale ? "text-[#ff9f0a]" : "text-[#8e8e93]"}`}>
        {updatedAt ? `aktualizováno ${formatCzechDate(updatedAt)}` : "aktualizováno —"}
        {detail ? ` · ${detail}` : ""}
      </span>
    </span>
  );
}

function BalanceForm({ account, signedIn, onSaved }: { account: AccountId; signedIn: boolean; onSaved: () => void }) {
  const [text, setText] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  async function save() {
    if (!signedIn) {
      setMessage("Nejdřív se přihlas.");
      return;
    }
    const balance = parseSignedCrowns(text);
    if (balance == null) {
      setMessage("Napiš částku.");
      return;
    }
    const supabase = getSupabase();
    if (!supabase) return;
    setSaving(true);
    const inserted = await supabase.from("finance_account_balances").insert({
      account,
      balance_czk: balance,
      taken_at: new Date().toISOString(),
      source: "manual",
    });
    setSaving(false);
    if (inserted.error) {
      setMessage("Zůstatek se nepodařilo zapsat.");
      return;
    }
    onSaved();
  }

  return (
    <div>
      <input
        value={text}
        onChange={(event) => setText(event.target.value)}
        inputMode="decimal"
        aria-label="Zůstatek v Kč"
        placeholder="0"
        className="h-16 w-full bg-transparent text-center text-[40px] leading-none font-bold tracking-[-0.03em] outline-none"
      />
      <Button type="button" className="mt-3 w-full" disabled={saving} onClick={() => void save()}>
        {saving ? "Zapisuji…" : "Uložit"}
      </Button>
      {message && <p className="mt-2 text-[13px] text-[#8e8e93]">{message}</p>}
    </div>
  );
}

function ComingUp({
  items,
  total,
  stays,
  recurring,
  installments,
  owed,
  now,
  signedIn,
  onOpenDebts,
  onChanged,
}: {
  items: UpcomingItem[];
  total: number;
  stays: number | null;
  recurring: RecurringPayment[];
  installments: Array<DebtInstallment & { name: string }>;
  debts: { id: string; creditor: string; label: string }[];
  owed: number;
  now: Date;
  signedIn: boolean;
  onOpenDebts?: () => void;
  onChanged: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const preview = items.slice(0, 3);
  const mortgage = recurring.find((row) => row.kind === "hypoteka");
  const fixOn = fixationDate(mortgage?.note ?? null);
  return (
    <>
      <div className="surface mt-3 w-full px-4 py-3">
        <button type="button" onClick={() => setOpen(true)} className="w-full text-left">
          <span className="flex items-baseline justify-between gap-3">
            <span className="text-[15px] font-semibold">Co mě čeká</span>
            <span className="text-[12px] text-[#8e8e93]">30 dní</span>
          </span>
          {preview.length === 0 && <span className="mt-2 block text-[14px] text-[#8e8e93]">Nejbližších 30 dní nic.</span>}
          {preview.map((item) => (
            <span key={item.id} className="mt-2 flex items-baseline justify-between gap-3 text-[15px]">
              <span className="min-w-0 truncate">{shortDate(item.date)} {item.name}</span>
              <span className="shrink-0 font-semibold tabular-nums">{formatKc(item.amount_czk)}</span>
            </span>
          ))}
          {items.length > preview.length && <span className="mt-1 block text-[12px] text-[#8e8e93]">a další {items.length - preview.length}</span>}
          <span className="mt-2 block text-[14px] font-semibold tabular-nums">Celkem {formatKc(total)} · zůstane {money(stays)}</span>
        </button>
        <button type="button" onClick={onOpenDebts} className="mt-1 flex min-h-11 w-full items-center justify-between text-left text-[13px] font-semibold text-[#007AFF]">
          <span>Dluhy zbývá {formatKc(owed)}</span>
          <span aria-hidden="true">›</span>
        </button>
      </div>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent title="Co mě čeká" description="Trvalé příkazy, hypotéka a splátky.">
          <p className="text-[14px] font-semibold">Nejbližších 30 dní · {formatKc(total)}</p>
          <ul className="mt-2">
            {items.map((item) => (
              <li key={item.id} className="flex min-h-11 items-center justify-between gap-3 text-[15px]">
                <span>{shortDate(item.date)} {item.name}</span>
                <span className="font-semibold tabular-nums">{formatKc(item.amount_czk)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[14px] font-semibold">Všechny platby</p>
          <ul className="mt-1">
            {recurring.map((row) => (
              <li key={row.id} className="flex min-h-11 items-center justify-between gap-3 text-[15px]">
                <span className="min-w-0">
                  <span className="block truncate">{row.name}</span>
                  <span className="block text-[12px] text-[#8e8e93]">
                    {row.day_of_month ? `${row.day_of_month}. v měsíci` : "bez dne"}
                    {row.note ? ` · ${row.note}` : ""}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <span className="font-semibold tabular-nums">{formatKc(row.amount_czk)}</span>
                  <DayButton id={row.id} signedIn={signedIn} onChanged={onChanged} />
                </span>
              </li>
            ))}
          </ul>
          {fixOn && showFixationReminder(fixOn, now) && (
            <p className="mt-2 text-[13px] text-[#ff9f0a]">Fixace hypotéky končí {shortDate(fixOn)}</p>
          )}
          <button type="button" onClick={onOpenDebts} className="mt-3 flex min-h-11 w-full items-center justify-between text-left text-[14px] font-semibold text-[#007AFF]">
            <span>Dluhy · zbývá {formatKc(owed)}</span>
            <span aria-hidden="true">›</span>
          </button>
          <ul className="mt-1">
            {installments.filter((row) => row.amount_czk > 0).map((row) => (
              <li key={row.id} className="flex min-h-11 items-center justify-between gap-3 text-[15px]">
                <span>{shortDate(row.due_date)} {row.name}</span>
                <button
                  type="button"
                  className="min-h-11 px-2 text-[14px] font-semibold text-[#007AFF]"
                  onClick={() => void markPaid(row.id, !row.paid_at, signedIn, onChanged)}
                >
                  {row.paid_at ? "Zaplaceno" : formatKc(row.amount_czk)}
                </button>
              </li>
            ))}
          </ul>
          {adding ? (
            <NewDebt signedIn={signedIn} onDone={() => { setAdding(false); onChanged(); }} />
          ) : (
            <button type="button" className="mt-2 flex min-h-11 items-center text-[15px] font-semibold text-[#007AFF]" onClick={() => setAdding(true)}>
              + Dluh
            </button>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}

function DayButton({ id, signedIn, onChanged }: { id: string; signedIn: boolean; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const [day, setDay] = useState("");
  async function save() {
    if (!signedIn) return;
    const value = Number(day);
    if (!Number.isInteger(value) || value < 1 || value > 31) return;
    const supabase = getSupabase();
    if (!supabase) return;
    const updated = await supabase.from("finance_recurring_payments").update({ day_of_month: value }).eq("id", id);
    if (!updated.error) {
      setOpen(false);
      onChanged();
    }
  }
  if (!open) {
    return (
      <button type="button" className="min-h-11 px-2 text-[14px] font-semibold text-[#007AFF]" onClick={() => setOpen(true)}>
        Upravit
      </button>
    );
  }
  return (
    <span className="flex items-center gap-1">
      <input value={day} onChange={(event) => setDay(event.target.value)} inputMode="numeric" aria-label="Den v měsíci" placeholder="20" className="h-11 w-14 rounded-xl bg-[#f2f2f7] text-center text-base" />
      <button type="button" className="min-h-11 px-2 text-[14px] font-semibold text-[#007AFF]" onClick={() => void save()}>Uložit</button>
    </span>
  );
}

function NewDebt({ signedIn, onDone }: { signedIn: boolean; onDone: () => void }) {
  const [creditor, setCreditor] = useState("");
  const [label, setLabel] = useState("");
  const [count, setCount] = useState("4");
  const [each, setEach] = useState("");
  const [first, setFirst] = useState("");
  const [message, setMessage] = useState("");
  async function save() {
    if (!signedIn) {
      setMessage("Nejdřív se přihlas.");
      return;
    }
    const installments = Number(count);
    const amount = parseSignedCrowns(each);
    if (!creditor.trim() || !label.trim() || !Number.isInteger(installments) || installments < 1 || amount == null || amount <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(first)) {
      setMessage("Vyplň věřitele, název, počet, částku a první den.");
      return;
    }
    const supabase = getSupabase();
    if (!supabase) return;
    const created = await supabase.from("finance_debts").insert({
      creditor: creditor.trim(),
      label: label.trim(),
      principal_czk: Math.round(amount * installments * 100) / 100,
    }).select("id").single();
    if (created.error || !created.data) {
      setMessage("Dluh se nepodařilo zapsat.");
      return;
    }
    const rows = installmentDates(first, installments).map((due_date) => ({
      debt_id: created.data.id,
      due_date,
      amount_czk: amount,
    }));
    const inserted = await supabase.from("finance_debt_installments").insert(rows);
    if (inserted.error) {
      setMessage("Splátky se nepodařilo zapsat.");
      return;
    }
    onDone();
  }
  return (
    <div className="mt-3 space-y-2">
      <input value={creditor} onChange={(event) => setCreditor(event.target.value)} aria-label="Věřitel" placeholder="Věřitel" className="h-11 w-full rounded-xl bg-[#f2f2f7] px-3 text-base" />
      <input value={label} onChange={(event) => setLabel(event.target.value)} aria-label="Název" placeholder="Název" className="h-11 w-full rounded-xl bg-[#f2f2f7] px-3 text-base" />
      <input value={count} onChange={(event) => setCount(event.target.value)} inputMode="numeric" aria-label="Počet splátek" placeholder="Počet splátek" className="h-11 w-full rounded-xl bg-[#f2f2f7] px-3 text-base" />
      <input value={each} onChange={(event) => setEach(event.target.value)} inputMode="decimal" aria-label="Částka splátky" placeholder="Částka splátky" className="h-11 w-full rounded-xl bg-[#f2f2f7] px-3 text-base" />
      <input value={first} onChange={(event) => setFirst(event.target.value)} type="date" aria-label="První den" className="h-11 w-full rounded-xl bg-[#f2f2f7] px-3 text-base" />
      <Button type="button" className="w-full" onClick={() => void save()}>Uložit dluh</Button>
      {message && <p className="text-[13px] text-[#8e8e93]">{message}</p>}
    </div>
  );
}

async function markPaid(id: string, paid: boolean, signedIn: boolean, onChanged: () => void) {
  if (!signedIn) return;
  const supabase = getSupabase();
  if (!supabase) return;
  const updated = await supabase.from("finance_debt_installments").update({ paid_at: paid ? new Date().toISOString() : null }).eq("id", id);
  if (!updated.error) onChanged();
}

function useUpcoming(enabled: boolean, reloadKey = 0) {
  const [recurring, setRecurring] = useState<RecurringPayment[]>([]);
  const [debts, setDebts] = useState<{ id: string; creditor: string; label: string; note: string | null }[]>([]);
  const [installments, setInstallments] = useState<DebtInstallment[]>([]);
  const [error, setError] = useState("");
  const refresh = useCallback(async () => {
    const supabase = getSupabase();
    if (!supabase) {
      setRecurring([]);
      setDebts([]);
      setInstallments([]);
      setError("");
      return;
    }
    const [payments, debtRows, installmentRows] = await Promise.all([
      supabase.from("finance_recurring_payments").select("id,name,amount_czk,day_of_month,kind,note,active"),
      supabase.from("finance_debts").select("id,creditor,label,note"),
      supabase.from("finance_debt_installments").select("id,debt_id,due_date,amount_czk,paid_at"),
    ]);
    if (payments.error || debtRows.error || installmentRows.error) {
      setError("Platby a dluhy se nepodařilo načíst.");
      return;
    }
    setError("");
    setRecurring((payments.data ?? []).map((row) => ({
      id: String(row.id),
      name: String(row.name),
      amount_czk: Number(row.amount_czk),
      day_of_month: row.day_of_month == null ? null : Number(row.day_of_month),
      kind: String(row.kind),
      note: row.note == null ? null : String(row.note),
      active: row.active !== false,
    })));
    setDebts((debtRows.data ?? []).map((row) => ({ id: String(row.id), creditor: String(row.creditor), label: String(row.label), note: row.note == null ? null : String(row.note) })));
    setInstallments((installmentRows.data ?? []).map((row) => ({
      id: String(row.id),
      debt_id: String(row.debt_id),
      due_date: String(row.due_date).slice(0, 10),
      amount_czk: Number(row.amount_czk),
      paid_at: row.paid_at == null ? null : String(row.paid_at),
    })));
  }, []);
  useEffect(() => {
    if (!enabled) return;
    void refresh();
  }, [enabled, refresh, reloadKey]);
  return { recurring, debts, installments, error, refresh };
}

function shortDate(ymd: string): string {
  const [year, month, day] = ymd.split("-");
  return `${Number(day)}. ${Number(month)}.${year ? ` ${year}` : ""}`;
}

function useAccountBalances(enabled: boolean, reloadKey = 0) {
  const [rows, setRows] = useState<AccountBalance[]>([]);
  const [error, setError] = useState("");
  const refresh = useCallback(async () => {
    const supabase = getSupabase();
    if (!supabase) {
      setRows([]);
      setError("");
      return;
    }
    const result = await supabase.from("finance_account_balances").select(BALANCE_COLUMNS);
    if (result.error || !result.data) {
      setRows([]);
      setError("Zůstatky se nepodařilo načíst.");
      return;
    }
    setError("");
    setRows(
      result.data.map((row) => ({
        account: String(row.account),
        balance_czk: Number(row.balance_czk),
        taken_at: String(row.taken_at),
        created_at: String(row.created_at),
        source: row.source ? String(row.source) : null,
      })),
    );
  }, []);

  useEffect(() => {
    if (!enabled) {
      setRows([]);
      return;
    }
    void refresh();
  }, [enabled, refresh, reloadKey]);

  return { rows, refresh, error };
}

function money(value: number | null): string {
  return value == null || Number.isNaN(value) ? "—" : formatKc(value);
}
