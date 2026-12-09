import type { Category } from "./types";

export const DEFAULT_CATEGORIES: Category[] = [
  { id: "nakupy", label: "Nákupy", icon: "bag", tint: "#E7F0FF", color: "#3478F6" },
  { id: "restaurace", label: "Restaurace", icon: "utensils", tint: "#FFF1E0", color: "#F5A524" },
  { id: "auto", label: "Auto", icon: "car", tint: "#EEF0FF", color: "#7B61FF" },
  { id: "domov", label: "Domov", icon: "home", tint: "#E5F8EE", color: "#34C759" },
  { id: "max", label: "Max", icon: "user", tint: "#FDE8F2", color: "#EC4899" },
  { id: "ostatni", label: "Ostatní", icon: "dots", tint: "#F2F2F7", color: "#8E8E93" },
];
