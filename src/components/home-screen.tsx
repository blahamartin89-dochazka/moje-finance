"use client";

import { useEffect, useState } from "react";
import { formatKc, formatMoney, pragueMonthKey } from "@/lib/format";
import { reserveBreakdown } from "@/lib/reserve";
import { buildInvestments, latestHolding, type HoldingSnapshot } from "@/lib/investments";
import { foreignSpending, spentInMonth, unassignedPayments } from "@/lib/select";
import { getSupabase } from "@/lib/supabase";
import type { AppState } from "@/lib/types";

type Deadline = { when: string; text: string; target: "investice" | "smlouvy" };

export function HomeScreen({
  state,
  now,
  signedIn,
  active,
  onOpen,
  hideAmounts,
  onToggleAmounts,
}: {
  state: AppState;
  now: Date;
  signedIn: boolean;
  active: boolean;
  onOpen: (target: "penize" | "priradit" | "investice" | "smlouvy" | "nastaveni") => void;
  hideAmounts: boolean;
  onToggleAmounts: () => void;
}) {
  const [deadlines, setDeadlines] = useState<Deadline[]>([]);
  const [contractCount, setContractCount] = useState(0);
  const [waiting, setWaiting] = useState(0);
  const [nextContract, setNextContract] = useState<string | null>(null);
  const [holdings, setHoldings] = useState<HoldingSnapshot[]>([]);

  useEffect(() => {
    if (!active || !signedIn) {
      setDeadlines(investmentDeadlines(state, now));
      setContractCount(0);
      setWaiting(0);
      setNextContract(null);
      setHoldings([]);
      return;
    }
    const supabase = getSupabase();
    if (!supabase) return;
    let cancelled = false;
    void Promise.all([
      supabase.from("finance_contracts").select("title,finance_contract_terms(cancel_deadline,end_date,fixation_end,extracted_at)"),
      supabase.from("finance_holdings_snapshots").select("kind,taken_at,value_czk,created_at"),
    ]).then(([contracts, snapshots]) => {
      if (!cancelled && !snapshots.error && snapshots.data) {
        setHoldings(
          (snapshots.data as Array<HoldingSnapshot & { value_czk: number | string }>).map((row) => ({
            kind: row.kind,
            taken_at: String(row.taken_at).slice(0, 10),
            created_at: row.created_at,
            value_czk: Number(row.value_czk) || 0,
          })),
        );
      }
      const data = contracts.data;
        if (cancelled || !data) return;
        const rows = data as Array<{
          title: string;
          finance_contract_terms: Array<{
            cancel_deadline: string | null;
            end_date: string | null;
            fixation_end: string | null;
            extracted_at: string;
          }>;
        }>;
        setContractCount(rows.length);
        setWaiting(rows.filter((row) => row.finance_contract_terms.length === 0).length);
        const dates: Deadline[] = [];
        let next: { when: string; title: string } | null = null;
        for (const row of rows) {
          const terms = [...row.finance_contract_terms].sort((a, b) => b.extracted_at.localeCompare(a.extracted_at))[0];
          if (!terms) continue;
          for (const [when, label] of [
            [terms.cancel_deadline, "výpověď"],
            [terms.end_date, "konec"],
            [terms.fixation_end, "konec fixace"],
          ] as Array<[string | null, string]>) {
            if (!when || !withinDays(when, now, 60)) continue;
            dates.push({ when, text: `${row.title} · ${label}`, target: "smlouvy" });
            if (!next || when < next.when) next = { when, title: row.title };
          }
        }
        setNextContract(next ? `${next.title} · ${formatYmd(next.when)}` : null);
        setDeadlines([...dates, ...investmentDeadlines(state, now)].sort((a, b) => a.when.localeCompare(b.when)));
    });
    return () => {
      cancelled = true;
    };
  }, [active, signedIn, state, now]);

  const currentMonth = pragueMonthKey(now);
  const spent = spentInMonth(state, currentMonth);
  const foreign = foreignSpending(state, currentMonth);
  const left = Math.round(state.settings.living_budget - spent);
  const queue = unassignedPayments(state.transactions).length;
  const investments = buildInvestments(state.transactions, now);
  const tradingCash = latestHolding(holdings, "hotovost_t212");
  const akcie = latestHolding(holdings, "akcie");
  const reserve = reserveBreakdown(state.settings.reserve_current, tradingCash ? tradingCash.value_czk : null, state.settings.reserve_target);
  const reserveRatio = reserve.target > 0 ? Math.max(0, Math.min(1, reserve.total / reserve.target)) : 0;

  return (
    <div className="px-5 pt-[max(16px,env(safe-area-inset-top))] pb-8">
      <header className="mb-5">
        <p className="text-[13px] font-medium text-[#8e8e93]">Můj život</p>
        <div className="mt-1 flex items-center justify-between gap-3">
          <h1 className="text-[34px] leading-none font-bold tracking-[-0.03em]">Přehled</h1>
          <button type="button" className="min-h-11 rounded-full px-3 text-[15px] font-semibold text-[#007AFF]" onClick={onToggleAmounts}>
            {hideAmounts ? "Zobrazit částky" : "Skrýt částky"}
          </button>
        </div>
      </header>

      <button type="button" onClick={() => onOpen("penize")} className="surface mb-3 w-full px-4 py-4 text-left">
        <p className="text-[13px] font-medium text-[#8e8e93]">Peníze tento měsíc</p>
        <p className="mt-1 text-[28px] leading-none font-bold tabular-nums">{formatKc(left)}</p>
        <p className="mt-1 text-[14px] text-[#3a3a3c]">zbývá z {formatKc(state.settings.living_budget)} · utraceno {formatKc(spent)}</p>
        {foreign.length > 0 && (
          <p className="mt-1 text-[13px] leading-5 text-[#8e8e93]">
            Mimo součet v Kč: {foreign.map((item) => formatMoney(item.amount, item.currency)).join(", ")}
          </p>
        )}
        <span
          role="link"
          className="mt-3 inline-flex text-[15px] font-semibold text-[#007AFF]"
          onClick={(event) => {
            event.stopPropagation();
            onOpen("priradit");
          }}
        >
          {queue} k zařazení
        </span>
      </button>

      <button type="button" onClick={() => onOpen("investice")} className="surface mb-3 w-full px-4 py-4 text-left">
        <p className="text-[13px] font-medium text-[#8e8e93]">Investice</p>
        <div className="mt-2 space-y-1">
          {investments.buckets.map((bucket) => (
            <p key={bucket.id} className="flex justify-between gap-3 text-[15px]">
              <span>{bucket.label}</span>
              <span className="font-semibold tabular-nums">
                <span className="block">měsíc {moneyList(bucket.thisMonth)}</span>
                <span className="block">letos {moneyList(bucket.yearToDate)}</span>
              </span>
            </p>
          ))}
          <p className="flex justify-between gap-3 text-[15px]">
            <span className="min-w-0">{investments.cashDeposits.label}</span>
            <span className="shrink-0 text-right font-semibold tabular-nums">
              <span className="block">měsíc {moneyList(investments.cashDeposits.thisMonth)}</span>
              <span className="block">letos {moneyList(investments.cashDeposits.yearToDate)}</span>
            </span>
          </p>
          <p className="flex justify-between gap-3 text-[15px]">
            <span>Akcie</span>
            <span className="font-semibold tabular-nums">
              {akcie ? `${formatKc(akcie.value_czk)} k ${formatYmd(akcie.taken_at)}` : "zatím nezapsáno"}
            </span>
          </p>
        </div>
      </button>

      <button type="button" onClick={() => onOpen("smlouvy")} className="surface mb-3 w-full px-4 py-4 text-left">
        <p className="text-[13px] font-medium text-[#8e8e93]">Smlouvy</p>
        <p className="mt-1 text-[17px] font-semibold">{contractCount === 1 ? "1 smlouva" : `${contractCount} smluv`}</p>
        <p className="mt-1 line-clamp-2 break-words text-[14px] text-[#3a3a3c]">
          {nextContract ? `Další termín: ${nextContract}` : "Žádný blízký termín"}
          {waiting > 0 ? ` · ${waiting} se zpracovává` : ""}
        </p>
      </button>

      <button type="button" onClick={() => onOpen("nastaveni")} className="surface mb-3 w-full px-4 py-4 text-left">
        <p className="text-[13px] font-medium text-[#8e8e93]">Rezerva</p>
        <p className="mt-1 text-[17px] font-semibold tabular-nums">
          {formatKc(reserve.total)} z {formatKc(reserve.target)}
        </p>
        <p className="mt-1 text-[14px] text-[#3a3a3c]">Zahrnuje {reserve.includes}.</p>
        {tradingCash ? (
          <p className="mt-1 text-[14px] text-[#3a3a3c]">
            Hotovost Trading 212 {formatKc(tradingCash.value_czk)} k {formatYmd(tradingCash.taken_at)} · ostatní {formatKc(reserve.other)}
          </p>
        ) : (
          <p className="mt-1 text-[14px] text-[#8e8e93]">Doplň hotovost na Trading 212 v Investicích.</p>
        )}
        <span className="mt-3 block h-2 overflow-hidden rounded-full bg-[#e5e5ea]">
          <span className="block h-full rounded-full bg-[#34C759]" style={{ width: `${reserveRatio * 100}%` }} />
        </span>
      </button>

      <section className="surface px-4 py-4">
        <h2 className="text-[17px] font-semibold">Blíží se</h2>
        {deadlines.length === 0 ? (
          <p className="mt-2 text-[14px] text-[#8e8e93]">V příštích 60 dnech nic.</p>
        ) : (
          <ul className="mt-2 divide-y divide-black/[0.04]">
            {deadlines.map((item) => (
              <li key={`${item.when}-${item.text}`}>
                <button type="button" className="flex w-full items-center justify-between gap-3 py-2 text-left" onClick={() => onOpen(item.target)}>
                  <span className="line-clamp-2 min-w-0 break-words text-[15px]">{item.text}</span>
                  <span className="shrink-0 text-[14px] font-semibold text-[#8e8e93]">{formatYmd(item.when)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function investmentDeadlines(state: AppState, now: Date): Deadline[] {
  return buildInvestments(state.transactions, now)
    .buckets.flatMap((bucket) => bucket.purchases)
    .filter((purchase) => purchase.freeAt && withinDays(purchase.freeAt, now, 60))
    .map((purchase) => ({
      when: purchase.freeAt!,
      text: `${purchase.merchant} · bez daně`,
      target: "investice" as const,
    }));
}

function withinDays(ymd: string, now: Date, days: number): boolean {
  const [year, month, day] = ymd.slice(0, 10).split("-").map(Number);
  const target = Date.UTC(year, month - 1, day);
  const start = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = Math.round((target - start) / 86_400_000);
  return diff >= 0 && diff <= days;
}

function moneyList(totals: Array<{ currency: string; amount: number }>): string {
  if (!totals.length) return "0 Kč";
  return totals.map((item) => (item.currency === "CZK" ? formatKc(item.amount) : `${item.amount} ${item.currency}`)).join(", ");
}

function formatYmd(ymd: string): string {
  const [, month, day] = ymd.slice(0, 10).split("-");
  return `${Number(day)}. ${Number(month)}.`;
}
