import { pad2, pragueParts } from "./format";
import { revolutAddedLabel } from "./revolut-sync";

/** Keep the loading label on screen even when the request finishes immediately. */
export const MIN_REFRESH_MS = 700;

export type RefreshStatus = "ok" | "offline" | "denied" | "skipped";

export type PaymentsRefreshResult = {
  status: RefreshStatus;
  added: number;
  revolutAdded?: number;
  revolutError?: string | null;
};

export type RefreshNote = {
  tone: "ok" | "error";
  text: string;
};

export async function waitAtLeast(startedAt: number, minMs = MIN_REFRESH_MS): Promise<void> {
  const left = minMs - (Date.now() - startedAt);
  if (left > 0) await new Promise((resolve) => setTimeout(resolve, left));
}

export function countNewPayments(
  beforeIds: Iterable<string>,
  after: Array<{ id: string }>,
): number {
  const seen = beforeIds instanceof Set ? beforeIds : new Set(beforeIds);
  return after.filter((row) => !seen.has(row.id)).length;
}

export function newPaymentsLabel(count: number): string {
  if (count <= 0) return "žádné nové platby";
  const form = new Intl.PluralRules("cs").select(count);
  if (form === "one") return `${count} nová platba`;
  if (form === "few") return `${count} nové platby`;
  return `${count} nových plateb`;
}

export function formatClock(date: Date): string {
  const stamp = pragueParts(date);
  return `${pad2(stamp.hour)}:${pad2(stamp.minute)}`;
}

export function paymentsRefreshNote(result: PaymentsRefreshResult, at: Date): RefreshNote {
  if (result.status === "offline") {
    return { tone: "error", text: "Platby se nepodařilo načíst. Zkontroluj připojení." };
  }
  if (result.status === "denied") {
    return { tone: "error", text: "Nejsi přihlášený. Platby zůstaly v telefonu." };
  }
  const clock = formatClock(at);
  if (result.status === "skipped") {
    return { tone: "ok", text: `Aktualizováno ${clock} · platby jsou jen v telefonu` };
  }
  if (result.revolutError) {
    return { tone: "error", text: `Aktualizováno ${clock} · Revolut: ${result.revolutError}` };
  }
  if ((result.revolutAdded ?? 0) > 0 && result.added === result.revolutAdded) {
    return { tone: "ok", text: `Aktualizováno ${clock} · ${revolutAddedLabel(result.revolutAdded!)}` };
  }
  return { tone: "ok", text: `Aktualizováno ${clock} · ${newPaymentsLabel(result.added)}` };
}

export function overviewRefreshNote(
  status: RefreshStatus,
  at: Date,
  extra?: { added?: number; revolutAdded?: number; revolutError?: string | null },
): RefreshNote {
  if (status === "offline") {
    return { tone: "error", text: "Přehled se nepodařilo načíst. Zkontroluj připojení." };
  }
  if (status === "denied") {
    return { tone: "error", text: "Nejsi přihlášený. Přehled zůstal v telefonu." };
  }
  const clock = formatClock(at);
  if (extra?.revolutError) {
    return { tone: "error", text: `Aktualizováno ${clock} · Revolut: ${extra.revolutError}` };
  }
  if ((extra?.revolutAdded ?? 0) > 0) {
    return { tone: "ok", text: `Aktualizováno ${clock} · ${revolutAddedLabel(extra!.revolutAdded!)}` };
  }
  if (extra && (extra.added ?? 0) > 0) {
    return { tone: "ok", text: `Aktualizováno ${clock} · ${newPaymentsLabel(extra.added!)}` };
  }
  if (extra) {
    return { tone: "ok", text: `Aktualizováno ${clock} · nic nového` };
  }
  return { tone: "ok", text: `Aktualizováno ${clock}` };
}

export function investmentsRefreshNote(status: RefreshStatus | boolean, at: Date): RefreshNote {
  const resolved: RefreshStatus = status === true ? "ok" : status === false ? "offline" : status;
  if (resolved === "offline") {
    return { tone: "error", text: "Investice se nepodařilo načíst. Zkontroluj připojení." };
  }
  if (resolved === "denied") {
    return { tone: "error", text: "Nejsi přihlášený. Investice zůstaly v telefonu." };
  }
  const clock = formatClock(at);
  if (resolved === "skipped") {
    return { tone: "ok", text: `Aktualizováno ${clock} · investice jsou jen v telefonu` };
  }
  return { tone: "ok", text: `Aktualizováno ${clock}` };
}

export function statusFromQueryError(error: { message?: string; code?: string; status?: number } | null | undefined): RefreshStatus {
  if (!error) return "ok";
  const text = `${error.status ?? ""} ${error.code ?? ""} ${error.message ?? ""}`.toLowerCase();
  if (/\b401\b|\b403\b|jwt|not authenticated|invalid claim|permission denied/.test(text)) return "denied";
  return "offline";
}
