import { useState } from "react";
import { ChevronLeft, ChevronRight, ChevronRight as Chevron } from "lucide-react";
import { BudgetRing } from "./budget-ring";
import { CategoryMark } from "./category-mark";
import { formatKc, formatListDate, formatMoney, monthHeading, queueLabel, shortPlace } from "@/lib/format";
import { categoryTotals, foreignSpending, isRefund, monthActivity, spentInMonth, unassignedPayments } from "@/lib/select";
import type { AppState, Transaction } from "@/lib/types";

export function OverviewScreen({
  state,
  now,
  onMonth,
  onAssign,
  onOpen,
  onRefresh,
  onUnmerge,
  onOpenCategory,
}: {
  state: AppState;
  now: Date;
  onMonth: (delta: number) => void;
  onAssign: () => void;
  onOpen: (id: string) => void;
  onRefresh: () => void;
  onUnmerge: (id: string) => void;
  onOpenCategory: (id: string) => void;
}) {
  const totals = categoryTotals(state);
  const spent = spentInMonth(state);
  const budget = state.settings.living_budget;
  const remaining = Math.round(budget - spent);
  const queue = unassignedPayments(state.transactions);
  const recent = monthActivity(state);
  const merged = state.transactions.filter((row) => row.duplicate_of);
  const [splitId, setSplitId] = useState<string | null>(null);
  const foreign = foreignSpending(state);

  return (
    <div className="px-5 pt-[max(12px,env(safe-area-inset-top))] pb-6">
      <header className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center">
          <h1 className="truncate text-[34px] leading-none font-bold tracking-[-0.03em] text-[#1c1c1e]">
            {monthHeading(state.month, now)}
          </h1>
          <div className="ml-0.5 flex shrink-0">
            <button type="button" aria-label="Předchozí měsíc" className="press grid h-11 w-11 place-items-center text-[#8e8e93]" onClick={() => onMonth(-1)}>
              <ChevronLeft size={22} />
            </button>
            <button type="button" aria-label="Další měsíc" className="press grid h-11 w-11 place-items-center text-[#8e8e93]" onClick={() => onMonth(1)}>
              <ChevronRight size={22} />
            </button>
          </div>
        </div>
        <button type="button" className="min-h-11 shrink-0 text-[15px] font-semibold text-[#007AFF]" onClick={onRefresh}>
          Aktualizovat
        </button>
        {state.demo && <SampleBadge />}
      </header>

      {queue.length > 0 && (
        <button
          type="button"
          data-testid="unassigned-banner"
          onClick={onAssign}
          className="press surface mb-2.5 flex w-full items-center gap-3 px-3.5 py-2.5 text-left"
        >
          <span className="grid h-9 w-9 place-items-center rounded-full bg-[#007AFF] text-[15px] font-bold text-white">
            {queue.length}
          </span>
          <span className="flex-1 text-[16px] font-semibold text-[#1c1c1e]">{queueLabel(queue.length)}</span>
          <Chevron size={20} className="text-[#c7c7cc]" />
        </button>
      )}

      <section
        className="surface flex items-center gap-4 px-4 py-3"
        aria-label={`Zbývá ${formatKc(Math.max(0, remaining))} z ${formatKc(budget)} na život`}
      >
        <BudgetRing remaining={remaining} budget={budget} />
        <div className="min-w-0">
          <p className="text-[15px] text-[#8e8e93]">Zbývá</p>
          <p data-testid="ring-remaining" className="mt-0.5 text-[32px] leading-none font-bold tracking-[-0.03em] text-[#1c1c1e]">
            {formatKc(Math.max(0, remaining))}
          </p>
          {remaining < 0 ? (
            <p className="mt-1.5 text-[14px] text-[#ff3b30]">přes rozpočet o {formatKc(-remaining)}</p>
          ) : (
            <p className="mt-1.5 text-[14px] text-[#8e8e93]">z {formatKc(budget)} na život</p>
          )}
          {foreign.length > 0 && (
            <p className="mt-1.5 text-[13px] leading-5 text-[#8e8e93]">
              Mimo součet v Kč: {foreign.map((item) => formatMoney(item.amount, item.currency)).join(", ")}
            </p>
          )}
        </div>
      </section>

      <section className="surface mt-3 overflow-hidden">
        {totals.length === 0 ? (
          <p className="px-4 py-6 text-[15px] text-[#8e8e93]">
            {foreign.length > 0 ? "V tomhle měsíci zatím žádné výdaje v Kč." : "V tomhle měsíci zatím žádné výdaje."}
          </p>
        ) : (
          totals.map(({ category, total }) => (
            <button key={category.id} type="button" onClick={() => onOpenCategory(category.id)} className="flex min-h-11 w-full items-center gap-3 border-b border-black/[0.04] px-4 py-2.5 text-left last:border-b-0">
              <CategoryMark category={category} />
              <span className="flex-1 text-[17px] font-medium text-[#1c1c1e]">{category.label}</span>
              <span className="text-[17px] font-semibold tabular-nums text-[#1c1c1e]">{formatKc(total)}</span>
            </button>
          ))
        )}
      </section>

      <h2 className="mt-4 mb-1.5 px-1 text-[15px] text-[#8e8e93]">Platby v měsíci</h2>
      <section className="surface overflow-hidden">
        {recent.length === 0 ? (
          <p className="px-4 py-6 text-[15px] text-[#8e8e93]">V tomhle měsíci zatím žádná platba.</p>
        ) : (
          recent.map((payment) => (
            <PaymentRow key={payment.id} payment={payment} state={state} now={now} onOpen={onOpen} />
          ))
        )}
      </section>

      {merged.length > 0 && (
        <section className="mt-4">
          <h2 className="mb-1.5 px-1 text-[15px] text-[#8e8e93]">Sloučené platby</h2>
          <div className="surface overflow-hidden">
            {merged.map((payment) => {
              const other = state.transactions.find((row) => row.id === payment.duplicate_of);
              return (
                <div key={payment.id} className="border-b border-black/[0.04] px-4 py-3 last:border-b-0">
                  <p className="text-[15px] font-semibold">{shortPlace(payment.merchant) || "Platba"} · {formatMoney(payment.amount, payment.currency)}</p>
                  <p className="text-[13px] text-[#8e8e93]">spolu s {shortPlace(other?.merchant) || "druhou platbou"}</p>
                  {splitId === payment.id ? (
                    <div className="mt-2 flex gap-2">
                      <button type="button" className="min-h-11 rounded-full bg-[#ff3b30] px-4 text-[15px] font-semibold text-white" onClick={() => { onUnmerge(payment.id); setSplitId(null); }}>
                        Rozdělit zpět
                      </button>
                      <button type="button" className="min-h-11 rounded-full bg-[#f2f2f7] px-4 text-[15px] font-semibold" onClick={() => setSplitId(null)}>
                        Nechat být
                      </button>
                    </div>
                  ) : (
                    <button type="button" className="mt-2 min-h-11 text-[15px] font-semibold text-[#007AFF]" onClick={() => setSplitId(payment.id)}>
                      Rozdělit zpět
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

function PaymentRow({
  payment,
  state,
  now,
  onOpen,
}: {
  payment: Transaction;
  state: AppState;
  now: Date;
  onOpen: (id: string) => void;
}) {
  const category = state.settings.categories.find((item) => item.id === payment.category);
  const refund = isRefund(payment, state.settings.categories);
  const meta = [
    formatListDate(payment.booked_at, now),
    refund ? "vráceno" : payment.direction === "in" ? "Příjem" : (category?.label ?? "Nepřiřazeno"),
    payment.account ?? (payment.card_last4 ? `karta ${payment.card_last4}` : "Účet"),
  ].join(" · ");
  return (
    <button
      type="button"
      onClick={() => onOpen(payment.id)}
      className="press flex w-full items-center gap-3 border-b border-black/[0.04] px-4 py-2.5 text-left last:border-b-0"
    >
      {category ? <CategoryMark category={category} /> : <span className="h-9 w-9 shrink-0 rounded-[12px] bg-[#f2f2f7]" />}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[16px] font-semibold text-[#1c1c1e]">
          {shortPlace(payment.merchant) || "Platba"}
        </span>
        <span className="mt-0.5 block truncate text-[13px] text-[#8e8e93]">{meta}</span>
      </span>
      <span className={`text-[16px] font-semibold tabular-nums ${refund ? "text-[#34C759]" : "text-[#1c1c1e]"}`}>
        {refund ? `−${formatMoney(payment.amount, payment.currency)}` : formatMoney(payment.amount, payment.currency)}
      </span>
    </button>
  );
}

export function SampleBadge() {
  return (
    <span className="shrink-0 rounded-full bg-[#e5e5ea] px-2.5 py-[3px] text-[13px] font-medium text-[#8e8e93]">
      Ukázka
    </span>
  );
}
