import type { DebtInstallment } from "./wealth";

export type DebtRecord = {
  id: string;
  creditor: string;
  label: string;
  note: string | null;
};

export type DebtInstallmentView = DebtInstallment & {
  status: "Čeká" | "Zaplaceno";
};

export type DebtCard = {
  id: string;
  title: string;
  remainingCzk: number;
  paidCount: number;
  totalCount: number;
  installmentCzk: number | null;
  nextDue: string | null;
  payoffDate: string | null;
  installments: DebtInstallmentView[];
};

export type DebtOverview = {
  remainingCzk: number;
  remainingCount: number;
  payoffDate: string | null;
  cards: DebtCard[];
};

function roundCzk(value: number): number {
  return Math.round(value * 100) / 100;
}

export function formatPoints(score: number | null): string {
  if (score == null) return "—";
  return `${score}/100 b.`;
}

/** Active debts are those with at least one unpaid installment. */
export function debtOverview(debts: DebtRecord[], installments: DebtInstallment[]): DebtOverview {
  const cards: DebtCard[] = [];
  for (const debt of debts) {
    const rows = installments
      .filter((row) => row.debt_id === debt.id && row.amount_czk > 0)
      .sort((a, b) => a.due_date.localeCompare(b.due_date) || a.id.localeCompare(b.id));
    const unpaid = rows.filter((row) => !row.paid_at);
    if (unpaid.length === 0) continue;
    const amounts = new Set(unpaid.map((row) => row.amount_czk));
    cards.push({
      id: debt.id,
      title: `${debt.creditor} · ${debt.label}`,
      remainingCzk: roundCzk(unpaid.reduce((sum, row) => sum + row.amount_czk, 0)),
      paidCount: rows.length - unpaid.length,
      totalCount: rows.length,
      installmentCzk: amounts.size === 1 ? unpaid[0].amount_czk : null,
      nextDue: unpaid[0]?.due_date ?? null,
      payoffDate: unpaid[unpaid.length - 1]?.due_date ?? null,
      installments: rows.map((row) => ({ ...row, status: row.paid_at ? "Zaplaceno" : "Čeká" })),
    });
  }
  const unpaidAll = cards.flatMap((card) => card.installments.filter((row) => row.status === "Čeká"));
  const payoffDate = unpaidAll.reduce<string | null>((latest, row) => (!latest || row.due_date > latest ? row.due_date : latest), null);
  return {
    remainingCzk: roundCzk(cards.reduce((sum, card) => sum + card.remainingCzk, 0)),
    remainingCount: unpaidAll.length,
    payoffDate,
    cards,
  };
}

const PAYOFF_MONTHS = ["lednu", "únoru", "březnu", "dubnu", "květnu", "červnu", "červenci", "srpnu", "září", "říjnu", "listopadu", "prosinci"];

export function debtScoreExplanation(input: {
  score: number | null;
  owed: number | null;
  payoffDate?: string | null;
}): string {
  if (input.score == null || input.owed == null) return "Body za dluhy spočítám, až budou načtené splátky a hotovost.";
  if (input.owed <= 0) return "100 bodů je bez spotřebních dluhů.";
  const when = input.payoffDate ? payoffPhrase(input.payoffDate) : "po doplacení";
  const jump = input.payoffDate ? `po doplacení ${when} vyskočí na 100/100.` : "po doplacení vyskočí na 100/100.";
  return `100 bodů je bez spotřebních dluhů. Skóre klesá podle výše zbývajícího dluhu vůči tvojí volné hotovosti — ${jump}`;
}

function payoffPhrase(ymd: string): string {
  const [year, month] = ymd.split("-").map(Number);
  const name = PAYOFF_MONTHS[month - 1];
  return name ? `v ${name} ${year}` : ymd;
}

export function debtPillDetail(overview: DebtOverview, owed: number | null): string {
  if (owed == null) return "dluhy se nenačetly";
  if (overview.remainingCount === 0) return "nic nezbývá";
  const word = overview.remainingCount === 1 ? "splátka" : overview.remainingCount >= 2 && overview.remainingCount <= 4 ? "splátky" : "splátek";
  return `${overview.remainingCount} ${word} • zbývá ${Math.round(overview.remainingCzk).toLocaleString("cs-CZ")} Kč`;
}
