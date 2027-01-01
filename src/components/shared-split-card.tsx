"use client";

import { useEffect, useMemo, useState } from "react";
import { pragueMonthKey } from "@/lib/format";
import { loadRecurringPayments } from "@/lib/recurring-load";
import {
  overviewSplitLine,
  sharedExpenseRows,
  sharedExpenseTotal,
  sharedSplitOf,
  splitByIncome,
  suggestedMyIncome,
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
  const settings = sharedSplitOf(state);
  const month = pragueMonthKey(now);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    void loadRecurringPayments(signedIn).then((rows) => {
      if (!cancelled) setRecurring(rows);
    });
    return () => {
      cancelled = true;
    };
  }, [active, signedIn]);

  const line = useMemo(() => {
    const hint = suggestedMyIncome(state, month, settings.incomeMode, fx);
    const myIncome = settings.myIncomeOverride ?? hint.amount;
    const total = sharedExpenseTotal(sharedExpenseRows(recurring, settings));
    const result = myIncome != null && settings.partnerIncome != null ? splitByIncome(myIncome, settings.partnerIncome, total) : null;
    return overviewSplitLine(settings.myName, settings.partnerName, result);
  }, [fx, month, recurring, settings, state]);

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
