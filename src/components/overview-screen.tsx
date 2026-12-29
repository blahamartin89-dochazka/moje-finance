import { useState } from "react";
import { ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import { CategoryMark } from "./category-mark";
import { formatListDate, formatOriginal, monthHeading, queueLabel, shortPlace } from "@/lib/format";
import { foreignSpending, fxPending, incomeDetailLabel, monthActivity, paymentRole, paymentRoleLabel, unassignedPayments } from "@/lib/select";
import { TRANSFER_CATEGORY } from "@/lib/categories";
import { paymentsRefreshNote, waitAtLeast, type PaymentsRefreshResult, type RefreshNote } from "@/lib/refresh-feedback";
import { MoneyAmount } from "./money-amount";
import { useFx } from "./fx-provider";
import type { AppState, Transaction } from "@/lib/types";

export function OverviewScreen({
  state,
  now,
  onMonth,
  onAssign,
  onOpen,
  onRefresh,
  onUnmerge,
}: {
  state: AppState;
  now: Date;
  onMonth: (delta: number) => void;
  onAssign: () => void;
  onOpen: (id: string) => void;
  onRefresh: () => Promise<PaymentsRefreshResult>;
  onUnmerge: (id: string) => void;
}) {
  const queue = unassignedPayments(state.transactions);
  const recent = monthActivity(state);
  const merged = state.transactions.filter((row) => row.duplicate_of);
  const [splitId, setSplitId] = useState<string | null>(null);
  const [mergedOpen, setMergedOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [note, setNote] = useState<RefreshNote | null>(null);
  const fx = useFx();
  const foreign = foreignSpending(state, state.month, fx);
  const pending = fxPending(state, state.month, fx);

  async function refreshPayments() {
    if (refreshing) return;
    setRefreshing(true);
    setNote(null);
    const started = Date.now();
    try {
      const result = await onRefresh();
      await waitAtLeast(started);
      setNote(paymentsRefreshNote(result, new Date()));
    } catch {
      await waitAtLeast(started);
      setNote({ tone: "error", text: "Platby se nepodařilo načíst. Zkontroluj připojení." });
    } finally {
      setRefreshing(false);
    }
  }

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
        <button
          type="button"
          className="flex min-h-11 shrink-0 items-center gap-1.5 text-[15px] font-semibold text-[#007AFF] disabled:opacity-60"
          onClick={() => void refreshPayments()}
          disabled={refreshing}
          aria-busy={refreshing}
        >
          <RefreshCw size={16} className={refreshing ? "animate-spin" : ""} />
          {refreshing ? "Aktualizuju…" : "Aktualizovat"}
        </button>
        {state.demo && <SampleBadge />}
      </header>
      {note && (
        <p className={`mb-2.5 px-1 text-[13px] ${note.tone === "error" ? "text-[#ff3b30]" : "text-[#8e8e93]"}`} role="status">
          {note.text}
        </p>
      )}

      {queue.length > 0 && (
        <button
          type="button"
          data-testid="unassigned-banner"
          onClick={onAssign}
          className="press mb-3 flex min-h-[56px] w-full items-center rounded-2xl bg-[#007AFF] px-4 text-left text-[17px] font-semibold text-white"
        >
          {queueLabel(queue.length)}
        </button>
      )}

      {foreign.length > 0 && (
        <p className="mb-3 px-1 text-[13px] leading-5 text-[#8e8e93]">
          Mimo součet, neznámá měna: {foreign.map((item) => formatOriginal(item.amount, item.currency)).join(", ")}
        </p>
      )}
      {pending && <p className="mb-3 px-1 text-[13px] text-[#8e8e93]">kurz se načítá</p>}

      <h2 className="mb-1.5 px-1 text-[15px] text-[#8e8e93]">Platby</h2>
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
        <section className="mt-2">
          <button type="button" className="min-h-11 px-1 text-[15px] font-semibold text-[#007AFF]" onClick={() => setMergedOpen((open) => !open)}>
            Sloučené platby ({merged.length})
          </button>
          {mergedOpen && (
          <div className="surface overflow-hidden">
            {merged.map((payment) => {
              const other = state.transactions.find((row) => row.id === payment.duplicate_of);
              return (
                <div key={payment.id} className="border-b border-black/[0.04] px-4 py-3 last:border-b-0">
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-[15px] font-semibold">{shortPlace(payment.merchant) || "Platba"}</p>
                    <MoneyAmount amount={payment.amount} currency={payment.currency} bookedAt={payment.booked_at} />
                  </div>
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
          )}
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
  const role = paymentRole(payment, state.settings.categories);
  const mark = role === "transfer"
    ? state.settings.categories.find((item) => item.id === "prevod") ?? TRANSFER_CATEGORY
    : category;
  const meta = [
    formatListDate(payment.booked_at, now),
    paymentRoleLabel(role, category?.label, { incomeDetail: incomeDetailLabel(payment, state.settings.categories) }),
    payment.account ?? (payment.card_last4 ? `karta ${payment.card_last4}` : "Účet"),
  ].join(" · ");
  return (
    <button
      type="button"
      onClick={() => onOpen(payment.id)}
      className="press flex min-h-11 w-full items-center gap-3 border-b border-black/[0.04] px-4 py-2.5 text-left last:border-b-0"
    >
      {mark ? <CategoryMark category={mark} /> : <span className="h-9 w-9 shrink-0 rounded-[12px] bg-[#f2f2f7]" />}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[16px] font-semibold text-[#1c1c1e]">
          {shortPlace(payment.merchant) || "Platba"}
        </span>
        <span className="mt-0.5 block text-[13px] leading-4 text-[#8e8e93]">{meta}</span>
      </span>
      <span className="shrink-0">
        <MoneyAmount
          amount={payment.amount}
          currency={payment.currency}
          bookedAt={payment.booked_at}
          direction={payment.direction}
          transfer={role === "transfer" || payment.category === "prevod" || category?.parent_id === "prevod"}
        />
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
