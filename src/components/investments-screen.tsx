"use client";

import { useCallback, useEffect, useState } from "react";
import { formatKc, monthTitle } from "@/lib/format";
import { buildInvestments } from "@/lib/investments";
import { getSupabase } from "@/lib/supabase";
import type { Transaction } from "@/lib/types";

const COLUMNS =
  "id,booked_at,amount,currency,merchant,direction,category,source,external_id,duplicate_of";

export function InvestmentsScreen({ localRows, active }: { localRows: Transaction[]; active: boolean }) {
  const [rows, setRows] = useState<Transaction[]>(localRows);
  const [now, setNow] = useState(() => new Date());
  const [loading, setLoading] = useState(false);
  const [offline, setOffline] = useState(false);

  const refresh = useCallback(async () => {
    setNow(new Date());
    const supabase = getSupabase();
    if (!supabase) {
      setRows(localRows);
      setOffline(true);
      return;
    }
    setLoading(true);
    const { data, error } = await supabase.from("finance_transactions").select(COLUMNS);
    setLoading(false);
    if (error || !data) {
      setRows(localRows);
      setOffline(true);
      return;
    }
    setOffline(false);
    setRows(data as Transaction[]);
  }, [localRows]);

  useEffect(() => {
    if (!active) return;
    void refresh();
  }, [active, refresh]);

  useEffect(() => {
    if (!active) return;
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [active, refresh]);

  const report = buildInvestments(rows, now);
  const peak = Math.max(1, ...report.months.flatMap((month) => [month.krypto, month.akcie]));

  return (
    <div className="px-5 pt-[max(14px,env(safe-area-inset-top))] pb-10">
      <header className="mb-4 flex items-start justify-between gap-3">
        <h1 className="text-[34px] leading-none font-bold tracking-[-0.03em]">Investice</h1>
        <button
          type="button"
          className="press mt-1 text-[15px] font-semibold text-[#007AFF] disabled:opacity-40"
          onClick={() => void refresh()}
          disabled={loading}
        >
          {loading ? "Načítám…" : "Aktualizovat"}
        </button>
      </header>
      {offline && (
        <p className="mb-3 text-[13px] text-[#8e8e93]">Offline. Ukazuju, co je uložené v telefonu.</p>
      )}

      {report.buckets.map((bucket) => (
        <section key={bucket.id} className="surface mb-3 px-4 py-4">
          <h2 className="text-[20px] font-bold">{bucket.label}</h2>
          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            <Total label="Tento měsíc" totals={bucket.thisMonth} />
            <Total label="Minulý měsíc" totals={bucket.previousMonth} />
            <Total label="Letos" totals={bucket.yearToDate} />
          </div>
          <ul className="mt-3 divide-y divide-black/[0.04]">
            {bucket.purchases.length === 0 && (
              <li className="py-2 text-[14px] text-[#8e8e93]">Zatím žádný nákup.</li>
            )}
            {bucket.purchases.map((purchase) => (
              <li key={purchase.id} className="py-2">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-[15px]">{purchase.merchant}</span>
                  <span className="text-[15px] font-semibold tabular-nums">{money(purchase.amount, purchase.currency)}</span>
                </div>
                <p className={`text-[13px] ${purchase.freeSoon ? "font-semibold text-[#c93400]" : "text-[#8e8e93]"}`}>
                  {formatDay(purchase.booked_at)}
                  {purchase.freeAt ? ` · bez daně od ${formatYmd(purchase.freeAt)}` : ""}
                  {purchase.freeSoon ? " · časový test do 30 dní" : ""}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <section className="surface mb-3 px-4 py-4">
        <h2 className="text-[17px] font-semibold">Nákupy po měsících</h2>
        <p className="mt-1 text-[12px] text-[#8e8e93]">Modrá je krypto, fialová akcie. Jen koruny.</p>
        <div className="mt-3 flex h-28 items-end gap-1">
          {report.months.map((month) => (
            <div key={month.month} className="flex h-full flex-1 flex-col justify-end gap-0.5">
              <div className="rounded-sm bg-[#AF52DE]" style={{ height: `${(month.akcie / peak) * 100}%` }} />
              <div className="rounded-sm bg-[#007AFF]" style={{ height: `${(month.krypto / peak) * 100}%` }} />
              <span className="text-center text-[9px] text-[#8e8e93]">{monthTitle(month.month).slice(0, 3)}</span>
            </div>
          ))}
        </div>
      </section>

      <section className={`surface px-4 py-4 ${report.saleWarning === "ok" ? "" : "ring-2 ring-[#ff3b30]"}`}>
        <h2 className="text-[17px] font-semibold">Prodeje letos</h2>
        <p className="mt-1 text-[22px] font-bold tabular-nums">{formatKc(report.salesCzk)}</p>
        <p className="mt-1 text-[13px] leading-5 text-[#8e8e93]">
          Limit osvobození je 100&nbsp;000&nbsp;Kč. Příjem z Anycoinu a Trading 212 v korunách.
        </p>
        {report.saleWarning === "blizko" && (
          <p className="mt-2 text-[14px] font-semibold text-[#c93400]">Blížíš se k limitu 100&nbsp;000&nbsp;Kč.</p>
        )}
        {report.saleWarning === "pres" && (
          <p className="mt-2 text-[14px] font-semibold text-[#ff3b30]">Přes limit 100&nbsp;000&nbsp;Kč. Prodeje už nemusí být osvobozené.</p>
        )}
      </section>
    </div>
  );
}

function Total({ label, totals }: { label: string; totals: Array<{ currency: string; amount: number }> }) {
  return (
    <div>
      <p className="text-[11px] text-[#8e8e93]">{label}</p>
      <p className="mt-1 text-[14px] font-semibold tabular-nums">
        {totals.length ? totals.map((item) => money(item.amount, item.currency)).join(" · ") : "0 Kč"}
      </p>
    </div>
  );
}

function money(amount: number, currency: string): string {
  if (currency === "CZK") return formatKc(amount);
  return `${new Intl.NumberFormat("cs-CZ", { maximumFractionDigits: 2 }).format(amount)} ${currency}`;
}

function formatDay(iso: string): string {
  const date = new Date(iso);
  return new Intl.DateTimeFormat("cs-CZ", { day: "numeric", month: "numeric", year: "numeric", timeZone: "Europe/Prague" }).format(date);
}

function formatYmd(ymd: string): string {
  const [year, month, day] = ymd.split("-");
  return `${Number(day)}. ${Number(month)}. ${year}`;
}
