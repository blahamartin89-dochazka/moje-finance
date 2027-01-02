import type { Category, CategoryIcon } from "./types";

export type IconChoice = { id: CategoryIcon; label: string };

export const ICON_GROUPS: { title: string; icons: IconChoice[] }[] = [
  {
    title: "Jídlo a pití",
    icons: [
      { id: "cart", label: "Košík" },
      { id: "utensils", label: "Příbor" },
      { id: "coffee", label: "Káva" },
      { id: "beer", label: "Pivo" },
      { id: "pizza", label: "Pizza" },
    ],
  },
  {
    title: "Auto a doprava",
    icons: [
      { id: "car", label: "Auto" },
      { id: "fuel", label: "Nafta" },
      { id: "wrench", label: "Klíč" },
      { id: "parking", label: "Parkování" },
      { id: "train", label: "Vlak" },
      { id: "bus", label: "Autobus" },
      { id: "plane", label: "Letadlo" },
    ],
  },
  {
    title: "Domov",
    icons: [
      { id: "home", label: "Dům" },
      { id: "bolt", label: "Elektřina" },
      { id: "water", label: "Voda" },
      { id: "wifi", label: "Wifi" },
      { id: "sofa", label: "Gauč" },
      { id: "tools", label: "Nářadí" },
    ],
  },
  {
    title: "Rodina a děti",
    icons: [
      { id: "user", label: "Osoba" },
      { id: "child", label: "Dítě" },
      { id: "baby", label: "Miminko" },
      { id: "school", label: "Škola" },
      { id: "toy", label: "Hračka" },
    ],
  },
  {
    title: "Zdraví",
    icons: [
      { id: "pill", label: "Lék" },
      { id: "pulse", label: "Tep" },
      { id: "dentist", label: "Zubař" },
      { id: "heart", label: "Srdce" },
    ],
  },
  {
    title: "Zábava a předplatné",
    icons: [
      { id: "tv", label: "Televize" },
      { id: "music", label: "Hudba" },
      { id: "game", label: "Hra" },
      { id: "film", label: "Film" },
      { id: "ticket", label: "Vstupenka" },
    ],
  },
  {
    title: "Oblečení a nákupy",
    icons: [
      { id: "shirt", label: "Oblečení" },
      { id: "bag", label: "Taška" },
    ],
  },
  {
    title: "Dárky a svátky",
    icons: [
      { id: "gift", label: "Dárek" },
      { id: "tree", label: "Stromeček" },
      { id: "party", label: "Oslava" },
    ],
  },
  { title: "Zvířata", icons: [{ id: "paw", label: "Tlapka" }] },
  {
    title: "Sport",
    icons: [
      { id: "dumbbell", label: "Činka" },
      { id: "bike", label: "Kolo" },
      { id: "football", label: "Míč" },
    ],
  },
  {
    title: "Peníze",
    icons: [
      { id: "wallet", label: "Peněženka" },
      { id: "piggy", label: "Pokladnička" },
      { id: "chart", label: "Graf" },
      { id: "card", label: "Karta" },
    ],
  },
  {
    title: "Ostatní",
    icons: [
      { id: "phone", label: "Telefon" },
      { id: "book", label: "Kniha" },
      { id: "star", label: "Hvězda" },
      { id: "dots", label: "Tečky" },
    ],
  },
];

export const DEFAULT_CATEGORIES: Category[] = [
  { id: "nakupy", label: "Nákupy", icon: "bag", tint: "#E7F0FF", color: "#3478F6" },
  { id: "restaurace", label: "Restaurace", icon: "utensils", tint: "#FFF1E0", color: "#F5A524" },
  { id: "auto", label: "Auto", icon: "car", tint: "#EEF0FF", color: "#7B61FF" },
  { id: "domov", label: "Domov", icon: "home", tint: "#E5F8EE", color: "#34C759" },
  { id: "max", label: "Max", icon: "user", tint: "#FDE8F2", color: "#EC4899" },
  { id: "ostatni", label: "Ostatní", icon: "dots", tint: "#F2F2F7", color: "#8E8E93" },
  { id: "prevod", label: "Převod", icon: "dots", tint: "#F2F2F7", color: "#636366" },
];

export const TRANSFER_CATEGORY: Category = DEFAULT_CATEGORIES.find((item) => item.id === "prevod")!;

export const INCOME_CATEGORY_ID = "prijmy";

export const INCOME_CATEGORIES: Category[] = [
  { id: "prijmy", label: "Příjmy", icon: "wallet", tint: "#E5F8EE", color: "#34C759" },
  { id: "prijmy-vyplata", label: "Výplata", icon: "wallet", tint: "#E5F8EE", color: "#34C759", parent_id: "prijmy" },
  { id: "prijmy-ostatni", label: "Ostatní příjmy", icon: "wallet", tint: "#E5F8EE", color: "#34C759", parent_id: "prijmy" },
];

export function ensureTransferCategory(categories: Category[]): Category[] {
  if (categories.some((item) => item.id === "prevod")) return categories;
  return [...categories, { ...TRANSFER_CATEGORY }];
}

/** Adds Příjmy and its default subcategories only when those ids are missing. */
export function ensureIncomeCategories(categories: Category[]): Category[] {
  const ids = new Set(categories.map((item) => item.id));
  const extra = INCOME_CATEGORIES.filter((item) => !ids.has(item.id)).map((item) => ({ ...item }));
  if (extra.length === 0) return categories;
  return [...categories, ...extra];
}

export function isIncomeCategory(categories: Category[], id: string | null | undefined): boolean {
  return categoryRoot(categories, id) === INCOME_CATEGORY_ID;
}

export const CATEGORY_COLORS = [
  { color: "#3478F6", tint: "#E7F0FF" },
  { color: "#F5A524", tint: "#FFF1E0" },
  { color: "#7B61FF", tint: "#EEF0FF" },
  { color: "#34C759", tint: "#E5F8EE" },
  { color: "#EC4899", tint: "#FDE8F2" },
  { color: "#FF3B30", tint: "#FFE8E6" },
  { color: "#AF52DE", tint: "#F6E9FF" },
  { color: "#8E8E93", tint: "#F2F2F7" },
] as const;

export const CATEGORY_ICONS: CategoryIcon[] = ICON_GROUPS.flatMap((group) => group.icons.map((item) => item.id));

function savedSort(category: Category): number | null {
  return typeof category.sort === "number" && Number.isFinite(category.sort) ? category.sort : null;
}

/** Saved positions first, then categories that never got a place, in their current array order. */
export function sortCategoryGroup(items: Category[]): Category[] {
  return items
    .map((item, index) => ({ item, index }))
    .sort((left, right) => {
      const leftSort = savedSort(left.item);
      const rightSort = savedSort(right.item);
      if (leftSort != null && rightSort != null && leftSort !== rightSort) return leftSort - rightSort;
      if (leftSort != null && rightSort == null) return -1;
      if (leftSort == null && rightSort != null) return 1;
      return left.index - right.index;
    })
    .map(({ item }) => item);
}

export function moveCategoryId(ids: string[], from: number, to: number): string[] {
  if (from === to || from < 0 || to < 0 || from >= ids.length || to >= ids.length) return ids;
  const next = [...ids];
  const [moved] = next.splice(from, 1);
  if (!moved) return ids;
  next.splice(to, 0, moved);
  return next;
}

/** Writes 0..n-1 onto the listed ids. Other categories keep their place. */
export function applyCategoryOrder(categories: Category[], orderedIds: string[]): Category[] {
  const rank = new Map(orderedIds.map((id, index) => [id, index]));
  if (rank.size === 0) return categories;
  return categories.map((item) => {
    const sort = rank.get(item.id);
    return sort == null ? item : { ...item, sort };
  });
}

export function offeredCategories(categories: Category[], direction?: "in" | "out"): Category[] {
  return sortCategoryGroup(
    categories.filter((item) => {
      if (item.hidden || item.parent_id) return false;
      if (direction === "out" && item.id === INCOME_CATEGORY_ID) return false;
      return true;
    }),
  );
}

/** Incoming assignment lists Příjmy and its subcategories first. Outgoing never offers them. */
export function assignChoices(categories: Category[], direction: "in" | "out"): Category[] {
  const rest = offeredCategories(categories, direction);
  if (direction !== "in") return rest;
  const parent = categories.find((item) => item.id === INCOME_CATEGORY_ID && !item.hidden);
  const children = childCategories(categories, INCOME_CATEGORY_ID);
  return [...(parent ? [parent] : []), ...children, ...rest.filter((item) => item.id !== INCOME_CATEGORY_ID)];
}

export function childCategories(categories: Category[], parentId: string): Category[] {
  return sortCategoryGroup(categories.filter((item) => !item.hidden && item.parent_id === parentId));
}

/** Second assign step only when this category already has a visible child. Převod never asks. */
export function asksForSubcategory(categories: Category[], categoryId: string): boolean {
  if (categoryRoot(categories, categoryId) === "prevod") return false;
  return childCategories(categories, categoryId).length > 0;
}

/** Parent id to show first when a payment already belongs to a category with visible children. */
export function subcategoryStepFor(categories: Category[], categoryId: string | null | undefined): string | null {
  const root = categoryRoot(categories, categoryId);
  if (!root || !asksForSubcategory(categories, root)) return null;
  return root;
}

/**
 * Category written on an explicit save.
 * Opening a parent to look at children is not a choice, so Uložit and Zpět keep the category already stored.
 */
export function sheetCategoryToSave(explicit: string | null | undefined, saved: string | null): string | null {
  if (explicit !== undefined) return explicit;
  return saved;
}

/** A category with visible children only opens the next list. A leaf is the choice that gets saved. */
export function categoryTapSaves(hasChildren: boolean): boolean {
  return !hasChildren;
}

/** A payment opens on the main grid. Highlight the category, or its parent, and name the subcategory under that tile. */
export function paymentSheetMark(
  categories: Category[],
  categoryId: string | null | undefined,
): { parentId: string | null; caption: string | null } {
  if (!categoryId) return { parentId: null, caption: null };
  const category = categories.find((item) => item.id === categoryId);
  if (!category) return { parentId: null, caption: null };
  if (category.parent_id) return { parentId: category.parent_id, caption: category.label };
  return { parentId: category.id, caption: null };
}

export function categoryRoot(categories: Category[], id: string | null | undefined): string | null {
  if (!id) return null;
  const category = categories.find((item) => item.id === id);
  return category?.parent_id || id;
}

/** Main categories a subcategory may move under. Income stays with income, spending with spending. */
export function subcategoryMoveTargets(categories: Category[], subcategoryId: string): Category[] {
  const subcategory = categories.find((item) => item.id === subcategoryId);
  if (!subcategory?.parent_id) return [];
  const income = isIncomeCategory(categories, subcategory.id);
  return categories.filter((item) => {
    if (item.parent_id || item.hidden) return false;
    if (item.id === "prevod" || item.id === subcategory.parent_id) return false;
    return isIncomeCategory(categories, item.id) === income;
  });
}

function inheritedLook(child: Category, parent: Category | undefined): boolean {
  if (!parent) return false;
  return child.icon === parent.icon && child.color === parent.color && child.tint === parent.tint;
}

/** Moves one subcategory. Payment category ids stay the same. A main category cannot move. */
export function reparentSubcategory(categories: Category[], subcategoryId: string, newParentId: string): Category[] | null {
  const child = categories.find((item) => item.id === subcategoryId);
  const nextParent = categories.find((item) => item.id === newParentId);
  if (!child?.parent_id || !nextParent || nextParent.parent_id || nextParent.hidden) return null;
  if (nextParent.id === "prevod" || nextParent.id === child.parent_id || nextParent.id === child.id) return null;
  if (isIncomeCategory(categories, child.id) !== isIncomeCategory(categories, nextParent.id)) return null;
  const oldParent = categories.find((item) => item.id === child.parent_id);
  const takeLook = inheritedLook(child, oldParent);
  return categories.map((item) => {
    if (item.id !== child.id) return item;
    const moved = {
      ...item,
      parent_id: nextParent.id,
      ...(takeLook ? { icon: nextParent.icon, color: nextParent.color, tint: nextParent.tint } : {}),
    };
    delete moved.sort;
    return moved;
  });
}

/** A new parent, plus a child when the optional subcategory name is filled. */
export function newCategoryWithOptionalChild(
  existing: Category[],
  draft: Omit<Category, "id" | "parent_id">,
  childLabel: string,
): { parent: Category; child?: Category } {
  const parent: Category = { ...draft, id: categoryId(draft.label, existing), parent_id: null };
  const label = childLabel.trim();
  if (!label) return { parent };
  const child: Category = {
    ...parent,
    id: categoryId(label, [...existing, parent]),
    label,
    parent_id: parent.id,
  };
  return { parent, child };
}

/** A follow-up offer only when the payment landed on a top-level category other than Převod. */
export function shouldOfferSubcategory(categories: Category[], categoryIdValue: string | null | undefined): boolean {
  if (!categoryIdValue || categoryIdValue === "prevod") return false;
  const category = categories.find((item) => item.id === categoryIdValue);
  return Boolean(category && !category.parent_id && category.id !== "prevod");
}

export function categoryId(label: string, existing: Category[]): string {
  const base =
    label
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "kategorie";
  let id = base;
  let suffix = 2;
  const taken = new Set(existing.map((item) => item.id));
  while (taken.has(id)) id = `${base}-${suffix++}`;
  return id;
}
