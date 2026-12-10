import type { AppState } from "./types";
import { LOCAL_ONLY_KEY, STORAGE_KEY } from "./types";

export function loadState(): AppState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as AppState;
    if (!data || !Array.isArray(data.transactions) || !data.settings || !Array.isArray(data.incomes)) {
      return null;
    }
    data.pendingDeletes ??= [];
    data.dirtyIds ??= [];
    data.unmergedIds ??= [];
    return data;
  } catch {
    return null;
  }
}

export function saveState(state: AppState): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export function loadLocalOnly(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(LOCAL_ONLY_KEY) === "1";
}

export function saveLocalOnly(value: boolean): void {
  if (typeof window === "undefined") return;
  if (value) window.localStorage.setItem(LOCAL_ONLY_KEY, "1");
  else window.localStorage.removeItem(LOCAL_ONLY_KEY);
}
