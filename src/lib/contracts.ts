export const CONTRACT_TYPES = [
  { id: "dum", label: "Dům" },
  { id: "auto", label: "Auto" },
  { id: "zivot", label: "Životní" },
  { id: "hypoteka", label: "Hypotéka" },
  { id: "energie", label: "Energie" },
  { id: "telefon", label: "Telefon a internet" },
  { id: "jine", label: "Jiné" },
] as const;

export type ContractTypeId = (typeof CONTRACT_TYPES)[number]["id"];

/** Keep the extension and put the ellipsis in the middle of a long file name. */
export function shortenFileName(name: string, max = 36): string {
  const clean = name.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const dot = clean.lastIndexOf(".");
  const ext = dot > 0 && clean.length - dot <= 10 ? clean.slice(dot) : "";
  const base = ext ? clean.slice(0, dot) : clean;
  const budget = Math.max(8, max - ext.length - 1);
  const head = Math.ceil(budget / 2);
  const tail = Math.max(0, budget - head);
  return `${base.slice(0, head)}…${tail ? base.slice(-tail) : ""}${ext}`;
}

export function contractTypeLabel(id: string): string {
  return CONTRACT_TYPES.find((item) => item.id === id)?.label ?? "Jiné";
}

export type SearchableContract = {
  type: string;
  title: string;
  provider: string | null;
  contractNumber: string | null;
};

export function contractMatches(contract: SearchableContract, query: string): boolean {
  const needle = fold(query);
  if (!needle) return true;
  return [contract.title, contract.provider, contract.contractNumber].some((value) => fold(value ?? "").includes(needle));
}

export function groupContracts<T extends { type: string }>(contracts: T[]): Array<{ id: string; label: string; items: T[] }> {
  return CONTRACT_TYPES.map((type) => ({
    id: type.id,
    label: type.label,
    items: contracts.filter((contract) => contract.type === type.id),
  })).filter((group) => group.items.length > 0);
}

export type TermFacts = {
  provider: string | null;
  contract_number: string | null;
  premium_amount: number | null;
  premium_frequency: string | null;
  monthly_payment: number | null;
  end_date: string | null;
  cancel_deadline: string | null;
  fixation_end: string | null;
};

export function paymentFact(terms: TermFacts | null): string | null {
  if (!terms) return null;
  if (terms.monthly_payment != null) return `${formatAmount(terms.monthly_payment)} měsíčně`;
  if (terms.premium_amount != null) {
    const period = terms.premium_frequency ? ` ${terms.premium_frequency}` : "";
    return `pojistné ${formatAmount(terms.premium_amount)}${period}`;
  }
  return null;
}

export function nearestDeadline(terms: TermFacts | null, today = new Date().toISOString().slice(0, 10)): { when: string; label: string } | null {
  if (!terms) return null;
  const options = [
    terms.fixation_end ? { when: terms.fixation_end.slice(0, 10), label: "Fixace" } : null,
    terms.cancel_deadline ? { when: terms.cancel_deadline.slice(0, 10), label: "Výpověď" } : null,
    terms.end_date ? { when: terms.end_date.slice(0, 10), label: "Výročí" } : null,
  ].filter((item): item is { when: string; label: string } => Boolean(item));
  options.sort((a, b) => a.when.localeCompare(b.when));
  return options.find((item) => item.when >= today) ?? options.at(-1) ?? null;
}

function formatAmount(value: number): string {
  return `${new Intl.NumberFormat("cs-CZ", { maximumFractionDigits: 0 }).format(value)} Kč`;
}

function fold(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}
