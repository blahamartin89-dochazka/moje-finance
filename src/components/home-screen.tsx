"use client";

import { useEffect, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { formatCrown, formatKc, monthHeading, pragueMonthKey } from "@/lib/format";
import { reserveBreakdown } from "@/lib/reserve";
import { formatPragueStamp } from "@/lib/cz-money";
import { latestHolding, type HoldingSnapshot } from "@/lib/investments";
import { newestSnapshot } from "@/lib/t212-tax";
import { categoryTotals, incomeReceived, spentInMonth, spentMeta } from "@/lib/select";
import { useFx } from "./fx-provider";
import { useBitcoinBook } from "./use-bitcoin";
import { bitcoinReport } from "@/lib/crypto-trades";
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
  onOpenVyplata,
  onOpenInvestice,
  onOpenCategory,
}: {
  state: AppState;
  now: Date;
  signedIn: boolean;
  active: boolean;
  hideAmounts: boolean;
  onToggleAmounts: () => void;
  onOpenPlatby: () => void;
  onOpenVyplata: () => void;
  onOpenInvestice: () => void;
  onOpenCategory: (id: string) => void;
}) {
  const [holdings, setHoldings] = useState<HoldingSnapshot[]>([]);

  useEffect(() => {
    if (!active || !signedIn) {
      setHoldings([]);
      return;
    }
    const supabase = getSupabase();
    if (!supabase) return;
    let cancelled = false;
    void supabase
      .from("finance_holdings_snapshots")
      .select("kind,taken_at,value_czk,created_at")
      .then(({ data, error }) => {
        if (cancelled || error || !data) return;
        setHoldings(
          (data as Array<HoldingSnapshot & { value_czk: number | string }>).map((row) => ({
            kind: row.kind,
            taken_at: String(row.taken_at).slice(0, 10),
            created_at: row.created_at,
            value_czk: Number(row.value_czk) || 0,
          })),
        );
      });
    return () => {
      cancelled = true;
    };
  }, [active, signedIn]);

  const fx = useFx();
  const month = pragueMonthKey(now);
  const income = incomeReceived(state, month, fx);
  const spent = spentInMonth(state, month, fx);
  const spentInfo = spentMeta(state, month, fx);
  const left = Math.round(state.settings.living_budget - spent);
  const tradingCash = latestHolding(holdings, "hotovost_t212");
  const akcie = newestSnapshot(holdings, "akcie");
  const t212Cash = newestSnapshot(holdings, "hotovost_t212");
  const krypto = newestSnapshot(holdings, "krypto");
  const invested = (akcie?.value_czk ?? 0) + (t212Cash?.value_czk ?? 0) + (krypto?.value_czk ?? 0);
  const updatedAt = [akcie, t212Cash, krypto]
    .map((row) => row?.created_at)
    .filter((value): value is string => Boolean(value))
    .sort()
    .at(-1);
  const reserve = reserveBreakdown(state.settings.reserve_current, tradingCash ? tradingCash.value_czk : null, state.settings.reserve_target);
  const reserveRatio = reserve.target > 0 ? Math.max(0, Math.min(1, reserve.total / reserve.target)) : 0;
  const bitcoin = useBitcoinBook(active && signedIn);
  const bitcoinMonth = bitcoinReport(bitcoin.trades, bitcoin.holdings, month).monthBuyCzk;
  const top = categoryTotals(state, month, fx).filter((item) => item.total !== 0).slice(0, 3);

  return (
    <div className="px-5 pt-[max(16px,env(safe-area-inset-top))] pb-8">
      <header className="mb-5 flex items-end justify-between gap-3">
        <div>
          <p className="text-[13px] font-medium text-[#8e8e93]">{monthHeading(month, now)}</p>
          <h1 className="mt-1 text-[34px] leading-none font-bold tracking-[-0.03em]">Přehled</h1>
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

      <div className="surface overflow-hidden">
        <StatButton label="Kolik přišlo" value={formatCrown(income, spentInfo.approx)} onClick={onOpenVyplata} />
        <StatButton label="Kolik utraceno" value={formatCrown(spent, spentInfo.approx)} detail={spentInfo.pending ? "kurz se načítá" : undefined} onClick={onOpenPlatby} />
        <StatButton
          label="Kolik zbývá"
          value={formatCrown(left, spentInfo.approx)}
          detail={left < 0 ? `přes plán o ${formatKc(-left)}` : `z plánu ${formatKc(state.settings.living_budget)}`}
          tone={left < 0 ? "bad" : "ok"}
          onClick={onOpenPlatby}
        />
      </div>

      <button type="button" onClick={onOpenVyplata} className="surface mt-3 w-full px-4 py-3 text-left">
        <p className="text-[13px] font-medium text-[#8e8e93]">Rezerva</p>
        <p className="mt-1 text-[22px] leading-none font-bold tabular-nums">
          {formatKc(reserve.total)} z {formatKc(reserve.target)}
        </p>
        <span className="mt-3 block h-2 overflow-hidden rounded-full bg-[#e5e5ea]">
          <span className="block h-full rounded-full bg-[#34C759]" style={{ width: `${reserveRatio * 100}%` }} />
        </span>
      </button>

      <button type="button" onClick={onOpenInvestice} className="surface mt-3 w-full px-4 py-4 text-left">
        <p className="text-[13px] font-medium text-[#8e8e93]">Investice</p>
        <p className="mt-1 text-[28px] leading-none font-bold tabular-nums">{formatKc(invested)}</p>
        <ul className="mt-3 space-y-1">
          <BalanceLine label="Akcie" value={akcie?.value_czk} />
          <BalanceLine label="Hotovost T212" value={t212Cash?.value_czk} />
          <BalanceLine label="Krypto" value={krypto?.value_czk} />
        </ul>
        <p className="mt-2 text-[13px] text-[#8e8e93]">{updatedAt ? `aktualizováno ${formatPragueStamp(updatedAt)}` : "zatím nezapsáno"}</p>
        {bitcoinMonth > 0 && <p className="mt-1 text-[13px] text-[#3a3a3c]">Bitcoin tento měsíc: {formatKc(bitcoinMonth)}</p>}
      </button>

      {top.length > 0 && (
        <div className="surface mt-3 overflow-hidden">
          <p className="px-4 pt-3 text-[13px] font-medium text-[#8e8e93]">Nejvíc tenhle měsíc</p>
          {top.map(({ category, total, approx, pending }) => (
            <button
              key={category.id}
              type="button"
              onClick={() => onOpenCategory(category.id)}
              className="flex min-h-11 w-full items-center justify-between gap-3 px-4 py-2.5 text-left"
            >
              <span className="text-[16px] font-semibold">{category.label}</span>
              <span className="font-semibold tabular-nums">{formatCrown(total, approx)}{pending ? " · kurz se načítá" : ""}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function StatButton({
  label,
  value,
  detail,
  tone = "ok",
  onClick,
}: {
  label: string;
  value: string;
  detail?: string;
  tone?: "ok" | "bad";
  onClick: () => void;
}) {
  return (
    <button type="button" onClick={onClick} className="flex min-h-11 w-full items-center justify-between gap-3 border-b border-black/[0.04] px-4 py-3 text-left last:border-b-0">
      <span>
        <span className="block text-[13px] font-medium text-[#8e8e93]">{label}</span>
        {detail && <span className={`mt-0.5 block text-[13px] ${tone === "bad" ? "text-[#ff3b30]" : "text-[#8e8e93]"}`}>{detail}</span>}
      </span>
      <span className={`text-[22px] leading-none font-bold tabular-nums ${tone === "bad" ? "text-[#ff3b30]" : ""}`}>{value}</span>
    </button>
  );
}

function BalanceLine({ label, value }: { label: string; value: number | undefined }) {
  return (
    <li className="flex items-baseline justify-between gap-3 text-[15px]">
      <span className="text-[#3a3a3c]">{label}</span>
      <span className="shrink-0 font-semibold tabular-nums">{value == null ? "nezapsáno" : formatKc(value)}</span>
    </li>
  );
}
