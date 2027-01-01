"use client";

import { useEffect, useMemo, useState } from "react";
import { formatKc, parseMoney } from "@/lib/format";
import { loadSharedDebts } from "@/lib/debts-load";
import { loadRecurringPayments } from "@/lib/recurring-load";
import {
  normalizeSharedSplit,
  paidByLabel,
  settleShared,
  settlementSentence,
  sharedCheckedRows,
  sharedExpenseRows,
  sharedPaidTotals,
  sharedSplitOf,
  suggestedMyIncome,
  type PaidBy,
  type SharedCustomItem,
  type SharedDebtItem,
  type SharedSplitSettings,
} from "@/lib/shared-split";
import type { RecurringPayRow } from "@/lib/pay-groups";
import type { AppState } from "@/lib/types";
import { SampleBadge } from "./overview-screen";
import { useHoldUpdate } from "./update-busy";
import { useFx } from "./fx-provider";

const PAYERS: PaidBy[] = ["me", "partner", "joint"];

export function SharedSplitScreen({
  state,
  signedIn,
  onSave,
}: {
  state: AppState;
  signedIn: boolean;
  onSave: (next: SharedSplitSettings) => void;
}) {
  useHoldUpdate("shared-split");
  const fx = useFx();
  const saved = sharedSplitOf(state);
  const [settings, setSettings] = useState<SharedSplitSettings>(saved);
  const [recurring, setRecurring] = useState<RecurringPayRow[]>([]);
  const [debts, setDebts] = useState<SharedDebtItem[]>([]);
  const [myText, setMyText] = useState<string | null>(null);
  const [partnerText, setPartnerText] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [draftAmount, setDraftAmount] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [amountDraft, setAmountDraft] = useState("");
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [namesOpen, setNamesOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [draftPaidBy, setDraftPaidBy] = useState<PaidBy>("me");

  useEffect(() => {
    setSettings(sharedSplitOf(state));
  }, [state]);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([loadRecurringPayments(signedIn), loadSharedDebts(signedIn)]).then(([payRows, debtRows]) => {
      if (cancelled) return;
      setRecurring(payRows);
      setDebts(debtRows);
    });
    return () => {
      cancelled = true;
    };
  }, [signedIn]);

  const hint = suggestedMyIncome(state, state.month, settings.incomeMode, fx);
  const myIncome = settings.myIncomeOverride ?? hint.amount;
  const partnerIncome = settings.partnerIncome;
  const rows = useMemo(() => sharedExpenseRows(recurring, debts, settings), [recurring, debts, settings]);
  const checked = sharedCheckedRows(rows);
  const paid = sharedPaidTotals(rows);
  const result = myIncome != null && partnerIncome != null ? settleShared(myIncome, partnerIncome, rows) : null;

  function persist(next: SharedSplitSettings) {
    const clean = normalizeSharedSplit(next);
    setSettings(clean);
    onSave(clean);
  }

  function commitMyIncome(raw: string) {
    const parsed = parseMoney(raw);
    if (raw.trim() === "") {
      persist({ ...settings, myIncomeOverride: null });
      return;
    }
    if (parsed == null) return;
    persist({ ...settings, myIncomeOverride: parsed });
  }

  function commitPartnerIncome(raw: string) {
    if (raw.trim() === "") {
      persist({ ...settings, partnerIncome: null });
      return;
    }
    const parsed = parseMoney(raw);
    if (parsed == null) return;
    persist({ ...settings, partnerIncome: parsed });
  }

  function toggleShared(kind: "recurring" | "custom" | "debt", id: string, shared: boolean) {
    if (kind === "recurring") persist({ ...settings, sharedRecurring: { ...settings.sharedRecurring, [id]: shared } });
    else if (kind === "debt") persist({ ...settings, sharedDebts: { ...settings.sharedDebts, [id]: shared } });
    else {
      persist({
        ...settings,
        customItems: settings.customItems.map((item) => (item.id === id ? { ...item, shared } : item)),
      });
    }
  }

  function setPaidBy(kind: "recurring" | "custom" | "debt", id: string, paidBy: PaidBy) {
    if (kind === "recurring") persist({ ...settings, paidByRecurring: { ...settings.paidByRecurring, [id]: paidBy } });
    else if (kind === "debt") persist({ ...settings, paidByDebts: { ...settings.paidByDebts, [id]: paidBy } });
    else {
      persist({
        ...settings,
        customItems: settings.customItems.map((item) => (item.id === id ? { ...item, paidBy } : item)),
      });
    }
  }

  function addCustom(name = draftName, amountRaw = draftAmount) {
    const trimmed = name.trim();
    const amount = parseMoney(amountRaw);
    if (!trimmed || amount == null) return;
    const item: SharedCustomItem = { id: crypto.randomUUID(), name: trimmed, amount, shared: true, paidBy: draftPaidBy };
    persist({ ...settings, customItems: [...settings.customItems, item] });
    setDraftName("");
    setDraftAmount("");
    setDraftPaidBy("me");
    setAdding(false);
  }

  function saveAmount(row: { id: string; kind: "recurring" | "custom" | "debt" }) {
    const amount = parseMoney(amountDraft);
    if (amount == null) return;
    if (row.kind === "custom") {
      persist({
        ...settings,
        customItems: settings.customItems.map((item) => (item.id === row.id ? { ...item, amount } : item)),
      });
    } else {
      persist({ ...settings, amountOverrides: { ...settings.amountOverrides, [row.id]: amount } });
    }
    setEditingId(null);
    setAmountDraft("");
  }

  function saveCustom(id: string, name: string, amountRaw: string) {
    const trimmed = name.trim();
    const amount = parseMoney(amountRaw);
    if (!trimmed || amount == null) return;
    persist({
      ...settings,
      customItems: settings.customItems.map((item) => (item.id === id ? { ...item, name: trimmed, amount } : item)),
    });
    setEditingId(null);
  }

  function removeCustom(id: string) {
    persist({ ...settings, customItems: settings.customItems.filter((item) => item.id !== id) });
    setConfirmId(null);
    setEditingId(null);
  }

  const myShown = myText ?? (myIncome == null ? "" : formatKc(myIncome, false));
  const partnerShown = partnerText ?? (partnerIncome == null ? "" : formatKc(partnerIncome, false));

  return (
    <div className="px-5 pb-10">
      <header className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h1 className="text-[34px] leading-none font-bold tracking-[-0.03em]">Společné výdaje</h1>
          <p className="mt-2 text-[14px] leading-5 text-[#8e8e93]">
            Každý platí něco ze svého. Společný účet doplníte podle příjmů a rozdíl si vyrovnáte.
          </p>
        </div>
        {state.demo && <SampleBadge />}
      </header>

      <section className="surface px-4 py-4" data-testid="shared-split-result">
        {result ? (
          <>
            <p className="text-[13px] font-semibold text-[#8e8e93]">Vyrovnání</p>
            <p className="mt-1 text-[22px] leading-7 font-bold" data-testid="settlement-sentence">
              {settlementSentence(settings.myName, settings.partnerName, result)}
            </p>
            <p className="mt-3 text-[13px] text-[#8e8e93]">Poměr příjmů {result.myPercent} % · {result.partnerPercent} %</p>
            <p className="mt-3 text-[15px] text-[#8e8e93]">Společné výdaje za měsíc</p>
            <p className="text-[22px] font-bold tabular-nums">{formatKc(result.total)}</p>
            <div className="mt-3 space-y-2">
              <PayLine name={`Spravedlivý díl · ${settings.myName}`} amount={result.myPay} />
              <PayLine name={`Spravedlivý díl · ${settings.partnerName}`} amount={result.partnerPay} />
              <PayLine name={`${settings.myName} platí přímo`} amount={result.myDirect} />
              <PayLine name={`${settings.partnerName} platí přímo`} amount={result.partnerDirect} />
            </div>
            {result.jointTotal > 0 && (
              <div className="mt-3 space-y-2">
                <p className="text-[13px] text-[#8e8e93]">Na společný účet pošle</p>
                <PayLine name={settings.myName} amount={result.myJointSend} />
                <PayLine name={settings.partnerName} amount={result.partnerJointSend} />
              </div>
            )}
          </>
        ) : (
          <p className="text-[15px] leading-5 text-[#8e8e93]">Doplň oba čisté příjmy a vyrovnání se spočítá samo.</p>
        )}
      </section>

      <section className="mt-4" data-testid="shared-overview">
        <h2 className="mb-1.5 px-1 text-[15px] text-[#8e8e93]">Co spolu platíte</h2>
        <div className="surface overflow-hidden">
          {checked.length === 0 ? (
            <p className="px-4 py-5 text-[15px] text-[#8e8e93]">Zatím nic společného. Přidej platbu níže.</p>
          ) : (
            checked.map((row) => (
              <div key={`${row.kind}-${row.id}`} className="border-b border-black/[0.04] px-4 py-3 last:border-b-0">
                <div className="flex min-h-11 items-center gap-3">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[16px] font-semibold">{row.name}</span>
                    <span className="block text-[13px] text-[#8e8e93]">{paidByLabel(row.paidBy, settings.myName, settings.partnerName)}</span>
                  </span>
                  {editingId === row.id ? null : (
                    <button
                      type="button"
                      className="min-h-11 shrink-0 text-[16px] font-semibold tabular-nums text-[#007AFF]"
                      onClick={() => {
                        setEditingId(row.id);
                        setAmountDraft(String(row.amount));
                        setConfirmId(null);
                      }}
                    >
                      {formatKc(row.amount)}
                    </button>
                  )}
                </div>
                {editingId === row.id && (
                  <div className="mt-2 flex items-center gap-2">
                    <input
                      value={amountDraft}
                      onChange={(event) => setAmountDraft(event.target.value)}
                      inputMode="decimal"
                      aria-label={`Částka ${row.name}`}
                      className="min-h-12 min-w-0 flex-1 rounded-xl bg-[#f2f2f7] px-3 text-base outline-none"
                    />
                    <button type="button" className="min-h-12 rounded-full bg-[#007AFF] px-4 text-[15px] font-semibold text-white" onClick={() => saveAmount(row)}>
                      Uložit
                    </button>
                  </div>
                )}
                {row.kind === "custom" && confirmId !== row.id && editingId !== row.id && (
                  <button type="button" className="mt-1 min-h-11 text-[15px] font-semibold text-[#ff3b30]" onClick={() => setConfirmId(row.id)}>
                    Odebrat
                  </button>
                )}
                {row.kind === "custom" && confirmId === row.id && (
                  <div className="mt-2 flex gap-2">
                    <button type="button" className="min-h-11 rounded-full bg-[#ff3b30] px-4 text-[15px] font-semibold text-white" onClick={() => removeCustom(row.id)}>
                      Opravdu odebrat
                    </button>
                    <button type="button" className="min-h-11 rounded-full bg-[#f2f2f7] px-4 text-[15px] font-semibold" onClick={() => setConfirmId(null)}>
                      Nechat být
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
        <div className="surface mt-2 space-y-1 px-4 py-3">
          <PayLine name="Celkem" amount={paid.total} />
          <PayLine name={settings.myName} amount={paid.me} />
          <PayLine name={settings.partnerName} amount={paid.partner} />
          <PayLine name="Společný účet" amount={paid.joint} />
        </div>
        <button
          type="button"
          className="mt-3 flex min-h-12 w-full items-center justify-center rounded-2xl bg-[#007AFF] text-[16px] font-semibold text-white"
          onClick={() => setAdding((open) => !open)}
        >
          + Přidat společnou platbu
        </button>
        {adding && (
          <div className="surface mt-2 px-4 py-4">
            <input value={draftName} onChange={(event) => setDraftName(event.target.value)} placeholder="Název" className="min-h-12 w-full rounded-xl bg-[#f2f2f7] px-3 text-base outline-none" />
            <input value={draftAmount} onChange={(event) => setDraftAmount(event.target.value)} placeholder="Měsíční částka" inputMode="decimal" className="mt-2 min-h-12 w-full rounded-xl bg-[#f2f2f7] px-3 text-base outline-none" />
            <p className="mt-3 text-[12px] font-semibold text-[#8e8e93]">Kdo platí</p>
            <div className="mt-1 flex rounded-xl bg-[#f2f2f7] p-1">
              {PAYERS.map((payer) => (
                <button
                  key={payer}
                  type="button"
                  onClick={() => setDraftPaidBy(payer)}
                  className={`min-h-11 flex-1 rounded-lg px-1 text-[12px] font-semibold ${draftPaidBy === payer ? "bg-white text-[#1c1c1e] shadow-sm" : "text-[#8e8e93]"}`}
                >
                  {paidByLabel(payer, settings.myName, settings.partnerName)}
                </button>
              ))}
            </div>
            <button type="button" className="mt-3 min-h-12 w-full rounded-2xl bg-[#007AFF] text-[16px] font-semibold text-white" onClick={() => addCustom()}>
              Přidat
            </button>
          </div>
        )}
      </section>

      <section className="surface mt-3 px-4 py-4">
        <div className="mb-3 flex rounded-xl bg-[#f2f2f7] p-1">
          <ModeButton
            active={settings.incomeMode === "month"}
            label="Měsíc"
            onClick={() => persist({ ...settings, incomeMode: "month", myIncomeOverride: null })}
          />
          <ModeButton
            active={settings.incomeMode === "average3"}
            label="Průměr 3 měsíců"
            onClick={() => persist({ ...settings, incomeMode: "average3", myIncomeOverride: null })}
          />
        </div>
        <label className="block text-[14px] text-[#8e8e93]" htmlFor="my-income">
          {settings.incomeMode === "average3" ? "Můj čistý příjem, průměr 3 měsíců" : "Můj čistý příjem tento měsíc"}
        </label>
        <div className="mt-1 flex items-center gap-3">
          <input
            id="my-income"
            data-testid="my-income"
            inputMode="decimal"
            value={myShown}
            placeholder="0"
            onFocus={() => setMyText(myIncome == null ? "" : String(myIncome))}
            onChange={(event) => setMyText(event.target.value)}
            onBlur={() => {
              if (myText != null) commitMyIncome(myText);
              setMyText(null);
            }}
            className="min-h-14 w-full bg-transparent text-[32px] leading-none font-bold tracking-[-0.03em] outline-none tabular-nums"
          />
          <span className="text-[20px] font-medium text-[#8e8e93]">Kč</span>
        </div>
        <p className="mt-2 text-[13px] leading-4 text-[#8e8e93]">
          {settings.myIncomeOverride != null ? "Přepsáno ručně." : hint.source}
        </p>
        {settings.myIncomeOverride != null && (
          <button
            type="button"
            className="mt-1 min-h-11 text-[15px] font-semibold text-[#007AFF]"
            onClick={() => persist({ ...settings, myIncomeOverride: null })}
          >
            Použít částku z plateb
          </button>
        )}
      </section>

      <section className="surface mt-3 px-4 py-4">
        <label className="block text-[14px] text-[#8e8e93]" htmlFor="partner-income">
          Čistý příjem: {settings.partnerName}
        </label>
        <div className="mt-1 flex items-center gap-3">
          <input
            id="partner-income"
            data-testid="partner-income"
            inputMode="decimal"
            value={partnerShown}
            placeholder="0"
            onFocus={() => setPartnerText(partnerIncome == null ? "" : String(partnerIncome))}
            onChange={(event) => setPartnerText(event.target.value)}
            onBlur={() => {
              if (partnerText != null) commitPartnerIncome(partnerText);
              setPartnerText(null);
            }}
            className="min-h-14 w-full bg-transparent text-[32px] leading-none font-bold tracking-[-0.03em] outline-none tabular-nums"
          />
          <span className="text-[20px] font-medium text-[#8e8e93]">Kč</span>
        </div>
        <p className="mt-2 text-[13px] text-[#8e8e93]">Uloží se a příště se předvyplní.</p>
      </section>

      <section className="mt-4">
        <button
          type="button"
          className="flex min-h-12 w-full items-center justify-between rounded-2xl bg-white px-4 text-left text-[16px] font-semibold text-[#007AFF]"
          onClick={() => setPickerOpen((open) => !open)}
        >
          {pickerOpen ? "Skrýt výběr z Co platím" : "Vybrat další ze Co platím"}
          <span aria-hidden>{pickerOpen ? "˄" : "˅"}</span>
        </button>
        {pickerOpen && (
        <div className="surface mt-2 overflow-hidden">
          {rows.length === 0 ? (
            <p className="px-4 py-5 text-[15px] text-[#8e8e93]">Zatím tu nic není. Přidej položku níže.</p>
          ) : (
            rows.map((row) => (
              <div key={`${row.kind}-${row.id}`} className="border-b border-black/[0.04] px-4 py-3 last:border-b-0">
                <label className="flex min-h-11 items-center gap-3">
                  <input
                    type="checkbox"
                    checked={row.shared}
                    onChange={(event) => toggleShared(row.kind, row.id, event.target.checked)}
                    className="h-6 w-6 shrink-0 accent-[#007AFF]"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[16px] font-semibold">{row.name}</span>
                    <span className="block text-[13px] text-[#8e8e93]">
                      {row.kind === "custom" ? "Jen v kalkulačce" : row.kind === "debt" ? "Splátka dluhu" : "Z Co platím"}
                    </span>
                  </span>
                  <span className="shrink-0 text-[16px] font-semibold tabular-nums">{formatKc(row.amount)}</span>
                </label>
                {row.shared && (
                  <div className="mt-2 pl-9">
                    <p className="text-[12px] font-semibold text-[#8e8e93]">Kdo platí</p>
                    <div className="mt-1 flex rounded-xl bg-[#f2f2f7] p-1">
                      {PAYERS.map((payer) => (
                        <button
                          key={payer}
                          type="button"
                          onClick={() => setPaidBy(row.kind, row.id, payer)}
                          className={`min-h-11 flex-1 rounded-lg px-1 text-[12px] font-semibold ${
                            row.paidBy === payer ? "bg-white text-[#1c1c1e] shadow-sm" : "text-[#8e8e93]"
                          }`}
                        >
                          {paidByLabel(payer, settings.myName, settings.partnerName)}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {row.kind === "custom" && editingId !== row.id && confirmId !== row.id && (
                  <div className="mt-1 flex gap-3 pl-9">
                    <button type="button" className="min-h-11 text-[15px] font-semibold text-[#007AFF]" onClick={() => setEditingId(row.id)}>
                      Upravit
                    </button>
                    <button type="button" className="min-h-11 text-[15px] font-semibold text-[#ff3b30]" onClick={() => setConfirmId(row.id)}>
                      Smazat
                    </button>
                  </div>
                )}
                {row.kind === "custom" && editingId === row.id && (
                  <CustomEditor
                    item={settings.customItems.find((item) => item.id === row.id)!}
                    onCancel={() => setEditingId(null)}
                    onSave={(name, amount) => saveCustom(row.id, name, amount)}
                  />
                )}
                {row.kind === "custom" && confirmId === row.id && (
                  <div className="mt-2 flex gap-2 pl-9">
                    <button
                      type="button"
                      className="min-h-11 rounded-full bg-[#ff3b30] px-4 text-[15px] font-semibold text-white"
                      onClick={() => removeCustom(row.id)}
                    >
                      Opravdu smazat
                    </button>
                    <button type="button" className="min-h-11 rounded-full bg-[#f2f2f7] px-4 text-[15px] font-semibold" onClick={() => setConfirmId(null)}>
                      Nechat být
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
        )}
      </section>

      <section className="mt-3">
        <button type="button" className="min-h-11 px-1 text-[15px] font-semibold text-[#007AFF]" onClick={() => setNamesOpen((open) => !open)}>
          {namesOpen ? "Skrýt jména" : "Přejmenovat Já a Partnerka"}
        </button>
        {namesOpen && (
          <div className="surface mt-2 space-y-3 px-4 py-4">
            <label className="block text-[13px] font-semibold text-[#8e8e93]">
              Já
              <input
                defaultValue={settings.myName}
                onBlur={(event) => persist({ ...settings, myName: event.target.value })}
                className="mt-1 min-h-12 w-full rounded-xl bg-[#f2f2f7] px-3 text-base font-normal text-[#1c1c1e] outline-none"
              />
            </label>
            <label className="block text-[13px] font-semibold text-[#8e8e93]">
              Partnerka
              <input
                defaultValue={settings.partnerName}
                onBlur={(event) => persist({ ...settings, partnerName: event.target.value })}
                className="mt-1 min-h-12 w-full rounded-xl bg-[#f2f2f7] px-3 text-base font-normal text-[#1c1c1e] outline-none"
              />
            </label>
          </div>
        )}
      </section>
    </div>
  );
}

function PayLine({ name, amount }: { name: string; amount: number }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="min-w-0 truncate text-[15px]">{name}</span>
      <span className="shrink-0 text-[16px] font-semibold tabular-nums">{formatKc(amount)}</span>
    </div>
  );
}

function ModeButton({ active, label, onClick }: { active: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`min-h-11 flex-1 rounded-lg text-[15px] font-semibold ${active ? "bg-white text-[#1c1c1e] shadow-sm" : "text-[#8e8e93]"}`}
    >
      {label}
    </button>
  );
}

function CustomEditor({
  item,
  onCancel,
  onSave,
}: {
  item: SharedCustomItem;
  onCancel: () => void;
  onSave: (name: string, amount: string) => void;
}) {
  const [name, setName] = useState(item.name);
  const [amount, setAmount] = useState(String(item.amount));
  return (
    <div className="mt-2 space-y-2 pl-9">
      <input value={name} onChange={(event) => setName(event.target.value)} className="min-h-12 w-full rounded-xl bg-[#f2f2f7] px-3 text-base outline-none" />
      <input
        value={amount}
        onChange={(event) => setAmount(event.target.value)}
        inputMode="decimal"
        className="min-h-12 w-full rounded-xl bg-[#f2f2f7] px-3 text-base outline-none"
      />
      <div className="flex gap-2">
        <button type="button" className="min-h-11 rounded-full bg-[#007AFF] px-4 text-[15px] font-semibold text-white" onClick={() => onSave(name, amount)}>
          Uložit
        </button>
        <button type="button" className="min-h-11 rounded-full bg-[#f2f2f7] px-4 text-[15px] font-semibold" onClick={onCancel}>
          Zrušit
        </button>
      </div>
    </div>
  );
}
