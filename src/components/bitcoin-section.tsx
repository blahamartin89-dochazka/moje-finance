"use client";

import { useEffect, useState } from "react";
import { Button } from "./ui/button";
import { Sheet, SheetContent } from "./ui/sheet";
import { fetchBtcCzk, readCachedBtcPrice, writeCachedBtcPrice, type BtcPrice } from "@/lib/btc-price";
import {
  bitcoinReport,
  formatHoldingAmount,
  formatTradeAmount,
  monthBuyLine,
  type CryptoHolding,
  type CryptoTrade,
  type HistoryYear,
} from "@/lib/crypto-trades";
import { formatKc, pragueParts } from "@/lib/format";
import { getSupabase } from "@/lib/supabase";

export function BitcoinSection({
  trades,
  holdings,
  month,
  signedIn,
  onSaved,
}: {
  trades: CryptoTrade[];
  holdings: CryptoHolding[];
  month: string;
  signedIn: boolean;
  onSaved: () => void;
}) {
  const report = bitcoinReport(trades, holdings, month);
  const price = useBtcPrice();
  const value = price && report.holdingBtc > 0 ? Math.round(report.holdingBtc * price.czk) : null;
  const progress = report.salesLimitCzk > 0 ? Math.min(1, Math.max(0, report.salesYearCzk / report.salesLimitCzk)) : 0;

  return (
    <section className="surface mb-3 px-4 py-4">
      <h2 className="text-[15px] font-semibold text-[#8e8e93]">Bitcoin</h2>
      <p className="mt-1 text-[28px] leading-none font-bold tracking-[-0.03em] tabular-nums">Máš {formatHoldingAmount(report.holdingBtc)}</p>
      {value != null && <p className="mt-2 text-[22px] leading-none font-semibold tabular-nums">≈ {formatKc(value)}</p>}
      {report.holdingLine && <p className="mt-2 text-[13px] text-[#8e8e93]">{report.holdingLine}</p>}

      <p className="mt-4 text-[15px]">{monthBuyLine(report.monthBuyCzk, report.monthBuyBtc)}</p>
      <div className="mt-3">
        <p className="text-[15px]">
          Letos prodáno: {formatKc(report.salesYearCzk)} z limitu {formatKc(report.salesLimitCzk)}
        </p>
        <div
          className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#e5e5ea]"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={report.salesLimitCzk}
          aria-valuenow={Math.round(report.salesYearCzk)}
          aria-label="Prodeje letos z limitu"
        >
          <div className="h-full rounded-full bg-[#007AFF]" style={{ width: `${progress * 100}%` }} />
        </div>
      </div>
      {report.averageCzk != null && (
        <p className="mt-3 text-[13px] text-[#8e8e93]">Průměr nákupu přes Anycoin: {formatKc(report.averageCzk)}</p>
      )}

      <TradeHistory years={report.history} />
      <CorrectionForm signedIn={signedIn} onSaved={onSaved} />
    </section>
  );
}

function TradeHistory({ years }: { years: HistoryYear[] }) {
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState<string | null>(null);

  return (
    <>
      <button type="button" className="mt-3 flex min-h-11 w-full items-center text-[15px] font-semibold text-[#007AFF]" onClick={() => setOpen(true)}>
        Historie obchodů
      </button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent title="Historie obchodů" description="Roky jsou sbalené. Klepnutím se otevře seznam.">
          {years.length === 0 && <p className="text-[15px] text-[#8e8e93]">Zatím žádný obchod.</p>}
          <div className="divide-y divide-black/[0.06]">
            {years.map((group) => {
              const expanded = year === group.year;
              return (
                <div key={group.year}>
                  <button
                    type="button"
                    className="flex min-h-11 w-full items-center text-left text-[15px]"
                    aria-expanded={expanded}
                    onClick={() => setYear(expanded ? null : group.year)}
                  >
                    {group.year} · dokoupeno {formatKc(group.buyCzk)} · prodáno {formatKc(group.sellCzk)}
                  </button>
                  {expanded && (
                    <ul className="pb-2">
                      {group.trades.map((row) => (
                        <li key={row.id} className="flex min-h-11 items-center justify-between gap-3 text-[15px] tabular-nums">
                          <span className="w-14 shrink-0 text-[#8e8e93]">{formatShortDay(row.traded_at)}</span>
                          <span className="min-w-0 flex-1 font-semibold">{formatTradeAmount(row)}</span>
                          <span className="shrink-0">{formatKc(row.price_czk)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

function useBtcPrice(): BtcPrice | null {
  const [price, setPrice] = useState<BtcPrice | null>(null);
  useEffect(() => {
    const storage = window.localStorage;
    const cached = readCachedBtcPrice(storage);
    if (cached) setPrice(cached);
    let cancelled = false;
    void fetchBtcCzk()
      .then((czk) => {
        if (cancelled || czk == null) return;
        const next = { czk, at: new Date().toISOString() };
        writeCachedBtcPrice(storage, next);
        setPrice(next);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  return price;
}

function CorrectionForm({ signedIn, onSaved }: { signedIn: boolean; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  async function save() {
    if (!signedIn) {
      setMessage("Nejdřív se přihlas.");
      return;
    }
    const quantity = Number(text.replace(/\s/g, "").replace(",", "."));
    if (!Number.isFinite(quantity) || quantity < 0) {
      setMessage("Napiš množství BTC.");
      return;
    }
    const supabase = getSupabase();
    if (!supabase) return;
    setSaving(true);
    const inserted = await supabase.from("finance_crypto_holdings").insert({
      asset: "BTC",
      quantity,
      as_of: new Date().toISOString(),
    });
    setSaving(false);
    if (inserted.error) {
      setMessage("Stav se nepodařilo zapsat.");
      return;
    }
    setText("");
    setOpen(false);
    setMessage("");
    onSaved();
  }

  if (!open) {
    return (
      <button type="button" className="flex min-h-11 items-center text-[14px] font-semibold text-[#8e8e93]" onClick={() => setOpen(true)}>
        Upravit stav
      </button>
    );
  }
  return (
    <div className="mt-1">
      <p className="text-[13px] text-[#8e8e93]">Nepovinné. Nový řádek nahradí součet Trezoru a Anycoinu.</p>
      <input
        value={text}
        onChange={(event) => setText(event.target.value)}
        inputMode="decimal"
        aria-label="Množství BTC"
        placeholder="0,00"
        className="mt-2 h-11 w-full rounded-xl bg-[#f2f2f7] px-3 text-base"
      />
      <Button type="button" className="mt-2 w-full" disabled={saving} onClick={() => void save()}>
        {saving ? "Zapisuji…" : "Zapsat stav"}
      </Button>
      {message && <p className="mt-2 text-[13px] text-[#8e8e93]">{message}</p>}
    </div>
  );
}

function formatShortDay(iso: string): string {
  const parts = pragueParts(new Date(iso));
  return `${parts.day}. ${parts.month}.`;
}
