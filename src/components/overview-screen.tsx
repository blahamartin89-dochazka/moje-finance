import { ChevronLeft, ChevronRight, ChevronRight as Chevron } from "lucide-react";
import { BudgetRing } from "./budget-ring";
import { CategoryMark } from "./category-mark";
import { formatKc, formatListDate, formatMoney, monthHeading, queueLabel, shortPlace } from "@/lib/format";
import { categoryTotals, foreignSpending, recentPayments, spentInMonth, unassignedPayments } from "@/lib/select";
import type { AppState, Transaction } from "@/lib/types";

export function OverviewScreen({
  state,
  now,
  onMonth,
  onAssign,
  onOpen,
}: {
  state: AppState;
  now: Date;
  onMonth: (delta: number) => void;
  onAssign: () => void;
  onOpen: (id: string) => void;
}) {
  const totals = categoryTotals(state);
  const spent = spentInMonth(state);
  const budget = state.settings.living_budget;
  const remaining = Math.round(budget - spent);
  const queue = unassignedPayments(state.transactions);
  const recent = recentPayments(state);
  const foreign = foreignSpending(state);

  return (
    <div className="px-5 pt-[max(12px,env(safe-area-inset-top))] pb-6">
      <header className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center">
          <h1 className="truncate text-[34px] leading-none font-bold tracking-[-0.03em] text-[#1c1c1e]">
            {monthHeading(state.month, now)}
          </h1>
          <div className="ml-0.5 flex shrink-0">
            <button type="button" aria-label="Předchozí měsíc" className="press grid h-10 w-9 place-items-center text-[#8e8e93]" onClick={() => onMonth(-1)}>
              <ChevronLeft size={22} />
            </button>
            <button type="button" aria-label="Další měsíc" className="press grid h-10 w-9 place-items-center text-[#8e8e93]" onClick={() => onMonth(1)}>
              <ChevronRight size={22} />
            </button>
          </div>
        </div>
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
            <div key={category.id} className="flex items-center gap-3 border-b border-black/[0.04] px-4 py-2.5 last:border-b-0">
              <CategoryMark category={category} />
              <span className="flex-1 text-[17px] font-medium text-[#1c1c1e]">{category.label}</span>
              <span className="text-[17px] font-semibold tabular-nums text-[#1c1c1e]">{formatKc(total)}</span>
            </div>
          ))
        )}
      </section>

      <h2 className="mt-4 mb-1.5 px-1 text-[15px] text-[#8e8e93]">Poslední platby</h2>
      <section className="surface overflow-hidden">
        {recent.length === 0 ? (
          <p className="px-4 py-6 text-[15px] text-[#8e8e93]">Žádné přiřazené platby.</p>
        ) : (
          recent.map((payment) => (
            <PaymentRow key={payment.id} payment={payment} state={state} now={now} onOpen={onOpen} />
          ))
        )}
      </section>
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
  const meta = [
    formatListDate(payment.booked_at, now),
    category?.label ?? "Nepřiřazeno",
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
      <span className="text-[16px] font-semibold tabular-nums text-[#1c1c1e]">{formatMoney(payment.amount, payment.currency)}</span>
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
