import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.86.0";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Content-Type": "application/json",
};

const SIGNED_URL_SECONDS = 900;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "GET" && req.method !== "POST") return json({ error: "method" }, 405);

  const token = bearer(req);
  if (!token) return json({ error: "unauthorized" }, 401);
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return json({ error: "server misconfigured" }, 500);

  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const found = await supabase
    .from("finance_agent_tokens")
    .select("id, user_id")
    .eq("token_hash", await sha256Hex(token))
    .maybeSingle();
  if (found.error || !found.data) return json({ error: "unauthorized" }, 401);
  const userId = found.data.user_id as string;

  const result = req.method === "GET" ? await listPending(supabase, userId) : await addTerms(supabase, userId, req);
  if (result.status < 400) {
    await supabase.from("finance_agent_tokens").update({ last_used_at: new Date().toISOString() }).eq("id", found.data.id);
  }
  return result;
});

async function listPending(supabase: SupabaseClient, userId: string): Promise<Response> {
  const { data, error } = await supabase
    .from("finance_contracts")
    .select("id,type,title,created_at,finance_contract_files(id,storage_path,file_name,content_type),finance_contract_terms(id)")
    .eq("user_id", userId);
  if (error) return json({ error: "read" }, 400);

  const contracts = [];
  for (const contract of data ?? []) {
    const terms = (contract.finance_contract_terms ?? []) as Array<{ id: string }>;
    if (terms.length) continue;
    const files = [];
    for (const file of (contract.finance_contract_files ?? []) as Array<{ id: string; storage_path: string; file_name: string; content_type: string | null }>) {
      const signed = await supabase.storage.from("finance-contracts").createSignedUrl(file.storage_path, SIGNED_URL_SECONDS);
      if (signed.error || !signed.data?.signedUrl) continue;
      files.push({
        id: file.id,
        name: file.file_name,
        content_type: file.content_type,
        url: signed.data.signedUrl,
        expires_in: SIGNED_URL_SECONDS,
      });
    }
    contracts.push({ id: contract.id, type: contract.type, title: contract.title, created_at: contract.created_at, files });
  }
  return json({ contracts }, 200);
}

async function addTerms(supabase: SupabaseClient, userId: string, req: Request): Promise<Response> {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid json" }, 400);
  }
  const contractId = typeof body.contract_id === "string" ? body.contract_id : "";
  if (!/^[0-9a-f-]{36}$/i.test(contractId)) return json({ error: "contract_id" }, 400);
  const owned = await supabase.from("finance_contracts").select("id").eq("id", contractId).eq("user_id", userId).maybeSingle();
  if (owned.error || !owned.data) return json({ error: "not found" }, 404);

  const row = {
    contract_id: contractId,
    user_id: userId,
    provider: text(body.provider, 200),
    contract_number: text(body.contract_number, 120),
    start_date: date(body.start_date),
    end_date: date(body.end_date),
    notice_period: text(body.notice_period, 80),
    cancel_deadline: date(body.cancel_deadline),
    premium_amount: money(body.premium_amount),
    premium_frequency: text(body.premium_frequency, 40),
    mortgage_balance: money(body.mortgage_balance),
    mortgage_rate: rate(body.mortgage_rate),
    fixation_end: date(body.fixation_end),
    monthly_payment: money(body.monthly_payment),
    notes: text(body.notes, 4000),
  };
  if (Object.entries(row).some(([, value]) => value === INVALID)) return json({ error: "invalid field" }, 400);
  const meaningful = Object.entries(row).some(([key, value]) => key !== "contract_id" && key !== "user_id" && value != null);
  if (!meaningful) return json({ error: "empty" }, 400);

  const inserted = await supabase.from("finance_contract_terms").insert(row).select("id, extracted_at").single();
  if (inserted.error || !inserted.data) return json({ error: "insert" }, 400);
  return json({ ok: true, id: inserted.data.id, extracted_at: inserted.data.extracted_at }, 200);
}

const INVALID = Symbol("invalid");

function text(value: unknown, max: number): string | null | typeof INVALID {
  if (value == null || value === "") return null;
  if (typeof value !== "string") return INVALID;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > max) return INVALID;
  return trimmed;
}

function date(value: unknown): string | null | typeof INVALID {
  if (value == null || value === "") return null;
  if (typeof value !== "string" || !DATE.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) return INVALID;
  return value;
}

function money(value: unknown): number | null | typeof INVALID {
  if (value == null || value === "") return null;
  const number = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : Number.NaN;
  if (!Number.isFinite(number) || number < 0 || number > 1_000_000_000) return INVALID;
  return Math.round(number * 100) / 100;
}

function rate(value: unknown): number | null | typeof INVALID {
  if (value == null || value === "") return null;
  const number = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : Number.NaN;
  if (!Number.isFinite(number) || number < 0 || number > 100) return INVALID;
  return Math.round(number * 1000) / 1000;
}

function bearer(req: Request): string {
  const match = (req.headers.get("authorization") ?? "").match(/^Bearer\s+(\S+)\s*$/i);
  return match?.[1] ?? "";
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function json(data: unknown, status: number) {
  return new Response(JSON.stringify(data), { status, headers: cors });
}
