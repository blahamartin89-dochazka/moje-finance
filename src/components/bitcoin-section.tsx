"use client";

import { useEffect, useState } from "react";
import { Button } from "./ui/button";
import { fetchBtcCzk, readCachedBtcPrice, writeCachedBtcPrice, type BtcPrice } from "@/lib/btc-price";
import { bitcoinReport, formatBtc, type CryptoHolding, type CryptoTrade } from "@/lib/crypto-trades";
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
  const holding = report.corrected ? report.holdingBtc : report.computedBtc;
  const value = price && holding > 0 ? Math.round(holding * price.czk) : null;
  const gain = price && report.averageCzk != null && holding > 0 ? Math.round(holding * (price.czk - report.averageCzk)) : null;

  return (
    <section className="surface mb-3 px-4 py-4">
      <h2 className="text-[20px] font-bold">Bitcoin</h2>
      <p className="mt-1 text-[13px] text-[#8e8e93]">Nákupy a prodeje z Anycoinu. Platba z banky zůstává v Převodu.</p>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <Figure label="Dokoupeno tento měsíc" primary={formatKc(report.monthBuyCzk)} secondary={formatBtc(report.monthBuyBtc)} />
        <Figure label="Prodáno tento měsíc" primary={formatKc(report.monthSellCzk)} secondary={formatBtc(report.monthSellBtc)} />
        <Figure label="Celkem nakoupeno" primary={formatBtc(report.totalBuyBtc)} secondary={formatKc(report.totalBuyCzk)} />
        <Figure label="Průměrná nákupní cena" primary={report.averageCzk == null ? "—" : formatKc(report.averageCzk)} secondary="za 1 BTC" />
      </div>
      <p className="mt-3 text-[15px] font-semibold">
        Máš {formatBtc(report.computedBtc)}
        {report.corrected ? ` · opraveno na ${formatBtc(report.holdingBtc)}` : ""}
      </p>
      {report.referenceLine && <p className="mt-1 text-[13px] text-[#8e8e93]">{report.referenceLine}</p>}
      {value != null && (
        <p className="mt-1 text-[22px] leading-none font-bold tabular-nums">Hodnota teď ≈ {formatKc(value)}</p>
      )}
      {price && <p className="mt-1 text-[13px] text-[#8e8e93]">kurz z {formatClock(price.at)} · {formatKc(price.czk)} / BTC</p>}
      {gain != null && (
        <p className={`mt-1 text-[14px] font-semibold ${gain >= 0 ? "text-[#34C759]" : "text-[#ff3b30]"}`}>
          {gain >= 0 ? "Zisk" : "Ztráta"} oproti průměru ≈ {formatKc(Math.abs(gain))}
        </p>
      )}
      <p className="mt-3 text-[14px]">
        Prodeje letos: {formatKc(report.salesYearCzk)} z limitu {formatKc(report.salesLimitCzk)}
      </p>
      <ul className="mt-3 divide-y divide-black/[0.04]">
        {report.trades.length === 0 && <li className="py-2 text-[14px] text-[#8e8e93]">Zatím žádný obchod.</li>}
        {report.trades.map((row) => (
          <li key={row.id} className="flex items-baseline justify-between gap-3 py-2">
            <span className="min-w-0 text-[15px]">
              {row.side === "buy" ? "Nákup" : "Prodej"}
              <span className="mt-0.5 block text-[13px] text-[#8e8e93]">
                {formatDay(row.traded_at)}
                {row.freeAt ? ` · bez daně od ${formatYmd(row.freeAt)}` : ""}
              </span>
            </span>
            <span className="shrink-0 text-right text-[15px] font-semibold tabular-nums">
              {formatBtc(row.quantity)}
              <span className="block text-[13px] font-normal text-[#8e8e93]">{formatKc(row.price_czk)}</span>
            </span>
          </li>
        ))}
      </ul>
      <CorrectionForm signedIn={signedIn} onSaved={onSaved} />
    </section>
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
    setMessage("Oprava je zapsaná. Novější řádek platí.");
    onSaved();
  }

  if (!open) {
    return (
      <button type="button" className="mt-3 min-h-11 text-[14px] font-semibold text-[#8e8e93]" onClick={() => setOpen(true)}>
        Opravit stav
      </button>
    );
  }
  return (
    <div className="mt-3">
      <p className="text-[13px] text-[#8e8e93]">Nepovinné. Stav z obchodů se použije, dokud sem nezapíšeš jiné množství.</p>
      <input
        value={text}
        onChange={(event) => setText(event.target.value)}
        inputMode="decimal"
        aria-label="Množství BTC"
        placeholder="0,00"
        className="mt-2 h-11 w-full rounded-xl bg-[#f2f2f7] px-3 text-base"
      />
      <Button type="button" className="mt-2 w-full" disabled={saving} onClick={() => void save()}>
        {saving ? "Zapisuji…" : "Zapsat opravu"}
      </Button>
      {message && <p className="mt-2 text-[13px] text-[#8e8e93]">{message}</p>}
    </div>
  );
}

function Figure({ label, primary, secondary }: { label: string; primary: string; secondary: string }) {
  return (
    <div>
      <p className="text-[12px] text-[#8e8e93]">{label}</p>
      <p className="mt-1 text-[16px] font-semibold tabular-nums">{primary}</p>
      <p className="text-[12px] text-[#8e8e93] tabular-nums">{secondary}</p>
    </div>
  );
}

function formatDay(iso: string): string {
  return new Intl.DateTimeFormat("cs-CZ", { day: "numeric", month: "numeric", year: "numeric", timeZone: "Europe/Prague" }).format(new Date(iso));
}

function formatYmd(ymd: string): string {
  const [year, month, day] = ymd.split("-");
  return `${Number(day)}. ${Number(month)}. ${year}`;
}

function formatClock(iso: string): string {
  const parts = pragueParts(new Date(iso));
  return `${String(parts.hour).padStart(2, "0")}:${String(parts.minute).padStart(2, "0")}`;
}
