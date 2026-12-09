import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export type AppConfig = {
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
};

declare global {
  interface Window {
    APP_CONFIG?: AppConfig;
  }
}

export function readAppConfig(): { url: string; anonKey: string } {
  if (typeof window === "undefined") return { url: "", anonKey: "" };
  const config = window.APP_CONFIG ?? {};
  return {
    url: (config.SUPABASE_URL ?? "").trim(),
    anonKey: (config.SUPABASE_ANON_KEY ?? "").trim(),
  };
}

export async function ensureAppConfig(): Promise<void> {
  if (typeof window === "undefined" || window.APP_CONFIG?.SUPABASE_URL) return;
  try {
    const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
    const response = await fetch(`${base}/config.js`, { cache: "no-store" });
    if (!response.ok) return;
    new Function(await response.text())();
  } catch {
    // Missing config keeps the phone on local data.
  }
}

export function hasSupabaseConfig(): boolean {
  const { url, anonKey } = readAppConfig();
  return Boolean(url && anonKey);
}

let client: SupabaseClient | null = null;

/** Browser client. The key comes from runtime config.js, not from the bundle. */
export function getSupabase(): SupabaseClient | null {
  const { url, anonKey } = readAppConfig();
  if (!url || !anonKey || typeof window === "undefined") return null;
  if (!client) {
    client = createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: "implicit",
        storage: window.localStorage,
        storageKey: "mojeFinance.auth",
      },
    });
  }
  return client;
}
