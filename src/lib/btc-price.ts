const STORAGE_KEY = "mojeFinance.btcCzk";
const COINGECKO = "https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=czk";

export type BtcPrice = { czk: number; at: string };

export function parseCoinGeckoBtcCzk(body: unknown): number | null {
  if (!body || typeof body !== "object") return null;
  const czk = (body as { bitcoin?: { czk?: unknown } }).bitcoin?.czk;
  const value = typeof czk === "number" ? czk : Number(czk);
  if (!Number.isFinite(value) || value <= 0) return null;
  return value;
}

export function readCachedBtcPrice(storage: Pick<Storage, "getItem"> | null): BtcPrice | null {
  if (!storage) return null;
  try {
    const parsed = JSON.parse(storage.getItem(STORAGE_KEY) ?? "") as BtcPrice;
    if (!parsed || !Number.isFinite(parsed.czk) || parsed.czk <= 0 || !parsed.at) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeCachedBtcPrice(storage: Pick<Storage, "setItem"> | null, price: BtcPrice) {
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(price));
  } catch {
    // The price still shows for this visit.
  }
}

export async function fetchBtcCzk(fetchText: typeof fetch = fetch): Promise<number | null> {
  const response = await fetchText(COINGECKO);
  if (!response.ok) return null;
  return parseCoinGeckoBtcCzk(await response.json());
}
