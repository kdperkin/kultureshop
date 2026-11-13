// Kulture Shop team sign-in (Supabase Edge Function "team").
// A manager signs in with their affiliate code + PIN and gets an admin session.
// Five wrong tries locks that login for 15 minutes (see staff_pin_check in the database).
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const clean = (s: unknown) => String(s ?? "").trim().slice(0, 40);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  try {
    const b = await req.json();
    if (b?.action !== "staff_login") return json({ error: "Unknown action" }, 400);
    const { data: r, error: e1 } = await db.rpc("staff_pin_check", { p_code: clean(b.code), p_pin: clean(b.pin) });
    if (e1) throw e1;
    if (r?.locked) return json({ error: "Too many wrong tries. Wait 15 minutes and try again." }, 429);
    if (!r?.ok) return json({ error: "That code or PIN didn't match a team login." }, 401);
    // Make sure the hidden login for this manager exists, then hand back a one-time sign-in token.
    await db.auth.admin.createUser({ email: r.email, email_confirm: true }).catch(() => {});
    const { data: l, error } = await db.auth.admin.generateLink({ type: "magiclink", email: r.email });
    if (error || !l?.properties?.hashed_token) {
      console.error("staff_login link", error);
      return json({ error: "Couldn't start your session. Try again." }, 500);
    }
    return json({ token_hash: l.properties.hashed_token, name: r.name });
  } catch (e) {
    console.error(e);
    return json({ error: "Something went wrong. Try again." }, 500);
  }
});
