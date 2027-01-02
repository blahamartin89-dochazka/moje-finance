import { getSupabase, readAppConfig } from "./supabase";

export type RevolutSyncResult =
  | { status: "ok"; inserted: number; reviewCount: number }
  | { status: "skipped" }
  | { status: "denied" }
  | { status: "error"; message: string };

export function revolutAddedLabel(count: number): string {
  if (count <= 0) return "nic nového";
  const form = new Intl.PluralRules("cs").select(count);
  if (form === "one") return `přibyla ${count} platba z Revolutu`;
  if (form === "few") return `přibyly ${count} platby z Revolutu`;
  return `přibylo ${count} plateb z Revolutu`;
}

export async function syncRevolutFromEdge(): Promise<RevolutSyncResult> {
  const supabase = getSupabase();
  const { url, anonKey } = readAppConfig();
  if (!supabase || !url || !anonKey) return { status: "skipped" };

  const { data, error } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (error || !token) return { status: "denied" };

  try {
    const response = await fetch(`${url}/functions/v1/finance-revolut-sync`, {
      method: "POST",
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    });
    const body = (await response.json().catch(() => ({}))) as {
      inserted?: number;
      review?: unknown[];
      error?: string;
      balance_error?: string;
    };
    if (response.status === 401 || response.status === 403) {
      return { status: "denied" };
    }
    if (!response.ok) {
      return {
        status: "error",
        message: body.error || "Nepodařilo se stáhnout platby z Revolutu.",
      };
    }
    if (body.balance_error) {
      return { status: "error", message: body.balance_error };
    }
    return {
      status: "ok",
      inserted: typeof body.inserted === "number" ? body.inserted : 0,
      reviewCount: Array.isArray(body.review) ? body.review.length : 0,
    };
  } catch {
    return {
      status: "error",
      message: "Nepodařilo se spojit s Revolutem. Zkontroluj připojení.",
    };
  }
}
