"use client";

import { useEffect, useState } from "react";
import { latestHolding } from "@/lib/investments";
import { getSupabase, hasSupabaseConfig } from "@/lib/supabase";
import { reserveBreakdown } from "@/lib/reserve";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { IphoneLink } from "./iphone-link";
import { SampleBadge } from "./overview-screen";
import { Input } from "./ui/input";
import { Button } from "./ui/button";
import { allocatePaycheck, allocationNote } from "@/lib/allocate";
import { formatKc, monthTitle, parseMoney } from "@/lib/format";
import { incomeFor, incomeReceived } from "@/lib/select";
import { useFx } from "./fx-provider";
import type { AppState, Category, Settings } from "@/lib/types";

const ROWS = [
  { key: "fixed", label: "Pevné platby", dot: "#8e8e93" },
  { key: "living", label: "Na život", dot: "#007AFF" },
  { key: "credit", label: "Kreditka", dot: "#ff3b30" },
  { key: "reserve", label: "Rezerva", dot: "#34C759" },
  { key: "invest", label: "Investice", dot: "#AF52DE" },
] as const;

export function PaycheckScreen({
  state,
  onMonth,
  onIncome,
}: {
  state: AppState;
  onMonth: (delta: number) => void;
  onIncome: (month: string, amount: number) => void;
}) {
  const [tradingCash, setTradingCash] = useState<number | null>(null);
  useEffect(() => {
    const supabase = getSupabase();
    if (!supabase) return;
    void supabase
      .from("finance_holdings_snapshots")
      .select("kind,taken_at,value_czk,created_at")
      .then(({ data }) => {
        const row = latestHolding(
          ((data ?? []) as Array<{ kind: string; taken_at: string; value_czk: number | string; created_at: string }>).map((item) => ({
            ...item,
            value_czk: Number(item.value_czk) || 0,
            taken_at: String(item.taken_at).slice(0, 10),
          })),
          "hotovost_t212",
        );
        setTradingCash(row ? row.value_czk : null);
      });
  }, [state.month]);
  const typed = incomeFor(state);
  const received = incomeReceived(state, state.month, useFx());
  const income = typed > 0 ? typed : received;
  const reserve = reserveBreakdown(state.settings.reserve_current, tradingCash, state.settings.reserve_target);
  const allocation = allocatePaycheck(income, { ...state.settings, reserve_current: reserve.total });
  const year = state.month.slice(0, 4);
  const amounts = {
    fixed: allocation.fixed,
    living: allocation.living,
    credit: allocation.credit,
    reserve: allocation.reserve,
    invest: allocation.invest,
  };

  return (
    <div className="px-5 pt-[max(14px,env(safe-area-inset-top))] pb-10">
      <header className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h1 className="text-[34px] leading-none font-bold tracking-[-0.03em] text-[#1c1c1e]">Výplata</h1>
          <div className="mt-2 flex items-center">
            <button type="button" aria-label="Předchozí měsíc" className="press grid h-11 w-11 place-items-center text-[#8e8e93]" onClick={() => onMonth(-1)}>
              <ChevronLeft size={18} />
            </button>
            <span className="text-[14px] text-[#8e8e93]">
              {monthTitle(state.month).toLowerCase()} {year}
            </span>
            <button type="button" aria-label="Další měsíc" className="press grid h-11 w-11 place-items-center text-[#8e8e93]" onClick={() => onMonth(1)}>
              <ChevronRight size={18} />
            </button>
          </div>
        </div>
        {state.demo && <SampleBadge />}
      </header>

      <section className="surface px-5 py-4">
        <label htmlFor="income" className="text-[14px] text-[#8e8e93]">
          Kolik přišlo
        </label>
        <div className="mt-1 flex items-center gap-3">
          <IncomeInput
            key={state.month}
            value={income}
            onCommit={(amount) => onIncome(state.month, amount)}
          />
          <span className="text-[22px] font-medium text-[#8e8e93]">Kč</span>
        </div>
        {received > 0 && <p className="mt-2 text-[13px] text-[#8e8e93]">Z plateb přišlo {formatKc(received)}.</p>}
      </section>

      <section className="surface mt-3 overflow-hidden">
        {ROWS.map((row) => (
          <div key={row.key} data-testid={`alloc-${row.key}`} className="flex items-center gap-3 border-b border-black/[0.04] px-4 py-3.5 last:border-b-0">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: row.dot }} />
            <span className="flex-1 text-[17px] text-[#1c1c1e]">{row.label}</span>
            <span className="text-[17px] font-semibold tabular-nums text-[#1c1c1e]">{formatKc(amounts[row.key])}</span>
          </div>
        ))}
      </section>

      <p className="mt-3 px-1 text-[13px] leading-5 text-[#8e8e93]">
        Rezerva je {formatKc(reserve.total)} ({reserve.includes}). {allocationNote(allocation, state.settings)}
        {state.demo ? " Částky si později nastavíš." : ""}
      </p>

    </div>
  );
}

function IncomeInput({ value, onCommit }: { value: number; onCommit: (amount: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  return (
    <input
      id="income"
      data-testid="income-input"
      inputMode="decimal"
      aria-label="Kolik přišlo"
      value={text ?? formatKc(value, false)}
      onFocus={() => setText(value ? String(value) : "")}
      onChange={(event) => {
        setText(event.target.value);
        const parsed = parseMoney(event.target.value);
        if (parsed != null) onCommit(parsed);
      }}
      onBlur={() => setText(null)}
      className="w-full bg-transparent text-[40px] leading-none font-bold tracking-[-0.03em] text-[#1c1c1e] outline-none tabular-nums"
    />
  );
}

export function SettingsPanel({
  state,
  onSettings,
  onImport,
  onFresh,
  onDemo,
  accountEmail,
  onLogout,
  onOpenCategory,
}: {
  state: AppState;
  onSettings: (patch: Partial<Settings>) => void;
  onImport: (subject: string, body: string) => string;
  onFresh: () => void;
  onDemo?: () => void;
  accountEmail: string | null;
  onLogout: () => void;
  onOpenCategory: (id: string) => void;
}) {
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [importOpen, setImportOpen] = useState(false);
  const [importMessage, setImportMessage] = useState<string | null>(null);
  const [freshArmed, setFreshArmed] = useState(false);

  return (
    <div className="space-y-3">
      <div className="px-1 pt-1">
        <p className="text-[20px] font-bold text-[#1c1c1e]">Můj život</p>
        <p className="text-[14px] text-[#8e8e93]">peníze, investice a smlouvy</p>
      </div>

      <section className="surface px-4 py-2">
        <MoneyRow label="Pevné platby" value={state.settings.fixed_costs} onCommit={(fixed_costs) => onSettings({ fixed_costs })} />
        <MoneyRow label="Na život" value={state.settings.living_budget} onCommit={(living_budget) => onSettings({ living_budget })} />
        <MoneyRow label="Kreditka" value={state.settings.credit_balance} onCommit={(credit_balance) => onSettings({ credit_balance })} />
        <MoneyRow label="Rezerva teď" value={state.settings.reserve_current} onCommit={(reserve_current) => onSettings({ reserve_current })} />
        <MoneyRow label="Cíl rezervy" value={state.settings.reserve_target} onCommit={(reserve_target) => onSettings({ reserve_target })} />
      </section>

      <section className="surface px-4 py-3">
        <p className="mb-2 text-[13px] font-medium text-[#8e8e93]">Kategorie</p>
        <div className="space-y-2">
          {state.settings.categories.filter((category) => !category.parent_id).map((category) => (
            <CategoryName
              key={category.id}
              category={category}
              categories={state.settings.categories}
              onSettings={onSettings}
              onOpen={() => onOpenCategory(category.id)}
            />
          ))}
        </div>
      </section>

      <section className="surface space-y-3 px-4 py-4">
        <button type="button" className="flex min-h-11 w-full items-center justify-between text-left text-[15px] font-semibold" onClick={() => setImportOpen((open) => !open)}>
          Import a napojení
          <span className="text-[13px] font-medium text-[#8e8e93]">{importOpen ? "Skrýt" : "Zobrazit"}</span>
        </button>
        {importOpen && (
          <div className="space-y-3">
        <p className="text-[15px] font-semibold text-[#1c1c1e]">Vložit e-mail z ČSOB</p>
        <Input aria-label="Předmět" value={subject} onChange={(event) => setSubject(event.target.value)} />
        <textarea
          aria-label="Text e-mailu"
          value={body}
          onChange={(event) => setBody(event.target.value)}
          placeholder="Vlož sem text zprávy"
          className="min-h-24 w-full rounded-xl bg-[#f2f2f7] px-3 py-2 text-base text-[#1c1c1e] outline-none ring-[#007AFF] focus-visible:ring-2"
        />
        <Button
          type="button"
          className="w-full"
          onClick={() => {
            const message = onImport(subject, body);
            setImportMessage(message);
            if (message.startsWith("Platba") || message.startsWith("Načteno")) setBody("");
          }}
        >
          Načíst platbu
        </Button>
        {importMessage && <p className="text-[13px] text-[#8e8e93]">{importMessage}</p>}
        <IphoneLink signedIn={Boolean(accountEmail)} />
          </div>
        )}
      </section>

      <section className="surface space-y-3 px-4 py-4">
        <p className="text-[15px] font-semibold text-[#1c1c1e]">Účet</p>
        <p className="text-[13px] leading-5 text-[#8e8e93]">
          {accountEmail
            ? `Přihlášen jako ${accountEmail}. Platby se ukládají k tvému účtu a zůstanou v telefonu i offline.`
            : hasSupabaseConfig()
              ? "Nejsi přihlášený. Data zůstanou jen v tomto telefonu."
              : "Cloud není nastavený. Zkopíruj config.example.js na config.js. Data zůstanou v telefonu."}
        </p>
        {accountEmail && (
          <Button type="button" variant="secondary" className="w-full" onClick={onLogout}>
            Odhlásit se
          </Button>
        )}
      </section>

      <section className="surface space-y-3 px-4 py-4">
        <p className="text-[13px] leading-5 text-[#8e8e93]">
          Na iPhonu otevři tuhle stránku v Safari, klepni na Sdílet a vyber Přidat na plochu. Ikona se bude jmenovat Můj život.
        </p>
        <Button type="button" variant={freshArmed ? "destructive" : "secondary"} className="w-full" onClick={() => (freshArmed ? onFresh() : setFreshArmed(true))}>
          {freshArmed ? "Opravdu smazat platby" : "Začít nanovo"}
        </Button>
        {onDemo && (
          <Button type="button" variant="ghost" className="w-full" onClick={onDemo}>
            Obnovit ukázku
          </Button>
        )}
      </section>
    </div>
  );
}

function MoneyRow({ label, value, onCommit }: { label: string; value: number; onCommit: (n: number) => void }) {
  const [text, setText] = useState(formatKc(value, false));
  useEffect(() => setText(formatKc(value, false)), [value]);
  return (
    <label className="flex items-center justify-between gap-3 border-b border-black/[0.04] py-2.5 last:border-b-0">
      <span className="text-[16px] text-[#1c1c1e]">{label}</span>
      <input
        inputMode="decimal"
        aria-label={label}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onBlur={() => {
          const parsed = parseMoney(text);
          if (parsed == null) {
            setText(formatKc(value, false));
            return;
          }
          onCommit(parsed);
        }}
        className="w-28 bg-transparent text-right text-base font-semibold tabular-nums text-[#1c1c1e] outline-none"
      />
    </label>
  );
}

function CategoryName({
  category,
  categories,
  onSettings,
  onOpen,
}: {
  category: Category;
  categories: Category[];
  onSettings: (patch: Partial<Settings>) => void;
  onOpen: () => void;
}) {
  return (
    <div className="flex items-center gap-2">
    <Input
      aria-label={`Název kategorie ${category.label}`}
      defaultValue={category.label}
      onBlur={(event) => {
        const label = event.target.value.trim();
        if (!label) {
          event.target.value = category.label;
          return;
        }
        if (label === category.label) return;
        onSettings({
          categories: categories.map((item) => (item.id === category.id ? { ...item, label } : item)),
        });
      }}
    />
    <button type="button" className="min-h-11 shrink-0 text-[15px] font-semibold text-[#007AFF]" onClick={onOpen}>
      {category.hidden ? "Skrytá" : "Detail"}
    </button>
    </div>
  );
}
