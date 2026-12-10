import { formatKc, monthKeyOf, pragueParts } from "./format";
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
  holdingBtc: number;
  holdingAsOf: string | null;
  holdingLine: string | null;
  history: HistoryYear[];
  trades: BitcoinTradeRow[];
};

export type HistoryYear = {
  year: string;
  buyCzk: number;
  sellCzk: number;
  trades: CryptoTrade[];
};

export function bitcoinReport(trades: CryptoTrade[], holdings: CryptoHolding[], month: string): BitcoinReport {
  const btc = trades.filter((row) => isBtc(row.asset) && (row.side === "buy" || row.side === "sell"));
  const buys = btc.filter((row) => row.side === "buy");
  const sells = btc.filter((row) => row.side === "sell");
  const year = month.slice(0, 4);
  const inMonth = (row: CryptoTrade) => monthKeyOf(row.traded_at) === month;
  const monthBuys = buys.filter(inMonth);
  const monthSells = sells.filter(inMonth);
  const totalBuyBtc = sum(buys, (row) => row.quantity);
  const totalBuyCzk = sum(buys, (row) => row.price_czk);
  const snapshot = btcSnapshot(holdings);
  const later = snapshot.asOf
    ? btc.filter((row) => Date.parse(row.traded_at) > Date.parse(snapshot.asOf!))
    : [];
  const laterDelta = sum(later.filter((row) => row.side === "buy"), (row) => row.quantity) - sum(later.filter((row) => row.side === "sell"), (row) => row.quantity);
  const yearSells = trades.filter((row) => row.side === "sell" && monthKeyOf(row.traded_at).startsWith(year));
  return {
    monthBuyBtc: roundBtc(sum(monthBuys, (row) => row.quantity)),
    monthBuyCzk: roundCzk(sum(monthBuys, (row) => row.price_czk)),
    monthSellBtc: roundBtc(sum(monthSells, (row) => row.quantity)),
    monthSellCzk: roundCzk(sum(monthSells, (row) => row.price_czk)),
    totalBuyBtc: roundBtc(totalBuyBtc),
    totalBuyCzk: roundCzk(totalBuyCzk),
    averageCzk: totalBuyBtc > 0 ? Math.round(totalBuyCzk / totalBuyBtc) : null,
    salesYearCzk: roundCzk(sum(yearSells, (row) => row.price_czk)),
    salesLimitCzk: SALE_EXEMPTION_CZK,
    holdingBtc: roundBtc(snapshot.quantity + laterDelta),
    holdingAsOf: snapshot.asOf,
    holdingLine: snapshot.asOf ? holdingLine(snapshot.asOf, snapshot.places) : null,
    history: historyYears(trades),
    trades: [...btc]
      .sort((a, b) => b.traded_at.localeCompare(a.traded_at))
      .map((row) => ({ ...row, freeAt: row.side === "buy" ? addYears(row.traded_at, TAX_FREE_YEARS) : null })),
  };
}

function btcSnapshot(holdings: CryptoHolding[]): { quantity: number; asOf: string | null; places: { label: string; quantity: number }[] } {
  const latest = new Map<string, CryptoHolding>();
  for (const row of holdings) {
    if (!isBtc(row.asset)) continue;
    const key = row.note?.trim().toLowerCase() ?? "";
    const prev = latest.get(key);
    if (!prev || row.as_of > prev.as_of || (row.as_of === prev.as_of && row.created_at > prev.created_at)) latest.set(key, row);
  }
  const blank = latest.get("") ?? null;
  const named = [...latest.entries()].filter(([key]) => key !== "");
  const namedAsOf = named.reduce((max, [, row]) => (row.as_of > max ? row.as_of : max), "");
  if (blank && blank.as_of > namedAsOf) {
    return { quantity: blank.quantity, asOf: blank.as_of, places: [] };
  }
  const places = named
    .map(([, row]) => ({ label: placeLabel(row.note ?? ""), quantity: row.quantity, asOf: row.as_of }))
    .sort((a, b) => placeRank(a.label) - placeRank(b.label) || a.label.localeCompare(b.label, "cs"));
  const asOf = places.reduce((max, place) => (place.asOf > max ? place.asOf : max), "");
  return {
    quantity: sum(places, (place) => place.quantity),
    asOf: asOf || null,
    places: places.map(({ label, quantity }) => ({ label, quantity })),
  };
}

function holdingLine(asOf: string, places: { label: string; quantity: number }[]): string {
  const parts = pragueParts(new Date(asOf));
  const date = `stav k ${parts.day}. ${parts.month}.`;
  const placesText = places.map((place) => `${place.label} ${formatQty(place.quantity, 5)}`);
  return [...placesText, date].join(" · ");
}

export function historyYears(trades: CryptoTrade[]): HistoryYear[] {
  const groups = new Map<string, CryptoTrade[]>();
  for (const row of trades) {
    if (row.side !== "buy" && row.side !== "sell") continue;
    const year = monthKeyOf(row.traded_at).slice(0, 4);
    const list = groups.get(year) ?? [];
    list.push(row);
    groups.set(year, list);
  }
  return [...groups.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([year, rows]) => {
      const sorted = [...rows].sort((a, b) => b.traded_at.localeCompare(a.traded_at));
      return {
        year,
        buyCzk: roundCzk(sum(sorted.filter((row) => row.side === "buy"), (row) => row.price_czk)),
        sellCzk: roundCzk(sum(sorted.filter((row) => row.side === "sell"), (row) => row.price_czk)),
        trades: sorted,
      };
    });
}

export function formatHoldingAmount(quantity: number): string {
  return `${formatQty(quantity, 4)} BTC`;
}

export function monthBuyLine(czk: number, btc: number): string {
  if (!(czk > 0) && !(btc > 0)) return "Tento měsíc nic";
  return `Tento měsíc dokoupeno: ${formatKc(czk)} (${formatQty(btc, 5)} BTC)`;
}

export function formatTradeAmount(row: Pick<CryptoTrade, "side" | "quantity" | "asset">): string {
  const sign = row.side === "sell" ? "−" : "+";
  return `${sign}${formatQty(row.quantity, 8)} ${row.asset.toUpperCase()}`;
}

function placeLabel(note: string): string {
  const key = note.trim().toLowerCase();
  if (key === "trezor") return "Trezor";
  if (key === "anycoin") return "Anycoin";
  return note.trim();
}

function placeRank(label: string): number {
  if (label === "Trezor") return 0;
  if (label === "Anycoin") return 1;
  return 2;
}

function isBtc(asset: string): boolean {
  return asset.toUpperCase() === "BTC";
}

export function formatBtc(quantity: number): string {
  return `${formatQty(quantity, 8)} BTC`;
}

function formatQty(quantity: number, digits: number): string {
  const negative = quantity < 0;
  const scale = 10 ** digits;
  const rounded = Math.round(Math.abs(quantity) * scale) / scale;
  const [whole, frac = ""] = rounded.toFixed(digits).split(".");
  const trimmed = frac.replace(/0+$/, "");
  return `${negative ? "-" : ""}${whole}${trimmed ? `,${trimmed}` : ""}`;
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
