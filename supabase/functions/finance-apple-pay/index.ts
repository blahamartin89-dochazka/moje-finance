import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.86.0";
import { applePayTransaction } from "./parse.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);

  const token = bearer(req);
  if (!token) return json({ error: "unauthorized" }, 401);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid json" }, 400);
  }

  const now = new Date();
  const row = applePayTransaction(body, crypto.randomUUID(), now);
  if (!row) return json({ error: "amount" }, 400);

  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return json({ error: "server misconfigured" }, 500);

  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const tokenHash = await sha256Hex(token);
  const found = await supabase
    .from("finance_import_tokens")
    .select("id, user_id")
    .eq("token_hash", tokenHash)
    .maybeSingle();
  if (found.error || !found.data) return json({ error: "unauthorized" }, 401);

  const { data, error } = await supabase.rpc("finance_import_transaction", {
    payload: {
      user_id: found.data.user_id,
      booked_at: row.booked_at,
      amount: row.amount,
      currency: row.currency,
      merchant: row.merchant,
      card_last4: row.card_last4,
      account: row.account,
      direction: row.direction,
      category: null,
      note: row.note,
      source: "apple_pay",
      external_id: row.external_id,
      kind: "apple_pay",
      subject: row.subject,
    },
  });
  if (error) return json({ error: "import" }, 400);

  await supabase
    .from("finance_import_tokens")
    .update({ last_used_at: now.toISOString() })
    .eq("id", found.data.id);

  const result = (data ?? {}) as { status?: string; id?: string };
  return json({ ok: true, status: result.status ?? "inserted", id: result.id ?? null }, 200);
});

function bearer(req: Request): string {
  const header = req.headers.get("authorization") ?? "";
  const match = header.match(/^Bearer\s+(\S+)\s*$/i);
  return match?.[1] ?? "";
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function json(data: unknown, status: number) {
  return new Response(JSON.stringify(data), { status, headers: cors });
}
