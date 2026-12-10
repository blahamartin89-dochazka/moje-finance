import { describe, expect, it } from "vitest";
import { contractMatches, groupContracts } from "./contracts";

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
