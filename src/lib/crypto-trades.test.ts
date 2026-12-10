import { describe, expect, it } from "vitest";
import { bitcoinReport, type CryptoHolding, type CryptoTrade } from "./crypto-trades";
import { parseCoinGeckoBtcCzk } from "./btc-price";

const trades: CryptoTrade[] = [
  { id: "b1", traded_at: "2026-12-02T10:00:00+01:00", asset: "BTC", side: "buy", quantity: 0.01, price_czk: 20000 },
  { id: "b2", traded_at: "2026-11-02T10:00:00+01:00", asset: "BTC", side: "buy", quantity: 0.02, price_czk: 30000 },
  { id: "s1", traded_at: "2026-12-05T10:00:00+01:00", asset: "BTC", side: "sell", quantity: 0.005, price_czk: 12000 },
  { id: "kas", traded_at: "2026-08-01T10:00:00+02:00", asset: "KAS", side: "sell", quantity: 100, price_czk: 4000 },
  { id: "xdg", traded_at: "2026-12-03T10:00:00+01:00", asset: "XDG", side: "buy", quantity: 50, price_czk: 800 },
];

const wallets: CryptoHolding[] = [
  { asset: "BTC", quantity: 0.06118, as_of: "2026-12-10T00:00:00+01:00", created_at: "2026-12-10T00:00:00+01:00", note: "trezor" },
  { asset: "BTC", quantity: 0.00712303, as_of: "2026-12-10T00:00:00+01:00", created_at: "2026-12-10T00:00:01+01:00", note: "anycoin" },
];

describe("bitcoin trades", () => {
  it("keeps the bitcoin month on BTC and counts every crypto sale toward the 100 000 Kč limit", () => {
    const report = bitcoinReport(trades, [], "2026-12");
    expect(report.monthBuyBtc).toBe(0.01);
    expect(report.monthBuyCzk).toBe(20000);
    expect(report.monthSellBtc).toBe(0.005);
    expect(report.monthSellCzk).toBe(12000);
    expect(report.totalBuyBtc).toBe(0.03);
    expect(report.totalBuyCzk).toBe(50000);
    expect(report.averageCzk).toBe(Math.round(50000 / 0.03));
    expect(report.holdingBtc).toBe(0);
    expect(report.holdingLine).toBeNull();
    expect(report.salesYearCzk).toBe(16000);
    expect(report.salesLimitCzk).toBe(100000);
    expect(report.trades.map((row) => row.id)).toEqual(["s1", "b1", "b2"]);
    expect(report.trades.find((row) => row.id === "b1")?.freeAt).toBe("2029-12-02");
    expect(report.trades.find((row) => row.id === "s1")?.freeAt).toBeNull();
  });

  it("uses Trezor plus Anycoin, then only BTC trades after that date", () => {
    const before = bitcoinReport(trades, wallets, "2026-12");
    expect(before.holdingBtc).toBe(0.06830303);
    expect(before.holdingLine).toBe("stav k 10. 12. 2026 · Trezor 0,06118 BTC · Anycoin 0,00712303 BTC");

    const after: CryptoTrade[] = [
      ...trades,
      { id: "later-buy", traded_at: "2026-12-11T10:00:00+01:00", asset: "BTC", side: "buy", quantity: 0.001, price_czk: 2000 },
      { id: "later-sell", traded_at: "2026-12-12T10:00:00+01:00", asset: "BTC", side: "sell", quantity: 0.0005, price_czk: 1000 },
      { id: "later-kas", traded_at: "2026-12-12T10:00:00+01:00", asset: "KAS", side: "buy", quantity: 10, price_czk: 300 },
    ];
    const report = bitcoinReport(after, wallets, "2026-12");
    expect(report.holdingBtc).toBe(0.06880303);
    expect(report.monthBuyBtc).toBe(0.011);
    expect(report.salesYearCzk).toBe(17000);
  });

  it("lets a newer blank correction replace the wallet sum", () => {
    const older: CryptoHolding[] = [
      ...wallets,
      { asset: "BTC", quantity: 0.01, as_of: "2026-12-01T00:00:00+01:00", created_at: "2026-12-01T00:00:00+01:00" },
    ];
    expect(bitcoinReport(trades, older, "2026-12").holdingBtc).toBe(0.06830303);

    const newer: CryptoHolding[] = [
      ...wallets,
      { asset: "BTC", quantity: 0.05, as_of: "2026-12-15T00:00:00+01:00", created_at: "2026-12-15T00:00:00+01:00" },
    ];
    const report = bitcoinReport([], newer, "2026-12");
    expect(report.holdingBtc).toBe(0.05);
    expect(report.holdingLine).toBe("stav k 15. 12. 2026");
  });

  it("reads a CoinGecko crown price", () => {
    expect(parseCoinGeckoBtcCzk({ bitcoin: { czk: 1500000 } })).toBe(1500000);
    expect(parseCoinGeckoBtcCzk({ bitcoin: {} })).toBeNull();
  });
});
