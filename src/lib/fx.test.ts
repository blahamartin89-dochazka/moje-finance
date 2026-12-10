import { describe, expect, it } from "vitest";
import { crownQuote, parseCnbYear, perUnitOn } from "./fx";
import { bookFromTexts, loadFxBook } from "./fx-load";
import { categoryTotals, incomeReceived } from "./select";
import { createDemoState } from "./sample";

const YEAR = [
  "Datum|1 PLN|100 HUF",
  "04.12.2026|5,400|6,100",
  "07.12.2026|5,500|6,200",
].join("\n");

const NOW = new Date("2026-12-10T12:00:00+01:00");

describe("ČNB rates", () => {
  const table = parseCnbYear(YEAR);

  it("turns the quantity into a rate for one unit", () => {
    expect(table.perUnit["2026-12-07"]?.PLN).toBeCloseTo(5.5);
    expect(table.perUnit["2026-12-07"]?.HUF).toBeCloseTo(0.062);
  });

  it("uses the last published rate before a weekend", () => {
    expect(perUnitOn(table, "PLN", "2026-12-06")).toBeCloseTo(5.4);
    expect(perUnitOn(table, "PLN", "2026-12-05")).toBeCloseTo(5.4);
    expect(perUnitOn(table, "PLN", "2026-12-07")).toBeCloseTo(5.5);
  });

  it("converts a zloty payment to whole crowns and keeps an unknown currency out", () => {
    const book = bookFromTexts([{ year: "2026", text: YEAR }]);
    expect(crownQuote(79.96, "PLN", "2026-12-06T11:00:00+01:00", book)).toEqual({ status: "converted", czk: 432 });
    expect(crownQuote(3500, "HUF", "2026-12-07T11:00:00+01:00", book)).toEqual({ status: "converted", czk: 217 });
    expect(crownQuote(10, "XXX", "2026-12-07T11:00:00+01:00", book).status).toBe("unknown");
    expect(crownQuote(10, "PLN", "2026-12-07T11:00:00+01:00", null).status).toBe("loading");
  });

  it("adds the converted crowns to the category and to income", () => {
    const state = createDemoState(NOW);
    state.month = "2026-12";
    state.transactions = [
      {
        ...state.transactions[0],
        id: "shop",
        amount: 79.96,
        currency: "PLN",
        direction: "out",
        category: "nakupy",
        booked_at: "2026-12-06T11:00:00+01:00",
        duplicate_of: null,
        split_parent_id: null,
      },
      {
        ...state.transactions[0],
        id: "pay",
        amount: 10,
        currency: "EUR",
        direction: "in",
        category: null,
        booked_at: "2026-12-07T11:00:00+01:00",
        merchant: "Klient",
        note: null,
        duplicate_of: null,
        split_parent_id: null,
      },
    ];
    const book = bookFromTexts([{ year: "2026", text: "Datum|1 PLN|1 EUR\n04.12.2026|5,400|24,000\n07.12.2026|5,500|25,000\n" }]);
    expect(categoryTotals(state, "2026-12", book)).toEqual([
      expect.objectContaining({ total: 432, approx: true }),
    ]);
    expect(incomeReceived(state, "2026-12", book)).toBe(250);
  });

  it("keeps a downloaded year and does not fetch it again", async () => {
    const memory = new Map<string, string>();
    const storage = {
      getItem: (key: string) => memory.get(key) ?? null,
      setItem: (key: string, value: string) => void memory.set(key, value),
    };
    let calls = 0;
    const fetchText = async () => {
      calls += 1;
      return YEAR;
    };
    await loadFxBook(["2025"], new Date("2026-12-10T12:00:00+01:00"), storage, fetchText);
    await loadFxBook(["2025"], new Date("2026-12-10T12:00:00+01:00"), storage, fetchText);
    expect(calls).toBe(1);
  });
});
