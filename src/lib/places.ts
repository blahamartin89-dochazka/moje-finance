/** The five bottom tabs. Each thing has one place. */
export const TABS = [
  { id: "prehled", label: "Přehled" },
  { id: "platby", label: "Platby" },
  { id: "kategorie", label: "Kategorie" },
  { id: "investice", label: "Investice" },
  { id: "vice", label: "Více" },
] as const;

/** Screens opened from Více. Co je nového is the changelog, not a stored page. */
export const MORE_ROWS = [
  { id: "vyplata", label: "Výplata", detail: "Kam půjde příjem" },
  { id: "spolecne", label: "Společné výdaje", detail: "Dělení podle čistých příjmů" },
  { id: "coplatim", label: "Co platím", detail: "Pravidelné platby a smlouvy" },
  { id: "smlouvy", label: "Smlouvy", detail: "Smlouvy a jejich termíny" },
  { id: "nastaveni", label: "Nastavení", detail: "Rozpočet, import a účet" },
  { id: "blizi", label: "Blíží se", detail: "Termíny v příštích 60 dnech" },
  { id: "novinky", label: "Co je nového", detail: "Poslední změny v aplikaci" },
] as const;

export type MorePage = (typeof MORE_ROWS)[number]["id"];
