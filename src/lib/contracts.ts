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

function fold(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}
