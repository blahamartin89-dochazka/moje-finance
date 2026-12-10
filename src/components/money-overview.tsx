"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "./ui/button";
import { Sheet, SheetContent } from "./ui/sheet";
import { useBtcPrice } from "./use-btc-price";
import { formatCzechDate } from "@/lib/cz-money";
import { formatKc } from "@/lib/format";
import { bitcoinReport, type CryptoHolding, type CryptoTrade } from "@/lib/crypto-trades";
import { newestSnapshot, type SnapshotStamp } from "@/lib/t212-tax";
import { getSupabase } from "@/lib/supabase";
import {
  ACCOUNT_IDS,
  ACCOUNT_LABELS,
  FREE_RESERVE_CZK,
  balanceIsStale,
  bitcoinValueCzk,
  latestBalance,
  parseSignedCrowns,
  reserveProgress,
  sumKnown,
  type AccountBalance,
  type AccountId,
} from "@/lib/wealth";

const BALANCE_COLUMNS = "account,balance_czk,taken_at,created_at";

export function MoneyOverview({
  now,
  signedIn,
  active,
  snapshots,
  trades,
  cryptoHoldings,
  month,
  bitcoinMonthCzk,
  onOpenInvestice,
}: {
  now: Date;
  signedIn: boolean;
  active: boolean;
  snapshots: SnapshotStamp[];
  trades: CryptoTrade[];
  cryptoHoldings: CryptoHolding[];
  month: string;
  bitcoinMonthCzk: number;
  onOpenInvestice: () => void;
}) {
  const balances = useAccountBalances(active && signedIn);
  const price = useBtcPrice();
  const report = bitcoinReport(trades, cryptoHoldings, month);
  const bitcoinCzk = bitcoinValueCzk(report.holdingBtc, price?.czk ?? null);
  const [editing, setEditing] = useState<AccountId | null>(null);

  const lines = ACCOUNT_IDS.map((account) => {
    const row = latestBalance(balances.rows, account);
    return { account, row };
  });
  const cash = newestSnapshot(snapshots, "hotovost_t212");
  const shares = newestSnapshot(snapshots, "akcie");
  const free = sumKnown([...lines.map((line) => line.row?.balance_czk ?? null), cash?.value_czk ?? null]);
  const invested = sumKnown([shares?.value_czk ?? null, bitcoinCzk]);
  const wealth = sumKnown([free, invested]);
  const progress = reserveProgress(free);

  return (
    <section className="surface mt-4 px-4 py-4">
      <h2 className="text-[15px] font-semibold text-[#8e8e93]">Kolik mám</h2>
      <div className="mt-2">
        {lines.map((line) => (
          <AccountLine
            key={line.account}
            account={line.account}
            amount={line.row?.balance_czk ?? null}
            updatedAt={line.row?.taken_at ?? null}
            now={now}
            onEdit={() => setEditing(line.account)}
          />
        ))}
        <AmountLine label="Trading 212 hotovost" amount={cash?.value_czk ?? null} updatedAt={cash?.taken_at ?? cash?.created_at ?? null} now={now} />
      </div>
      <p className="mt-3 flex min-h-11 items-center justify-between gap-3 text-[16px] font-bold">
        <span>Volné peníze celkem</span>
        <span className="tabular-nums">{money(free)}</span>
      </p>
      <div className="mt-1">
        <p className="text-[13px] font-medium text-[#8e8e93]">Rezerva</p>
        <p className="mt-1 text-[15px] font-semibold tabular-nums">
          {free == null ? "—" : formatKc(free, false)} z {formatKc(FREE_RESERVE_CZK)}
        </p>
        <div
          className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#e5e5ea]"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={FREE_RESERVE_CZK}
          aria-valuenow={free == null ? 0 : Math.round(free)}
          aria-label="Rezerva"
        >
          <div className="h-full rounded-full bg-[#34C759]" style={{ width: `${progress * 100}%` }} />
        </div>
      </div>

      <button type="button" onClick={onOpenInvestice} className="mt-4 flex min-h-11 w-full items-center text-left text-[15px] font-semibold text-[#007AFF]">
        Investice
      </button>
      <AmountLine label="Akcie a ETF" amount={shares?.value_czk ?? null} updatedAt={shares?.taken_at ?? shares?.created_at ?? null} now={now} />
      <AmountLine
        label="Bitcoin"
        amount={bitcoinCzk}
        updatedAt={report.holdingAsOf}
        now={now}
        detail={bitcoinMonthCzk > 0 ? `tento měsíc ${formatKc(bitcoinMonthCzk)}` : undefined}
      />
      <p className="mt-3 flex min-h-11 items-center justify-between gap-3 border-t border-black/[0.06] text-[17px] font-bold">
        <span>Majetek celkem</span>
        <span className="tabular-nums">{money(wealth)}</span>
      </p>

      <Sheet open={editing != null} onOpenChange={(open) => !open && setEditing(null)}>
        <SheetContent title={editing ? ACCOUNT_LABELS[editing] : "Účet"} description="Nový zůstatek. Starší řádek zůstane.">
          {editing && (
            <BalanceForm
              signedIn={signedIn}
              onSaved={() => {
                setEditing(null);
                void balances.refresh();
              }}
              account={editing}
            />
          )}
        </SheetContent>
      </Sheet>
    </section>
  );
}

function AccountLine({
  account,
  amount,
  updatedAt,
  now,
  onEdit,
}: {
  account: AccountId;
  amount: number | null;
  updatedAt: string | null;
  now: Date;
  onEdit: () => void;
}) {
  if (account === "revolut") {
    return (
      <button type="button" onClick={onEdit} className="flex min-h-11 w-full items-center justify-between gap-3 py-1 text-left">
        <LineText label={ACCOUNT_LABELS[account]} updatedAt={updatedAt} now={now} />
        <span className="flex items-center gap-2">
          <span className="text-[17px] font-semibold tabular-nums">{money(amount)}</span>
          <span className="text-[14px] font-semibold text-[#007AFF]">Upravit</span>
        </span>
      </button>
    );
  }
  return (
    <div className="flex min-h-11 items-center justify-between gap-3 py-1">
      <LineText label={ACCOUNT_LABELS[account]} updatedAt={updatedAt} now={now} />
      <span className="flex items-center gap-2">
        <span className="text-[17px] font-semibold tabular-nums">{money(amount)}</span>
        <button type="button" onClick={onEdit} className="min-h-11 px-1 text-[14px] font-semibold text-[#007AFF]">
          Upravit
        </button>
      </span>
    </div>
  );
}

function AmountLine({
  label,
  amount,
  updatedAt,
  now,
  detail,
}: {
  label: string;
  amount: number | null;
  updatedAt: string | null;
  now: Date;
  detail?: string;
}) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3 py-1">
      <LineText label={label} updatedAt={updatedAt} now={now} detail={detail} />
      <span className="text-[17px] font-semibold tabular-nums">{money(amount)}</span>
    </div>
  );
}

function LineText({ label, updatedAt, now, detail }: { label: string; updatedAt: string | null; now: Date; detail?: string }) {
  const stale = balanceIsStale(updatedAt, now);
  return (
    <span className="min-w-0">
      <span className="block text-[16px] font-semibold">{label}</span>
      <span className={`block text-[12px] ${stale ? "text-[#ff9f0a]" : "text-[#8e8e93]"}`}>
        {updatedAt ? `aktualizováno ${formatCzechDate(updatedAt)}` : "aktualizováno —"}
        {detail ? ` · ${detail}` : ""}
      </span>
    </span>
  );
}

function BalanceForm({ account, signedIn, onSaved }: { account: AccountId; signedIn: boolean; onSaved: () => void }) {
  const [text, setText] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  async function save() {
    if (!signedIn) {
      setMessage("Nejdřív se přihlas.");
      return;
    }
    const balance = parseSignedCrowns(text);
    if (balance == null) {
      setMessage("Napiš částku.");
      return;
    }
    const supabase = getSupabase();
    if (!supabase) return;
    setSaving(true);
    const inserted = await supabase.from("finance_account_balances").insert({
      account,
      balance_czk: balance,
      taken_at: new Date().toISOString(),
      source: "manual",
    });
    setSaving(false);
    if (inserted.error) {
      setMessage("Zůstatek se nepodařilo zapsat.");
      return;
    }
    onSaved();
  }

  return (
    <div>
      <input
        value={text}
        onChange={(event) => setText(event.target.value)}
        inputMode="decimal"
        aria-label="Zůstatek v Kč"
        placeholder="0"
        className="h-16 w-full bg-transparent text-center text-[40px] leading-none font-bold tracking-[-0.03em] outline-none"
      />
      <Button type="button" className="mt-3 w-full" disabled={saving} onClick={() => void save()}>
        {saving ? "Zapisuji…" : "Uložit"}
      </Button>
      {message && <p className="mt-2 text-[13px] text-[#8e8e93]">{message}</p>}
    </div>
  );
}

function useAccountBalances(enabled: boolean) {
  const [rows, setRows] = useState<AccountBalance[]>([]);
  const refresh = useCallback(async () => {
    const supabase = getSupabase();
    if (!supabase) {
      setRows([]);
      return;
    }
    const result = await supabase.from("finance_account_balances").select(BALANCE_COLUMNS);
    if (result.error || !result.data) {
      setRows([]);
      return;
    }
    setRows(
      result.data.map((row) => ({
        account: String(row.account),
        balance_czk: Number(row.balance_czk),
        taken_at: String(row.taken_at),
        created_at: String(row.created_at),
      })),
    );
  }, []);

  useEffect(() => {
    if (!enabled) {
      setRows([]);
      return;
    }
    void refresh();
  }, [enabled, refresh]);

  return { rows, refresh };
}

function money(value: number | null): string {
  return value == null || Number.isNaN(value) ? "—" : formatKc(value);
}
