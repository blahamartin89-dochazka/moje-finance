import { FREE_RESERVE_CZK } from "./wealth";

export type ScorePillar = {
  id: "rezerva" | "bilance" | "investice" | "dluhy";
  label: string;
  score: number | null;
  detail: string;
};

export type FinanceScore = {
  score: number | null;
  verdict: string;
  pillars: ScorePillar[];
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function verdictFor(score: number): string {
  if (score >= 80) return "Skvěle";
  if (score >= 60) return "Dobře";
  if (score >= 40) return "Pozor";
  return "Kritické";
}

/** Each pillar is 0–100 from real balances. Missing inputs stay null and are left out of the average. */
export function financeScore(input: {
  freeCash: number | null;
  income: number;
  spent: number;
  livingBudget: number;
  invested: number | null;
  owed: number | null;
}): FinanceScore {
  const reserve =
    input.freeCash == null
      ? null
      : Math.round(clamp(input.freeCash / FREE_RESERVE_CZK, 0, 1) * 100);

  let balance: number | null = null;
  if (input.income > 0) {
    const saved = input.income - input.spent;
    balance = saved >= 0
      ? Math.round(clamp(50 + (saved / input.income) * 50, 0, 100))
      : Math.round(clamp(50 * (1 - (input.spent - input.income) / input.income), 0, 50));
  } else if (input.livingBudget > 0) {
    balance = Math.round(clamp(1 - input.spent / input.livingBudget, 0, 1) * 100);
  }

  const invested = input.invested;
  const investScore =
    invested == null
      ? null
      : invested <= 0
        ? 0
        : Math.round(clamp(40 + 60 * (invested / (invested + Math.max(input.freeCash ?? 0, 0))), 0, 100));

  let debtScore: number | null = null;
  if (input.owed != null) {
    if (input.owed <= 0) debtScore = 100;
    else {
      const assets = Math.max((input.freeCash ?? 0) + (input.invested ?? 0), input.owed);
      debtScore = Math.round(clamp(100 * (1 - input.owed / assets), 0, 100));
    }
  }

  const pillars: ScorePillar[] = [
    {
      id: "rezerva",
      label: "Rezerva",
      score: reserve,
      detail: input.freeCash == null ? "zůstatek chybí" : `${Math.round(input.freeCash).toLocaleString("cs-CZ")} z 100 000 Kč`,
    },
    {
      id: "bilance",
      label: "Měsíc",
      score: balance,
      detail:
        input.income > 0
          ? `přišlo ${Math.round(input.income).toLocaleString("cs-CZ")} · utraceno ${Math.round(input.spent).toLocaleString("cs-CZ")}`
          : `utraceno ${Math.round(input.spent).toLocaleString("cs-CZ")} z plánu`,
    },
    {
      id: "investice",
      label: "Investice",
      score: investScore,
      detail: invested == null ? "hodnota chybí" : `${Math.round(invested).toLocaleString("cs-CZ")} Kč`,
    },
    {
      id: "dluhy",
      label: "Dluhy",
      score: debtScore,
      detail: input.owed == null ? "dluhy se nenačetly" : input.owed <= 0 ? "nic nezbývá" : `zbývá ${Math.round(input.owed).toLocaleString("cs-CZ")} Kč`,
    },
  ];

  const known = pillars.map((pillar) => pillar.score).filter((score): score is number => score != null);
  // Without cash the reserve is unknown, so a cheerful overall verdict would be invented.
  const score = input.freeCash == null || known.length === 0 ? null : Math.round(known.reduce((sum, value) => sum + value, 0) / known.length);
  return { score, verdict: score == null ? "Málo dat" : verdictFor(score), pillars };
}
