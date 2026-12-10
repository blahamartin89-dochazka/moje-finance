export type ReserveBreakdown = {
  total: number;
  other: number;
  trading: number | null;
  target: number;
  includes: string;
};

/** The same reserve figure for Přehled and the Výplata plan. */
export function reserveBreakdown(other: number, trading: number | null, target: number): ReserveBreakdown {
  const rest = Math.round(other);
  const cash = trading == null ? null : Math.round(trading);
  const total = rest + (cash ?? 0);
  return {
    total,
    other: rest,
    trading: cash,
    target: Math.round(target),
    includes: cash == null ? "ostatní hotovost" : "hotovost Trading 212 a ostatní",
  };
}
