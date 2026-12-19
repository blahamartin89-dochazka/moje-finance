import { readAppConfig } from "./supabase";
import { mergeFx, parseCnbYear, type FxBook } from "./fx";

const STORAGE_KEY = "mojeFinance.fx";
const FRESH_MS = 12 * 60 * 60 * 1000;

type CachedYear = { fetchedAt: string; text: string };
type CacheFile = { years: Record<string, CachedYear> };

export function yearsForPayments(rows: Array<{ currency: string | null; booked_at: string }>, now = new Date()): string[] {
  const years = new Set<string>([String(now.getFullYear())]);
  for (const row of rows) {
    const code = (row.currency || "CZK").toUpperCase();
    if (code === "CZK" || code === "XXX") continue;
    const year = row.booked_at.slice(0, 4);
    if (!/^\d{4}$/.test(year)) continue;
    years.add(year);
    if (row.booked_at.slice(5, 7) === "01") years.add(String(Number(year) - 1));
  }
  return [...years].sort();
}

export function bookFromTexts(loaded: Array<{ year: string; text: string }>): FxBook {
  const tables = loaded.map((item) => parseCnbYear(item.text));
  return { loadedYears: loaded.map((item) => item.year).sort(), table: mergeFx(tables) };
}

export async function loadFxBook(
  years: string[],
  now = new Date(),
  storage: Pick<Storage, "getItem" | "setItem"> | null = typeof localStorage === "undefined" ? null : localStorage,
  fetchText: (year: string) => Promise<string> = fetchCnbYear,
  force = false,
): Promise<FxBook> {
  const cache = readCache(storage);
  const texts: Array<{ year: string; text: string }> = [];
  const wanted = new Set(years);
  for (const year of [...wanted]) {
    const cached = cache.years[year];
    const fresh = !force && cached && (Number(year) < now.getFullYear() || now.getTime() - Date.parse(cached.fetchedAt) < FRESH_MS);
    if (fresh) {
      texts.push({ year, text: cached.text });
      continue;
    }
    try {
      const text = await fetchText(year);
      cache.years[year] = { fetchedAt: now.toISOString(), text };
      texts.push({ year, text });
    } catch {
      if (cached) texts.push({ year, text: cached.text });
    }
  }
  writeCache(storage, cache);
  return bookFromTexts(texts);
}

export async function fetchCnbYear(year: string): Promise<string> {
  const { url, anonKey } = readAppConfig();
  if (url && anonKey) {
    const response = await fetch(`${url}/functions/v1/finance-fx?year=${year}`, {
      headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` },
    });
    if (response.ok) {
      const body = (await response.json()) as { text?: string };
      if (body.text) return body.text;
    }
  }
  const direct = await fetch(cnbYearUrl(year));
  if (!direct.ok) throw new Error("fx");
  return direct.text();
}

export function cnbYearUrl(year: string): string {
  return `https://www.cnb.cz/cs/financni-trhy/devizovy-trh/kurzy-devizoveho-trhu/kurzy-devizoveho-trhu/rok.txt?rok=${year}`;
}

function readCache(storage: Pick<Storage, "getItem"> | null): CacheFile {
  if (!storage) return { years: {} };
  try {
    const parsed = JSON.parse(storage.getItem(STORAGE_KEY) ?? "") as CacheFile;
    if (!parsed || typeof parsed.years !== "object") return { years: {} };
    return parsed;
  } catch {
    return { years: {} };
  }
}

function writeCache(storage: Pick<Storage, "setItem"> | null, cache: CacheFile) {
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(cache));
  } catch {
    // A full phone keeps working with the rates already in memory.
  }
}
