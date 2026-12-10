import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.86.0";
import { parseCsobEmail } from "./parse.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-app-key",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid json" }, 400);
  }

  const headerSecret = req.headers.get("x-app-key") ?? "";
  const bodySecret = typeof body.secret === "string" ? body.secret : "";
  const secret = headerSecret || bodySecret;

  let payload: Record<string, unknown>;
  if (typeof body.subject === "string" && typeof body.body === "string") {
    const parsed = parseCsobEmail({
      subject: body.subject,
      body: body.body,
      receivedAt: typeof body.received_at === "string" ? body.received_at : undefined,
    });
    if (!parsed) return json({ error: "unrecognized email" }, 422);
    payload = { ...parsed, secret };
  } else if (body.transaction && typeof body.transaction === "object") {
    payload = { ...(body.transaction as Record<string, unknown>), secret };
  } else {
    const rest = { ...body };
    delete rest.secret;
    payload = { ...rest, secret };
  }

  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return json({ error: "server misconfigured" }, 500);

  const supabase = createClient(url, key, { auth: { persistSession: false } });
  const { data, error } = await supabase.rpc("finance_import_transaction", { payload });
  if (error) {
    const unauthorized = /unauthorized/i.test(error.message);
    return json({ error: unauthorized ? "unauthorized" : error.message }, unauthorized ? 401 : 400);
  }
  return json(data, 200);
});

function json(data: unknown, status: number) {
  return new Response(JSON.stringify(data), { status, headers: cors });
}
