// Kulture Shop checkout backend (Supabase Edge Function "shop").
// Actions (POST JSON { action, ... }):
//   rates   -> live USPS shipping prices from Shippo for the bag + address
//   create  -> reserve stock, record the order, start Stripe Checkout
//   confirm -> after Stripe redirects back, mark the order paid
//   sync    -> tidy up abandoned checkouts and put their stock back
//
// Secrets (Edge Function secrets, or Supabase Vault as a fallback):
//   SHIPPO_API_KEY     - Shippo token for live rates
//   STRIPE_SECRET_KEY  - Stripe secret key; without it orders are saved as requests
// Optional: SHIP_FROM_ZIP / SHIP_FROM_CITY / SHIP_FROM_STATE / SHIP_FROM_STREET, SITE_URL
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

const secretCache: Record<string, string> = {};
async function secret(name: string): Promise<string> {
  const env = Deno.env.get(name);
  if (env) return env;
  if (name in secretCache) return secretCache[name];
  const { data } = await db.rpc("get_secret", { p_name: name });
  const v = typeof data === "string" ? data : "";
  if (v) secretCache[name] = v;
  return v;
}

type Item = { id: string; size?: string; qty: number };
type Address = { name?: string; street1?: string; street2?: string; city?: string; state?: string; zip?: string };

const clean = (s: unknown, max = 120) => String(s ?? "").trim().slice(0, max);
function cleanItems(raw: unknown): Item[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 50).map((i) => ({
    id: clean(i?.id, 64),
    size: clean(i?.size, 40),
    qty: Math.max(1, Math.min(20, Math.floor(Number(i?.qty) || 1))),
  })).filter((i) => i.id);
}
function cleanAddress(a: Address | undefined): Address {
  return {
    name: clean(a?.name), street1: clean(a?.street1), street2: clean(a?.street2), city: clean(a?.city),
    state: clean(a?.state, 2).toUpperCase(), zip: clean(a?.zip, 10),
  };
}

async function loadProducts(items: Item[]) {
  const ids = [...new Set(items.map((i) => i.id))];
  const { data, error } = await db.from("products").select("id,name,price,ship,weight_oz,status").in("id", ids);
  if (error) throw new Error("Could not load your bag.");
  return new Map((data ?? []).map((p) => [p.id, p]));
}

type Rate = { id: string; service: string; amount: number; days: number | null; source: "usps" | "flat" };

async function flatRate(items: Item[]): Promise<Rate[]> {
  const products = await loadProducts(items);
  // Flat fallback: the dearest per-item shipping price in the bag, plus $2 for each extra piece.
  let top = 0, n = 0;
  for (const i of items) { const p = products.get(i.id); if (!p) continue; top = Math.max(top, Number(p.ship) || 8.99); n += i.qty; }
  const amount = Math.round((top + Math.max(0, n - 1) * 2) * 100) / 100;
  return [{ id: "flat", service: "Standard shipping", amount, days: null, source: "flat" }];
}

async function getRates(items: Item[], to: Address): Promise<{ rates: Rate[]; note?: string }> {
  const key = await secret("SHIPPO_API_KEY");
  if (!key) return { rates: await flatRate(items), note: "Live rates are not set up; showing standard shipping." };
  const products = await loadProducts(items);
  let oz = 0, pieces = 0;
  for (const i of items) { const p = products.get(i.id); if (!p) continue; oz += (Number(p.weight_oz) || 16) * i.qty; pieces += i.qty; }
  if (!pieces) throw new Error("Your bag is empty.");
  oz += 2; // mailer
  const parcel = {
    length: pieces > 2 ? "16" : "13", width: pieces > 2 ? "12" : "10", height: String(Math.min(12, 2 + pieces * 1.5)),
    distance_unit: "in", weight: String(Math.max(1, Math.round(oz * 10) / 10)), mass_unit: "oz",
  };
  const body = {
    address_from: {
      name: "Kulture Shop", street1: Deno.env.get("SHIP_FROM_STREET") || "", city: Deno.env.get("SHIP_FROM_CITY") || "Lincolnton",
      state: Deno.env.get("SHIP_FROM_STATE") || "NC", zip: Deno.env.get("SHIP_FROM_ZIP") || "28092", country: "US",
    },
    address_to: { name: to.name || "Customer", street1: to.street1, street2: to.street2 || "", city: to.city, state: to.state, zip: to.zip, country: "US" },
    parcels: [parcel],
    async: false,
  };
  try {
    const r = await fetch("https://api.goshippo.com/shipments/", {
      method: "POST",
      headers: { Authorization: `ShippoToken ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const d = await r.json();
    const all = Array.isArray(d?.rates) ? d.rates : [];
    const usps = all.filter((x: any) => String(x.provider).toUpperCase() === "USPS" && String(x.currency).toUpperCase() === "USD");
    const rates: Rate[] = usps.map((x: any) => ({
      id: String(x.servicelevel?.token || x.object_id), service: "USPS " + String(x.servicelevel?.name || "shipping"),
      amount: Math.round(Number(x.amount) * 100) / 100, days: x.estimated_days ?? null, source: "usps" as const,
    })).filter((x: Rate) => x.amount > 0).sort((a: Rate, b: Rate) => a.amount - b.amount);
    if (rates.length) return { rates };
    const why = (d?.messages ?? []).map((m: any) => m?.text).filter(Boolean).join(" ") || (r.ok ? "" : JSON.stringify(d).slice(0, 300));
    console.error("shippo returned no USPS rates", r.status, why);
    return { rates: await flatRate(items), note: "Couldn't get a live USPS price for that address; showing standard shipping." };
  } catch (e) {
    console.error("shippo error", e);
    return { rates: await flatRate(items), note: "Couldn't reach USPS pricing; showing standard shipping." };
  }
}

// ---------- Stripe (plain REST, form-encoded) ----------
async function stripe(path: string, params?: Record<string, string>, method = "POST") {
  const key = await secret("STRIPE_SECRET_KEY");
  const r = await fetch("https://api.stripe.com/v1/" + path, {
    method,
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: method === "POST" ? new URLSearchParams(params ?? {}).toString() : undefined,
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d?.error?.message || "Payment service error.");
  return d;
}
const cents = (n: number) => String(Math.round(Number(n) * 100));

async function markPaid(sessionId: string) {
  const s = await stripe("checkout/sessions/" + encodeURIComponent(sessionId), undefined, "GET");
  const { data: o } = await db.from("orders").select("*").eq("stripe_session_id", sessionId).maybeSingle();
  if (!o) return { order: null, paid: false };
  if (s.payment_status === "paid" && o.status === "pending") {
    await db.from("orders").update({ status: "paid" }).eq("id", o.id).eq("status", "pending");
    o.status = "paid";
  }
  return { order: o, paid: o.status === "paid" || o.status === "shipped", session: s };
}

// Put stock back for checkouts that were started but never paid.
async function sync() {
  const cutoff = new Date(Date.now() - 32 * 60 * 1000).toISOString();
  const { data } = await db.from("orders").select("id,stripe_session_id").eq("status", "pending").lt("created_at", cutoff).limit(25);
  let released = 0, paid = 0;
  for (const o of data ?? []) {
    try {
      if (o.stripe_session_id && (await secret("STRIPE_SECRET_KEY"))) {
        const r = await markPaid(o.stripe_session_id);
        if (r.paid) { paid++; continue; }
        if (r.session?.status === "open") await stripe("checkout/sessions/" + o.stripe_session_id + "/expire").catch(() => {});
      }
      const { data: ok } = await db.rpc("release_order", { p_id: o.id });
      if (ok) released++;
    } catch (e) { console.error("sync", o.id, e); }
  }
  return { released, paid };
}

function summary(o: any) {
  return o && { id: o.id, name: o.name, email: o.email, items: o.items, subtotal: o.subtotal, discount: o.discount, shipping: o.shipping,
    total: o.total, code: o.code, status: o.status, shipping_service: o.shipping_service };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  let b: any;
  try { b = await req.json(); } catch { return json({ error: "Bad request" }, 400); }
  try {
    const action = String(b?.action || "");

    if (action === "rates") {
      const items = cleanItems(b.items), to = cleanAddress(b.address);
      if (!items.length) return json({ error: "Your bag is empty." }, 400);
      if (!to.street1 || !to.city || !/^[A-Z]{2}$/.test(to.state || "") || !/^\d{5}(-\d{4})?$/.test(to.zip || "")) {
        return json({ error: "Please enter your full shipping address." }, 400);
      }
      return json(await getRates(items, to));
    }

    if (action === "create") {
      const items = cleanItems(b.items), to = cleanAddress(b.address);
      const name = clean(b.name), email = clean(b.email, 200), phone = clean(b.phone, 30);
      if (!items.length) return json({ error: "Your bag is empty." }, 400);
      if (!name || !/^\S+@\S+\.\S+$/.test(email)) return json({ error: "Please add your name and a valid email." }, 400);
      if (!to.street1 || !to.city || !/^[A-Z]{2}$/.test(to.state || "") || !/^\d{5}(-\d{4})?$/.test(to.zip || "")) {
        return json({ error: "Please enter your full shipping address." }, 400);
      }
      sync().catch(() => {});
      // Never trust a shipping price from the browser: price it again here.
      const { rates } = await getRates(items, { ...to, name });
      const rate = rates.find((r) => r.id === String(b.rate_id || "")) || rates[0];
      const hasStripe = !!(await secret("STRIPE_SECRET_KEY"));
      const { data: order, error } = await db.rpc("create_order", {
        p: { items, name, email, phone, address: to, code: clean(b.code, 40), shipping: rate.amount, shipping_service: rate.service,
          status: hasStripe ? "pending" : "requested" },
      });
      if (error) return json({ error: error.message.replace(/^.*?:\s*/, "") || "Couldn't place the order." }, 409);
      if (!hasStripe) return json({ mode: "request", order: summary(order) });

      try {
        const origin = (req.headers.get("origin") || Deno.env.get("SITE_URL") || "").replace(/\/$/, "");
        const p: Record<string, string> = {
          mode: "payment",
          success_url: `${origin}/?paid={CHECKOUT_SESSION_ID}#thanks`,
          cancel_url: `${origin}/?cancelled=${order.id}#cart`,
          customer_email: email,
          client_reference_id: order.id,
          "metadata[order_id]": order.id,
          "payment_intent_data[metadata][order_id]": order.id,
          "payment_intent_data[description]": `Kulture Shop order for ${name}`,
          expires_at: String(Math.floor(Date.now() / 1000) + 31 * 60),
          "shipping_options[0][shipping_rate_data][type]": "fixed_amount",
          "shipping_options[0][shipping_rate_data][display_name]": rate.service,
          "shipping_options[0][shipping_rate_data][fixed_amount][amount]": cents(order.shipping),
          "shipping_options[0][shipping_rate_data][fixed_amount][currency]": "usd",
        };
        (order.items as any[]).forEach((l, i) => {
          p[`line_items[${i}][quantity]`] = String(l.qty);
          p[`line_items[${i}][price_data][currency]`] = "usd";
          p[`line_items[${i}][price_data][unit_amount]`] = cents(l.price);
          p[`line_items[${i}][price_data][product_data][name]`] = l.size ? `${l.name} (${l.size})` : l.name;
        });
        if (Number(order.discount) > 0) {
          const c = await stripe("coupons", { amount_off: cents(order.discount), currency: "usd", duration: "once", max_redemptions: "1",
            name: order.code ? `Code ${order.code}` : "Discount" });
          p["discounts[0][coupon]"] = c.id;
        }
        const s = await stripe("checkout/sessions", p);
        await db.from("orders").update({ stripe_session_id: s.id }).eq("id", order.id);
        return json({ mode: "pay", url: s.url, order: summary(order) });
      } catch (e) {
        await db.rpc("release_order", { p_id: order.id });
        console.error("stripe create", e);
        return json({ error: "Couldn't start payment: " + (e as Error).message }, 502);
      }
    }

    if (action === "cancel") {
      // Customer backed out of the Stripe page: free their items right away.
      const id = clean(b.order_id, 64);
      const { data: o } = await db.from("orders").select("id,status,stripe_session_id").eq("id", id).maybeSingle();
      if (o?.status === "pending") {
        if (o.stripe_session_id) {
          const r = await markPaid(o.stripe_session_id).catch(() => null);
          if (r?.paid) return json({ ok: true, paid: true });
          await stripe("checkout/sessions/" + o.stripe_session_id + "/expire").catch(() => {});
        }
        await db.rpc("release_order", { p_id: o.id });
      }
      return json({ ok: true });
    }

    if (action === "confirm") {
      const sid = clean(b.session_id, 200);
      if (!sid) return json({ error: "Missing session." }, 400);
      const r = await markPaid(sid);
      return json({ paid: r.paid, order: summary(r.order) });
    }

    if (action === "sync") return json(await sync());

    if (action === "status") {
      return json({ payments: !!(await secret("STRIPE_SECRET_KEY")), live_rates: !!(await secret("SHIPPO_API_KEY")) });
    }

    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: (e as Error).message || "Something went wrong." }, 500);
  }
});
