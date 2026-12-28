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
  if (second == null) return "Zadej částku oddělené části.";
  if (!(toHalere(second) > 0)) return "Částka oddělené části musí být větší než nula.";
  if (!splitParts(total, second)) return "Částka oddělené části musí být menší než původní částka.";
  return null;
}

/** Amount shown in the category heading once the user typed a positive split. */
export function splitHeadingAmount(second: number | null): number | null {
  if (second == null || !(toHalere(second) > 0)) return null;
  return roundHalere(second);
}

export function splitCategoryHeading(second: number | null, currency: string | null | undefined): string {
  const amount = splitHeadingAmount(second);
  if (amount == null) return "Vyber kategorii pro oddělenou část";
  return `Vyber kategorii pro oddělenou část (${formatSplitMoney(amount, currency)})`;
}

export function splitConfirmLabel(
  second: number | null,
  categoryLabel: string | null | undefined,
  currency: string | null | undefined,
): string {
  const amount = splitHeadingAmount(second);
  const label = categoryLabel?.trim();
  if (amount == null || !label) return "Rozdělit platbu";
  return `Oddělit ${formatSplitMoney(amount, currency)} do ${label}`;
}

export function originalSplitCategoryLabel(
  categories: { id: string; label: string; parent_id?: string | null }[],
  categoryId: string | null | undefined,
): string {
  if (!categoryId) return "Bez kategorie";
  const category = categories.find((item) => item.id === categoryId);
  if (!category) return "Bez kategorie";
  if (category.parent_id) {
    const parent = categories.find((item) => item.id === category.parent_id);
    return parent ? `${parent.label} · ${category.label}` : category.label;
  }
  return category.label;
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
