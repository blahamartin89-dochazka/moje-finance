"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Eye, EyeOff, RefreshCw } from "lucide-react";
import { formatKc, monthHeading, pragueMonthKey, pragueYmd, shiftMonth } from "@/lib/format";
import { type HoldingSnapshot } from "@/lib/investments";
import { categoryTotals, incomeReceived, spentInMonth } from "@/lib/select";
import { nextPayday, obligationsUntilPayday } from "@/lib/spend-check";
import { useFx, useFxRefresh } from "./fx-provider";
import { useBitcoinBook } from "./use-bitcoin";
import { MoneyOverview, type MoneyPicture } from "./money-overview";
import { SpendCard } from "./spend-card";
import { ScoreCard } from "./score-card";
import { DebtDetailSheet } from "./debt-detail-sheet";
import { financeScore } from "@/lib/score";
import { TrendChart } from "./trend-chart";
import { MonthSummaryCard } from "./month-summary-card";
import { SpendDonutCard } from "./spend-donut-card";
import { PayOverviewCard } from "./pay-overview-card";
import { SharedSplitCard } from "./shared-split-card";
import { usePayTotals } from "./pay-screen";
import { overviewRefreshNote, statusFromQueryError, waitAtLeast, type PaymentsRefreshResult, type RefreshNote } from "@/lib/refresh-feedback";
import { getSupabase } from "@/lib/supabase";
import type { AppState } from "@/lib/types";

export function HomeScreen({
  state,
  now,
  signedIn,
  active,
  hideAmounts,
  onToggleAmounts,
  onOpenPlatby,
  onOpenInvestice,
  onOpenCategory,
  onOpenCoPlatím,
  onOpenSharedSplit,
  onRefreshData,
}: {
  state: AppState;
  now: Date;
  signedIn: boolean;
  active: boolean;
  hideAmounts: boolean;
  onToggleAmounts: () => void;
  onOpenPlatby: () => void;
  onOpenInvestice: () => void;
  onOpenCategory: (id: string) => void;
  onOpenCoPlatím: () => void;
  onOpenSharedSplit: () => void;
  onRefreshData: () => Promise<PaymentsRefreshResult>;
}) {
  const [holdings, setHoldings] = useState<HoldingSnapshot[]>([]);
  const [reloadKey, setReloadKey] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [refreshNote, setRefreshNote] = useState<RefreshNote | null>(null);
  const [picture, setPicture] = useState<MoneyPicture | null>(null);
  const [debtsOpen, setDebtsOpen] = useState(false);
  const [overviewMonth, setOverviewMonth] = useState(() => pragueMonthKey(now));
  const refreshFx = useFxRefresh();

  const loadHoldings = useCallback(async () => {
    if (!signedIn) {
      setHoldings([]);
      return true;
    }
    const supabase = getSupabase();
    if (!supabase) return true;
    const session = await supabase.auth.getSession();
    if (!session.data.session) return true;
    const { data, error } = await supabase.from("finance_holdings_snapshots").select("kind,taken_at,value_czk,created_at");
    if (error) return statusFromQueryError(error) === "ok";
    if (!data) return false;
    setHoldings(
      (data as Array<HoldingSnapshot & { value_czk: number | string }>).map((row) => ({
        kind: row.kind,
        taken_at: String(row.taken_at).slice(0, 10),
        created_at: row.created_at,
        value_czk: Number(row.value_czk) || 0,
      })),
    );
    return true;
  }, [signedIn]);

  useEffect(() => {
    if (!active) return;
    void loadHoldings();
  }, [active, loadHoldings, reloadKey]);

  const fx = useFx();
  const month = pragueMonthKey(now);
  const income = incomeReceived(state, month, fx);
  const spent = spentInMonth(state, month, fx);
  const overviewIncome = incomeReceived(state, overviewMonth, fx);
  const overviewSpent = spentInMonth(state, overviewMonth, fx);
  const ranked = categoryTotals(state, overviewMonth, fx).filter((item) => item.total > 0);
  const payTotals = usePayTotals(signedIn, active, reloadKey);
  const bitcoin = useBitcoinBook(active && signedIn, reloadKey);
  const onPicture = useCallback((next: MoneyPicture) => setPicture(next), []);

  const payday = nextPayday(state.transactions, now);
  const obligations = useMemo(() => {
    if (!picture) return { total: 0, horizonDays: 30 };
    return obligationsUntilPayday(picture.recurring, picture.installments, now, payday);
  }, [picture, now, payday]);

  async function refreshAll() {
    if (refreshing) return;
    setRefreshing(true);
    setRefreshNote(null);
    const started = Date.now();
    try {
      const [syncResult, holdingsOk, bitcoinOk] = await Promise.all([
        onRefreshData(),
        loadHoldings(),
        bitcoin.refresh(),
        refreshFx().then(() => true),
      ]);
      await waitAtLeast(started);
      const at = new Date();
      if (syncResult.status === "offline" || syncResult.status === "denied" || !holdingsOk || !bitcoinOk) {
        setRefreshNote(overviewRefreshNote(syncResult.status === "denied" ? "denied" : "offline", at));
        return;
      }
      setReloadKey((key) => key + 1);
      setUpdatedAt(at);
      setRefreshNote(
        overviewRefreshNote(syncResult.status, at, {
          added: syncResult.added,
          revolutAdded: syncResult.revolutAdded,
          revolutError: syncResult.revolutError,
        }),
      );
    } catch {
      await waitAtLeast(started);
      setRefreshNote(overviewRefreshNote("offline", new Date()));
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <div className="px-5 pt-[max(16px,env(safe-area-inset-top))] pb-8">
      <header className="mb-3 flex items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] leading-none font-bold tracking-[-0.03em]">Přehled</h1>
          <p className="mt-1 text-[13px] font-medium text-[#8e8e93]">{monthHeading(pragueMonthKey(now), now)}</p>
        </div>
        <button
          type="button"
          aria-label={hideAmounts ? "Zobrazit částky" : "Skrýt částky"}
          onClick={onToggleAmounts}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white text-[#007AFF]"
        >
          {hideAmounts ? <Eye size={22} /> : <EyeOff size={22} />}
        </button>
      </header>

      <button
        type="button"
        onClick={() => void refreshAll()}
        disabled={refreshing}
        aria-busy={refreshing}
        className="flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-white text-[16px] font-semibold text-[#007AFF] disabled:opacity-60"
      >
        <RefreshCw size={18} className={refreshing ? "animate-spin" : ""} />
        {refreshing ? "Aktualizuju…" : "Aktualizovat"}
      </button>
      <p className={`mt-1 text-center text-[12px] ${refreshNote?.tone === "error" ? "text-[#ff3b30]" : "text-[#8e8e93]"}`} role="status">
        {refreshNote
          ? refreshNote.text
          : updatedAt
            ? overviewRefreshNote("ok", updatedAt).text
            : "Zůstatky, platby (včetně Revolutu), investice a kurzy"}
      </p>

      <MonthSummaryCard
        month={overviewMonth}
        income={overviewIncome}
        spent={overviewSpent}
        budget={state.settings.living_budget}
        onMonth={(delta) => setOverviewMonth((current) => shiftMonth(current, delta))}
      />

      <SpendDonutCard rows={ranked} total={overviewSpent} onOpenCategory={onOpenCategory} />

      <PayOverviewCard
        monthly={payTotals.monthly}
        yearly={payTotals.yearly}
        pending={payTotals.pending}
        onOpen={onOpenCoPlatím}
      />

      <SharedSplitCard
        state={state}
        now={now}
        signedIn={signedIn}
        active={active}
        onOpen={onOpenSharedSplit}
      />

      <SpendCard
        totalCash={picture?.bankCash ?? null}
        obligations={obligations.total}
        payday={payday}
        now={now}
        pending={picture?.pending ?? false}
      />

      <ScoreCard
        freeCash={picture?.freeCash ?? null}
        bankCash={picture?.bankCash ?? null}
        income={income}
        spent={spent}
        livingBudget={state.settings.living_budget}
        invested={picture?.invested ?? null}
        owed={picture?.debtsKnown ? picture.owed : null}
        debts={picture?.debts ?? []}
        installments={picture?.installments ?? []}
        onOpenDebts={() => setDebtsOpen(true)}
      />

      <div className="mt-3">
        <MoneyOverview
          now={now}
          signedIn={signedIn}
          active={active}
          snapshots={holdings}
          transactions={state.transactions}
          trades={bitcoin.trades}
          cryptoHoldings={bitcoin.holdings}
          month={month}
          reloadKey={reloadKey}
          onPicture={onPicture}
          onOpenInvestice={onOpenInvestice}
          onOpenDebts={() => setDebtsOpen(true)}
          chart={
            <TrendChart
              balances={picture?.balances ?? []}
              snapshots={holdings}
              today={pragueYmd(now)}
              liveCash={picture?.bankCash ?? null}
              liveInvestments={picture?.bitcoinCzk ?? null}
              btcOnlyToday={picture?.bitcoinCzk != null}
            />
          }
        />
      </div>

      <button type="button" onClick={onOpenPlatby} className="mt-3 min-h-11 w-full px-1 text-left text-[13px] text-[#8e8e93]">
        Tento měsíc přišlo {formatKc(income)} · utraceno {formatKc(spent)}
      </button>

      <DebtDetailSheet
        open={debtsOpen}
        onOpenChange={setDebtsOpen}
        debts={picture?.debts ?? []}
        installments={picture?.installments ?? []}
        score={financeScore({
          freeCash: picture?.freeCash ?? null,
          bankCash: picture?.bankCash ?? null,
          income,
          spent,
          livingBudget: state.settings.living_budget,
          invested: picture?.invested ?? null,
          owed: picture?.debtsKnown ? picture.owed : null,
        }).pillars.find((pillar) => pillar.id === "dluhy")?.score ?? null}
        owed={picture?.debtsKnown ? picture.owed : null}
        signedIn={signedIn}
        onChanged={() => setReloadKey((key) => key + 1)}
      />
    </div>
  );
}
