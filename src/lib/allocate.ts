import type { Settings } from "./types";
import { formatKc } from "./format";

export type Allocation = {
  income: number;
  fixed: number;
  living: number;
  credit: number;
  reserve: number;
  invest: number;
  /** Half of the remainder would overshoot the reserve target. */
  reserveCapped: boolean;
  uncovered: boolean;
};

/**
 * After fixed costs and the living budget, pay the credit card,
 * then split the rest 50/50 until the reserve hits its target.
 * Anything above the target goes to investments. Odd crowns go to investice.
 */
export function allocatePaycheck(income: number, settings: Settings): Allocation {
  const inc = Math.max(0, Math.round(income));
  let left = inc;
  const take = (want: number) => {
    const rounded = Math.max(0, Math.round(want));
    const got = Math.min(left, rounded);
    left -= got;
    return got;
  };
  const fixed = take(settings.fixed_costs);
  const living = take(settings.living_budget);
  const credit = take(settings.credit_balance);
  const room = Math.max(0, Math.round(settings.reserve_target) - Math.round(settings.reserve_current));
  let reserve = 0;
  let invest = 0;
  let reserveCapped = false;
  if (left > 0) {
    const half = Math.floor(left / 2);
    if (half <= room) {
      reserve = half;
      invest = left - half;
    } else {
      reserve = Math.min(room, left);
      invest = left - reserve;
      reserveCapped = true;
    }
  }
  const plan = Math.round(settings.fixed_costs) + Math.round(settings.living_budget) + Math.round(settings.credit_balance);
  return {
    income: inc,
    fixed,
    living,
    credit,
    reserve,
    invest,
    reserveCapped,
    uncovered: inc > 0 && inc < Math.max(0, plan),
  };
}

export function allocationNote(a: Allocation, settings: Settings): string {
  if (a.income <= 0) {
    return "Zadej, kolik přišlo. Pak se samo navrhne, co nechat na život, co dát na kreditku a jak rozdělit zbytek.";
  }
  const bits = ["Nejdřív pevné platby a rozpočet na život."];
  if (a.credit > 0) bits.push(`Pak kreditka ${formatKc(a.credit)}.`);
  else if (settings.credit_balance <= 0) bits.push("Kreditka je splacená.");
  if (a.reserveCapped) {
    bits.push(`Rezerva se doplní do cíle ${formatKc(settings.reserve_target)}, zbytek jde do investic.`);
  } else if (a.reserve > 0 || a.invest > 0) {
    bits.push("Zbytek napůl do rezervy a do investic.");
  } else if (a.uncovered) {
    bits.push("Výplata na víc nestačí.");
  }
  return bits.join(" ");
}
