import { describe, expect, it } from "vitest";
import { assignCategory, moveSubcategory } from "./actions";
import { subcategoryMoveTargets } from "./categories";
import { createDemoState } from "./sample";
import { categoryTotals, unassignedPayments } from "./select";

const NOW = new Date("2026-11-28T18:00:00+01:00");

describe("move subcategory", () => {
  it("changes only parent_id, keeps payments, and moves the totals to the new parent", () => {
    const state = createDemoState(NOW);
    const beforePayments = state.transactions.map((row) => ({ id: row.id, category: row.category }));
    expect(state.settings.categories.find((item) => item.id === "drogerie")?.parent_id).toBe("nakupy");
    expect(categoryTotals(state).find((item) => item.category.id === "nakupy")?.total).toBe(4280);

    const next = moveSubcategory(state, "drogerie", "zdravi", NOW);
    const moved = next.settings.categories.find((item) => item.id === "drogerie");
    expect(moved?.parent_id).toBe("zdravi");
    expect(moved?.id).toBe("drogerie");
    expect(next.transactions.map((row) => ({ id: row.id, category: row.category }))).toEqual(beforePayments);
    expect(next.transactions.find((row) => row.merchant === "dm")?.category).toBe("drogerie");

    const totals = categoryTotals(next);
    expect(totals.find((item) => item.category.id === "nakupy")?.total).toBe(3380);
    expect(totals.find((item) => item.category.id === "zdravi")?.total).toBe(900);
    expect(next.settings.updated_at).toBe(NOW.toISOString());
  });

  it("takes the new parent look only when the subcategory had inherited the old one", () => {
    const state = createDemoState(NOW);
    const inherited = moveSubcategory(state, "drogerie", "zdravi", NOW).settings.categories.find((item) => item.id === "drogerie");
    const health = state.settings.categories.find((item) => item.id === "zdravi")!;
    expect(inherited).toMatchObject({ icon: health.icon, color: health.color, tint: health.tint });

    state.settings.categories = state.settings.categories.map((item) =>
      item.id === "drogerie" ? { ...item, icon: "cart", color: "#AF52DE", tint: "#F6E9FF" } : item,
    );
    const custom = moveSubcategory(state, "drogerie", "zdravi", NOW).settings.categories.find((item) => item.id === "drogerie");
    expect(custom).toMatchObject({ icon: "cart", color: "#AF52DE", tint: "#F6E9FF", parent_id: "zdravi" });
  });

  it("does not move a main category and does not mix income with spending", () => {
    const state = createDemoState(NOW);
    expect(moveSubcategory(state, "nakupy", "zdravi", NOW)).toBe(state);
    expect(moveSubcategory(state, "drogerie", "prijmy", NOW)).toBe(state);
    expect(moveSubcategory(state, "drogerie", "prevod", NOW)).toBe(state);
    const targets = subcategoryMoveTargets(state.settings.categories, "drogerie").map((item) => item.id);
    expect(targets).toContain("zdravi");
    expect(targets).not.toContain("nakupy");
    expect(targets).not.toContain("prevod");
    expect(targets).not.toContain("prijmy");
  });
});

describe("leaving assignment", () => {
  it("keeps a saved assignment and leaves the other payments unassigned", () => {
    const state = createDemoState(NOW);
    const queue = unassignedPayments(state.transactions);
    const next = assignCategory(state, queue[0]!.id, "nakupy", NOW);
    expect(next.transactions.find((row) => row.id === queue[0]!.id)?.category).toBe("nakupy");
    expect(unassignedPayments(next.transactions).map((row) => row.id)).toEqual(queue.slice(1).map((row) => row.id));
  });
});
