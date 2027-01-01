import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { addCash, addCategories, assignCategories, assignCategory, assignCreatedCategory, importEmail, splitTransaction } from "./actions";
import { allocatePaycheck } from "./allocate";
import { queueLabel, shortPlace } from "./format";
import { MORE_ROWS, TABS } from "./places";
import { applyImport, parsedToTransaction } from "./import-transaction";
import { parseCsobEmail } from "./csob/parse";
import { createDemoState } from "./sample";
import { categoryBrowse, categoryTotals, foreignSpending, incomeReceived, isRefund, paymentRole, paymentRoleLabel, recentPayments, spentInMonth, unassignedPayments } from "./select";
import { ICON_GROUPS, asksForSubcategory, assignChoices, ensureIncomeCategories, categoryTapSaves, newCategoryWithOptionalChild, offeredCategories, paymentSheetMark, sheetCategoryToSave, shouldOfferSubcategory, subcategoryStepFor } from "./categories";
import { bookFromTexts } from "./fx-load";
import { mergeCategoryLists, mergeSettings, mergeTransactions } from "./sync";
import type { Settings, Transaction } from "./types";

const NOW = new Date("2026-11-28T18:00:00+01:00");
const CNB_YEAR = "Datum|1 PLN|100 HUF\n26.11.2026|5,000|6,200\n27.11.2026|5,000|6,200\n";

const settings: Settings = {
  living_budget: 20000,
  fixed_costs: 15377,
  credit_balance: 3365,
  reserve_target: 30000,
  reserve_current: 3351,
  categories: [],
  updated_at: NOW.toISOString(),
};

describe("places", () => {
  it("keeps five tabs and puts výplata, smlouvy and nastavení under Více", () => {
    expect(TABS.map((tab) => tab.label)).toEqual(["Přehled", "Platby", "Kategorie", "Investice", "Více"]);
    expect(MORE_ROWS.map((row) => row.label)).toEqual(expect.arrayContaining(["Výplata", "Společné výdaje", "Smlouvy", "Nastavení", "Co je nového"]));
  });

  it("keeps the further Co je nového version when settings are merged", () => {
    const older = { ...settings, updated_at: "2026-12-02T00:00:00Z", changelog_seen: "muj-zivot-v21" };
    const newer = { ...settings, updated_at: "2026-12-03T00:00:00Z", changelog_seen: "muj-zivot-v18" };
    expect(mergeSettings(newer, older).changelog_seen).toBe("muj-zivot-v21");
  });
});

describe("allocatePaycheck", () => {
  it("pays the card, then splits the rest evenly for the sample salary", () => {
    const result = allocatePaycheck(67000, settings);
    expect(result).toMatchObject({
      fixed: 15377,
      living: 20000,
      credit: 3365,
      reserve: 14129,
      invest: 14129,
      reserveCapped: false,
    });
    expect(result.fixed + result.living + result.credit + result.reserve + result.invest).toBe(67000);
  });

  it("stops filling the reserve at the target and sends the rest to investice", () => {
    const result = allocatePaycheck(67000, { ...settings, reserve_current: 29000, reserve_target: 30000 });
    expect(result.reserve).toBe(1000);
    expect(result.invest).toBe(27258);
    expect(result.reserveCapped).toBe(true);
  });

  it("gives the odd crown to investice", () => {
    const result = allocatePaycheck(67000, { ...settings, credit_balance: 0 });
    expect(result.credit).toBe(0);
    expect(result.invest).toBe(result.reserve + 1);
  });

  it("stops when the salary runs out", () => {
    const result = allocatePaycheck(10000, settings);
    expect(result.fixed).toBe(10000);
    expect(result.living).toBe(0);
    expect(result.uncovered).toBe(true);
  });
});

describe("sample month", () => {
  const state = createDemoState(NOW);

  it("matches the approved category totals and the recent list", () => {
    const totals = categoryTotals(state);
    expect(totals.slice(0, 3).map((item) => item.category.id)).toEqual(["nakupy", "auto", "restaurace"]);
    expect(totals.map((item) => [item.category.id, item.total])).toEqual([
      ["nakupy", 4280],
      ["auto", 1495],
      ["restaurace", 1066],
      ["domov", 957],
    ]);
    expect(recentPayments(state).slice(0, 4).map((row) => row.merchant)).toEqual([
      "H&M Hradec",
      "Pai Thai",
      "Shell Kudowa",
      "Lidl Náchod",
    ]);
    expect(unassignedPayments(state.transactions)).toHaveLength(3);
    expect(unassignedPayments(state.transactions)[0]).toMatchObject({
      merchant: "Revolut",
      amount: 300,
      card_last4: "2598",
    });
  });

  it("keeps a zloty payment out until the ČNB rate is known", () => {
    const state = createDemoState(NOW);
    const sample = state.transactions.find((row) => row.category === "nakupy");
    if (!sample) throw new Error("missing sample");
    state.transactions.push({ ...sample, id: "pln", amount: 45, currency: "PLN", merchant: "Sklep", booked_at: "2026-11-27T10:00:00+01:00" });
    expect(categoryTotals(state).find((item) => item.category.id === "nakupy")?.total).toBe(4280);
    expect(categoryTotals(state).find((item) => item.category.id === "nakupy")?.pending).toBe(true);
    const book = bookFromTexts([{ year: "2026", text: CNB_YEAR }]);
    const converted = categoryTotals(state, state.month, book).find((item) => item.category.id === "nakupy");
    expect(converted?.total).toBe(4280 + 225);
    expect(converted?.approx).toBe(true);
    state.transactions.push({ ...sample, id: "xxx", amount: 10, currency: "XXX", merchant: "Neznámé" });
    expect(foreignSpending(state, state.month, book)).toEqual([{ currency: "XXX", amount: 10 }]);
  });
});

describe("one-tap actions", () => {
  it("assigns a category and moves to the next unassigned payment", () => {
    const state = createDemoState(NOW);
    const first = unassignedPayments(state.transactions)[0];
    const next = assignCategory(state, first.id, "nakupy", NOW);
    const queue = unassignedPayments(next.transactions);
    expect(queue.some((row) => row.id === first.id)).toBe(false);
    expect(next.transactions.find((row) => row.id === first.id)?.category).toBe("nakupy");
    expect(queue[0].merchant).not.toBe("Revolut");
  });

  it("splits one payment into two categories", () => {
    const state = createDemoState(NOW);
    const first = unassignedPayments(state.transactions)[0];
    const next = splitTransaction(state, first.id, 100, "auto", "nakupy", NOW);
    const children = next.transactions.filter((row) => row.split_parent_id === first.id);
    expect(children.map((row) => row.amount).sort((a, b) => a - b)).toEqual([100, 200]);
    expect(children.map((row) => row.category).sort()).toEqual(["auto", "nakupy"]);
    expect(unassignedPayments(next.transactions).some((row) => row.id === first.id)).toBe(false);
  });

  it("adds a cash payment with one category", () => {
    const state = createDemoState(NOW);
    const next = addCash(state, 80, "restaurace", NOW);
    expect(next.transactions[0]).toMatchObject({
      merchant: "Hotovost",
      amount: 80,
      category: "restaurace",
      source: "manual",
      account: "Hotovost",
    });
  });
});

describe("import merge", () => {
  it("keeps the avízo and hides the earlier card authorization", () => {
    const card = parseCsobEmail({
      subject: "Moje info - Platba kartou",
      body: "dne 28.11.2026 18:16:39 byla autorizována transakce platební kartou. Částka transakce 300,00 CZK ... Místo Revolut**3978* Dublin IE Číslo karty *2598",
    })!;
    const notice = parseCsobEmail({
      subject: "Moje info - Avízo",
      body: "na účtu 213293054 zaúčtována transakce typu: Odchozí úhrada kartou ... Číslo karty *2598 ... Částka -300,00 CZK ... Datum zaúčtování: 28.11.2026 20:02:11",
    })!;
    const first = parsedToTransaction(card, "00000000-0000-4000-8000-0000000000a1", NOW);
    const categorized = { ...first, category: "ostatni" };
    const second = parsedToTransaction(notice, "00000000-0000-4000-8000-0000000000a2", NOW);
    const applied = applyImport([categorized], second);
    expect(applied.outcome).toMatchObject({ status: "merged", canonical: "new" });
    const canonical = applied.rows.find((row) => row.id === second.id);
    const hidden = applied.rows.find((row) => row.id === first.id);
    expect(canonical?.duplicate_of).toBeNull();
    expect(canonical?.category).toBe("ostatni");
    expect(hidden?.duplicate_of).toBe(second.id);
  });

  it("does not insert the same external id twice", () => {
    const card = parseCsobEmail({
      subject: "Moje info - Platba kartou",
      body: "dne 28.11.2026 18:16:39 byla autorizována transakce platební kartou. Částka transakce 300,00 CZK Místo Revolut Číslo karty *2598",
    })!;
    const row = parsedToTransaction(card, "00000000-0000-4000-8000-0000000000b1", NOW);
    const again = parsedToTransaction(card, "00000000-0000-4000-8000-0000000000b2", NOW);
    const applied = applyImport([row], again);
    expect(applied.outcome).toEqual({ status: "exists", id: row.id });
    expect(applied.rows).toHaveLength(1);
  });
});

describe("copy", () => {
  it("pluralizes the assignment queue the way a person would say it", () => {
    expect(queueLabel(1)).toBe("1 platba k přiřazení");
    expect(queueLabel(3)).toBe("3 platby k přiřazení");
    expect(queueLabel(5)).toBe("5 plateb k přiřazení");
  });

  it("shortens card-terminal place names", () => {
    expect(shortPlace("Revolut**3978* Dublin IE")).toBe("Revolut");
    expect(shortPlace("Shell Kudowa")).toBe("Shell Kudowa");
  });
});

describe("mergeTransactions", () => {
  it("keeps the newer local edit and drops pending deletes", () => {
    const older = tx("a", "2026-11-01T00:00:00Z");
    const newer = { ...older, category: "auto", updated_at: "2026-11-02T00:00:00Z" };
    const remoteOnly = tx("b", "2026-11-03T00:00:00Z");
    const doomed = tx("c", "2026-11-03T00:00:00Z");
    const merged = mergeTransactions([newer], [older, remoteOnly, doomed], ["c"], ["a"]);
    expect(merged.find((row) => row.id === "a")?.category).toBe("auto");
    expect(merged.map((row) => row.id).sort()).toEqual(["a", "b"]);
  });

  it("does not upload an untouched copy over a server merge", () => {
    const local = tx("a", "2026-11-01T00:00:00Z");
    const remote = { ...local, duplicate_of: "server", client_updated_at: "2026-11-02T00:00:00Z" };
    const kept = mergeTransactions([{ ...local, category: "jidlo", client_updated_at: "2026-11-03T00:00:00Z" }], [remote], [], ["a"]);
    expect(kept.find((row) => row.id === "a")?.duplicate_of).toBe("server");
    expect(kept.find((row) => row.id === "a")?.category).toBe("jidlo");
  });
});

describe("schema", () => {
  const sql = readFileSync(
    path.join(process.cwd(), "supabase/migrations/20261209080000_finance_ledger.sql"),
    "utf8",
  ).toLowerCase();

  it("adds only finance_ objects, locks them to auth.uid, and keeps import server-side", () => {
    for (const needle of [
      "create table if not exists public.finance_transactions",
      "create table if not exists public.finance_settings",
      "create table if not exists public.finance_month_incomes",
      "user_id uuid not null default auth.uid()",
      "enable row level security",
      "(select auth.uid()) = user_id",
      "public.finance_import_transaction",
      "security definer",
      "revoke all on function public.finance_import_transaction(jsonb) from public, anon, authenticated",
      "grant execute on function public.finance_import_transaction(jsonb) to service_role",
    ]) {
      expect(sql).toContain(needle);
    }
    for (const forbidden of ["user_data", "allowed_emails", "drop table", "app_key", "x-app-key"]) {
      expect(sql).not.toContain(forbidden);
    }
  });
});

describe("income", () => {
  it("skips transfers between Martin's own accounts", () => {
    const state = createDemoState(NOW);
    state.month = "2026-12";
    state.transactions = [
      incoming("t212", 40000, "Bankovní vklad přes JP Morgan", "prevod", null),
      incoming("self", 24000, "Martin Bláha", null, "protistrana 3079675011/3030"),
      incoming("name", 100, "BLAHA MARTIN", "prevod", null),
      incoming("csob", 500, "Převod", null, "Protistrana 213293054/0300"),
      incoming("salary", 85967, "ALVIAN MOST", null, null),
      incoming("payback", 200, "Jan Novák", null, null),
    ];
    expect(incomeReceived(state, "2026-12")).toBe(86167);
    expect(paymentRole(state.transactions[0], state.settings.categories)).toBe("transfer");
    expect(paymentRole(state.transactions[1], state.settings.categories)).toBe("transfer");
    expect(paymentRoleLabel("transfer")).toBe("Převod");
    expect(paymentRole(state.transactions[5], state.settings.categories)).toBe("income");
    expect(paymentRoleLabel("income")).toBe("Příjem");
  });

  it("counts an incoming payment as income until it is assigned to Převod", () => {
    const state = createDemoState(NOW);
    state.month = "2026-12";
    state.transactions = [
      incoming("t212", 40000, "Bankovní vklad přes JP Morgan", null, null),
      incoming("salary", 1000, "ALVIAN MOST", null, null),
    ];
    expect(paymentRole(state.transactions[0], state.settings.categories)).toBe("income");
    const assigned = assignCategory(state, "t212", "prevod", NOW);
    expect(assigned.transactions.find((row) => row.id === "t212")?.category).toBe("prevod");
    expect(paymentRole(assigned.transactions.find((row) => row.id === "t212")!, assigned.settings.categories)).toBe("transfer");
    expect(incomeReceived(assigned, "2026-12")).toBe(1000);
  });

  it("treats Příjmy as income, not spending, and only offers it for incoming payments", () => {
    const state = createDemoState(NOW);
    state.month = "2026-12";
    const kept = { id: "vanoce", label: "Vánoce", icon: "gift" as const, tint: "#fff", color: "#000" };
    state.settings.categories = ensureIncomeCategories([kept, ...state.settings.categories]);
    expect(state.settings.categories.find((item) => item.id === "vanoce")?.label).toBe("Vánoce");
    expect(ensureIncomeCategories(state.settings.categories)).toBe(state.settings.categories);
    state.transactions = [
      incoming("salary", 80000, "ALVIAN MOST", "prijmy-vyplata", null),
      incoming("gift", 500, "Babička", "prijmy-ostatni", null),
      incoming("open", 100, "Kamarád", null, null),
      { ...incoming("lunch", 200, "Restaurace", "restaurace", null), direction: "out" },
    ];
    expect(isRefund(state.transactions[0], state.settings.categories)).toBe(false);
    expect(paymentRole(state.transactions[0], state.settings.categories)).toBe("income");
    expect(paymentRoleLabel("income", null, { incomeDetail: "Výplata" })).toBe("Příjem · Výplata");
    expect(incomeReceived(state, "2026-12")).toBe(80600);
    expect(spentInMonth(state, "2026-12")).toBe(200);
    expect(categoryTotals(state, "2026-12").some((item) => item.category.id === "prijmy")).toBe(false);
    expect(offeredCategories(state.settings.categories, "out").some((item) => item.id === "prijmy")).toBe(false);
    expect(assignChoices(state.settings.categories, "in").slice(0, 3).map((item) => item.id)).toEqual([
      "prijmy",
      "prijmy-vyplata",
      "prijmy-ostatni",
    ]);
  });

  it("treats an incoming payment in a spending category as a refund", () => {
    const state = createDemoState(NOW);
    state.month = "2026-12";
    state.settings.categories = [
      { id: "restaurace", label: "Restaurace", icon: "utensils", tint: "#fff", color: "#000" },
    ];
    state.transactions = [
      { ...incoming("lunch", 480, "Restaurace", "restaurace", null), direction: "out" },
      incoming("back", 200, "Jan Novák", "restaurace", null),
      incoming("open", 50, "Kamarád", null, null),
    ];
    expect(incomeReceived(state, "2026-12")).toBe(50);
    expect(categoryTotals(state, "2026-12")).toEqual([
      expect.objectContaining({ total: 280 }),
    ]);
    expect(unassignedPayments(state.transactions).map((row) => row.id)).toEqual(["open"]);
  });
});

describe("subcategories", () => {
  it("rolls children and their refunds into the parent", () => {
    const state = createDemoState(NOW);
    state.month = "2026-12";
    state.settings.categories = [
      { id: "auto", label: "Auto", icon: "car", tint: "#fff", color: "#000" },
      { id: "nafta", label: "Nafta", icon: "car", tint: "#fff", color: "#000", parent_id: "auto" },
      { id: "oprava", label: "Oprava", icon: "car", tint: "#fff", color: "#000", parent_id: "auto" },
    ];
    state.transactions = [
      { ...incoming("fuel", 40, "Pumpa", "nafta", null), direction: "out" },
      { ...incoming("fix", 10, "Servis", "oprava", null), direction: "out" },
      { ...incoming("plain", 100, "Poplatek", "auto", null), direction: "out" },
      incoming("back", 20, "Kamarád", "nafta", null),
    ];
    expect(categoryTotals(state, "2026-12")).toEqual([expect.objectContaining({ total: 130 })]);
    expect(categoryTotals(state, "2026-12")[0]?.category.id).toBe("auto");
    expect(incomeReceived(state, "2026-12")).toBe(0);
  });

  it("asks for the second step only when a visible subcategory exists, and never for Převod", () => {
    const base = { icon: "car" as const, tint: "#fff", color: "#000" };
    const categories = [
      { id: "auto", label: "Auto", ...base },
      { id: "nafta", label: "Nafta", ...base, parent_id: "auto" },
      { id: "restaurace", label: "Restaurace", ...base },
      { id: "domov", label: "Domov", ...base },
      { id: "skryta", label: "Skrytá", ...base, parent_id: "domov", hidden: true },
      { id: "prevod", label: "Převod", ...base },
      { id: "vklad", label: "Vklad", ...base, parent_id: "prevod" },
    ];
    expect(asksForSubcategory(categories, "auto")).toBe(true);
    expect(asksForSubcategory(categories, "restaurace")).toBe(false);
    expect(asksForSubcategory(categories, "domov")).toBe(false);
    expect(asksForSubcategory(categories, "prevod")).toBe(false);
    expect(subcategoryStepFor(categories, "nafta")).toBe("auto");
    expect(subcategoryStepFor(categories, "auto")).toBe("auto");
    expect(subcategoryStepFor(categories, "restaurace")).toBeNull();
    expect(subcategoryStepFor(categories, "prevod")).toBeNull();
    expect(subcategoryStepFor(categories, "vklad")).toBeNull();
    expect(paymentSheetMark(categories, "nafta")).toEqual({ parentId: "auto", caption: "Nafta" });
    expect(paymentSheetMark(categories, "auto")).toEqual({ parentId: "auto", caption: null });
    expect(paymentSheetMark(categories, "restaurace")).toEqual({ parentId: "restaurace", caption: null });
    expect(paymentSheetMark(categories, "prijmy-vyplata")).toEqual({ parentId: null, caption: null });
    const withIncome = [
      ...categories,
      { id: "prijmy", label: "Příjmy", ...base },
      { id: "prijmy-vyplata", label: "Výplata", ...base, parent_id: "prijmy" },
    ];
    expect(paymentSheetMark(withIncome, "prijmy-vyplata")).toEqual({ parentId: "prijmy", caption: "Výplata" });
    expect(sheetCategoryToSave("restaurace", null)).toBe("restaurace");
    expect(sheetCategoryToSave("obedy-v-praci", "domov")).toBe("obedy-v-praci");
    expect(sheetCategoryToSave(undefined, "domov")).toBe("domov");
    expect(sheetCategoryToSave(undefined, null)).toBeNull();
    expect(categoryTapSaves(true)).toBe(false);
    expect(categoryTapSaves(false)).toBe(true);
    expect(shouldOfferSubcategory(categories, "auto")).toBe(true);
    expect(shouldOfferSubcategory(categories, "nafta")).toBe(false);
    expect(shouldOfferSubcategory(categories, "prevod")).toBe(false);
  });

  it("creates the parent and the child together when the subcategory name is filled", () => {
    const existing = [{ id: "auto", label: "Auto", icon: "car" as const, tint: "#fff", color: "#000" }];
    const draft = { label: "Zdraví", icon: "heart" as const, tint: "#fff", color: "#000" };
    expect(newCategoryWithOptionalChild(existing, draft, "  ").child).toBeUndefined();
    const pair = newCategoryWithOptionalChild(existing, draft, "Lékárna");
    expect(pair.parent.id).toBe("zdravi");
    expect(pair.child).toMatchObject({ label: "Lékárna", parent_id: "zdravi" });
    const state = createDemoState(NOW);
    const payment = state.transactions[0];
    expect(payment).toBeTruthy();
    const next = assignCategories(addCategories(state, [pair.parent, pair.child!], NOW), [payment!.id], pair.child!.id, NOW);
    expect(next.settings.categories.some((item) => item.id === "zdravi")).toBe(true);
    expect(next.transactions.find((row) => row.id === payment!.id)?.category).toBe(pair.child!.id);
  });

  it("assigns the open payment when a new subcategory or category is saved", () => {
    const state = createDemoState(NOW);
    const open = unassignedPayments(state.transactions)[1];
    const other = unassignedPayments(state.transactions)[0];
    expect(open && other && open.id !== other.id).toBeTruthy();
    const parent = { id: "predplatne", label: "Předplatné", icon: "gift" as const, tint: "#fff", color: "#000" };
    const child = { id: "ai", label: "AI", icon: "gift" as const, tint: "#fff", color: "#000", parent_id: "predplatne" };
    const base = addCategories(state, [parent], NOW);
    const next = assignCreatedCategory(base, [open!.id], child, undefined, NOW);
    expect(next.settings.categories).toEqual(expect.arrayContaining([expect.objectContaining({ id: "ai", parent_id: "predplatne" })]));
    expect(next.transactions.find((row) => row.id === open!.id)?.category).toBe("ai");
    expect(next.transactions.find((row) => row.id === other!.id)?.category).not.toBe("ai");

    const fresh = { label: "Stream", icon: "gift" as const, tint: "#fff", color: "#000" };
    const alone = assignCreatedCategory(state, [open!.id], { ...fresh, id: "stream" }, undefined, NOW);
    expect(alone.transactions.find((row) => row.id === open!.id)?.category).toBe("stream");
    const pair = newCategoryWithOptionalChild(state.settings.categories, fresh, "AI");
    const withChild = assignCreatedCategory(state, [open!.id], pair.parent, pair.child, NOW);
    expect(withChild.transactions.find((row) => row.id === open!.id)?.category).toBe(pair.child!.id);
  });

  it("moves several payments onto one subcategory", () => {
    const state = createDemoState(NOW);
    const ids = state.transactions.slice(0, 2).map((row) => row.id);
    const next = assignCategories(state, ids, "domov", NOW);
    expect(next.transactions.filter((row) => ids.includes(row.id)).every((row) => row.category === "domov")).toBe(true);
    expect(next.dirtyIds).toEqual(expect.arrayContaining(ids));
  });

  it("lists empty categories and keeps hidden ones out of the visible list", () => {
    const state = createDemoState(NOW);
    state.month = "2026-12";
    state.settings.categories = [
      { id: "auto", label: "Auto", icon: "car", tint: "#fff", color: "#000" },
      { id: "nafta", label: "Nafta", icon: "car", tint: "#fff", color: "#000", parent_id: "auto" },
      { id: "vanoce", label: "Vánoce", icon: "gift", tint: "#fff", color: "#000" },
      { id: "restaurace", label: "Restaurace", icon: "utensils", tint: "#fff", color: "#000", hidden: true },
      { id: "oprava", label: "Oprava", icon: "car", tint: "#fff", color: "#000", parent_id: "auto", hidden: true },
    ];
    state.transactions = [
      { ...incoming("fuel", 40, "Pumpa", "nafta", null), direction: "out" },
      { ...incoming("plain", 10, "Poplatek", "auto", null), direction: "out" },
      incoming("back", 5, "Kamarád", "nafta", null),
      { ...incoming("fix", 20, "Servis", "oprava", null), direction: "out" },
    ];
    const browse = categoryBrowse(state, "2026-12");
    expect(browse.visible.map((row) => [row.category.id, row.depth, row.monthCzk, row.yearCzk])).toEqual([
      ["auto", 0, 65, 65],
      ["nafta", 1, 35, 35],
      ["vanoce", 0, 0, 0],
    ]);
    expect(browse.hidden.map((row) => row.category.id)).toEqual(["oprava", "restaurace"]);
  });
});

describe("categories", () => {
  it("keeps a custom category that exists on only one side", () => {
    const local = { ...settings, updated_at: "2026-12-02T00:00:00Z", categories: [...settings.categories, { id: "vanoce", label: "Vánoce", icon: "gift" as const, tint: "#fff", color: "#000" }] };
    const remote = { ...settings, updated_at: "2026-12-01T00:00:00Z", categories: [...settings.categories, { id: "dar", label: "Dar", icon: "heart" as const, tint: "#fff", color: "#000", hidden: true }] };
    const merged = mergeCategoryLists(local.categories, remote.categories);
    expect(merged.map((item) => item.id)).toEqual(expect.arrayContaining(["vanoce", "dar"]));
    expect(merged.find((item) => item.id === "dar")?.hidden).toBe(true);
    const withParent = mergeCategoryLists(
      [{ id: "nafta", label: "Nafta", icon: "car", tint: "#fff", color: "#000", parent_id: "auto" }],
      [{ id: "nafta", label: "Nafta", icon: "car", tint: "#fff", color: "#000" }],
    );
    expect(withParent[0]?.parent_id).toBe("auto");
  });

  it("offers the old icons plus a themed set of about forty", () => {
    const ids = ICON_GROUPS.flatMap((group) => group.icons.map((item) => item.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeGreaterThanOrEqual(40);
    expect(ids).toEqual(expect.arrayContaining(["bag", "utensils", "car", "home", "user", "dots", "gift", "star", "heart", "plane"]));
    expect(ICON_GROUPS.map((group) => group.title)).toEqual(
      expect.arrayContaining(["Jídlo a pití", "Auto a doprava", "Domov", "Dárky a svátky", "Ostatní"]),
    );
  });
});

describe("importEmail", () => {
  it("turns the sample card mail into an unassigned row", () => {
    const state = createDemoState(NOW);
    const result = importEmail(
      state,
      "Moje info - Platba kartou",
      "dne 27.11.2026 10:00:00 byla autorizována transakce platební kartou. Částka transakce 42,00 CZK Místo Albert Číslo karty *1111",
      undefined,
      NOW,
    );
    expect(result.ok).toBe(true);
    expect(result.state.transactions.some((row) => row.amount === 42 && row.category == null)).toBe(true);
  });
});

function incoming(id: string, amount: number, merchant: string, category: string | null, note: string | null): Transaction {
  return {
    ...tx(id, "2026-12-05T10:00:00+01:00"),
    booked_at: "2026-12-05T10:00:00+01:00",
    amount,
    direction: "in",
    merchant,
    category,
    note,
    account: "Trading 212",
  };
}

function tx(id: string, updated_at: string): Transaction {
  return {
    id,
    booked_at: updated_at,
    amount: 10,
    currency: "CZK",
    merchant: "X",
    card_last4: null,
    account: null,
    direction: "out",
    category: null,
    note: null,
    source: "manual",
    external_id: null,
    split_parent_id: null,
    duplicate_of: null,
    kind: "manual",
    subject: null,
    created_at: updated_at,
    updated_at,
  };
}
