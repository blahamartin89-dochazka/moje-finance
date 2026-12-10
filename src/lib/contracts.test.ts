import { describe, expect, it } from "vitest";
import { contractMatches, groupContracts, nearestDeadline, paymentFact, shortenFileName } from "./contracts";

describe("file names", () => {
  it("keeps the extension and does not grow without a limit", () => {
    const name = "Smlouva-o-sdruzene-dodavce-elektriny-CEZ-Sonov-2024-finalni-verze.pdf";
    const short = shortenFileName(name, 32);
    expect(short.endsWith(".pdf")).toBe(true);
    expect(short.includes("…")).toBe(true);
    expect(short.length).toBeLessThanOrEqual(32);
    expect(shortenFileName("kratke.pdf")).toBe("kratke.pdf");
  });
});

describe("contracts", () => {
  const cez = {
    type: "energie",
    title: "ČEZ elektřina Sonov",
    provider: "ČEZ",
    contractNumber: "123456",
  };

  it("matches the label, provider and contract number", () => {
    expect(contractMatches(cez, "sonov")).toBe(true);
    expect(contractMatches(cez, "čez")).toBe(true);
    expect(contractMatches(cez, "123")).toBe(true);
    expect(contractMatches(cez, "voda")).toBe(false);
    expect(contractMatches(cez, "  ")).toBe(true);
  });

  it("picks the monthly payment and the nearest upcoming deadline", () => {
    const terms = {
      provider: "ČEZ",
      contract_number: "1",
      premium_amount: 800,
      premium_frequency: "ročně",
      monthly_payment: 2400,
      end_date: "2027-01-01",
      cancel_deadline: "2026-11-01",
      fixation_end: "2026-12-01",
    };
    expect(paymentFact(terms)?.replace(/\s/g, "")).toBe("2400Kčměsíčně");
    expect(nearestDeadline(terms, "2026-10-01")?.label).toBe("Výpověď");
  });

  it("groups by type and hides empty groups", () => {
    const groups = groupContracts([
      { type: "dum", title: "Dům" },
      { type: "energie", title: "ČEZ" },
      { type: "energie", title: "Plyn" },
    ]);
    expect(groups.map((group) => [group.label, group.items.length])).toEqual([
      ["Dům", 1],
      ["Energie", 2],
    ]);
  });
});
