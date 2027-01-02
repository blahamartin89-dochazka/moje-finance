import { describe, expect, it } from "vitest";
import { addCategories, reorderCategories } from "./actions";
import {
  applyCategoryOrder,
  assignChoices,
  childCategories,
  moveCategoryId,
  offeredCategories,
  reparentSubcategory,
  sortCategoryGroup,
} from "./categories";
import { createDemoState } from "./sample";
import { mergeCategoryLists, mergeSettings } from "./sync";
import type { Category, Settings } from "./types";

const NOW = new Date("2026-11-28T18:00:00+01:00");

function cat(id: string, extra: Partial<Category> = {}): Category {
  return { id, label: id, icon: "dots", tint: "#fff", color: "#000", ...extra };
}

const settings: Settings = {
  living_budget: 20000,
  fixed_costs: 15377,
  credit_balance: 3365,
  reserve_target: 30000,
  reserve_current: 3351,
  categories: [],
  updated_at: NOW.toISOString(),
};

describe("category tile order", () => {
  it("keeps the current order until a position is saved", () => {
    const items = [cat("nakupy"), cat("auto"), cat("domov")];
    expect(sortCategoryGroup(items).map((item) => item.id)).toEqual(["nakupy", "auto", "domov"]);
    expect(offeredCategories(items, "out").map((item) => item.id)).toEqual(["nakupy", "auto", "domov"]);
  });

  it("uses the saved manual order and puts categories without a place at the end", () => {
    const items = [cat("nakupy", { sort: 2 }), cat("auto", { sort: 0 }), cat("nova"), cat("domov", { sort: 1 })];
    expect(sortCategoryGroup(items).map((item) => item.id)).toEqual(["auto", "domov", "nakupy", "nova"]);
    expect(offeredCategories(items, "out").map((item) => item.id)).toEqual(["auto", "domov", "nakupy", "nova"]);
  });

  it("orders subcategory tiles inside their parent only", () => {
    const items = [
      cat("auto"),
      cat("oprava", { parent_id: "auto", sort: 1 }),
      cat("nakupy"),
      cat("nafta", { parent_id: "auto", sort: 0 }),
      cat("drogerie", { parent_id: "nakupy" }),
    ];
    expect(childCategories(items, "auto").map((item) => item.id)).toEqual(["nafta", "oprava"]);
    expect(childCategories(items, "nakupy").map((item) => item.id)).toEqual(["drogerie"]);
    expect(offeredCategories(items, "out").map((item) => item.id)).toEqual(["auto", "nakupy"]);
  });

  it("keeps Příjmy first for incoming payments and still follows saved order inside each group", () => {
    const items = [
      cat("nakupy", { sort: 1 }),
      cat("prijmy"),
      cat("prijmy-ostatni", { parent_id: "prijmy", sort: 0 }),
      cat("auto", { sort: 0 }),
      cat("prijmy-vyplata", { parent_id: "prijmy", sort: 1 }),
    ];
    expect(assignChoices(items, "in").map((item) => item.id)).toEqual([
      "prijmy",
      "prijmy-ostatni",
      "prijmy-vyplata",
      "auto",
      "nakupy",
    ]);
    expect(assignChoices(items, "out").map((item) => item.id)).toEqual(["auto", "nakupy"]);
  });

  it("moves one tile and writes the new places", () => {
    expect(moveCategoryId(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
    const next = applyCategoryOrder([cat("a"), cat("b"), cat("c"), cat("keep", { sort: 9 })], ["c", "a", "b"]);
    expect(next.find((item) => item.id === "c")?.sort).toBe(0);
    expect(next.find((item) => item.id === "a")?.sort).toBe(1);
    expect(next.find((item) => item.id === "b")?.sort).toBe(2);
    expect(next.find((item) => item.id === "keep")?.sort).toBe(9);
  });

  it("saves the order on settings and leaves a new category at the end", () => {
    const state = createDemoState(NOW);
    const before = offeredCategories(state.settings.categories, "out").map((item) => item.id);
    const moved = [before[1]!, before[0]!, ...before.slice(2)];
    const reordered = reorderCategories(state, moved, NOW);
    expect(offeredCategories(reordered.settings.categories, "out").map((item) => item.id)).toEqual(moved);
    const added = addCategories(reordered, [cat("darky")], NOW);
    expect(offeredCategories(added.settings.categories, "out").at(-1)?.id).toBe("darky");
    expect(added.settings.categories.find((item) => item.id === "darky")?.sort).toBeUndefined();
  });

  it("clears the saved place when a subcategory moves under another parent", () => {
    const items = [
      cat("auto"),
      cat("zdravi"),
      cat("nafta", { parent_id: "auto", sort: 0 }),
      cat("oprava", { parent_id: "auto", sort: 1 }),
    ];
    const moved = reparentSubcategory(items, "nafta", "zdravi");
    expect(moved?.find((item) => item.id === "nafta")).toMatchObject({ parent_id: "zdravi" });
    expect(moved?.find((item) => item.id === "nafta")?.sort).toBeUndefined();
    expect(childCategories(moved ?? [], "auto").map((item) => item.id)).toEqual(["oprava"]);
    expect(childCategories(moved ?? [], "zdravi").map((item) => item.id)).toEqual(["nafta"]);
  });

  it("keeps the newer saved order when settings from two devices merge", () => {
    const older = {
      ...settings,
      updated_at: "2026-12-01T00:00:00Z",
      categories: [cat("nakupy", { sort: 0 }), cat("auto", { sort: 1 })],
    };
    const newer = {
      ...settings,
      updated_at: "2026-12-02T00:00:00Z",
      categories: [cat("auto", { sort: 0 }), cat("nakupy", { sort: 1 }), cat("domov")],
    };
    const merged = mergeSettings(newer, older);
    expect(merged.categories.map((item) => item.id)).toEqual(["auto", "nakupy", "domov"]);
    expect(offeredCategories(merged.categories, "out").map((item) => item.id)).toEqual(["auto", "nakupy", "domov"]);
    const kept = mergeCategoryLists(
      [cat("auto", { label: "Auto" })],
      [cat("auto", { label: "Vůz", sort: 4 })],
    );
    expect(kept[0]).toMatchObject({ label: "Auto", sort: 4 });
  });
});
