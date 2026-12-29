export type MonthSummary = {
  income: number;
  spent: number;
  saved: number;
  savingsRate: number | null;
  budget: number;
  budgetLeft: number;
  overBudget: boolean;
};

/** Income, spending, savings rate and living-budget status for one month. */
export function monthSummary(income: number, spent: number, budget: number): MonthSummary {
  const saved = Math.round(income - spent);
  const savingsRate = income > 0 ? Math.round((saved / income) * 100) : null;
  const budgetLeft = Math.round(budget - spent);
  return {
    income: Math.round(income),
    spent: Math.round(spent),
    saved,
    savingsRate,
    budget: Math.round(budget),
    budgetLeft,
    overBudget: budgetLeft < 0,
  };
}

export function savingsRateLabel(rate: number | null): string {
  if (rate == null) return "bez příjmu";
  return `${rate} %`;
}

export function budgetStatusLabel(summary: MonthSummary): string {
  if (summary.overBudget) return `přes rozpočet o ${Math.abs(summary.budgetLeft)}`;
  if (summary.budgetLeft === 0) return "rozpočet vyčerpán";
  return `zbývá ${summary.budgetLeft}`;
}
