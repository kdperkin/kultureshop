# Project memory

## Product intent & audience

- **Kulture Shop**: single-page boutique storefront connecting designers and vendors.
- Audience: shoppers browsing/buying apparel, affiliates tracking commissions, admins managing inventory/orders.
- Commerce model: order placement for pickup/invoice — no payment processor connected yet.

## Brand personality & voice

- Boutique, curated, culture-forward tone.
- Tagline emphasizes designer/vendor connection.
- Affiliate program framed as partnership with dashboard transparency.

## Visual design & UX direction

- Dark theme by default with warm accent color.
- Georgia serif for body text; floating white logo animation at top.
- Responsive product grids: 2 columns mobile, 3–4 desktop.
- Product cards: 4:5 image, brand, name, price/shipping, sold-out badge.
- Detail view: large image with arrow nav, thumbnail strip, size chips, stock count, "More from [brand]" section.
- Home: vertical video slideshow with sound toggle, dot navigation, model credit link, announcements, shop grid below.
- Bag: line items, affiliate/discount code field, cost breakdown, name/email, place order.
- Admin/affiliate views are data-table heavy.

## Decisions, constraints & rationale

- All media embedded as base64 data URIs (~6.5MB file); no external asset hosting.
- Inventory seeded from built-in list of 13 products (Nike Kids, Nike Men's, Alo); most prices still TBD.
- Categories: All, Men's, Women's, Unisex, Kids.
- Products grouped by section heading then brand label.
- Data sync via `claude.use("db")` API — live DB if available, otherwise local-only mode.
- Admin view gated by admin status; affiliate view gated by code+PIN login.
- "Add to bag" disabled when sold out, unpriced, or max quantity reached.

## Open questions & assumptions

- Prices for most seeded products still TBD — pricing strategy unresolved.
- No payment processor integrated; assumes pickup/invoice flow is acceptable.
- Affiliate commission calculation rules and payout process not fully specified.
- Base64 embedding may need migration to hosted assets as inventory grows.