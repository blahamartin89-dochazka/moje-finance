import type { Category } from "./types";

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

export function ensureTransferCategory(categories: Category[]): Category[] {
  if (categories.some((item) => item.id === "prevod")) return categories;
  return [...categories, { ...TRANSFER_CATEGORY }];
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

export const CATEGORY_ICONS: Category["icon"][] = ["bag", "utensils", "car", "home", "user", "dots", "gift", "star", "heart", "plane"];

export function offeredCategories(categories: Category[]): Category[] {
  return categories.filter((item) => !item.hidden && !item.parent_id);
}

export function childCategories(categories: Category[], parentId: string): Category[] {
  return categories.filter((item) => !item.hidden && item.parent_id === parentId);
}

export function categoryRoot(categories: Category[], id: string | null | undefined): string | null {
  if (!id) return null;
  const category = categories.find((item) => item.id === id);
  return category?.parent_id || id;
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
