"use client";

import { useEffect, useMemo, useState } from "react";
import { pragueMonthKey } from "@/lib/format";
import { loadSharedDebts } from "@/lib/debts-load";
import { loadRecurringPayments } from "@/lib/recurring-load";
import {
  overviewSplitLine,
  settleShared,
  sharedExpenseRows,
  sharedSplitOf,
  suggestedMyIncome,
  type SharedDebtItem,
} from "@/lib/shared-split";
import type { RecurringPayRow } from "@/lib/pay-groups";
import type { AppState } from "@/lib/types";
import { useFx } from "./fx-provider";

export function SharedSplitCard({
  state,
  now,
  signedIn,
  active,
  onOpen,
}: {
  state: AppState;
  now: Date;
  signedIn: boolean;
  active: boolean;
  onOpen: () => void;
}) {
  const fx = useFx();
  const [recurring, setRecurring] = useState<RecurringPayRow[]>([]);
  const [debts, setDebts] = useState<SharedDebtItem[]>([]);
  const settings = sharedSplitOf(state);
  const month = pragueMonthKey(now);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    void Promise.all([loadRecurringPayments(signedIn), loadSharedDebts(signedIn)]).then(([payRows, debtRows]) => {
      if (cancelled) return;
      setRecurring(payRows);
      setDebts(debtRows);
    });
    return () => {
      cancelled = true;
    };
  }, [active, signedIn]);

  const line = useMemo(() => {
    const hint = suggestedMyIncome(state, month, settings.incomeMode, fx);
    const myIncome = settings.myIncomeOverride ?? hint.amount;
    const result =
      myIncome != null && settings.partnerIncome != null
        ? settleShared(myIncome, settings.partnerIncome, sharedExpenseRows(recurring, debts, settings))
        : null;
    return overviewSplitLine(settings.myName, settings.partnerName, result);
  }, [debts, fx, month, recurring, settings, state]);

  return (
    <button
      type="button"
      data-testid="shared-split-card"
      onClick={onOpen}
      className="press surface mt-3 flex min-h-[72px] w-full items-center justify-between gap-3 px-4 py-4 text-left"
    >
      <span>
        <span className="block text-[15px] leading-5 font-semibold tabular-nums">{line}</span>
      </span>
      <span className="text-[22px] text-[#c7c7cc]" aria-hidden>
        ›
      </span>
    </button>
  );
}
