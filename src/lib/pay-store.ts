import type { ContractPayRow, RecurringPayRow } from "./pay-groups";

const RECURRING_KEY = "mojeFinance.recurring";
const CONTRACT_KEY = "mojeFinance.payContracts";

export const DEMO_RECURRING: RecurringPayRow[] = [
  { id: "demo-hypoteka", name: "Hypotéka", amount_czk: 4500, day_of_month: 20, account: "Běžný účet", kind: "hypoteka", note: "Ukázková platba", active: true, pay_group: "domov" },
  { id: "demo-internet", name: "Internet", amount_czk: 600, day_of_month: 12, account: "Běžný účet", kind: "predplatne", note: null, active: true, pay_group: "domov" },
  { id: "demo-stream", name: "Streamování", amount_czk: 199, day_of_month: 8, account: "Karta", kind: "predplatne", note: null, active: true, pay_group: "predplatne" },
  { id: "demo-pojisteni", name: "Pojištění", amount_czk: 350, day_of_month: 15, account: "Běžný účet", kind: "trvala", note: null, active: true, pay_group: "rodina" },
];

export const DEMO_CONTRACTS: ContractPayRow[] = [
  { id: "demo-ruceni", type: "auto", title: "Povinné ručení", monthly_payment: null, premium_amount: 3600, premium_frequency: "ročně", notes: "Ukázková roční smlouva" },
  { id: "demo-elektrina", type: "energie", title: "Elektřina", monthly_payment: 1400, premium_amount: null, premium_frequency: null, notes: "Ukázková smlouva" },
];

export function loadLocalRecurring(): RecurringPayRow[] {
  if (typeof window === "undefined") return DEMO_RECURRING.map((row) => ({ ...row }));
  const raw = window.localStorage.getItem(RECURRING_KEY);
  if (!raw) {
    saveLocalRecurring(DEMO_RECURRING);
    return DEMO_RECURRING.map((row) => ({ ...row }));
  }
  try {
    const parsed = JSON.parse(raw) as RecurringPayRow[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalRecurring(rows: RecurringPayRow[]): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(RECURRING_KEY, JSON.stringify(rows));
}

export function loadLocalContracts(): ContractPayRow[] {
  if (typeof window === "undefined") return DEMO_CONTRACTS.map((row) => ({ ...row }));
  const raw = window.localStorage.getItem(CONTRACT_KEY);
  if (!raw) {
    window.localStorage.setItem(CONTRACT_KEY, JSON.stringify(DEMO_CONTRACTS));
    return DEMO_CONTRACTS.map((row) => ({ ...row }));
  }
  try {
    const parsed = JSON.parse(raw) as ContractPayRow[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
