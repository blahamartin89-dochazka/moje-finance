import { pragueParts } from "./format";
import { addMonths } from "./wealth";

function roundCzk(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Next calendar month, on the 20th. */
export function defaultFirstDue(now: Date): string {
  const parts = pragueParts(now);
  const year = parts.month === 12 ? parts.year + 1 : parts.year;
  const month = parts.month === 12 ? 1 : parts.month + 1;
  return `${year}-${String(month).padStart(2, "0")}-20`;
}

/** Monthly rows. The last row is only the remainder. */
export function installmentPlan(remaining: number, monthly: number, firstDue: string): Array<{ due_date: string; amount_czk: number }> {
  const rows: Array<{ due_date: string; amount_czk: number }> = [];
  let left = roundCzk(remaining);
  const step = roundCzk(monthly);
  if (!(left > 0) || !(step > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(firstDue)) return rows;
  let index = 0;
  while (left > 0 && index < 600) {
    const amount = left > step ? step : left;
    rows.push({ due_date: addMonths(firstDue, index), amount_czk: amount });
    left = roundCzk(left - amount);
    index += 1;
  }
  return rows;
}
