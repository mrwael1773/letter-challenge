import { createClient } from "https://esm.sh/@supabase/supabase-js@2.102.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !serviceKey) return json({ error: "Server configuration is incomplete" }, 500);

    const client = createClient(url, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const body = await request.json();
    const actions: Record<string, { name: string; params: Record<string, unknown> }> = {
      create: { name: "create_online_room", params: { p_name: body.name } },
      join: { name: "join_online_room", params: { p_code: body.code, p_name: body.name } },
      snapshot: { name: "get_online_room", params: { p_code: body.code, p_token: body.token } },
      submit: { name: "submit_online_word", params: { p_code: body.code, p_token: body.token, p_word: body.word } },
    };

    const action = actions[String(body.action || "")];
    if (!action) return json({ error: "Unknown action" }, 400);
    if ((body.action === "snapshot" || body.action === "submit") &&
        (typeof body.code !== "string" || typeof body.token !== "string")) {
      return json({ error: "Room code and player token are required" }, 400);
    }

    const { data, error } = await client.rpc(action.name, action.params);
    if (error) return json({ error: error.message || "The room request failed" }, 400);
    return json({ data });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Invalid request" }, 400);
  }
});
