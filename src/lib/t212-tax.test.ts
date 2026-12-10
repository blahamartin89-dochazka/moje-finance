import { describe, expect, it } from "vitest";
import { formatAmountKc, formatPercent1, holdingDaysLabel } from "./cz-money";
import {
  HISTORY_DIVIDEND_COLUMNS,
  HISTORY_INTEREST_COLUMNS,
  SALE_LOT_COLUMNS,
  dividendReport,
  fetchAllPages,
  interestReport,
  isSnapshotStale,
  newestSnapshot,
  salesReport,
  taxYears,
} from "./t212-tax";

describe("czech amounts", () => {
  it("uses two decimals only under one thousand crowns", () => {
    expect(formatAmountKc(63.57)).toBe("63,57\u00a0Kč");
    expect(formatAmountKc(112.47)).toBe("112,47\u00a0Kč");
    expect(formatAmountKc(132.3)).toBe("132,30\u00a0Kč");
    expect(formatAmountKc(19.83)).toBe("19,83\u00a0Kč");
    expect(formatAmountKc(9836.43)).toBe("9\u00a0836\u00a0Kč");
    expect(formatAmountKc(66760.43)).toBe("66\u00a0760\u00a0Kč");
    expect(formatAmountKc(45967.46)).toBe("45\u00a0967\u00a0Kč");
    expect(formatPercent1(9836.43 / 100_000)).toBe("9,8");
  });

  it("names a holding in Czech", () => {
    expect(holdingDaysLabel(1)).toBe("držen 1 den");
    expect(holdingDaysLabel(3)).toBe("držen 3 dny");
    expect(holdingDaysLabel(77)).toBe("držen 77 dní");
  });
});

describe("trading 212 snapshots", () => {
  it("picks the newest row of a kind by created_at", () => {
    const rows = [
      { kind: "akcie", taken_at: "2026-12-10", created_at: "2026-12-10T10:20:11Z", value_czk: 66747.16 },
      { kind: "akcie", taken_at: "2026-11-28", created_at: "2026-12-10T10:24:51Z", value_czk: 66760.43 },
      { kind: "hotovost_t212", taken_at: "2026-12-10", created_at: "2026-12-10T10:24:51Z", value_czk: 45967.46 },
    ];
    expect(newestSnapshot(rows, "akcie")?.value_czk).toBe(66760.43);
    expect(newestSnapshot(rows, "hotovost_t212")?.value_czk).toBe(45967.46);
  });

  it("warns only after 36 hours", () => {
    const now = new Date("2026-12-12T00:00:00Z");
    expect(isSnapshotStale("2026-12-10T11:00:00Z", now)).toBe(true);
    expect(isSnapshotStale("2026-12-10T12:00:00Z", now)).toBe(false);
  });
});

describe("tax pack", () => {
  it("sums interest by Czech month and dividends from the stored amounts", () => {
    const interest = interestReport([
      { amount_czk: "30.20", occurred_at: "2026-01-15T10:00:00Z" },
      { amount_czk: 33.37, occurred_at: "2026-02-02T10:00:00Z" },
    ]);
    expect(interest.total).toBe(63.57);
    expect(interest.months.map((month) => month.label)).toEqual(["leden", "únor"]);

    const dividends = dividendReport([
      { occurred_at: "2026-03-01T10:00:00Z", name: "Fond", ticker: "ABC", amount_czk: "50", gross_amount_czk: "58.82", withholding_tax_czk: "8.82" },
      { occurred_at: "2026-06-01T10:00:00Z", name: "Druhý", ticker: "DEF", amount_czk: "62.47", gross_amount_czk: "73.48", withholding_tax_czk: "11.01" },
    ]);
    expect(dividends.net).toBe(112.47);
    expect(dividends.gross).toBe(132.3);
    expect(dividends.tax).toBe(19.83);
    expect(dividends.payments[0].name).toBe("Druhý");
  });

  it("groups sales from the database lots and keeps exempt sales out of the limit", () => {
    const lots = [
      ...Array.from({ length: 15 }, (_, index) => lot(`s${index}`, 600, false)),
      lot("s15", 836.43, false),
      lot("s16", 5000, true),
    ];
    const report = salesReport(lots);
    expect(report.sales).toHaveLength(17);
    expect(report.taxableProceeds).toBe(9836.43);
    expect(report.allProceeds).toBe(14836.43);
    expect(formatPercent1(report.ratio)).toBe("9,8");
    expect(report.level).toBe("ok");
    expect(report.sales.find((sale) => sale.sellId === "s16")?.badge).toBe("osvobozeno");
    expect(report.sales.find((sale) => sale.sellId === "s0")?.badge).toBe("nesplnen");
  });

  it("marks a sale partial when only some lots passed the time test", () => {
    const report = salesReport([lot("mix", 100, false, "b1"), lot("mix", 100, true, "b2")]);
    expect(report.sales[0].badge).toBe("castecne");
    expect(report.taxableProceeds).toBe(100);
  });

  it("lists years newest first and always keeps the current year", () => {
    expect(taxYears([{ tax_year: 2024 }, { tax_year: "2026" }, { tax_year: 2025 }], new Date("2026-12-10T12:00:00Z"))).toEqual([
      2026, 2025, 2024,
    ]);
  });

  it("pages past one thousand rows and never asks for the raw payload", () => {
    expect(HISTORY_INTEREST_COLUMNS.includes("raw")).toBe(false);
    expect(HISTORY_DIVIDEND_COLUMNS.includes("raw")).toBe(false);
    expect(SALE_LOT_COLUMNS.includes("raw")).toBe(false);
    return expect(
      fetchAllPages(async (from, to) => {
        const size = to - from + 1;
        if (from >= 1500) return { data: [], error: null };
        return { data: Array.from({ length: Math.min(size, 1500 - from) }, (_, index) => from + index), error: null };
      }),
    ).resolves.toHaveLength(1500);
  });
});

function lot(sellId: string, proceeds: number, passed: boolean, buyId = "buy"): Record<string, unknown> {
  return {
    sell_id: sellId,
    sold_at: "2026-06-01T10:00:00Z",
    name: "Akcie",
    ticker: "ABC",
    bought_at: buyId === "b2" ? "2020-01-01T10:00:00Z" : "2026-03-01T10:00:00Z",
    quantity: 1,
    proceeds_czk: proceeds,
    cost_czk: 10,
    holding_days: passed ? 2000 : 77,
    time_test_passes_after: passed ? "2023-01-01" : "2029-03-01",
    time_test_passed: passed,
  };
}
