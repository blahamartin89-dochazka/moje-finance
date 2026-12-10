const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Content-Type": "application/json",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "GET") return json({ error: "method" }, 405);
  const year = new URL(req.url).searchParams.get("year") ?? "";
  if (!/^\d{4}$/.test(year)) return json({ error: "year" }, 400);
  const url = `https://www.cnb.cz/cs/financni-trhy/devizovy-trh/kurzy-devizoveho-trhu/kurzy-devizoveho-trhu/rok.txt?rok=${year}`;
  const response = await fetch(url);
  if (!response.ok) return json({ error: "cnb" }, 502);
  const text = await response.text();
  return json({ year, text }, 200);
});

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), { status, headers: cors });
}
