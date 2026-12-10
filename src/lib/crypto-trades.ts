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
  note?: string | null;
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
  referenceTotal: number | null;
  referenceDiffers: boolean;
  referenceLine: string | null;
  trades: BitcoinTradeRow[];
};

const REFERENCE_TOLERANCE_UNITS = 1000;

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
  const correction = latestHolding(
    holdings.filter((row) => placeOf(row) == null),
    "BTC",
  );
  const trezor = latestHolding(holdings.filter((row) => placeOf(row) === "trezor"), "BTC");
  const anycoin = latestHolding(holdings.filter((row) => placeOf(row) === "anycoin"), "BTC");
  const referenceTotal = trezor && anycoin ? roundBtc(trezor.quantity + anycoin.quantity) : null;
  const referenceDiffers = referenceTotal != null && Math.abs(units(computedBtc) - units(referenceTotal)) > REFERENCE_TOLERANCE_UNITS;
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
    referenceTotal,
    referenceDiffers,
    referenceLine: referenceDiffers && trezor && anycoin ? formatReferenceLine(trezor.quantity, anycoin.quantity) : null,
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
  const negative = quantity < 0;
  const [whole, frac = ""] = roundBtc(Math.abs(quantity)).toFixed(8).split(".");
  const trimmed = frac.replace(/0+$/, "");
  return `${negative ? "-" : ""}${whole}${trimmed ? `,${trimmed}` : ""} BTC`;
}

export function formatReferenceLine(trezor: number, anycoin: number): string {
  return `Trezor ${formatBtc(trezor)} · Anycoin ${formatBtc(anycoin)} · celkem ${formatBtc(roundBtc(trezor + anycoin))}`;
}

function sum<T>(rows: T[], pick: (row: T) => number): number {
  return rows.reduce((total, row) => total + pick(row), 0);
}

function placeOf(row: CryptoHolding): "trezor" | "anycoin" | null {
  const note = row.note?.trim().toLowerCase();
  return note === "trezor" || note === "anycoin" ? note : null;
}

function units(value: number): number {
  return Math.round(value * 1e8);
}

function roundBtc(value: number): number {
  return units(value) / 1e8;
}

function roundCzk(value: number): number {
  return Math.round(value * 100) / 100;
}

function addYears(iso: string, years: number): string {
  const parts = pragueParts(new Date(iso));
  const day = Math.min(parts.day, new Date(Date.UTC(parts.year + years, parts.month, 0)).getUTCDate());
  return `${parts.year + years}-${String(parts.month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}
