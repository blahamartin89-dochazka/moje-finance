import { describe, expect, it } from "vitest";
import { bitcoinReport, type CryptoHolding, type CryptoTrade } from "./crypto-trades";
import { parseCoinGeckoBtcCzk } from "./btc-price";

const trades: CryptoTrade[] = [
  { id: "b1", traded_at: "2026-12-02T10:00:00+01:00", asset: "BTC", side: "buy", quantity: 0.01, price_czk: 20000 },
  { id: "b2", traded_at: "2026-11-02T10:00:00+01:00", asset: "BTC", side: "buy", quantity: 0.02, price_czk: 30000 },
  { id: "s1", traded_at: "2026-12-05T10:00:00+01:00", asset: "BTC", side: "sell", quantity: 0.005, price_czk: 12000 },
];

describe("bitcoin trades", () => {
  it("splits the month into buys and sells and keeps the 100 000 Kč sales limit", () => {
    const report = bitcoinReport(trades, [], "2026-12");
    expect(report.monthBuyBtc).toBe(0.01);
    expect(report.monthBuyCzk).toBe(20000);
    expect(report.monthSellBtc).toBe(0.005);
    expect(report.monthSellCzk).toBe(12000);
    expect(report.totalBuyBtc).toBe(0.03);
    expect(report.totalBuyCzk).toBe(50000);
    expect(report.averageCzk).toBe(Math.round(50000 / 0.03));
    expect(report.computedBtc).toBe(0.025);
    expect(report.holdingBtc).toBe(0.025);
    expect(report.corrected).toBe(false);
    expect(report.referenceTotal).toBeNull();
    expect(report.referenceLine).toBeNull();
    expect(report.salesYearCzk).toBe(12000);
    expect(report.salesLimitCzk).toBe(100000);
    expect(report.trades.find((row) => row.id === "b1")?.freeAt).toBe("2029-12-02");
    expect(report.trades.find((row) => row.id === "s1")?.freeAt).toBeNull();
  });

  it("uses the latest manual correction when one exists", () => {
    const holdings: CryptoHolding[] = [
      { asset: "BTC", quantity: 0.01, as_of: "2026-12-01T00:00:00Z", created_at: "2026-12-01T00:00:00Z" },
      { asset: "BTC", quantity: 0.04, as_of: "2026-12-08T00:00:00Z", created_at: "2026-12-08T00:00:00Z" },
    ];
    const report = bitcoinReport(trades, holdings, "2026-12");
    expect(report.computedBtc).toBe(0.025);
    expect(report.holdingBtc).toBe(0.04);
    expect(report.corrected).toBe(true);
    expect(report.referenceLine).toBeNull();
  });

  it("compares buys minus sells with Trezor plus Anycoin and leaves the value on the trades", () => {
    const holdings: CryptoHolding[] = [
      { asset: "BTC", quantity: 0.06118, as_of: "2026-12-10T00:00:00+01:00", created_at: "2026-12-10T00:00:00+01:00", note: "trezor" },
      { asset: "BTC", quantity: 0.00712303, as_of: "2026-12-10T00:00:00+01:00", created_at: "2026-12-10T00:00:01+01:00", note: "anycoin" },
    ];
    const report = bitcoinReport(trades, holdings, "2026-12");
    expect(report.computedBtc).toBe(0.025);
    expect(report.holdingBtc).toBe(0.025);
    expect(report.corrected).toBe(false);
    expect(report.referenceTotal).toBe(0.06830303);
    expect(report.referenceDiffers).toBe(true);
    expect(report.referenceLine).toBe("Trezor 0,06118 BTC · Anycoin 0,00712303 BTC · celkem 0,06830303 BTC");
  });

  it("stays quiet when the trade total is within 0.00001 BTC of Trezor plus Anycoin", () => {
    const matched: CryptoTrade[] = [
      { id: "all", traded_at: "2026-12-01T10:00:00+01:00", asset: "BTC", side: "buy", quantity: 0.06830303, price_czk: 1000 },
    ];
    const holdings: CryptoHolding[] = [
      { asset: "BTC", quantity: 0.06118, as_of: "2026-12-10T00:00:00+01:00", created_at: "2026-12-10T00:00:00+01:00", note: "trezor" },
      { asset: "BTC", quantity: 0.00712303, as_of: "2026-12-10T00:00:00+01:00", created_at: "2026-12-10T00:00:00+01:00", note: "anycoin" },
    ];
    const same = bitcoinReport(matched, holdings, "2026-12");
    expect(same.referenceTotal).toBe(0.06830303);
    expect(same.referenceDiffers).toBe(false);
    expect(same.referenceLine).toBeNull();

    const edge: CryptoTrade[] = [
      { id: "edge", traded_at: "2026-12-01T10:00:00+01:00", asset: "BTC", side: "buy", quantity: 0.06829303, price_czk: 1000 },
    ];
    expect(bitcoinReport(edge, holdings, "2026-12").referenceDiffers).toBe(false);
    const over: CryptoTrade[] = [
      { id: "over", traded_at: "2026-12-01T10:00:00+01:00", asset: "BTC", side: "buy", quantity: 0.06829202, price_czk: 1000 },
    ];
    expect(bitcoinReport(over, holdings, "2026-12").referenceDiffers).toBe(true);
  });

  it("reads a CoinGecko crown price", () => {
    expect(parseCoinGeckoBtcCzk({ bitcoin: { czk: 1500000 } })).toBe(1500000);
    expect(parseCoinGeckoBtcCzk({ bitcoin: {} })).toBeNull();
  });
});
