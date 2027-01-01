"use client";

import { useEffect, useState } from "react";
import { ChevronRight } from "lucide-react";
import { buildInvestments } from "@/lib/investments";
import { MORE_ROWS, type MorePage } from "@/lib/places";
import { incomeReceived } from "@/lib/select";
import { formatKc } from "@/lib/format";
import { APP_VERSION } from "@/lib/version";
import { getSupabase } from "@/lib/supabase";
import type { AppState } from "@/lib/types";

type Deadline = { when: string; text: string; target: "investice" | "smlouvy" | "prehled" };

export type { MorePage };

export function MoreMenu({
  state,
  now,
  signedIn,
  onOpen,
}: {
  state: AppState;
  now: Date;
  signedIn: boolean;
  onOpen: (page: MorePage) => void;
}) {
  const [contracts, setContracts] = useState<number | null>(null);
  const [soon, setSoon] = useState<string>("načítám…");

  useEffect(() => {
    if (!signedIn) {
      setContracts(null);
      setSoon("po přihlášení");
      return;
    }
    const supabase = getSupabase();
    if (!supabase) return;
    let cancelled = false;
    void Promise.all([
      supabase.from("finance_contracts").select("id,title,finance_contract_terms(cancel_deadline,end_date,fixation_end,extracted_at)"),
      supabase.from("finance_debts").select("id,label"),
      supabase.from("finance_debt_installments").select("debt_id,due_date,amount_czk,paid_at"),
    ]).then(([contractRes, debtRes, installmentRes]) => {
      if (cancelled) return;
      const rows = (contractRes.data ?? []) as Array<{
        title: string;
        finance_contract_terms: Array<{
          cancel_deadline: string | null;
          end_date: string | null;
          fixation_end: string | null;
          extracted_at: string;
        }>;
      }>;
      setContracts(contractRes.error ? null : rows.length);
      const debts = new Map(((debtRes.data ?? []) as Array<{ id: string; label: string }>).map((row) => [row.id, row.label]));
      const dates: Array<{ when: string; text: string }> = [];
      for (const row of rows) {
        const terms = [...row.finance_contract_terms].sort((a, b) => b.extracted_at.localeCompare(a.extracted_at))[0];
        if (!terms) continue;
        for (const when of [terms.cancel_deadline, terms.end_date, terms.fixation_end]) {
          if (when && withinDays(when, now, 60)) dates.push({ when, text: row.title });
        }
      }
      for (const row of (installmentRes.data ?? []) as Array<{ debt_id: string; due_date: string; amount_czk: number | string; paid_at: string | null }>) {
        if (row.paid_at || Number(row.amount_czk) <= 0) continue;
        const when = String(row.due_date).slice(0, 10);
        if (!withinDays(when, now, 60)) continue;
        dates.push({ when, text: debts.get(row.debt_id) ?? "Splátka" });
      }
      dates.sort((a, b) => a.when.localeCompare(b.when));
      if (dates.length === 0) setSoon("0 v příštích 60 dnech");
      else setSoon(`${dates[0].text} · ${formatYmd(dates[0].when)}`);
    });
    return () => {
      cancelled = true;
    };
  }, [signedIn, now]);

  const salary = lastSalary(state);
  const received = incomeReceived(state, state.month);
  const details: Record<MorePage, string> = {
    vyplata: salary ? `naposledy ${formatKc(salary.amount)} · ${formatYmd(salary.day)}` : received > 0 ? `tento měsíc ${formatKc(received)}` : "zatím bez výplaty",
    spolecne: "dělení podle čistých příjmů",
    coplatim: "pravidelné platby a smlouvy",
    smlouvy: contracts == null ? "smlouvy a termíny" : `${contracts} aktivní`,
    nastaveni: `rozpočet ${formatKc(state.settings.living_budget)}`,
    blizi: soon,
    novinky: APP_VERSION.replace("muj-zivot-", ""),
  };

  return (
    <div className="px-5 pt-[max(16px,env(safe-area-inset-top))] pb-8">
      <h1 className="mb-4 text-[34px] leading-none font-bold tracking-[-0.03em]">Více</h1>
      <div className="surface overflow-hidden">
        {MORE_ROWS.map((row) => (
          <button
            key={row.id}
            type="button"
            onClick={() => onOpen(row.id)}
            className="flex min-h-[56px] w-full items-center gap-3 border-b border-black/[0.04] px-4 text-left last:border-b-0"
          >
            <span className="min-w-0 flex-1">
              <span className="block text-[17px] font-semibold">{row.label}</span>
              <span className="block truncate text-[13px] text-[#8e8e93]">{details[row.id]}</span>
            </span>
            <ChevronRight size={18} className="shrink-0 text-[#c7c7cc]" />
          </button>
        ))}
      </div>
    </div>
  );
}

export function UpcomingScreen({
  state,
  now,
  signedIn,
  onOpen,
}: {
  state: AppState;
  now: Date;
  signedIn: boolean;
  onOpen: (target: "investice" | "smlouvy" | "prehled") => void;
}) {
  const [deadlines, setDeadlines] = useState<Deadline[]>([]);

  useEffect(() => {
    const local = investmentDeadlines(state, now);
    if (!signedIn) {
      setDeadlines(local);
      return;
    }
    const supabase = getSupabase();
    if (!supabase) {
      setDeadlines(local);
      return;
    }
    let cancelled = false;
    void Promise.all([
      supabase.from("finance_contracts").select("title,finance_contract_terms(cancel_deadline,end_date,fixation_end,extracted_at)"),
      supabase.from("finance_debts").select("id,creditor,label"),
      supabase.from("finance_debt_installments").select("debt_id,due_date,amount_czk,paid_at"),
    ]).then(([contractRes, debtRes, installmentRes]) => {
      if (cancelled) return;
      const rows = (contractRes.data ?? []) as Array<{
        title: string;
        finance_contract_terms: Array<{
          cancel_deadline: string | null;
          end_date: string | null;
          fixation_end: string | null;
          extracted_at: string;
        }>;
      }>;
      const dates: Deadline[] = [];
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
        }
      }
      const debts = new Map(
        ((debtRes.data ?? []) as Array<{ id: string; creditor: string; label: string }>).map((row) => [row.id, `${row.creditor} · ${row.label}`]),
      );
      for (const row of (installmentRes.data ?? []) as Array<{ debt_id: string; due_date: string; amount_czk: number | string; paid_at: string | null }>) {
        if (row.paid_at || Number(row.amount_czk) <= 0) continue;
        const when = String(row.due_date).slice(0, 10);
        if (!withinDays(when, now, 60)) continue;
        dates.push({
          when,
          text: `${debts.get(row.debt_id) ?? "Splátka"} · ${formatKc(Number(row.amount_czk))}`,
          target: "prehled",
        });
      }
      setDeadlines([...dates, ...local].sort((a, b) => a.when.localeCompare(b.when)));
    });
    return () => {
      cancelled = true;
    };
  }, [signedIn, state, now]);

  return (
    <div className="px-5 pb-8">
      <h1 className="mb-4 text-[34px] leading-none font-bold tracking-[-0.03em]">Blíží se</h1>
      <section className="surface px-4 py-2">
        {deadlines.length === 0 ? (
          <p className="py-4 text-[15px] text-[#8e8e93]">V příštích 60 dnech nic.</p>
        ) : (
          deadlines.map((item) => (
            <button
              key={`${item.when}-${item.text}`}
              type="button"
              className="flex min-h-11 w-full items-center justify-between gap-3 border-b border-black/[0.04] py-2 text-left last:border-b-0"
              onClick={() => onOpen(item.target)}
            >
              <span className="line-clamp-2 min-w-0 break-words text-[15px]">{item.text}</span>
              <span className="shrink-0 text-[14px] font-semibold text-[#8e8e93]">{formatYmd(item.when)}</span>
            </button>
          ))
        )}
      </section>
    </div>
  );
}

function lastSalary(state: AppState): { amount: number; day: string } | null {
  let best: { amount: number; day: string; booked: string } | null = null;
  for (const row of state.transactions) {
    if (row.duplicate_of || row.direction !== "in" || row.category !== "prijmy-vyplata") continue;
    if (!best || row.booked_at > best.booked) {
      best = { amount: row.amount, day: row.booked_at.slice(0, 10), booked: row.booked_at };
    }
  }
  return best ? { amount: best.amount, day: best.day } : null;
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

function formatYmd(ymd: string): string {
  const [, month, day] = ymd.slice(0, 10).split("-");
  return `${Number(day)}. ${Number(month)}.`;
}
