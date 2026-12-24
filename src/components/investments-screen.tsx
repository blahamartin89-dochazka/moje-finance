"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "./ui/button";
import { T212TaxSection } from "./t212-tax-section";
import { formatAmountKc, formatPragueStamp } from "@/lib/cz-money";
import { formatKc, monthTitle, pad2, pragueMonthKey, pragueParts } from "@/lib/format";
import { BitcoinSection } from "./bitcoin-section";
import { useBitcoinBook } from "./use-bitcoin";
import { investmentsRefreshNote, statusFromQueryError, waitAtLeast, type RefreshNote, type RefreshStatus } from "@/lib/refresh-feedback";
import { buildInvestments, HOLDING_KINDS, latestHolding, type HoldingKind } from "@/lib/investments";
import { getSupabase } from "@/lib/supabase";
import { AUTO_SNAPSHOT_NOTE, isSnapshotStale, newestSnapshot } from "@/lib/t212-tax";
import type { Transaction } from "@/lib/types";

const COLUMNS =
  "id,booked_at,amount,currency,merchant,direction,category,source,external_id,duplicate_of";
const SNAPSHOT_COLUMNS = "id,kind,taken_at,value_czk,note,created_at";
const KIND_LABEL: Record<HoldingKind, string> = {
  akcie: "Akcie",
  hotovost_t212: "Hotovost Trading 212",
  krypto: "Krypto",
};

type SnapshotRow = {
  id: string;
  kind: string;
  taken_at: string;
  value_czk: number;
  note: string | null;
  created_at: string;
};

export function InvestmentsScreen({
  localRows,
  active,
  signedIn,
}: {
  localRows: Transaction[];
  active: boolean;
  signedIn: boolean;
}) {
  const [rows, setRows] = useState<Transaction[]>(localRows);
  const [snapshots, setSnapshots] = useState<SnapshotRow[]>([]);
  const [now, setNow] = useState(() => new Date());
  const [loading, setLoading] = useState(false);
  const [offline, setOffline] = useState(false);
  const [kind, setKind] = useState<HoldingKind>("akcie");
  const [amount, setAmount] = useState("");
  const [takenAt, setTakenAt] = useState(() => pragueToday());
  const [saving, setSaving] = useState(false);
  const [formMessage, setFormMessage] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [refreshNote, setRefreshNote] = useState<RefreshNote | null>(null);

  const refresh = useCallback(async (manual = false) => {
    setNow(new Date());
    const started = Date.now();
    const supabase = getSupabase();
    if (!supabase || !signedIn) {
      setRows(localRows);
      if (!supabase) setSnapshots([]);
      setOffline(!supabase);
      if (manual) {
        setLoading(true);
        await waitAtLeast(started);
        setLoading(false);
        setRefreshNote(investmentsRefreshNote(supabase ? "skipped" : "ok", new Date()));
      }
      return;
    }
    setLoading(true);
    if (manual) setRefreshNote(null);
    try {
      const session = await supabase.auth.getSession();
      if (!session.data.session) {
        if (manual) await waitAtLeast(started);
        setRows(localRows);
        setOffline(false);
        if (manual) setRefreshNote(investmentsRefreshNote("denied", new Date()));
        return;
      }
      const [tx, snaps] = await Promise.all([
        supabase.from("finance_transactions").select(COLUMNS),
        supabase.from("finance_holdings_snapshots").select(SNAPSHOT_COLUMNS),
      ]);
      const txStatus = tx.error || !tx.data ? statusFromQueryError(tx.error ?? { message: "offline" }) : "ok";
      const snapStatus = snaps.error ? statusFromQueryError(snaps.error) : "ok";
      const status: RefreshStatus = txStatus !== "ok" ? txStatus : snapStatus;
      if (manual) await waitAtLeast(started);
      if (tx.error || !tx.data) {
        setRows(localRows);
        setOffline(txStatus === "offline");
      } else {
        setOffline(false);
        setRows(tx.data as Transaction[]);
      }
      if (!snaps.error && snaps.data) setSnapshots(snaps.data.map(normalizeSnapshot));
      setReloadKey((value) => value + 1);
      if (manual) setRefreshNote(investmentsRefreshNote(status, new Date()));
    } catch {
      if (manual) await waitAtLeast(started);
      setRows(localRows);
      setOffline(true);
      if (manual) setRefreshNote(investmentsRefreshNote("offline", new Date()));
    } finally {
      setLoading(false);
    }
  }, [localRows, signedIn]);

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

  async function saveSnapshot() {
    if (!signedIn) {
      setFormMessage("Nejdřív se přihlas.");
      return;
    }
    const value = parseCzk(amount);
    if (value == null || !/^\d{4}-\d{2}-\d{2}$/.test(takenAt)) {
      setFormMessage("Vyplň částku a datum.");
      return;
    }
    const supabase = getSupabase();
    if (!supabase) return;
    setSaving(true);
    setFormMessage("");
    const inserted = await supabase.from("finance_holdings_snapshots").insert({
      kind,
      value_czk: value,
      taken_at: takenAt,
    });
    setSaving(false);
    if (inserted.error) {
      setFormMessage("Stav se nepodařilo zapsat.");
      return;
    }
    setAmount("");
    setFormMessage("Stav je zapsaný.");
    await refresh();
  }

  const bitcoin = useBitcoinBook(active, reloadKey);
  const report = buildInvestments(rows, now);
  const akcie = newestSnapshot(snapshots, "akcie");
  const hotovost = newestSnapshot(snapshots, "hotovost_t212");
  const kryptoStav = latestHolding(snapshots, "krypto");
  const peak = Math.max(1, ...report.months.flatMap((month) => [month.krypto, month.vklady]));

  return (
    <div className="px-5 pt-[max(14px,env(safe-area-inset-top))] pb-10">
      <header className="mb-4 flex items-start justify-between gap-3">
        <h1 className="text-[34px] leading-none font-bold tracking-[-0.03em]">Investice</h1>
        <button
          type="button"
          className="press mt-1 flex min-h-11 items-center gap-1.5 text-[15px] font-semibold text-[#007AFF] disabled:opacity-40"
          onClick={() => void refresh(true)}
          disabled={loading}
          aria-busy={loading}
        >
          <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
          {loading ? "Aktualizuju…" : "Aktualizovat"}
        </button>
      </header>
      {refreshNote && (
        <p className={`mb-3 text-[13px] ${refreshNote.tone === "error" ? "text-[#ff3b30]" : "text-[#8e8e93]"}`} role="status">
          {refreshNote.text}
        </p>
      )}
      {offline && refreshNote?.tone !== "error" && (
        <p className="mb-3 text-[13px] text-[#8e8e93]">Offline. Ukazuju, co je uložené v telefonu.</p>
      )}
      {offline && refreshNote?.tone === "error" && (
        <p className="mb-3 text-[13px] text-[#8e8e93]">Ukazuju, co je uložené v telefonu.</p>
      )}

      <BitcoinSection
        trades={bitcoin.trades}
        holdings={bitcoin.holdings}
        month={pragueMonthKey(now)}
        signedIn={signedIn}
        onSaved={() => void bitcoin.refresh()}
      />

      <BalanceCard title="Akcie (Trading 212)" row={akcie} now={now} />
      <BalanceCard title="Hotovost (Trading 212)" row={hotovost} now={now} />

      <section className="surface mb-3 px-4 py-4">
        <h2 className="text-[20px] font-bold">{report.cashDeposits.label}</h2>
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          <Total label="Tento měsíc" totals={report.cashDeposits.thisMonth} />
          <Total label="Minulý měsíc" totals={report.cashDeposits.previousMonth} />
          <Total label="Letos" totals={report.cashDeposits.yearToDate} />
        </div>
        <ul className="mt-3 divide-y divide-black/[0.04]">
          {report.cashDeposits.deposits.length === 0 && (
            <li className="py-2 text-[14px] text-[#8e8e93]">Zatím žádný vklad.</li>
          )}
          {report.cashDeposits.deposits.map((deposit) => (
            <li key={deposit.id} className="flex items-baseline justify-between gap-3 py-2">
              <span className="text-[15px]">
                {deposit.merchant}
                <span className="mt-0.5 block text-[13px] text-[#8e8e93]">{formatDay(deposit.booked_at)}</span>
              </span>
              <span className="text-[15px] font-semibold tabular-nums">{money(deposit.amount, deposit.currency)}</span>
            </li>
          ))}
        </ul>
      </section>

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
          {bucket.id === "krypto" && kryptoStav && (
            <p className="mt-2 text-[13px] text-[#8e8e93]">
              Zapsaný stav k {formatYmd(kryptoStav.taken_at)}: {formatKc(kryptoStav.value_czk)}
            </p>
          )}
        </section>
      ))}

      <section className="surface mb-3 px-4 py-4">
        <h2 className="text-[17px] font-semibold">Nákupy po měsících</h2>
        <p className="mt-1 text-[12px] text-[#8e8e93]">Modrá je krypto, fialová vklady na Trading 212. Jen koruny.</p>
        <div className="mt-3 flex h-28 items-end gap-1">
          {report.months.map((month) => (
            <div key={month.month} className="flex h-full flex-1 flex-col justify-end gap-0.5">
              <div className="rounded-sm bg-[#AF52DE]" style={{ height: `${(month.vklady / peak) * 100}%` }} />
              <div className="rounded-sm bg-[#007AFF]" style={{ height: `${(month.krypto / peak) * 100}%` }} />
              <span className="text-center text-[9px] text-[#8e8e93]">{monthTitle(month.month).slice(0, 3)}</span>
            </div>
          ))}
        </div>
      </section>

      <details className="surface mt-3 px-4 py-4">
        <summary className="min-h-11 cursor-pointer text-[17px] font-semibold">Podklady pro daně</summary>
        <div className={`mt-3 rounded-2xl px-1 py-2 ${report.saleWarning === "ok" ? "" : "ring-2 ring-[#ff3b30]"}`}>
          <h2 className="text-[17px] font-semibold">Limit 100 000 Kč</h2>
          <p className="mt-1 text-[15px] font-semibold tabular-nums">Krypto letos: {formatKc(report.salesCzk)}</p>
          <p className="mt-1 text-[13px] leading-5 text-[#8e8e93]">
            Jeden limit pro prodeje. Krypto je příjem z Anycoinu. Cenné papíry jsou níž, jen prodeje bez splněného časového testu. Hotovost na Trading 212 se sem nepočítá.
          </p>
          {report.saleWarning === "blizko" && (
            <p className="mt-2 text-[14px] font-semibold text-[#c93400]">Krypto se blíží k limitu 100 000 Kč.</p>
          )}
          {report.saleWarning === "pres" && (
            <p className="mt-2 text-[14px] font-semibold text-[#ff3b30]">Krypto je přes limit 100 000 Kč.</p>
          )}
        </div>
        <T212TaxSection signedIn={signedIn} active={active} reloadKey={reloadKey} embedded />
      </details>

      <section className="surface mt-3 px-4 py-4">
        <h2 className="text-[17px] font-semibold">Zapsat stav</h2>
        <p className="mt-1 text-[13px] leading-5 text-[#8e8e93]">Nový řádek. Starší zápisy zůstávají a platí ten nejnovější.</p>
        <label className="mt-3 block text-[13px] font-semibold text-[#8e8e93]">
          Druh
          <select
            value={kind}
            onChange={(event) => setKind(event.target.value as HoldingKind)}
            className="mt-1 h-11 w-full rounded-xl bg-[#f2f2f7] px-3 text-base font-normal text-[#1c1c1e]"
          >
            {HOLDING_KINDS.map((item) => (
              <option key={item} value={item}>
                {KIND_LABEL[item]}
              </option>
            ))}
          </select>
        </label>
        <label className="mt-3 block text-[13px] font-semibold text-[#8e8e93]">
          Hodnota v Kč
          <input
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            inputMode="decimal"
            aria-label="Hodnota v Kč"
            className="mt-1 h-11 w-full rounded-xl bg-[#f2f2f7] px-3 text-base font-normal text-[#1c1c1e] outline-none ring-[#007AFF] focus-visible:ring-2"
          />
        </label>
        <label className="mt-3 block text-[13px] font-semibold text-[#8e8e93]">
          Datum
          <input
            type="date"
            value={takenAt}
            onChange={(event) => setTakenAt(event.target.value)}
            aria-label="Datum stavu"
            className="mt-1 h-11 w-full rounded-xl bg-[#f2f2f7] px-3 text-base font-normal text-[#1c1c1e]"
          />
        </label>
        <Button type="button" className="mt-4 w-full" disabled={saving} onClick={() => void saveSnapshot()}>
          {saving ? "Zapisuji…" : "Zapsat stav"}
        </Button>
        {formMessage && <p className="mt-2 text-[13px] text-[#8e8e93]">{formMessage}</p>}
      </section>

    </div>
  );
}

function BalanceCard({ title, row, now }: { title: string; row: { value_czk: number; created_at: string; note?: string | null } | null; now: Date }) {
  return (
    <section className="surface mb-3 px-4 py-4">
      <div className="flex items-start justify-between gap-3">
        <h2 className="min-w-0 text-[20px] font-bold">{title}</h2>
        {row && (
          <span className="shrink-0 rounded-full bg-[#f2f2f7] px-2 py-1 text-[11px] font-semibold text-[#3a3a3c]">
            {row.note === AUTO_SNAPSHOT_NOTE ? "automaticky" : "ručně zapsáno"}
          </span>
        )}
      </div>
      {row ? (
        <>
          <p className="mt-2 text-[28px] leading-none font-bold tabular-nums">{formatAmountKc(row.value_czk)}</p>
          <p className="mt-2 text-[14px] text-[#8e8e93]">aktualizováno {formatPragueStamp(row.created_at)}</p>
          {isSnapshotStale(row.created_at, now) && (
            <p className="mt-2 text-[13px] leading-5 text-[#8a6a00]">Údaje jsou starší než 1,5 dne, synchronizace možná neběží.</p>
          )}
        </>
      ) : (
        <p className="mt-2 text-[14px] text-[#8e8e93]">Zatím není zapsaný stav.</p>
      )}
    </section>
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

function normalizeSnapshot(row: SnapshotRow): SnapshotRow {
  const value = typeof row.value_czk === "number" ? row.value_czk : Number(row.value_czk);
  return { ...row, value_czk: Number.isFinite(value) ? value : 0, taken_at: String(row.taken_at).slice(0, 10) };
}

function pragueToday(now = new Date()): string {
  const parts = pragueParts(now);
  return `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)}`;
}

function parseCzk(raw: string): number | null {
  const cleaned = raw.replace(/\s/g, "").replace(",", ".");
  if (!cleaned) return null;
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value < 0 || value > 1_000_000_000) return null;
  return Math.round(value * 100) / 100;
}

function formatYmd(ymd: string): string {
  const [year, month, day] = ymd.split("-");
  return `${Number(day)}. ${Number(month)}. ${year}`;
}
