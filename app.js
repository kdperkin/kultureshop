/* Kulture Shop storefront + admin. Data lives in Supabase; photos in Supabase Storage.
   Media constants GAL (built-in product photos) and VIDS (home videos) are defined in index.html. */
const SB_URL = "https://sylvbxqzvifimjltjqxi.supabase.co";
const SB_KEY = "sb_publishable_J-xTlbqRrV8AO-0bqjFWTg_lYSTBDxy"; // public key, safe to ship in the page
const sb = window.supabase ? window.supabase.createClient(SB_URL, SB_KEY) : null;

const DEPTS = ["Men's", "Women's", "Unisex", "Kids"];
const CATS = ["T-shirts", "Tops", "Hoodies & Sweatshirts", "Jackets & Coats", "Sets & Tracksuits", "Pants", "Jeans", "Shorts", "Activewear", "Dresses", "Skirts", "Shoes", "Bags", "Hats", "Accessories", "Other"];
const CONDS = ["New with tags", "New without tags", "Like new", "Used – excellent", "Used – good", "Used – fair"];
const QUICK_SIZES = ["XS", "S", "M", "L", "XL", "2XL", "3XL", "One size"];
const STATES = "AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split(" ");
const NAMEKEY = { "Alo — Red": "AR", "Alo — Pink": "AP", "Alo — Black": "AB", "Alo — Grey": "AG", "Nike Kids Tech Set — Orange": "K1", "Nike Kids Tech Set — Blue": "K2", "Nike Men — Green": "NG", "Nike Men — Red": "NR", "Nike Men — Grey": "NGR", "Nike Men — Black": "NB" };

const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

const S = {
  msg2: "",
  muted: true, slide: 0, products: [], affiliates: [], codes: [], groups: [], orders: [], news: [], loaded: false, err: "",
  cart: load("ks_cart", {}), cat: "All", sel: null, idx: 0, size: "", msg: "",
  admin: false, role: null, user: null, tab: "listings", f: null, busy: false, pay: { payments: false },
  code: load("ks_code", null), codeMsg: "",
  co: Object.assign({ name: "", email: "", phone: "", street1: "", street2: "", city: "", state: "NC", zip: "" }, load("ks_addr", {})),
  rates: null, rateId: "", rateNote: "", thanks: null, aff: null,
};

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = (n) => (n == null || n === "" ? "TBD" : "$" + (Number(n) || 0).toFixed(2));
const view = () => (location.hash || "#home").slice(1).split("?")[0];
const imgs = (p) => { if (!p) return []; if (Array.isArray(p.photos) && p.photos.length) return p.photos; const k = p.img || NAMEKEY[p.name]; return (k && typeof GAL !== "undefined" && GAL[k]) || []; };
const variants = (p) => (Array.isArray(p.variants) ? p.variants : []);
const qtyOf = (p, size) => { const v = variants(p); if (!v.length) return p.stock || 0; const m = v.find((x) => x.size === size); return m ? Number(m.qty) || 0 : 0; };
const deptOf = (p) => (DEPTS.includes(p.department) ? p.department : "Unisex");
const groupOfSku = (sku) => S.groups.find((g) => sku && sku.startsWith(g.prefix + "-"));
const codeFits = (c, p) => !!c && (c.all_products || (!!p.sku && ((c.skus || []).includes(p.sku) || (c.prefixes || []).some((x) => p.sku.startsWith(x + "-")))));
const codeScope = (c) => { if (c.all_products) return "all items"; const a = (c.prefixes || []).map((x) => { const g = S.groups.find((y) => y.prefix === x); return "all " + (g ? g.name : x); }).concat((c.skus || []).map((k) => { const p = S.products.find((x) => x.sku === k); return p ? p.name : k; })); return a.length ? a.join(", ") : "no items yet"; };
const offLabel = (a) => (a.discount_type === "amount" ? money(a.discount) + " off" : Number(a.discount) + "% off");

async function api(action, body, fn) {
  const r = await fetch(SB_URL + "/functions/v1/" + (fn || "shop"), { method: "POST", headers: { "Content-Type": "application/json", apikey: SB_KEY }, body: JSON.stringify(Object.assign({ action }, body || {})) });
  const d = await r.json().catch(() => ({ error: "The shop didn't answer. Please try again." }));
  if (!r.ok || d.error) throw new Error(d.error || "Something went wrong.");
  return d;
}

/* ---------- cart ---------- */
const cartKey = (id, size) => id + "|" + (size || "");
function cartLines() {
  return Object.entries(S.cart).map(([k, q]) => { const i = k.indexOf("|"), id = k.slice(0, i), size = k.slice(i + 1); return { k, p: S.products.find((x) => x.id === id), size, q }; }).filter((l) => l.p);
}
function totals() {
  const ls = cartLines(), sub = ls.reduce((t, l) => t + (Number(l.p.price) || 0) * l.q, 0);
  const a = S.code, elig = a ? ls.filter((l) => codeFits(a, l.p)).reduce((t, l) => t + (Number(l.p.price) || 0) * l.q, 0) : 0;
  const d = a && elig > 0 ? (a.discount_type === "amount" ? Math.min(Number(a.discount), elig) : Math.round(elig * a.discount) / 100) : 0;
  const rate = (S.rates || []).find((r) => r.id === S.rateId), ship = rate ? rate.amount : null;
  return { ls, sub, d, elig, rate, ship, total: sub - d + (ship || 0), n: ls.reduce((t, l) => t + l.q, 0), tbd: ls.some((l) => l.p.price == null) };
}
function setCart(k, q) { if (q <= 0) delete S.cart[k]; else S.cart[k] = q; save("ks_cart", S.cart); S.rates = null; S.rateId = ""; }
function add(id) {
  const p = S.products.find((x) => x.id === id); if (!p) return;
  const v = variants(p), size = v.length ? S.size : "";
  if (v.length && !size) { S.msg = "Pick a size first."; return render(); }
  const k = cartKey(id, size), have = S.cart[k] || 0;
  if (have >= qtyOf(p, size)) { S.msg = "That's all we have in that size."; return render(); }
  setCart(k, have + 1); S.msg = "Added to your bag."; render();
}
function bump(k, d) { const l = cartLines().find((x) => x.k === k); if (!l) return; const q = l.q + d; if (q > qtyOf(l.p, l.size)) return; setCart(k, q); render(); }

/* ---------- shell ---------- */
function render() {
  const v = view(), n = Object.values(S.cart).reduce((a, b) => a + b, 0);
  $("#nav").innerHTML = [["home", "Home"], ["shop", "Shop"], ["cart", "Bag (" + n + ")"], ["account", "Account"], ["affiliate", "Affiliates"]]
    .map(([h, t]) => `<button class="${v === h ? "on" : ""}" onclick="${h === "shop" ? "goShop()" : "location.hash='" + h + "'"}">${t}</button>`).join("");
  const app = $("#app");
  if (v === "cart") app.innerHTML = cartView();
  else if (v === "thanks") app.innerHTML = thanksView();
  else if (v === "affiliate") app.innerHTML = affView();
  else if (v === "account") app.innerHTML = accountView();
  else if (v === "admin") app.innerHTML = S.admin ? adminView() : loginView();
  else if (v === "home") app.innerHTML = homeView();
  else app.innerHTML = S.sel ? detailView() : shopView();
}
function goShop() { S.sel = null; if (view() !== "shop") location.hash = "shop"; render(); window.scrollTo(0, 0); }
function openP(id) { S.sel = id; S.idx = 0; S.size = ""; S.msg = ""; const p = S.products.find((x) => x.id === id), v = p ? variants(p).filter((x) => x.qty > 0) : []; if (v.length === 1) S.size = v[0].size; if (view() !== "shop") location.hash = "shop"; render(); window.scrollTo(0, 0); }
function closeP() { S.sel = null; render(); window.scrollTo(0, 0); }
function setCat(c) { S.cat = c; S.sel = null; render(); }

/* ---------- shop ---------- */
function cardHTML(p) {
  const im = imgs(p)[0], out = p.stock <= 0 || p.status === "sold";
  return `<div class="pcard" onclick="openP('${p.id}')"><div class="pimg">${im ? `<img src="${esc(im)}" alt="${esc(p.name)}" loading="lazy">` : `<span>${esc(p.brand)}</span>`}${out ? '<span class="sold">Sold out</span>' : ""}</div><div class="pbrand">${esc(p.brand)}</div><div class="pname">${esc(p.name)}</div><div class="pprice">${p.price == null ? "Price TBD" : money(p.price)}${p.compare_price > p.price ? ` <s class="mut">${money(p.compare_price)}</s>` : ""}</div></div>`;
}
function shopView() {
  const cats = ["All"].concat(DEPTS);
  const tabs = `<div class="cats">${cats.map((c) => `<button class="${S.cat === c ? "on" : ""}" onclick="setCat(this.dataset.c)" data-c="${esc(c)}">${c}</button>`).join("")}</div>`;
  if (S.err) return tabs + `<p class="msg">${esc(S.err)}</p>`;
  if (!S.products.length) return tabs + `<p class="mut">${S.loaded ? "New pieces are on the way. Check back soon." : "Loading…"}</p>`;
  const live = S.products.filter((p) => p.status !== "draft");
  const groups = S.cat === "All" ? DEPTS : [S.cat];
  const body = groups.map((g) => {
    const ps = live.filter((p) => deptOf(p) === g); if (!ps.length) return "";
    const brands = [...new Set(ps.map((p) => p.brand))].sort();
    return (S.cat === "All" ? `<h3 class="grp">${g}</h3>` : "") + brands.map((b) => `${S.cat === "All" ? `<div class="brandlbl">${esc(b)}</div>` : ""}<div class="pgrid">${ps.filter((p) => p.brand === b).map(cardHTML).join("")}</div>`).join("");
  }).join("");
  return tabs + (body || `<p class="mut">Nothing in this category yet.</p>`);
}
function slideTo(k) { S.slide = k; document.querySelectorAll(".slides video").forEach((v, j) => { v.classList.toggle("on", j === k); v.muted = S.muted !== false; if (j === k) { v.currentTime = 0; v.play().catch(() => {}); } else v.pause(); }); document.querySelectorAll(".dots span").forEach((d, j) => d.classList.toggle("on", j === k)); }
function slideStep(d) { const n = VIDS.length; slideTo((((S.slide || 0) + d) % n + n) % n); }
function slideNext() { slideStep(1); }
function toggleSound() { S.muted = S.muted === false ? true : false; document.querySelectorAll(".slides video").forEach((v) => (v.muted = S.muted)); render(); }
function homeView() {
  const i = (S.slide || 0) % VIDS.length, news = S.news.filter((a) => a.active);
  return `<div class="hero"><h2>Homepage</h2><p class="mut" style="max-width:560px;margin:8px auto 0;line-height:1.5">Kulture Shop connects designers and vendors, bringing trendy vintage and designer clothing together in one place.</p></div>
 <div class="slideshow"><div class="slides">${VIDS.map((s, k) => `<video src="${s}" ${S.muted === false ? "" : "muted"} playsinline preload="auto" ${k === i ? "autoplay" : ""} class="${k === i ? "on" : ""}" onended="slideNext()"></video>`).join("")}</div>
 <button class="nav l" onclick="slideStep(-1)" aria-label="Previous">‹</button><button class="nav r" onclick="slideStep(1)" aria-label="Next">›</button>
 <button class="soundbtn" onclick="toggleSound()">${S.muted === false ? "🔊 Sound on · tap to mute" : "🔇 Muted · tap for sound"}</button>
 <div class="dots">${VIDS.map((_, k) => `<span class="${k === i ? "on" : ""}" onclick="slideTo(${k})"></span>`).join("")}</div></div>
 <p class="handle" style="margin-top:10px">Visit <a href="https://kultureboutique.com/" target="_blank" rel="noopener">https://kultureboutique.com/</a> to see</p>
 <p class="handle">Model: <a href="https://instagram.com/miszkira" target="_blank" rel="noopener">@miszkira</a> on Instagram</p>
 ${news.length ? `<h3 class="grp">Announcements</h3>${news.map((a) => `<div class="card news">${a.title ? `<b>${esc(a.title)}</b>` : ""}<p class="desc">${esc(a.body)}</p><div class="mut small">${new Date(a.created_at).toLocaleDateString([], { dateStyle: "medium" })}</div></div>`).join("")}` : ""}
 <h3 class="grp">Shop</h3>
 ${shopView()}`;
}
function detailView() {
  const p = S.products.find((x) => x.id === S.sel); if (!p) { S.sel = null; return shopView(); }
  const g = imgs(p), cur = g[S.idx] || null, vs = variants(p), size = vs.length ? S.size : "";
  const inCart = S.cart[cartKey(p.id, size)] || 0, left = vs.length && !size ? p.stock : qtyOf(p, size);
  const out = p.stock <= 0 || p.status === "sold", canBuy = !out && p.price != null && (!vs.length || (size && inCart < left));
  const others = S.products.filter((x) => x.id !== p.id && x.brand === p.brand && x.status !== "draft").slice(0, 4);
  const facts = [["Condition", p.condition], ["Color", p.color], ["Category", p.category], ["Style", p.tags]].filter((f) => f[1]);
  return `<button class="back" onclick="closeP()">← Back to shop</button>
 <div class="detail"><div>
  <div class="mainimg">${cur ? `<img src="${esc(cur)}" alt="${esc(p.name)}">` : `<span>${esc(p.brand)}</span>`}${g.length > 1 ? `<button class="nav l" onclick="stepI(-1)" aria-label="Previous">‹</button><button class="nav r" onclick="stepI(1)" aria-label="Next">›</button>` : ""}</div>
  ${g.length > 1 ? `<div class="thumbs">${g.map((s, i) => `<img src="${esc(s)}" class="${i === S.idx ? "on" : ""}" onclick="S.idx=${i};render()" alt="">`).join("")}</div>` : ""}
 </div>
 <div class="info">
  <div class="pbrand">${esc(p.brand)} · ${esc(deptOf(p))}</div>
  <h2>${esc(p.name)}</h2>
  <div class="bigprice">${p.price == null ? "Price coming soon" : money(p.price)}${p.compare_price > p.price ? ` <s class="mut" style="font-size:16px">${money(p.compare_price)}</s>` : ""}</div>
  <div class="mut small">Shipping calculated at checkout</div>
  ${vs.length ? `<div class="lbl">Size</div><div class="chips">${vs.map((v) => `<button class="chip ${v.size === size ? "on" : ""}" ${v.qty > 0 ? "" : "disabled"} data-size="${esc(v.size)}" onclick="S.size=this.dataset.size;S.msg='';render()">${esc(v.size)}</button>`).join("")}</div>` : ""}
  <div class="mut">${out ? "Sold out" : vs.length && !size ? "Pick a size" : left + " left" + (inCart ? ` · ${inCart} in your bag` : "")}</div>
  <button class="p buy" ${canBuy ? "" : "disabled"} onclick="add('${p.id}')">${p.price == null ? "Price coming soon" : out ? "Sold out" : vs.length && !size ? "Select a size" : inCart >= left ? "Max in bag" : "Add to bag"}</button>
  ${S.msg ? `<div class="msg">${esc(S.msg)} ${inCart ? `<a href="#cart">View bag →</a>` : ""}</div>` : ""}
  ${p.description ? `<div class="lbl">Description</div><p class="desc">${esc(p.description)}</p>` : ""}
  ${facts.length ? `<div class="lbl">Details</div><table class="facts">${facts.map((f) => `<tr><td class="mut">${f[0]}</td><td>${esc(f[1])}</td></tr>`).join("")}</table>` : ""}
  ${p.measurements ? `<div class="lbl">Measurements</div><p class="desc">${esc(p.measurements)}</p>` : ""}
  <p class="mut small">Try on in person at the boutique.</p>
 </div></div>
 ${others.length ? `<h3 class="grp">More from ${esc(p.brand)}</h3><div class="pgrid">${others.map(cardHTML).join("")}</div>` : ""}`;
}
function stepI(d) { const p = S.products.find((x) => x.id === S.sel), n = imgs(p).length; if (n) S.idx = (S.idx + d + n) % n; render(); }

/* ---------- bag + checkout ---------- */
function cartView() {
  const t = totals();
  if (!t.ls.length) return `<h3>Your bag</h3>${S.msg ? `<div class="msg">${esc(S.msg)}</div>` : ""}<p class="mut">Your bag is empty.</p><button class="p" onclick="goShop()">Shop now</button>`;
  const c = S.co, inp = (k, ph, extra) => `<input data-co="${k}" placeholder="${ph}" value="${esc(c[k])}" ${extra || ""}>`;
  return `<h3>Your bag</h3>${t.ls.map((l) => { const im = imgs(l.p)[0]; return `<div class="card line">${im ? `<img src="${esc(im)}" alt="">` : `<div class="noimg"></div>`}<div class="grow"><b>${esc(l.p.name)}</b><div class="mut small">${l.size ? "Size " + esc(l.size) + " · " : ""}${money(l.p.price)}</div></div><div class="qty"><button data-k="${esc(l.k)}" onclick="bump(this.dataset.k,-1)" aria-label="Less">−</button><span>${l.q}</span><button data-k="${esc(l.k)}" onclick="bump(this.dataset.k,1)" ${l.q >= qtyOf(l.p, l.size) ? "disabled" : ""} aria-label="More">+</button></div></div>`; }).join("")}
 <div class="card"><div class="lbl" style="margin-top:0">Discount code</div><div class="row"><input id="code" placeholder="Enter code" value="${esc(S.code ? S.code.code : "")}" style="text-transform:uppercase"><button onclick="applyCode()" style="flex:0 0 auto">Apply</button></div>
 ${S.code ? (t.elig > 0 ? `<p class="tag">Code ${esc(S.code.code)} applied: ${offLabel(S.code)}${S.code.all_products || t.elig >= t.sub ? "" : " on " + esc(t.ls.filter((l) => codeFits(S.code, l.p)).map((l) => l.p.name).join(", "))} <a href="javascript:void 0" onclick="S.code=null;save('ks_code',null);render()">remove</a></p>` : `<p class="mut small">Code ${esc(S.code.code)} doesn't apply to the items in your bag. <a href="javascript:void 0" onclick="S.code=null;save('ks_code',null);render()">remove</a></p>`) : S.codeMsg ? `<p class="mut small">${esc(S.codeMsg)}</p>` : ""}</div>
 <div class="card" style="margin-top:8px"><div class="lbl" style="margin-top:0">Ship to</div>
  <div class="form2">${inp("name", "Full name", 'autocomplete="name"')}${inp("email", "Email", 'type="email" autocomplete="email"')}</div>
  <div class="form2">${inp("street1", "Street address", 'autocomplete="address-line1" data-addr="1"')}${inp("street2", "Apt / unit (optional)", 'autocomplete="address-line2" data-addr="1"')}</div>
  <div class="form3">${inp("city", "City", 'autocomplete="address-level2" data-addr="1"')}<select data-co="state" data-addr="1">${STATES.map((s) => `<option ${s === c.state ? "selected" : ""}>${s}</option>`).join("")}</select>${inp("zip", "ZIP", 'inputmode="numeric" autocomplete="postal-code" data-addr="1"')}</div>
  <div class="form2">${inp("phone", "Phone (optional)", 'type="tel" autocomplete="tel"')}<button onclick="getRates()" ${S.busy ? "disabled" : ""}>${S.busy === "rates" ? "Checking USPS…" : S.rates ? "Update shipping price" : "Get shipping price"}</button></div>
  <div id="ratesbox">${S.rates ? `${S.rateNote ? `<p class="mut small">${esc(S.rateNote)}</p>` : ""}${S.rates.map((r) => `<label class="rate"><input type="radio" name="rate" value="${esc(r.id)}" ${r.id === S.rateId ? "checked" : ""} onchange="S.rateId=this.value;render()"><span class="grow">${esc(r.service)}${r.days ? ` <span class="mut small">· about ${r.days} day${r.days > 1 ? "s" : ""}</span>` : ""}</span><b>${money(r.amount)}</b></label>`).join("")}` : `<p class="mut small">Enter your address to see live USPS shipping prices.</p>`}</div>
 </div>
 <div class="card" style="margin-top:8px"><div class="sumrow"><span>Items</span><span>${money(t.sub)}</span></div>${t.d ? `<div class="sumrow"><span>Discount</span><span>−${money(t.d)}</span></div>` : ""}<div class="sumrow"><span>Shipping</span><span>${t.ship == null ? "—" : money(t.ship)}</span></div><div class="sumrow tot"><span>Total</span><span>${money(t.total)}</span></div>
 <button class="p buy" ${t.tbd || !t.rate || S.busy ? "disabled" : ""} onclick="checkout()">${S.busy === "pay" ? "One moment…" : t.tbd ? "Some items are not priced yet" : !t.rate ? "Get shipping price to continue" : S.pay.payments ? "Pay securely · " + money(t.total) : "Place order · " + money(t.total)}</button>
 <div class="msg">${esc(S.msg)}</div><div class="mut small">${S.pay.payments ? "Secure card payment by Stripe. Apple Pay and Google Pay accepted." : "We'll email you to arrange payment once your order is in."}</div></div>`;
}
async function applyCode() {
  const v = ($("#code").value || "").trim().toUpperCase(); S.codeMsg = "";
  if (!v) { S.code = null; save("ks_code", null); return render(); }
  try { const { data, error } = await sb.rpc("check_code", { p_code: v }); if (error) throw error; S.code = data || null; S.codeMsg = S.code ? "" : "That code isn't active."; }
  catch (e) { S.code = null; S.codeMsg = "Couldn't check that code. Try again."; }
  save("ks_code", S.code); render();
}
const bagItems = () => cartLines().map((l) => ({ id: l.p.id, size: l.size, qty: l.q }));
function addrOK() { const c = S.co; return c.street1.trim() && c.city.trim() && /^\d{5}(-\d{4})?$/.test(c.zip.trim()); }
async function getRates() {
  save("ks_addr", S.co);
  if (!addrOK()) { S.msg = "Please enter your street, city and 5-digit ZIP."; return render(); }
  S.busy = "rates"; S.msg = ""; render();
  try { const d = await api("rates", { items: bagItems(), address: S.co }); S.rates = d.rates; S.rateNote = d.note || ""; S.rateId = d.rates[0] ? d.rates[0].id : ""; }
  catch (e) { S.msg = e.message; S.rates = null; }
  S.busy = false; render();
}
async function checkout() {
  const c = S.co;
  if (!c.name.trim() || !/^\S+@\S+\.\S+$/.test(c.email.trim())) { S.msg = "Please add your name and email."; return render(); }
  S.busy = "pay"; S.msg = ""; save("ks_addr", S.co); render();
  try {
    const d = await api("create", { items: bagItems(), address: S.co, name: c.name, email: c.email, phone: c.phone, code: S.code && totals().elig > 0 ? S.code.code : "", rate_id: S.rateId });
    if (d.mode === "pay" && d.url) { location.href = d.url; return; }
    S.cart = {}; save("ks_cart", {}); S.code = null; save("ks_code", null); S.rates = null; S.thanks = d.order; S.busy = false; location.hash = "thanks"; fetchProducts();
  } catch (e) { S.msg = e.message; S.busy = false; fetchProducts(); }
}
function thanksView() {
  const o = S.thanks;
  if (!o) return `<h3>Order</h3><p class="mut">${S.busy ? "Confirming your payment…" : esc(S.msg) || "No recent order found."}</p><button onclick="goShop()">Back to shop</button>`;
  return `<div class="hero"><h2>Thank you, ${esc((o.name || "").split(" ")[0])}!</h2><p class="mut">${o.status === "paid" || o.status === "shipped" ? "Your payment went through and your order is confirmed." : "Your order is in. We'll email " + esc(o.email) + " to arrange payment."}</p></div>
 <div class="card">${(o.items || []).map((l) => `<div class="sumrow"><span>${esc(l.name)}${l.size ? " · " + esc(l.size) : ""} × ${l.qty}</span><span>${money(l.price * l.qty)}</span></div>`).join("")}
 ${Number(o.discount) ? `<div class="sumrow"><span>Discount${o.code ? " (" + esc(o.code) + ")" : ""}</span><span>−${money(o.discount)}</span></div>` : ""}
 <div class="sumrow"><span>${esc(o.shipping_service || "Shipping")}</span><span>${money(o.shipping)}</span></div><div class="sumrow tot"><span>Total</span><span>${money(o.total)}</span></div></div>
 <p><button class="p" onclick="goShop()">Keep shopping</button> <button onclick="location.hash='account'">Track your order</button></p>`;
}

/* ---------- affiliates (public dashboard) ---------- */
const realOrders = (os) => os.filter((o) => ["requested", "paid", "shipped"].includes(o.status || "paid"));
function stats(os) {
  const s = realOrders(os).reduce((r, o) => (r.rev += +o.total, r.n++, r.disc += +o.discount, r.com += +o.commission, r.owed += o.paid ? 0 : +o.commission, r), { rev: 0, n: 0, disc: 0, com: 0, owed: 0 });
  return `<div class="stats"><div class="card">Orders<b>${s.n}</b></div><div class="card">Revenue<b>${money(s.rev)}</b></div><div class="card">Discounts<b>${money(s.disc)}</b></div><div class="card">Commission<b>${money(s.com)}</b></div><div class="card">Owed<b>${money(s.owed)}</b></div></div>`;
}
function affView() {
  const a = S.aff;
  if (!a) return `<h3>Affiliate login</h3><div class="card"><div class="row"><input id="lc" placeholder="Your code" style="text-transform:uppercase"><input id="lp" placeholder="PIN" type="password"><button class="p" onclick="affLogin()">View dashboard</button></div><div class="msg">${esc(S.msg)}</div></div>`;
  return `<h3>Hi, ${esc(a.name)}</h3>${(a.codes || []).filter((c) => c.active).map((c) => `<div class="card" style="margin-bottom:8px">Code <b>${esc(c.code)}</b> gives customers ${offLabel(c)} on ${esc(codeScope(c))}. You earn ${c.commission_type === "amount" ? money(c.commission) + " per order" : Number(c.commission) + "% of those items"}.</div>`).join("") || `<p class="mut">You don't have an active code yet.</p>`}${stats(a.orders)}
 <div class="wrap"><table><tr><th>Date</th><th>Customer</th><th>Code</th><th>Total</th><th>Commission</th><th>Paid out</th></tr>${a.orders.map((o) => `<tr><td>${new Date(o.ts).toLocaleDateString()}</td><td>${esc(o.name)}</td><td>${esc(o.code)}</td><td>${money(o.total)}</td><td>${money(o.commission)}</td><td>${o.paid ? "Yes" : "Not yet"}</td></tr>`).join("") || "<tr><td colspan=6 class=mut>No orders yet</td></tr>"}</table></div>
 <p><button onclick="S.aff=null;render()">Log out</button></p>`;
}
async function affLogin() {
  S.msg = "";
  try { const { data, error } = await sb.rpc("affiliate_login", { p_code: $("#lc").value, p_pin: $("#lp").value.trim() }); if (error) throw error; S.aff = data || null; if (!data) S.msg = "Code or PIN didn't match."; }
  catch (e) { S.msg = "Couldn't log in. Try again."; }
  render();
}

/* ---------- customer account ---------- */
async function custLoad() {
  const link = await sb.rpc("link_my_orders");
  const { data, error } = await sb.rpc("my_orders");
  S.myOrdersErr = !!(error || link.error);
  S.myOrders = error ? [] : data || [];
}
function accountView() {
  if (!S.user) {
    const up = S.accMode === "up";
    return `<h3>${up ? "Create your account" : "Sign in"}</h3><div class="card" style="max-width:420px">
     <div class="row small"><button class="${up ? "p" : ""}" onclick="S.accMode='up';S.msg='';render()">New customer</button><button class="${up ? "" : "p"}" onclick="S.accMode='in';S.msg='';render()">I have an account</button></div>
     <div class="stack" style="margin-top:10px">${up ? `<input id="cn" placeholder="Name" autocomplete="name">` : ""}<input id="ce" type="email" placeholder="Email" autocomplete="email"><input id="cw" type="password" placeholder="Password (8+ characters)" autocomplete="${up ? "new-password" : "current-password"}" onkeydown="if(event.key==='Enter')custAuth()"><button class="p" onclick="custAuth()" ${S.busy ? "disabled" : ""}>${up ? "Create account" : "Sign in"}</button></div>
     <div class="msg">${esc(S.msg)}</div><p class="mut small">Sign in to see your current and past orders and their tracking. Orders you placed with this email are added automatically.</p></div>`;
  }
  const os = S.myOrders || [];
  const cur = os.filter((o) => o.fulfillment !== "fulfilled"), past = os.filter((o) => o.fulfillment === "fulfilled");
  const who = (S.user.user_metadata && S.user.user_metadata.name) || S.user.email;
  const empty = S.myOrdersErr ? "Couldn't load your orders right now. Please refresh." : "No orders here yet.";
  return `<h3>Hi, ${esc(String(who).split(" ")[0])}</h3><p class="mut small">${esc(S.user.email)} · <a href="javascript:void 0" onclick="signOut()">Sign out</a></p>
   <h3>Current orders (${cur.length})</h3>${cur.map(custOrder).join("") || `<p class="mut">${S.myOrders ? empty : "Loading your orders…"}</p>`}
   <h3>Past orders (${past.length})</h3>${past.map(custOrder).join("") || `<p class="mut">No past orders yet.</p>`}
   <p><button onclick="goShop()">Keep shopping</button></p>`;
}
function custOrder(o) {
  const f = o.fulfillment || "received", usps = /usps/i.test(o.shipping_service || "");
  const trk = o.tracking ? `Tracking: ${usps ? `<a href="https://tools.usps.com/go/TrackConfirmAction?tLabels=${encodeURIComponent(o.tracking)}" target="_blank" rel="noopener">${esc(o.tracking)}</a>` : esc(o.tracking)}` : (f === "received" || f === "processing" ? "Tracking appears here once your order ships." : "");
  return `<div class="card order"><div class="row"><b>Order #${esc(String(o.id).slice(0, 8).toUpperCase())}</b><span class="mut small" style="text-align:right">${new Date(o.created_at).toLocaleDateString([], { dateStyle: "medium" })}</span></div>
   ${stageBar(f)}
   <div class="items">${(o.items || []).map((l) => `<div>${l.qty} × ${esc(l.name)}${l.size ? " · size " + esc(l.size) : ""}</div>`).join("")}</div>
   <div class="small">Total ${money(o.total)}</div>${trk ? `<div class="small">${trk}</div>` : ""}</div>`;
}
async function custAuth() {
  const email = ($("#ce").value || "").trim(), password = $("#cw").value, up = S.accMode === "up";
  S.msg = "";
  if (!email || !password) { S.msg = "Enter your email and password."; return render(); }
  if (up && password.length < 8) { S.msg = "Use at least 8 characters for your password."; return render(); }
  S.busy = true; render();
  const res = up
    ? await sb.auth.signUp({ email, password, options: { data: { name: ($("#cn").value || "").trim() } } })
    : await sb.auth.signInWithPassword({ email, password });
  S.busy = false;
  if (res.error) { S.msg = up ? res.error.message : "That email or password didn't work."; return render(); }
  if (up && !res.data.session) {
    const again = await sb.auth.signInWithPassword({ email, password });
    if (again.error) { S.msg = "Your account was created, but we couldn't sign you in. Try signing in."; S.accMode = "in"; return render(); }
  }
  await initAuth(); render();
}

/* ---------- admin ---------- */
function loginView() {
  if (S.user && !S.admin) return `<h3>Admin</h3><div class="card"><p>This login doesn't have admin access to the shop.</p><button onclick="signOut()">Sign out</button></div>`;
  return `<h3>Admin sign in</h3><div class="card" style="max-width:420px"><div class="stack"><input id="le" type="email" placeholder="Email" autocomplete="username"><input id="lw" type="password" placeholder="Password" autocomplete="current-password" onkeydown="if(event.key==='Enter')signIn()"><button class="p" onclick="signIn()" ${S.busy ? "disabled" : ""}>${S.busy ? "Signing in…" : "Sign in"}</button></div><div class="msg">${esc(S.msg)}</div></div>
 <h3>Team sign in</h3><div class="card" style="max-width:420px"><div class="stack"><input id="tc" placeholder="Your code" style="text-transform:uppercase" autocomplete="off"><input id="tp" type="password" inputmode="numeric" placeholder="PIN" autocomplete="off" onkeydown="if(event.key==='Enter')teamSignIn()"><button class="p" onclick="teamSignIn()" ${S.busy ? "disabled" : ""}>${S.busy ? "Signing in…" : "Sign in"}</button></div><div class="msg">${esc(S.msg2 || "")}</div></div>`;
}
async function teamSignIn() {
  const code = $("#tc").value.trim(), pin = $("#tp").value.trim(); S.msg = ""; S.msg2 = "";
  if (!code || !pin) { S.msg2 = "Enter your code and PIN."; return render(); }
  S.busy = true; render();
  try {
    const d = await api("staff_login", { code, pin }, "team");
    let r = await sb.auth.verifyOtp({ token_hash: d.token_hash, type: "magiclink" });
    if (r.error) r = await sb.auth.verifyOtp({ token_hash: d.token_hash, type: "email" });
    if (r.error) throw new Error("Couldn't start your session. Try again.");
    S.busy = false; await initAuth();
  } catch (e) { S.busy = false; S.msg2 = e.message; }
  render();
}
async function signIn() {
  S.busy = true; S.msg = ""; const email = $("#le").value.trim(), password = $("#lw").value; render();
  const { error } = await sb.auth.signInWithPassword({ email, password });
  S.busy = false; if (error) { S.msg = "That email or password didn't work."; return render(); }
  await initAuth(); render();
}
async function signOut() { await sb.auth.signOut(); S.admin = false; S.role = null; S.user = null; S.tab = "listings"; S.f = null; S.orders = []; S.affiliates = []; S.myOrders = null; location.hash = "home"; await fetchProducts(); }
async function initAuth() {
  const { data } = await sb.auth.getSession(); S.user = data.session ? data.session.user : null; S.admin = false; S.role = null;
  if (S.user) { const r = await sb.rpc("my_role"); S.role = r.data || null; S.admin = !!S.role; }
  if (S.user) await custLoad();
  if (S.admin) await Promise.all([fetchProducts(), fetchAdmin(), fetchNews()]);
}
async function fetchProducts() {
  const { data, error } = await sb.from("products").select("*").order("created_at", { ascending: false });
  S.loaded = true; S.err = error ? "The shop couldn't load right now. Please refresh." : ""; if (!error) S.products = data || []; render();
}
async function fetchGroups() { const { data } = await sb.from("sku_groups").select("*").order("name"); S.groups = data || []; render(); }
async function fetchNews() { const { data } = await sb.from("announcements").select("*").order("created_at", { ascending: false }).limit(50); S.news = data || []; render(); }
async function fetchAdmin() {
  const [a, o, c] = await Promise.all([sb.from("affiliates").select("*").order("created_at"), sb.from("orders").select("*").order("created_at", { ascending: false }).limit(500), sb.from("affiliate_codes").select("*").order("created_at")]);
  S.affiliates = a.data || []; S.orders = o.data || []; S.codes = c.data || []; render();
}
function setTab(t) { S.tab = t; S.msg = ""; if (t === "new") S.f = blankListing(); if (t === "orders") api("sync").then(fetchAdmin).catch(() => {}); render(); window.scrollTo(0, 0); }
function adminView() {
  const tabs = [["listings", "Listings"], ["new", S.f && S.f.id ? "Edit listing" : "Add listing"], ["cats", "SKU categories"], ["orders", "Orders"]].concat(S.role === "owner" ? [["affiliates", "Affiliates"]] : [], [["news", "Announcements"]]);
  const head = `<div class="cats" style="justify-content:flex-start">${tabs.map(([k, t]) => `<button class="${S.tab === k ? "on" : ""}" onclick="setTab('${k}')">${t}</button>`).join("")}<button onclick="signOut()">Sign out</button></div>`;
  const body = S.tab === "new" ? listingForm() : S.tab === "orders" ? ordersAdmin() : S.tab === "affiliates" && S.role === "owner" ? affAdmin() : S.tab === "news" ? newsAdmin() : S.tab === "cats" ? catsAdmin() : listingsAdmin();
  return head + body;
}

/* listings */
function listingsAdmin() {
  const ps = S.products;
  return `<div class="row" style="margin:6px 0 12px"><h3 style="margin:0">Listings (${ps.length})</h3><button class="p" style="flex:0 0 auto" onclick="setTab('new')">+ Add listing</button></div>
 ${ps.map((p) => { const im = imgs(p)[0]; return `<div class="card line">${im ? `<img src="${esc(im)}" alt="">` : `<div class="noimg"></div>`}<div class="grow"><b>${esc(p.name)}</b> <span class="badge ${p.status}">${p.status === "active" ? (p.stock > 0 ? "Live" : "Sold out") : p.status === "draft" ? "Draft" : "Sold"}</span><div class="mut small">${p.sku ? esc(p.sku) + " · " : ""}${esc(p.brand)} · ${money(p.price)} · ${p.stock} in stock${p.sizes ? " · " + esc(p.sizes) : ""}</div></div><div class="acts"><button onclick="editListing('${p.id}')">Edit</button><button onclick="delListing('${p.id}')">Delete</button></div></div>`; }).join("") || `<p class="mut">No listings yet. Tap “Add listing” to upload your first piece.</p>`}`;
}
function blankListing() { return { id: null, name: "", brand: "", department: "Men's", category: "", condition: "", color: "", description: "", measurements: "", tags: "", sku: "", price: "", compare_price: "", lb: "1", oz: "0", ship: "8.99", status: "active", photos: [], variants: [{ size: "", qty: 1 }], builtin: 0 }; }
function editListing(id) {
  const p = S.products.find((x) => x.id === id); if (!p) return;
  const w = Number(p.weight_oz) || 16, own = Array.isArray(p.photos) ? p.photos.slice() : [];
  S.f = { id: p.id, name: p.name, brand: p.brand, department: deptOf(p), category: p.category || "", condition: p.condition || "", color: p.color || "", description: p.description || "", measurements: p.measurements || "", tags: p.tags || "", sku: p.sku || "", price: p.price ?? "", compare_price: p.compare_price ?? "", lb: String(Math.floor(w / 16)), oz: String(Math.round((w % 16) * 10) / 10), ship: p.ship ?? "", status: p.status || "active", photos: own, variants: variants(p).length ? variants(p).map((v) => ({ size: v.size, qty: v.qty })) : [{ size: "One size", qty: p.stock || 0 }], builtin: own.length ? 0 : imgs(p).length };
  S.tab = "new"; S.msg = ""; render(); window.scrollTo(0, 0);
}
function listingForm() {
  const f = S.f || (S.f = blankListing());
  const inp = (k, ph, extra) => `<input data-f="${k}" placeholder="${ph}" value="${esc(f[k])}" ${extra || ""}>`;
  const sel = (k, opts, blank) => `<select data-f="${k}">${blank ? `<option value="">${blank}</option>` : ""}${opts.map((o) => `<option ${o === f[k] ? "selected" : ""}>${esc(o)}</option>`).join("")}</select>`;
  return `<h3>${f.id ? "Edit listing" : "Add a listing"}</h3>
 <div class="card"><div class="lbl" style="margin-top:0">Photos <span class="mut">· up to 8 · first photo is the cover</span></div>
  <div class="photos">${f.photos.map((u, i) => `<div class="ph2"><img src="${esc(u)}" alt="">${i === 0 ? '<span class="cover">Cover</span>' : ""}<div class="phact">${i > 0 ? `<button onclick="movePhoto(${i},-1)" aria-label="Move earlier">‹</button>` : ""}<button onclick="rmPhoto(${i})" aria-label="Remove">✕</button>${i < f.photos.length - 1 ? `<button onclick="movePhoto(${i},1)" aria-label="Move later">›</button>` : ""}</div></div>`).join("")}
  ${f.photos.length < 8 ? `<label class="addph">${S.busy === "photo" ? "Uploading…" : "+ Add photos"}<input type="file" accept="image/*" multiple hidden onchange="addPhotos(this.files)" ${S.busy ? "disabled" : ""}></label>` : ""}</div>
  ${f.builtin && !f.photos.length ? `<p class="mut small">This piece is showing ${f.builtin} built-in photo${f.builtin > 1 ? "s" : ""}. Uploading new photos replaces them.</p>` : ""}</div>
 <div class="card" style="margin-top:8px"><div class="lbl" style="margin-top:0">Title</div>${inp("name", "e.g. Nike Tech Fleece Set — Black")}
  <div class="lbl">Description</div><textarea data-f="description" rows="4" placeholder="Fit, fabric, flaws, anything a buyer should know">${esc(f.description)}</textarea>
  <div class="form2"><div><div class="lbl">Brand</div>${inp("brand", "Nike, Alo, Vintage…")}</div><div><div class="lbl">Department</div>${sel("department", DEPTS)}</div></div>
  <div class="form2"><div><div class="lbl">Category</div>${sel("category", CATS, "Choose…")}</div><div><div class="lbl">Condition</div>${sel("condition", CONDS, "Choose…")}</div></div>
  <div class="form2"><div><div class="lbl">Color</div>${inp("color", "Black, Grey…")}</div><div><div class="lbl">Style / era <span class="mut">(optional)</span></div>${inp("tags", "Vintage 90s, Y2K, Streetwear…")}</div></div>
  <div class="lbl">Measurements <span class="mut">(optional)</span></div>${inp("measurements", "Pit to pit 22in · Length 28in")}</div>
 <div class="card" style="margin-top:8px"><div class="lbl" style="margin-top:0">Sizes and quantity</div>
  ${f.variants.map((v, i) => `<div class="vrow"><input data-vi="${i}" data-vk="size" placeholder="Size" value="${esc(v.size)}"><input data-vi="${i}" data-vk="qty" type="number" min="0" inputmode="numeric" placeholder="Qty" value="${esc(v.qty)}"><button onclick="S.f.variants.splice(${i},1);render()" aria-label="Remove size">✕</button></div>`).join("")}
  <div class="chips" style="margin-top:8px">${QUICK_SIZES.filter((s) => !f.variants.some((v) => v.size === s)).map((s) => `<button class="chip" data-size="${esc(s)}" onclick="addSize(this.dataset.size)">+ ${s}</button>`).join("")}<button class="chip" onclick="addSize('')">+ Other</button></div></div>
 <div class="card" style="margin-top:8px"><div class="form2"><div><div class="lbl" style="margin-top:0">Price ($)</div>${inp("price", "0.00", 'type="number" step="0.01" min="0" inputmode="decimal"')}</div><div><div class="lbl" style="margin-top:0">Original price <span class="mut">(optional, shown crossed out)</span></div>${inp("compare_price", "0.00", 'type="number" step="0.01" min="0" inputmode="decimal"')}</div></div>
  <div class="lbl">Package weight <span class="mut">· sets the USPS shipping price</span></div><div class="form3">${inp("lb", "lb", 'type="number" min="0" inputmode="numeric" aria-label="Pounds"')}${inp("oz", "oz", 'type="number" min="0" step="0.1" inputmode="decimal" aria-label="Ounces"')}<span class="mut small" style="align-self:center">lb / oz</span></div>
  <p class="mut small">Rough guide: tee 8 oz · hoodie 1 lb 8 oz · jeans 1 lb 8 oz · tracksuit set 2 lb.</p>
  <div class="form2"><div><div class="lbl">Backup flat shipping ($)</div>${inp("ship", "8.99", 'type="number" step="0.01" min="0" inputmode="decimal"')}</div><div><div class="lbl">SKU category</div><select onchange="pickGroup(this.value)"><option value="">No category</option>${S.groups.map((g) => `<option value="${esc(g.prefix)}" ${f.sku && f.sku.toUpperCase().startsWith(g.prefix + "-") ? "selected" : ""}>${esc(g.name)} (${esc(g.prefix)})</option>`).join("")}</select></div></div>
  <div class="lbl">SKU <span class="mut">· filled in when you pick a category; codes for that category will cover this piece</span></div>${inp("sku", "e.g. NKM-BLK", 'style="text-transform:uppercase"')}
  <div class="lbl">Visibility</div><select data-f="status"><option value="active" ${f.status === "active" ? "selected" : ""}>Live in shop</option><option value="draft" ${f.status === "draft" ? "selected" : ""}>Draft (hidden)</option><option value="sold" ${f.status === "sold" ? "selected" : ""}>Marked sold</option></select></div>
 <div class="msg">${esc(S.msg)}</div>
 <div class="row"><button class="p" onclick="saveListing()" ${S.busy ? "disabled" : ""}>${S.busy === "save" ? "Saving…" : f.id ? "Save changes" : "Post listing"}</button><button onclick="S.f=null;setTab('listings')">Cancel</button></div>`;
}
const COLOR3 = { black: "BLK", grey: "GRY", gray: "GRY", green: "GRN", pink: "PNK", orange: "ORG", blue: "BLU", red: "RED", white: "WHT", brown: "BRN", purple: "PRP", yellow: "YLW", navy: "NVY", cream: "CRM", beige: "BGE", tan: "TAN", silver: "SLV", gold: "GLD", multi: "MLT" };
function genSku(prefix) {
  const f = S.f, taken = new Set(S.products.filter((p) => p.id !== f.id && p.sku).map((p) => p.sku.toUpperCase()));
  const col = (f.color || "").trim().toLowerCase().split(/[\s,/]+/)[0];
  let tail = col ? COLOR3[col] || col.replace(/[^a-z0-9]/g, "").slice(0, 3).toUpperCase() : "";
  if (!tail) { let n = 1; while (taken.has(prefix + "-" + String(n).padStart(3, "0"))) n++; return prefix + "-" + String(n).padStart(3, "0"); }
  let sku = prefix + "-" + tail, n = 2; while (taken.has(sku)) sku = prefix + "-" + tail + n++;
  return sku;
}
function pickGroup(prefix) { S.f.sku = prefix ? genSku(prefix) : ""; render(); }
function addSize(s) { const v = S.f.variants; if (v.length === 1 && !v[0].size && s) v[0].size = s; else v.push({ size: s, qty: 1 }); render(); }
function movePhoto(i, d) { const a = S.f.photos; [a[i], a[i + d]] = [a[i + d], a[i]]; render(); }
function rmPhoto(i) { S.f.photos.splice(i, 1); render(); }
function shrink(file) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), im = new Image();
    im.onload = () => { const m = 1600, k = Math.min(1, m / Math.max(im.width, im.height)), c = document.createElement("canvas"); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext("2d").drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url); c.toBlob((b) => (b ? res(b) : rej(new Error("Couldn't read that photo."))), "image/jpeg", 0.86); };
    im.onerror = () => { URL.revokeObjectURL(url); rej(new Error("Couldn't read " + file.name + ". Try a JPG or PNG.")); };
    im.src = url;
  });
}
async function addPhotos(files) {
  const list = [...files].slice(0, 8 - S.f.photos.length); if (!list.length) return;
  S.busy = "photo"; S.msg = ""; render();
  for (const file of list) {
    try {
      const blob = await shrink(file), path = Date.now().toString(36) + Math.random().toString(36).slice(2, 8) + ".jpg";
      const { error } = await sb.storage.from("product-photos").upload(path, blob, { contentType: "image/jpeg", cacheControl: "31536000" });
      if (error) throw new Error("Upload failed: " + error.message);
      S.f.photos.push(sb.storage.from("product-photos").getPublicUrl(path).data.publicUrl);
    } catch (e) { S.msg = e.message; }
  }
  S.busy = false; render();
}
async function saveListing() {
  const f = S.f, vs = f.variants.map((v) => ({ size: String(v.size).trim(), qty: Math.max(0, parseInt(v.qty, 10) || 0) })).filter((v) => v.size);
  if (!f.name.trim()) { S.msg = "Add a title."; return render(); }
  if (f.price === "" || isNaN(+f.price)) { S.msg = "Add a price."; return render(); }
  if (!vs.length) { S.msg = "Add at least one size (use “One size” if it doesn't have sizes)."; return render(); }
  if (new Set(vs.map((v) => v.size)).size !== vs.length) { S.msg = "Each size should only be listed once."; return render(); }
  const dupe = f.sku.trim() && S.products.find((p) => p.id !== f.id && (p.sku || "").toUpperCase() === f.sku.trim().toUpperCase());
  if (dupe) { S.msg = "SKU " + f.sku.trim().toUpperCase() + " is already used by “" + dupe.name + "”."; return render(); }
  const row = { name: f.name.trim(), brand: f.brand.trim(), department: f.department, category: f.category, condition: f.condition, color: f.color.trim(), description: f.description.trim(), measurements: f.measurements.trim(), tags: f.tags.trim(), sku: f.sku.trim().toUpperCase(), price: +f.price, compare_price: f.compare_price === "" ? null : +f.compare_price, weight_oz: Math.max(1, (+f.lb || 0) * 16 + (+f.oz || 0)), ship: f.ship === "" ? null : +f.ship, status: f.status, photos: f.photos, variants: vs };
  S.busy = "save"; S.msg = ""; render();
  const q = f.id ? sb.from("products").update(row).eq("id", f.id) : sb.from("products").insert(row);
  const { error } = await q; S.busy = false;
  if (error) { S.msg = "Couldn't save: " + error.message; return render(); }
  S.f = null; S.tab = "listings"; await fetchProducts(); window.scrollTo(0, 0);
}
async function delListing(id) {
  const p = S.products.find((x) => x.id === id); if (!p || !confirm("Delete “" + p.name + "”? This can't be undone.")) return;
  const { error } = await sb.from("products").delete().eq("id", id); if (error) alert("Couldn't delete: " + error.message);
  const own = (p.photos || []).map((u) => u.split("/product-photos/")[1]).filter(Boolean); if (!error && own.length) sb.storage.from("product-photos").remove(own);
  fetchProducts();
}

/* orders */
const STATUS = { pending: "Awaiting payment", requested: "Needs payment", paid: "Paid · ship it", shipped: "Shipped", cancelled: "Cancelled" };
const STAGES = [["received", "Order received"], ["processing", "Processing"], ["shipped", "Shipped"], ["fulfilled", "Fulfilled"]];
const STAGE_LABEL = Object.fromEntries(STAGES);
function stageBar(cur) { const i = STAGES.findIndex((s) => s[0] === cur); return `<div class="stages">${STAGES.map((s, k) => `<span class="${k <= i ? "done" : ""}">${s[1]}</span>`).join("")}</div>`; }
async function updOrder(id, d) { const { error } = await sb.from("orders").update(d).eq("id", id); if (error) alert("Couldn't update: " + error.message); fetchAdmin(); }
function ordersAdmin() {
  const os = S.orders;
  return `<h3>Overview</h3>${stats(os)}${S.pay.payments ? "" : `<p class="mut small">Card payments aren't connected yet, so new orders arrive as “Needs payment”.</p>`}
 <h3>Orders (${realOrders(os).length})</h3>${os.map((o) => { const a = o.address || {}; return `<div class="card order"><div class="row"><b>${esc(o.name)}</b><span class="badge ${o.status}" style="flex:0 0 auto">${STATUS[o.status] || o.status}</span><span class="mut small" style="text-align:right">${new Date(o.created_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</span></div>
  <div class="mut small">${esc(o.email)}${o.phone ? " · " + esc(o.phone) : ""}</div>
  ${a.street1 ? `<div class="small">${esc(a.street1)}${a.street2 ? ", " + esc(a.street2) : ""}, ${esc(a.city)}, ${esc(a.state)} ${esc(a.zip)}</div>` : ""}
  <div class="items">${(o.items || []).map((l) => `<div>${l.qty} × ${esc(l.name)}${l.size ? " · size " + esc(l.size) : ""} <span class="mut">${money(l.price)}${l.sku ? " · " + esc(l.sku) : ""}</span></div>`).join("")}</div>
  <div class="small">Items ${money(o.subtotal)}${+o.discount ? " · discount −" + money(o.discount) + (o.code ? " (" + esc(o.code) + ")" : "") : ""} · ${esc(o.shipping_service || "shipping")} ${money(o.shipping)} · <b>Total ${money(o.total)}</b></div>
  ${o.code ? `<div class="small">Affiliate ${esc(o.code)} earns ${money(o.commission)} · <label><input type="checkbox" style="width:auto" ${o.paid ? "checked" : ""} onchange="updOrder('${o.id}',{paid:this.checked})"> commission paid out</label></div>` : ""}
  ${o.status === "paid" || o.status === "shipped" ? `<div class="small">Stage: <b>${STAGE_LABEL[o.fulfillment || "received"]}</b></div>${stageBar(o.fulfillment || "received")}` : ""}
  ${o.status === "paid" || o.status === "shipped" ? `<div class="row" style="margin-top:6px"><input id="tr-${o.id}" value="${esc(o.tracking || "")}" placeholder="Tracking number" style="flex:1"><button onclick="saveTracking('${o.id}')">Save tracking</button></div>` : ""}
  <div class="acts" style="margin-top:8px">${o.status === "requested" ? `<button onclick="updOrder('${o.id}',{status:'paid'})">Mark paid</button>` : ""}${o.status === "paid" && (o.fulfillment || "received") === "received" ? `<button class="p" onclick="updOrder('${o.id}',{fulfillment:'processing'})">Start processing</button>` : ""}${o.status === "paid" && o.fulfillment === "processing" ? `<button class="p" onclick="shipOrder('${o.id}')">Mark shipped</button>` : ""}${o.status === "shipped" && o.fulfillment === "shipped" ? `<button class="p" onclick="updOrder('${o.id}',{fulfillment:'fulfilled'})">Mark fulfilled</button><button onclick="updOrder('${o.id}',{status:'paid',fulfillment:'processing'})">Undo shipped</button>` : ""}${o.status === "shipped" && o.fulfillment === "fulfilled" ? `<button onclick="updOrder('${o.id}',{fulfillment:'shipped'})">Reopen</button>` : ""}</div></div>`; }).join("") || `<p class="mut">No orders yet.</p>`}`;
}
function shipOrder(id) { const t = prompt("Tracking number (optional):", ""); if (t === null) return; updOrder(id, { status: "shipped", fulfillment: "shipped", tracking: t.trim() }); }
function saveTracking(id) { const el = document.getElementById("tr-" + id); updOrder(id, { tracking: el.value.trim() }); }

/* affiliates */
const dbErr = (error, what) => (error.code === "23505" ? "That code is already in use." : "Couldn't " + what + ": " + error.message);
async function updAff(id, d) { const { error } = await sb.from("affiliates").update(d).eq("id", id); if (error) alert(dbErr(error, "update")); fetchAdmin(); }
async function updCode(id, d) { const { error } = await sb.from("affiliate_codes").update(d).eq("id", id); if (error) alert(dbErr(error, "update")); fetchAdmin(); }
function toggleSku(id, sku) { const c = S.codes.find((x) => x.id === id); if (!c) return; const has = (c.skus || []).includes(sku); updCode(id, { skus: has ? c.skus.filter((k) => k !== sku) : (c.skus || []).concat(sku) }); }
function togglePrefix(id, x) { const c = S.codes.find((y) => y.id === id); if (!c) return; const has = (c.prefixes || []).includes(x); updCode(id, has ? { prefixes: c.prefixes.filter((k) => k !== x) } : { prefixes: (c.prefixes || []).concat(x), skus: (c.skus || []).filter((k) => !k.startsWith(x + "-")) }); }
function affAdmin() {
  const ty = (v, on, a, b) => `<select style="width:auto" onchange="${on}"><option value="percent" ${v === "percent" ? "selected" : ""}>${a}</option><option value="amount" ${v === "amount" ? "selected" : ""}>${b}</option></select>`;
  const skus = S.products.filter((p) => p.sku).sort((a, b) => a.sku.localeCompare(b.sku));
  const noSku = S.products.filter((p) => !p.sku).length;
  const codeCard = (c) => `<div class="codebox"><div class="row"><input style="text-transform:uppercase;font-weight:700" value="${esc(c.code)}" onchange="updCode('${c.id}',{code:this.value.trim().toUpperCase()})" aria-label="Code"><label class="small" style="flex:0 0 auto"><input type="checkbox" style="width:auto" ${c.active ? "checked" : ""} onchange="updCode('${c.id}',{active:this.checked})"> Active</label><button style="flex:0 0 auto" onclick="delCode('${c.id}')">Delete code</button></div>
   <div class="form2"><div><div class="lbl">Customer gets</div><div class="pair"><input type="number" min="0" step="0.01" value="${c.discount}" onchange="updCode('${c.id}',{discount:+this.value})">${ty(c.discount_type, `updCode('${c.id}',{discount_type:this.value})`, "% off", "$ off")}</div></div><div><div class="lbl">Affiliate earns</div><div class="pair"><input type="number" min="0" step="0.01" value="${c.commission}" onchange="updCode('${c.id}',{commission:+this.value})">${ty(c.commission_type, `updCode('${c.id}',{commission_type:this.value})`, "% of items", "$ per order")}</div></div></div>
   <div class="lbl">Works on</div><label class="small"><input type="checkbox" style="width:auto" ${c.all_products ? "checked" : ""} onchange="updCode('${c.id}',{all_products:this.checked})"> Every item in the shop</label>
   ${c.all_products ? "" : `<div class="lbl">Whole categories</div><div class="chips">${S.groups.map((g) => `<button class="chip ${(c.prefixes || []).includes(g.prefix) ? "on" : ""}" data-x="${esc(g.prefix)}" onclick="togglePrefix('${c.id}',this.dataset.x)">${esc(g.name)} (${esc(g.prefix)})</button>`).join("") || `<span class="mut small">No SKU categories yet. Add them in the SKU categories tab.</span>`}</div>
   <div class="lbl">Or single pieces</div><div class="chips">${skus.map((p) => { const cov = (c.prefixes || []).some((x) => p.sku.startsWith(x + "-")); return `<button class="chip ${cov || (c.skus || []).includes(p.sku) ? "on" : ""}" ${cov ? "disabled" : ""} data-sku="${esc(p.sku)}" title="${esc(p.name)}" onclick="toggleSku('${c.id}',this.dataset.sku)">${esc(p.sku)}</button>`; }).join("")}</div>${(c.skus || []).length || (c.prefixes || []).length ? "" : `<p class="msg small" style="padding:0">Nothing picked, so this code doesn't discount anything yet.</p>`}`}</div>`;
  const used = (a) => realOrders(S.orders).filter((o) => o.affiliate_id === a.id || (!o.affiliate_id && o.code && o.code === a.code));
  return `<h3>Add an affiliate</h3><div class="card"><div class="form3" style="grid-template-columns:1fr 1fr 1fr"><input id="an" placeholder="Name"><input id="ac" placeholder="Login code" style="text-transform:uppercase"><input id="ap" placeholder="PIN"></div>
  <div class="row" style="margin-top:8px"><button class="p" onclick="addAff()">Add affiliate</button></div><div class="msg">${esc(S.msg)}</div><p class="mut small">The login code and PIN are what they use to sign in. Discount codes are added below, as many as you want per affiliate.</p></div>
 <h3>Affiliates (${S.affiliates.length})</h3>${S.affiliates.map((a) => { const u = used(a), cs = S.codes.filter((c) => c.affiliate_id === a.id); return `<div class="card" style="margin-bottom:12px">
  <div class="form3" style="grid-template-columns:1fr 1fr 1fr"><div><div class="lbl" style="margin-top:0">Name</div><input value="${esc(a.name)}" onchange="updAff('${a.id}',{name:this.value.trim()})"></div><div><div class="lbl" style="margin-top:0">Login code</div><input style="text-transform:uppercase" value="${esc(a.code)}" onchange="updAff('${a.id}',{code:this.value.trim().toUpperCase()})"></div><div><div class="lbl" style="margin-top:0">PIN</div><input value="${esc(a.pin)}" onchange="updAff('${a.id}',{pin:this.value.trim()})"></div></div>
  <div class="row small" style="margin-top:10px"><span>${u.length} order${u.length === 1 ? "" : "s"} · earned ${money(u.reduce((t, o) => t + +o.commission, 0))}</span><label style="flex:0 0 auto"><input type="checkbox" style="width:auto" ${a.active ? "checked" : ""} onchange="updAff('${a.id}',{active:this.checked})"> Active</label><select style="width:auto;flex:0 0 auto" onchange="updAff('${a.id}',{role:this.value})" aria-label="Access"><option value="affiliate" ${a.role !== "manager" ? "selected" : ""}>Affiliate</option><option value="manager" ${a.role === "manager" ? "selected" : ""}>Manager</option></select><button style="flex:0 0 auto" onclick="delAff('${a.id}')">Delete affiliate</button></div>
  <div class="lbl">Discount codes (${cs.length})</div>${cs.map(codeCard).join("") || `<p class="mut small">No codes yet.</p>`}
  <div class="row" style="margin-top:8px"><input id="nc-${a.id}" placeholder="NEW CODE" style="text-transform:uppercase"><button style="flex:0 0 auto" onclick="addCode('${a.id}')">+ Add code</button></div></div>`; }).join("") || `<p class="mut">No affiliates yet.</p>`}
 ${noSku ? `<p class="mut small">${noSku} listing${noSku > 1 ? "s have" : " has"} no SKU, so only “Every item” codes can discount ${noSku > 1 ? "them" : "it"}. Add a SKU on the listing to target it.</p>` : ""}
 <p class="mut small">A code only takes money off the categories or pieces picked for it. Picking a whole category also covers pieces you add to it later. “$ off” is taken once per order, and never more than the price of the matching items. A Manager can sign in under “Team sign in” but can't see this tab.</p>`;
}
async function addAff() {
  const code = $("#ac").value.trim().toUpperCase(), name = $("#an").value.trim();
  if (!code || !name) { S.msg = "Add a name and a login code."; return render(); }
  const { error } = await sb.from("affiliates").insert({ name, code, pin: $("#ap").value.trim(), active: true });
  S.msg = error ? dbErr(error, "add") : ""; fetchAdmin();
}
async function addCode(affId) {
  const el = document.getElementById("nc-" + affId), code = (el.value || "").trim().toUpperCase(); if (!code) return;
  const { error } = await sb.from("affiliate_codes").insert({ affiliate_id: affId, code });
  if (error) alert(dbErr(error, "add")); fetchAdmin();
}
async function delCode(id) { if (!confirm("Delete this code? Customers won't be able to use it any more.")) return; await sb.from("affiliate_codes").delete().eq("id", id); fetchAdmin(); }
async function delAff(id) { if (!confirm("Delete this affiliate and all their codes? Their past orders stay on record.")) return; await sb.from("affiliates").delete().eq("id", id); fetchAdmin(); }

/* SKU categories */
function catsAdmin() {
  const loose = S.products.filter((p) => !groupOfSku(p.sku));
  return `<h3>Add a SKU category</h3><div class="card"><div class="form2"><input id="gn" placeholder="Category name, e.g. Vintage Tees"><input id="gp" placeholder="Initials, e.g. VTT" maxlength="5" style="text-transform:uppercase"></div>
  <div class="row" style="margin-top:8px"><button class="p" onclick="addGroup()">Add category</button></div><div class="msg">${esc(S.msg)}</div><p class="mut small">Every SKU in a category starts with its initials, like NKM-BLK. A discount code can then cover the whole category at once.</p></div>
 <h3>SKU categories (${S.groups.length})</h3>${S.groups.map((g) => { const ps = S.products.filter((p) => p.sku && p.sku.startsWith(g.prefix + "-")), cs = S.codes.filter((c) => (c.prefixes || []).includes(g.prefix)); return `<div class="card" style="margin-bottom:8px"><div class="row"><b style="flex:0 0 auto">${esc(g.prefix)}</b><input value="${esc(g.name)}" data-x="${esc(g.prefix)}" onchange="updGroup(this.dataset.x,this.value)" aria-label="Category name"><button style="flex:0 0 auto" data-x="${esc(g.prefix)}" onclick="delGroup(this.dataset.x)">Delete</button></div>
  <div class="mut small" style="margin-top:6px">${ps.length} piece${ps.length === 1 ? "" : "s"}${ps.length ? ": " + ps.map((p) => esc(p.sku)).sort().join(", ") : ""}</div>${S.role === "owner" ? `<div class="mut small">${cs.length ? "Codes covering this category: " + cs.map((c) => esc(c.code)).join(", ") : "No codes cover this whole category."}</div>` : ""}</div>`; }).join("") || `<p class="mut">No categories yet.</p>`}
 ${loose.length ? `<h3>Pieces not in a category (${loose.length})</h3><div class="card"><div class="mut small">${loose.map((p) => esc(p.name) + (p.sku ? " (" + esc(p.sku) + ")" : "")).join(" · ")}</div><p class="mut small">Open the piece under Listings → Edit and pick a SKU category.</p></div>` : ""}`;
}
async function addGroup() {
  const name = $("#gn").value.trim(), prefix = $("#gp").value.trim().toUpperCase();
  if (!name || !/^[A-Z0-9]{2,5}$/.test(prefix)) { S.msg = "Add a name and 2 to 5 letters or numbers for the initials."; return render(); }
  if (S.groups.some((g) => g.prefix === prefix)) { S.msg = "Those initials are already used."; return render(); }
  const { error } = await sb.from("sku_groups").insert({ prefix, name }); S.msg = error ? "Couldn't add: " + error.message : ""; fetchGroups();
}
async function updGroup(prefix, name) { if (!name.trim()) return fetchGroups(); await sb.from("sku_groups").update({ name: name.trim() }).eq("prefix", prefix); fetchGroups(); }
async function delGroup(prefix) { if (!confirm("Delete category " + prefix + "? Pieces keep their SKUs, but codes will stop covering this category as a whole.")) return; await sb.from("sku_groups").delete().eq("prefix", prefix); fetchGroups(); }

/* announcements */
function newsAdmin() {
  return `<h3>Post an announcement</h3><div class="card"><div class="stack"><input id="nt" placeholder="Headline (optional)"><textarea id="nb" rows="3" placeholder="What do you want customers to know? New drop, sale, store hours…"></textarea><button class="p" onclick="addNews()">Post to home page</button></div><div class="msg">${esc(S.msg)}</div></div>
 <h3>Announcements (${S.news.length})</h3>${S.news.map((a) => `<div class="card" style="margin-bottom:8px"><div class="row"><b>${esc(a.title) || "(no headline)"}</b><span class="badge ${a.active ? "active" : "draft"}" style="flex:0 0 auto">${a.active ? "Showing" : "Hidden"}</span></div><p class="desc">${esc(a.body)}</p><div class="mut small">${new Date(a.created_at).toLocaleDateString([], { dateStyle: "medium" })}</div><div class="acts" style="margin-top:8px"><button onclick="updNews('${a.id}',{active:${!a.active}})">${a.active ? "Hide" : "Show"}</button><button onclick="delNews('${a.id}')">Delete</button></div></div>`).join("") || `<p class="mut">Nothing posted yet.</p>`}`;
}
async function addNews() {
  const title = $("#nt").value.trim(), body = $("#nb").value.trim();
  if (!title && !body) { S.msg = "Write something to post."; return render(); }
  const { error } = await sb.from("announcements").insert({ title, body, active: true });
  S.msg = error ? "Couldn't post: " + error.message : ""; fetchNews();
}
async function updNews(id, d) { await sb.from("announcements").update(d).eq("id", id); fetchNews(); }
async function delNews(id) { if (!confirm("Delete this announcement?")) return; await sb.from("announcements").delete().eq("id", id); fetchNews(); }

/* ---------- wiring ---------- */
document.addEventListener("input", (e) => {
  const t = e.target, d = t.dataset || {};
  if (d.f && S.f) S.f[d.f] = t.value;
  if (d.vi != null && S.f && S.f.variants[d.vi]) S.f.variants[d.vi][d.vk] = t.value;
  if (d.co) {
    S.co[d.co] = t.value;
    if (d.addr && S.rates) { S.rates = null; S.rateId = ""; render(); const el = document.querySelector(`[data-co="${d.co}"]`); if (el) { el.focus(); try { el.setSelectionRange(el.value.length, el.value.length); } catch (x) {} } }
  }
});
window.addEventListener("hashchange", () => { S.msg = ""; S.sel = view() === "shop" ? S.sel : null; render(); window.scrollTo(0, 0); });

(async () => {
  const foot = document.createElement("footer");
  foot.innerHTML = `<div class="socials"><a href="https://posh.mk/YCH3TsQ3c8b" target="_blank" rel="noopener" aria-label="Shop Kulture Shop on Poshmark" title="Poshmark"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="currentColor"/><text x="12" y="16.5" text-anchor="middle" font-size="13" font-weight="700" font-family="Arial,sans-serif" fill="#fff">P</text></svg></a></div>
   <p class="contact">Contact: <a href="mailto:kultureshop315@gmail.com">kultureshop315@gmail.com</a></p>
   <a href="#admin">Admin</a> &nbsp;·&nbsp; <a href="#admin">Team sign in</a>`;
  document.body.appendChild(foot);
  render();
  if (!sb) { S.loaded = true; S.err = "The shop couldn't load right now. Please refresh."; return render(); }
  const q = new URLSearchParams(location.search), paid = q.get("paid"), cancelled = q.get("cancelled");
  if (paid || cancelled) history.replaceState(null, "", location.pathname + location.hash);
  if (paid) {
    S.busy = "confirm"; render();
    api("confirm", { session_id: paid }).then((d) => { S.thanks = d.order; if (d.paid) { S.cart = {}; save("ks_cart", {}); S.code = null; save("ks_code", null); } else S.msg = "We couldn't confirm that payment yet. If you were charged, your order will show up shortly."; })
      .catch((e) => { S.msg = e.message; }).finally(() => { S.busy = false; render(); fetchProducts(); });
  }
  if (cancelled) { S.msg = "Checkout cancelled. Your bag is still here."; api("cancel", { order_id: cancelled }).catch(() => {}).finally(fetchProducts); }
  api("status").then((d) => { S.pay = d; render(); }).catch(() => {});
  if (S.code) sb.rpc("check_code", { p_code: S.code.code }).then((r) => { if (!r.error) { S.code = r.data || null; save("ks_code", S.code); render(); } });
  fetchNews(); fetchGroups();
  await fetchProducts();
  await initAuth(); render();
})();
