"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { formatKc, monthTitle } from "@/lib/format";
import { monthSummary, savingsRateLabel } from "@/lib/month-summary";

export function MonthSummaryCard({
  month,
  income,
  spent,
  budget,
  onMonth,
}: {
  month: string;
  income: number;
  spent: number;
  budget: number;
  onMonth: (delta: number) => void;
}) {
  const summary = monthSummary(income, spent, budget);
  const title = `${monthTitle(month)} v kostce`;
  return (
    <section className="surface mt-3 px-4 py-4" data-testid="month-summary">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[17px] font-bold tracking-[-0.02em]">{title}</h2>
        <div className="flex">
          <button type="button" aria-label="Předchozí měsíc" className="press grid h-11 w-11 place-items-center text-[#8e8e93]" onClick={() => onMonth(-1)}>
            <ChevronLeft size={20} />
          </button>
          <button type="button" aria-label="Další měsíc" className="press grid h-11 w-11 place-items-center text-[#8e8e93]" onClick={() => onMonth(1)}>
            <ChevronRight size={20} />
          </button>
        </div>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <SummaryStat label="Příjmy" value={formatKc(summary.income)} />
        <SummaryStat label="Výdaje" value={formatKc(summary.spent)} />
        <SummaryStat label="Míra úspor" value={savingsRateLabel(summary.savingsRate)} />
        <SummaryStat
          label="Rozpočet"
          value={summary.overBudget ? `přes o ${formatKc(Math.abs(summary.budgetLeft))}` : formatKc(Math.max(0, summary.budgetLeft))}
          hint={summary.overBudget ? "nad měsíčním rozpočtem" : `zbývá z ${formatKc(summary.budget)}`}
          warn={summary.overBudget}
        />
      </div>
    </section>
  );
}

function SummaryStat({
  label,
  value,
  hint,
  warn = false,
}: {
  label: string;
  value: string;
  hint?: string;
  warn?: boolean;
}) {
  return (
    <div className="rounded-2xl bg-[#f6f6f8] px-3 py-3">
      <p className="text-[12px] font-semibold text-[#8e8e93]">{label}</p>
      <p className={`mt-1 text-[18px] leading-none font-bold tabular-nums ${warn ? "text-[#ff3b30]" : "text-[#1c1c1e]"}`}>{value}</p>
      {hint && <p className="mt-1 text-[12px] text-[#8e8e93]">{hint}</p>}
    </div>
  );
}
