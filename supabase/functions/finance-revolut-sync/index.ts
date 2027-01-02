import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.86.0";
import {
  ACCOUNTS,
  ALLOWED_USER_ID,
  computeDefaultSince,
  planRevolutSync,
  type EbTransaction,
  type ExistingTx,
} from "./logic.ts";
import { collectBalances } from "./balances.ts";

const ENABLE_BANKING_APP_ID = "4e786446-1359-4c1f-a007-044d4dc37792";
const ENABLE_BANKING_BASE = "https://api.enablebanking.com";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Nepovolená metoda." }, 405);

  const token = bearer(req);
  if (!token) return json({ error: "Nejsi přihlášený." }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) {
    return json({ error: "Chyba nastavení serveru." }, 500);
  }

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Verify caller's Supabase JWT via Auth server
  const authRes = await supabase.auth.getUser(token);
  if (authRes.error || !authRes.data?.user) {
    return json({ error: "Přihlášení vypršelo. Přihlas se znovu." }, 401);
  }
  if (authRes.data.user.id !== ALLOWED_USER_ID) {
    return json({ error: "Nemáš oprávnění k synchronizaci Revolutu." }, 403);
  }

  let body: { since?: string; dry_run?: boolean } = {};
  try {
    const raw = await req.text();
    if (raw.trim()) body = JSON.parse(raw);
  } catch {
    return json({ error: "Neplatný požadavek." }, 400);
  }

  // Read Enable Banking secrets from Vault via service_role-only RPC
  const secretRes = await supabase.rpc("finance_revolut_vault_secrets");
  if (secretRes.error || !Array.isArray(secretRes.data)) {
    return json({ error: "Nepodařilo se načíst klíč k Revolutu." }, 500);
  }
  const secretMap = new Map<string, string>();
  for (const row of secretRes.data as Array<{ name: string; decrypted_secret: string }>) {
    if (row.name && row.decrypted_secret) secretMap.set(row.name, row.decrypted_secret);
  }
  const privateKeyPem = secretMap.get("finance_enablebanking_private_key");
  if (!privateKeyPem) {
    return json({ error: "Chybí klíč k Revolutu na serveru." }, 500);
  }

  // Load existing transactions for deduplication & since date
  const existingRes = await supabase
    .from("finance_transactions")
    .select(
      "id, booked_at, amount, currency, merchant, card_last4, account, direction, category, note, source, external_id, kind, duplicate_of, possible_duplicate_of, split_parent_id",
    )
    .eq("user_id", ALLOWED_USER_ID);
  if (existingRes.error) {
    return json({ error: "Nepodařilo se načíst stávající platby." }, 500);
  }
  const existing = (existingRes.data ?? []) as ExistingTx[];

  const since =
    typeof body.since === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.since)
      ? body.since
      : computeDefaultSince(existing);

  // Build Enable Banking RS256 JWT
  let ebJwt: string;
  try {
    ebJwt = await signEnableBankingJwt(privateKeyPem, ENABLE_BANKING_APP_ID);
  } catch {
    return json({ error: "Nepodařilo se podepsat požadavek pro Revolut." }, 500);
  }

  // PSU headers so user-triggered refresh does not count against PSD2 unattended daily limit
  const psuHeaders: Record<string, string> = {
    "Psu-User-Agent": (req.headers.get("user-agent") || "MujZivot/47").slice(0, 256),
  };
  const psuIp = extractClientIp(req);
  if (psuIp) psuHeaders["Psu-Ip-Address"] = psuIp;

  // Fetch balances alongside transactions, with the same PSU headers.
  const balancePromise = collectBalances(ebJwt, psuHeaders).catch(() => ({
    rows: [] as import("./balances.ts").BalanceRow[],
    error: "Zůstatky Revolutu se nepodařilo aktualizovat. Zkus to prosím později." as string | null,
  }));

  // Fetch all 6 Revolut accounts in parallel
  const rawByUid: Record<string, EbTransaction[]> = {};
  try {
    const uids = Object.keys(ACCOUNTS);
    const results = await Promise.all(
      uids.map(async (uid) => ({
        uid,
        txs: await fetchAccountTransactions(uid, since, ebJwt, psuHeaders),
      })),
    );
    for (const r of results) rawByUid[r.uid] = r.txs;
  } catch (err) {
    if (err instanceof EbApiError) {
      if (err.kind === "session_expired") {
        return json(
          {
            inserted: 0,
            items: [],
            review: [],
            code: "session_expired",
            error: "Napojení na Revolut vypršelo nebo bylo zrušeno. Je potřeba ho znovu potvrdit v Revolutu.",
          },
          422,
        );
      }
      if (err.kind === "rate_limited") {
        return json(
          {
            inserted: 0,
            items: [],
            review: [],
            code: "rate_limited",
            error: "Revolut teď hlásí moc požadavků. Zkus to prosím za chvíli.",
          },
          429,
        );
      }
      return json(
        {
          inserted: 0,
          items: [],
          review: [],
          code: "upstream_error",
          error: "Nepodařilo se stáhnout platby z Revolutu. Zkus to prosím později.",
        },
        502,
      );
    }
    return json(
      {
        inserted: 0,
        items: [],
        review: [],
        error: "Nepodařilo se spojit s Revolutem. Zkus to prosím později.",
      },
      502,
    );
  }

  const saveBalances = async () => {
    const result = await balancePromise;
    const balances = [];
    let balance_error = result.error;
    for (const row of result.rows) {
      if (!body.dry_run) {
        try {
          const ins = await supabase.from("finance_account_balances").insert(row);
          if (ins.error) {
            balance_error = "Zůstatky Revolutu se nepodařilo uložit.";
            continue;
          }
        } catch {
          balance_error = "Zůstatky Revolutu se nepodařilo uložit.";
          continue;
        }
      }
      balances.push({
        account: row.account,
        balance_czk: row.balance_czk,
        taken_at: row.taken_at,
        external_id: row.external_id,
        note: row.note,
      });
    }
    return { balances, ...(balance_error ? { balance_error } : {}) };
  };

  const plan = planRevolutSync(rawByUid, existing, since, ALLOWED_USER_ID);
  if (body.dry_run) {
    return json({
      ...(await saveBalances()),
      inserted: 0,
      would_insert: plan.inserts.length,
      items: plan.items,
      review: plan.review,
      fetched: plan.fetched,
      since,
      dry_run: true,
    });
  }

  // INSERT-only, skip duplicates on race (23505)
  const insertedItems = [];
  for (let i = 0; i < plan.inserts.length; i++) {
    const row = plan.inserts[i];
    const ins = await supabase.from("finance_transactions").insert(row).select("id").maybeSingle();
    if (ins.error) {
      if (ins.error.code === "23505") continue; // already inserted concurrently
      return json(
        {
          inserted: insertedItems.length,
          items: insertedItems,
          review: plan.review,
          fetched: plan.fetched,
          since,
          error: "Některé platby z Revolutu se nepodařilo uložit.",
        },
        500,
      );
    }
    insertedItems.push({ ...plan.items[i], id: ins.data?.id ?? null });
  }

  return json({
    ...(await saveBalances()),
    inserted: insertedItems.length,
    items: insertedItems,
    review: plan.review,
    fetched: plan.fetched,
    since,
  });
});

class EbApiError extends Error {
  constructor(
    public kind: "session_expired" | "rate_limited" | "upstream_error",
    public status: number,
  ) {
    super(`Enable Banking ${kind} (${status})`);
  }
}

async function fetchAccountTransactions(
  uid: string,
  since: string,
  ebJwt: string,
  psuHeaders: Record<string, string>,
): Promise<EbTransaction[]> {
  const all: EbTransaction[] = [];
  let continuationKey: string | undefined;
  let pages = 0;
  while (pages < 20) {
    pages += 1;
    const params = new URLSearchParams({ date_from: since });
    if (continuationKey) params.set("continuation_key", continuationKey);
    const res = await fetch(`${ENABLE_BANKING_BASE}/accounts/${uid}/transactions?${params}`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${ebJwt}`,
        "Content-Type": "application/json",
        ...psuHeaders,
      },
    });
    if (!res.ok) {
      const txt = (await res.text()).slice(0, 500).toUpperCase();
      if (res.status === 429) throw new EbApiError("rate_limited", res.status);
      if (
        res.status === 401 ||
        res.status === 403 ||
        txt.includes("EXPIRED_SESSION") ||
        txt.includes("INVALID_SESSION") ||
        txt.includes("PSU_ACTION_REQUIRED") ||
        txt.includes("CONSENT")
      ) {
        throw new EbApiError("session_expired", res.status);
      }
      throw new EbApiError("upstream_error", res.status);
    }
    const data = (await res.json()) as { transactions?: EbTransaction[]; continuation_key?: string };
    if (Array.isArray(data.transactions)) all.push(...data.transactions);
    continuationKey = data.continuation_key;
    if (!continuationKey) break;
  }
  return all;
}

async function signEnableBankingJwt(pem: string, appId: string): Promise<string> {
  const der = pemToDer(pem);
  const key = await crypto.subtle.importKey(
    "pkcs8",
    der,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(new TextEncoder().encode(JSON.stringify({ typ: "JWT", alg: "RS256", kid: appId })));
  const payload = b64url(
    new TextEncoder().encode(
      JSON.stringify({ iss: "enablebanking.com", aud: "api.enablebanking.com", iat: now, exp: now + 3600 }),
    ),
  );
  const signingInput = `${header}.${payload}`;
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(signingInput));
  return `${signingInput}.${b64url(new Uint8Array(sig))}`;
}

function pemToDer(pem: string): ArrayBuffer {
  const body = pem
    .replace(/-----BEGIN [^-]+-----/g, "")
    .replace(/-----END [^-]+-----/g, "")
    .replace(/\s+/g, "");
  const bin = atob(body);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

function b64url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function extractClientIp(req: Request): string | null {
  const candidates = [
    req.headers.get("cf-connecting-ip"),
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim(),
    req.headers.get("x-real-ip"),
  ];
  for (const ip of candidates) {
    if (ip && /^[0-9a-fA-F:.]{3,45}$/.test(ip)) return ip;
  }
  return null;
}

function bearer(req: Request): string {
  const header = req.headers.get("authorization") ?? "";
  const match = header.match(/^Bearer\s+(\S+)\s*$/i);
  return match?.[1] ?? "";
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: corsHeaders });
}
