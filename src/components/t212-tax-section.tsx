"use client";

import { useEffect, useState } from "react";
import { formatAmountKc, formatCzechDate, formatPercent1, holdingDaysLabel } from "@/lib/cz-money";
import { pragueParts } from "@/lib/format";
import { getSupabase } from "@/lib/supabase";
import {
  HISTORY_DIVIDEND_COLUMNS,
  HISTORY_INTEREST_COLUMNS,
  SALE_LIMIT_CZK,
  SALE_LOT_COLUMNS,
  YEAR_COLUMNS,
  dividendReport,
  fetchAllPages,
  interestReport,
  salesReport,
  taxYears,
  type DividendRow,
  type InterestMonth,
  type SaleGroup,
  type SaleLot,
} from "@/lib/t212-tax";

const DIVIDEND_PREVIEW = 5;

export function T212TaxSection({
  signedIn,
  active,
  reloadKey,
  embedded = false,
}: {
  signedIn: boolean;
  active: boolean;
  reloadKey: number;
  embedded?: boolean;
}) {
  const currentYear = pragueParts(new Date()).year;
  const [years, setYears] = useState<number[]>([currentYear]);
  const [year, setYear] = useState(currentYear);
  const [interest, setInterest] = useState<{ total: number; months: InterestMonth[] } | null>(null);
  const [dividends, setDividends] = useState<{ gross: number; tax: number; net: number; payments: DividendRow[] } | null>(null);
  const [sales, setSales] = useState<ReturnType<typeof salesReport> | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [showAllDividends, setShowAllDividends] = useState(false);
  const [showEstimate, setShowEstimate] = useState(false);
  const [openSale, setOpenSale] = useState<string | null>(null);

  useEffect(() => {
    if (!active || !signedIn) return;
    const supabase = getSupabase();
    if (!supabase) return;
    let cancelled = false;
    void (async () => {
      try {
        const [history, lots] = await Promise.all([
          fetchAllPages<{ tax_year: number }>((from, to) =>
            supabase.from("finance_t212_history").select(YEAR_COLUMNS).range(from, to),
          ),
          fetchAllPages<{ tax_year: number }>((from, to) =>
            supabase.from("finance_t212_sale_lots").select(YEAR_COLUMNS).range(from, to),
          ),
        ]);
        if (!cancelled) setYears(taxYears([...history, ...lots]));
      } catch {
        if (!cancelled) setYears(taxYears([]));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [active, signedIn, reloadKey]);

  useEffect(() => {
    if (!active || !signedIn) return;
    const supabase = getSupabase();
    if (!supabase) return;
    let cancelled = false;
    setLoading(true);
    setError("");
    setShowAllDividends(false);
    setOpenSale(null);
    void (async () => {
      try {
        const [interestRows, dividendRows, lotRows] = await Promise.all([
          fetchAllPages<Record<string, unknown>>((from, to) =>
            supabase
              .from("finance_t212_history")
              .select(HISTORY_INTEREST_COLUMNS)
              .eq("source", "transaction")
              .eq("type", "INTEREST_ON_FREE_CASH")
              .eq("tax_year", year)
              .order("occurred_at", { ascending: true })
              .range(from, to),
          ),
          fetchAllPages<Record<string, unknown>>((from, to) =>
            supabase
              .from("finance_t212_history")
              .select(HISTORY_DIVIDEND_COLUMNS)
              .eq("source", "dividend")
              .eq("tax_year", year)
              .order("occurred_at", { ascending: false })
              .range(from, to),
          ),
          fetchAllPages<Record<string, unknown>>((from, to) =>
            supabase.from("finance_t212_sale_lots").select(SALE_LOT_COLUMNS).eq("tax_year", year).range(from, to),
          ),
        ]);
        if (cancelled) return;
        setInterest(interestReport(interestRows as Array<{ amount_czk: unknown; occurred_at: string }>));
        setDividends(dividendReport(dividendRows));
        setSales(salesReport(lotRows));
      } catch {
        if (!cancelled) setError("Podklady se nepodařilo načíst.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [active, signedIn, year, reloadKey]);

  const visibleDividends = showAllDividends ? dividends?.payments ?? [] : (dividends?.payments ?? []).slice(0, DIVIDEND_PREVIEW);

  return (
    <section className={embedded ? "mt-3" : "mt-6"}>
      {!embedded && <h2 className="text-[22px] font-bold tracking-[-0.02em]">Podklady pro daně</h2>}
      <p className="mt-1 text-[13px] leading-5 text-[#8e8e93]">
        Orientační podklady z historie Trading 212, ne daňové poradenství. Před podáním přiznání ověř u poradce.
      </p>
      {!signedIn && <p className="mt-3 text-[15px] text-[#8e8e93]">Nejdřív se přihlas. Podklady patří k tvému účtu.</p>}
      {signedIn && (
        <>
          <div className="mt-3 flex flex-wrap gap-2">
            {years.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setYear(item)}
                className={`rounded-full px-3 py-1.5 text-[14px] font-semibold ${year === item ? "bg-[#1c1c1e] text-white" : "bg-white text-[#1c1c1e]"}`}
              >
                {item}
              </button>
            ))}
          </div>
          {loading && <p className="mt-3 text-[14px] text-[#8e8e93]">Načítám…</p>}
          {error && <p className="mt-3 text-[14px] text-[#ff3b30]">{error}</p>}
          {!loading && !error && interest && dividends && sales && (
            <div className="mt-3 space-y-3">
              <article className="surface px-4 py-4">
                <h3 className="text-[17px] font-semibold">Úroky z hotovosti</h3>
                <p className="text-[12px] text-[#8e8e93]">§ 8 – příjmy z kapitálového majetku</p>
                {interest.months.length === 0 ? (
                  <p className="mt-3 text-[14px] text-[#8e8e93]">Za tento rok zatím nejsou žádná data.</p>
                ) : (
                  <>
                    <p className="mt-3 text-[22px] leading-none font-bold tabular-nums">Úroky celkem: {formatAmountKc(interest.total)}</p>
                    <ul className="mt-3 space-y-2">
                      {interest.months.map((month) => (
                        <li key={month.month}>
                          <div className="flex items-baseline justify-between gap-3 text-[15px]">
                            <span>{month.label}</span>
                            <span className="shrink-0 font-semibold tabular-nums">{formatAmountKc(month.amount)}</span>
                          </div>
                          <span
                            className="mt-1 block h-1.5 rounded-full bg-[#007AFF]"
                            style={{ width: `${Math.max(8, (month.amount / Math.max(...interest.months.map((item) => item.amount), 1)) * 100)}%` }}
                          />
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </article>

              <article className="surface px-4 py-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-[17px] font-semibold">Dividendy</h3>
                    <p className="text-[12px] text-[#8e8e93]">§ 8 – příjmy z kapitálového majetku</p>
                  </div>
                  <button
                    type="button"
                    aria-expanded={showEstimate}
                    aria-label="Jak se počítá odhad sražené daně"
                    onClick={() => setShowEstimate((open) => !open)}
                    className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#f2f2f7] text-[13px] font-semibold text-[#3a3a3c]"
                  >
                    i
                  </button>
                </div>
                {showEstimate && (
                  <p className="mt-2 text-[13px] leading-5 text-[#8e8e93]">
                    Trading 212 neposílá sraženou daň, odhad počítá se sazbou 15 %. Přesné údaje jsou v ročním výkazu Trading 212.
                  </p>
                )}
                {dividends.payments.length === 0 ? (
                  <p className="mt-3 text-[14px] text-[#8e8e93]">Za tento rok zatím nejsou žádná data.</p>
                ) : (
                  <>
                    <dl className="mt-3 space-y-2">
                      <MoneyLine label="Hrubé (odhad)" value={dividends.gross} />
                      <MoneyLine label="Sražená daň (odhad)" value={dividends.tax} />
                      <MoneyLine label="Čisté" value={dividends.net} strong />
                    </dl>
                    <ul className="mt-3 divide-y divide-black/[0.04]">
                      {visibleDividends.map((payment) => (
                        <li key={`${payment.occurred_at}-${payment.ticker}-${payment.amount_czk}`} className="py-2">
                          <div className="flex items-baseline justify-between gap-3">
                            <span className="min-w-0">
                              <span className="line-clamp-2 block break-words text-[15px] font-semibold">{dividendTitle(payment)}</span>
                              <span className="block text-[13px] text-[#8e8e93]">{formatCzechDate(payment.occurred_at)}</span>
                            </span>
                            <span className="shrink-0 text-[15px] font-semibold tabular-nums">{formatAmountKc(payment.amount_czk)}</span>
                          </div>
                        </li>
                      ))}
                    </ul>
                    {dividends.payments.length > DIVIDEND_PREVIEW && (
                      <button type="button" className="mt-2 text-[15px] font-semibold text-[#007AFF]" onClick={() => setShowAllDividends((open) => !open)}>
                        {showAllDividends ? "Skrýt" : "Zobrazit vše"}
                      </button>
                    )}
                  </>
                )}
              </article>

              <article className="surface px-4 py-4">
                <h3 className="text-[17px] font-semibold">Prodeje cenných papírů</h3>
                <p className="text-[12px] text-[#8e8e93]">§ 10 – ostatní příjmy</p>
                {sales.sales.length === 0 ? (
                  <p className="mt-3 text-[14px] text-[#8e8e93]">V tomto roce nebyl žádný prodej.</p>
                ) : (
                  <>
                    <p className="mt-3 text-[15px] leading-6">
                      Příjmy z prodeje bez splněného testu: {formatAmountKc(sales.taxableProceeds)} z {formatAmountKc(SALE_LIMIT_CZK)} ({formatPercent1(sales.ratio)} %)
                    </p>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#e5e5ea]">
                      <span className={`block h-full rounded-full ${barClass(sales.level)}`} style={{ width: `${Math.min(100, Math.max(0, sales.ratio * 100))}%` }} />
                    </div>
                    {sales.level === "blizko" && <p className="mt-2 text-[14px] font-semibold text-[#9a6b00]">Pozor, blížíš se limitu</p>}
                    {sales.level === "pres" && (
                      <p className="mt-2 text-[14px] leading-5 font-semibold text-[#ff3b30]">
                        Limit překročen – příjmy z prodeje bez splněného časového testu jsou zdanitelné celé, ne jen přesah (zisk se zdaňuje 15 %).
                      </p>
                    )}
                    <p className="mt-2 text-[13px] text-[#8e8e93]">Celkový příjem ze všech prodejů v roce: {formatAmountKc(sales.allProceeds)}</p>
                    <ul className="mt-3 space-y-3">
                      {sales.sales.map((sale) => (
                        <SaleRow key={sale.sellId} sale={sale} open={openSale === sale.sellId} onToggle={() => setOpenSale((current) => (current === sale.sellId ? null : sale.sellId))} />
                      ))}
                    </ul>
                  </>
                )}
                <p className="mt-3 text-[13px] leading-5 text-[#8e8e93]">
                  Spin-off akcie (např. MBGL) mají nulovou pořizovací cenu; datum nabytí je datum přidělení.
                </p>
              </article>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function MoneyLine({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-[14px] text-[#3a3a3c]">{label}</dt>
      <dd className={`shrink-0 tabular-nums ${strong ? "text-[18px] font-bold" : "text-[15px] font-semibold"}`}>{formatAmountKc(value)}</dd>
    </div>
  );
}

function SaleRow({ sale, open, onToggle }: { sale: SaleGroup; open: boolean; onToggle: () => void }) {
  const badge = sale.badge === "osvobozeno" ? "Osvobozeno" : sale.badge === "castecne" ? "Částečně" : "Nesplněn";
  const badgeClass = sale.badge === "osvobozeno" ? "text-[#1b7f3a]" : "text-[#9a6b00]";
  return (
    <li className="rounded-2xl bg-[#f2f2f7] px-3 py-3">
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 line-clamp-2 break-words text-[16px] font-semibold">{sale.name}</p>
        <span className={`shrink-0 text-[13px] font-semibold ${badgeClass}`}>{badge}</span>
      </div>
      <p className="mt-0.5 text-[13px] text-[#8e8e93]">{formatCzechDate(sale.soldAt)}</p>
      <dl className="mt-2 space-y-1">
        <MoneyLine label="Příjem z prodeje" value={sale.proceeds} />
        <MoneyLine label="Pořizovací cena" value={sale.cost} />
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-[14px] text-[#3a3a3c]">Zisk / ztráta</dt>
          <dd className={`shrink-0 text-[15px] font-semibold tabular-nums ${sale.profit > 0 ? "text-[#1b7f3a]" : sale.profit < 0 ? "text-[#ff3b30]" : ""}`}>
            {formatAmountKc(sale.profit)}
          </dd>
        </div>
      </dl>
      <button type="button" className="mt-2 text-[14px] font-semibold text-[#007AFF]" onClick={onToggle}>
        {open ? "Skrýt" : "Rozbalit"}
      </button>
      {open && (
        <ul className="mt-2 space-y-2">
          {sale.lots.map((lot) => (
            <LotRow key={`${lot.sell_id}-${lot.bought_at}-${lot.quantity}`} lot={lot} />
          ))}
        </ul>
      )}
    </li>
  );
}

function LotRow({ lot }: { lot: SaleLot }) {
  return (
    <li className="rounded-xl bg-white px-3 py-2">
      <p className="text-[13px] text-[#8e8e93]">nakoupeno {formatCzechDate(lot.bought_at)}</p>
      <p className="text-[14px]">
        množství {formatQuantity(lot.quantity)} · {holdingDaysLabel(lot.holding_days)}
      </p>
      {lot.time_test_passed ? (
        <p className="mt-1 text-[13px] font-semibold text-[#1b7f3a]">Splněn časový test (nad 3 roky) – osvobozeno</p>
      ) : (
        <p className="mt-1 text-[13px] font-semibold text-[#9a6b00]">
          Časový test nesplněn – osvobodí se po {formatCzechDate(`${lot.time_test_passes_after}T12:00:00Z`)}
        </p>
      )}
    </li>
  );
}

function dividendTitle(payment: DividendRow): string {
  const name = payment.name?.trim();
  const ticker = payment.ticker?.trim();
  if (name && ticker && name !== ticker) return `${name} · ${ticker}`;
  return name || ticker || "Dividenda";
}

function formatQuantity(value: number): string {
  return new Intl.NumberFormat("cs-CZ", { maximumFractionDigits: 4 }).format(value);
}

function barClass(level: "ok" | "blizko" | "pres"): string {
  if (level === "pres") return "bg-[#ff3b30]";
  if (level === "blizko") return "bg-[#ff9f0a]";
  return "bg-[#34C759]";
}
