import { monthKeyOf, pragueParts } from "./format";
import { SALE_EXEMPTION_CZK, TAX_FREE_YEARS } from "./investments";

export type CryptoSide = "buy" | "sell";

export type CryptoTrade = {
  id: string;
  traded_at: string;
  asset: string;
  side: CryptoSide;
  quantity: number;
  price_czk: number;
};

export type CryptoHolding = {
  asset: string;
  quantity: number;
  as_of: string;
  created_at: string;
};

export type BitcoinTradeRow = CryptoTrade & {
  freeAt: string | null;
};

export type BitcoinReport = {
  monthBuyBtc: number;
  monthBuyCzk: number;
  monthSellBtc: number;
  monthSellCzk: number;
  totalBuyBtc: number;
  totalBuyCzk: number;
  averageCzk: number | null;
  salesYearCzk: number;
  salesLimitCzk: number;
  computedBtc: number;
  holdingBtc: number;
  corrected: boolean;
  trades: BitcoinTradeRow[];
};

export function bitcoinReport(trades: CryptoTrade[], holdings: CryptoHolding[], month: string): BitcoinReport {
  const btc = trades.filter((row) => row.asset.toUpperCase() === "BTC" && (row.side === "buy" || row.side === "sell"));
  const buys = btc.filter((row) => row.side === "buy");
  const sells = btc.filter((row) => row.side === "sell");
  const year = month.slice(0, 4);
  const inMonth = (row: CryptoTrade) => monthKeyOf(row.traded_at) === month;
  const monthBuys = buys.filter(inMonth);
  const monthSells = sells.filter(inMonth);
  const totalBuyBtc = sum(buys, (row) => row.quantity);
  const totalBuyCzk = sum(buys, (row) => row.price_czk);
  const computedBtc = roundBtc(totalBuyBtc - sum(sells, (row) => row.quantity));
  const correction = latestHolding(holdings, "BTC");
  return {
    monthBuyBtc: roundBtc(sum(monthBuys, (row) => row.quantity)),
    monthBuyCzk: roundCzk(sum(monthBuys, (row) => row.price_czk)),
    monthSellBtc: roundBtc(sum(monthSells, (row) => row.quantity)),
    monthSellCzk: roundCzk(sum(monthSells, (row) => row.price_czk)),
    totalBuyBtc: roundBtc(totalBuyBtc),
    totalBuyCzk: roundCzk(totalBuyCzk),
    averageCzk: totalBuyBtc > 0 ? Math.round(totalBuyCzk / totalBuyBtc) : null,
    salesYearCzk: roundCzk(sum(sells.filter((row) => monthKeyOf(row.traded_at).startsWith(year)), (row) => row.price_czk)),
    salesLimitCzk: SALE_EXEMPTION_CZK,
    computedBtc,
    holdingBtc: correction ? roundBtc(correction.quantity) : computedBtc,
    corrected: Boolean(correction),
    trades: [...btc]
      .sort((a, b) => b.traded_at.localeCompare(a.traded_at))
      .map((row) => ({ ...row, freeAt: row.side === "buy" ? addYears(row.traded_at, TAX_FREE_YEARS) : null })),
  };
}

export function latestHolding(rows: CryptoHolding[], asset: string): CryptoHolding | null {
  let best: CryptoHolding | null = null;
  for (const row of rows) {
    if (row.asset.toUpperCase() !== asset.toUpperCase()) continue;
    if (!best || row.as_of > best.as_of || (row.as_of === best.as_of && row.created_at > best.created_at)) best = row;
  }
  return best;
}

export function formatBtc(quantity: number): string {
  const text = new Intl.NumberFormat("cs-CZ", { maximumFractionDigits: 8 }).format(quantity);
  return `${text} BTC`;
}

function sum<T>(rows: T[], pick: (row: T) => number): number {
  return rows.reduce((total, row) => total + pick(row), 0);
}

function roundBtc(value: number): number {
  return Math.round(value * 1e8) / 1e8;
}

function roundCzk(value: number): number {
  return Math.round(value * 100) / 100;
}

function addYears(iso: string, years: number): string {
  const parts = pragueParts(new Date(iso));
  const day = Math.min(parts.day, new Date(Date.UTC(parts.year + years, parts.month, 0)).getUTCDate());
  return `${parts.year + years}-${String(parts.month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}
