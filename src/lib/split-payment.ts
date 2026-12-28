/** Money is stored in crowns. Split math works in haléře so the two parts always add up. */

export function toHalere(amount: number): number {
  return Math.round(amount * 100);
}

export function fromHalere(halere: number): number {
  return halere / 100;
}

export function roundHalere(amount: number): number {
  return fromHalere(toHalere(amount));
}

/** Parse a typed amount and keep haléře. Whole-crown `parseMoney` is left unchanged. */
export function parseSplitAmount(raw: string): number | null {
  const t = raw.replace(/[\s\u00a0\u202f]/g, "").replace(",", ".");
  if (t === "" || t === ".") return null;
  if (!/^\d+(\.\d{0,2})?$/.test(t)) return null;
  const n = Number(t);
  if (!Number.isFinite(n)) return null;
  return roundHalere(n);
}

export function canSplitAmount(total: number): boolean {
  return toHalere(total) >= 2;
}

export type SplitParts = { first: number; second: number };

/** Second part must be > 0 and < total. Both parts stay positive and sum to the original. */
export function splitParts(total: number, second: number): SplitParts | null {
  const totalH = toHalere(total);
  const secondH = toHalere(second);
  if (!(secondH > 0) || secondH >= totalH) return null;
  const firstH = totalH - secondH;
  if (!(firstH > 0)) return null;
  return { first: fromHalere(firstH), second: fromHalere(secondH) };
}

export function splitAmountError(total: number, second: number | null): string | null {
  if (second == null) return "Zadej částku druhé části.";
  if (!(toHalere(second) > 0)) return "Částka druhé části musí být větší než nula.";
  if (!splitParts(total, second)) return "Částka druhé části musí být menší než původní částka.";
  return null;
}

export function formatSplitMoney(amount: number, currency: string | null | undefined): string {
  const code = (currency || "CZK").toUpperCase();
  const rounded = roundHalere(amount);
  const hasHalere = toHalere(rounded) % 100 !== 0;
  const formatted = new Intl.NumberFormat("cs-CZ", {
    minimumFractionDigits: hasHalere || code !== "CZK" ? 2 : 0,
    maximumFractionDigits: hasHalere || code !== "CZK" ? 2 : 0,
  })
    .format(rounded)
    .replace(/[\u00a0\u202f]/g, "\u00a0");
  if (code === "CZK") return `${formatted}\u00a0Kč`;
  return `${formatted}\u00a0${code}`;
}
