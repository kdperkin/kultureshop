# Kulture Shop

Boutique — Vintage & Designer Goods. Hosted on Netlify, which deploys the `main` branch automatically.

## What's in here

| File | What it is |
| --- | --- |
| `index.html` | The page, its styles, the logo, and the built-in photos and home videos |
| `app.js` | All shop logic: storefront, bag, checkout, admin dashboard, affiliate dashboard |
| `supabase/functions/shop/index.ts` | Checkout backend (shipping prices, orders, Stripe). A copy of what is deployed to Supabase |
| `supabase/functions/team/index.ts` | Team sign-in backend (manager code + PIN). A copy of what is deployed to Supabase |

## How it works

- **Data** lives in the Supabase project "Kulture Shop": `products`, `orders`, `affiliates`, `affiliate_codes`, `announcements`. Listing photos go in the `product-photos` storage bucket.
- **Admin** is at `/#admin` (link at the bottom of every page). Sign in with the Supabase admin email and password. Tabs: Listings, Add listing, Orders, Affiliates, Announcements.
- **Shipping** prices come live from USPS through Shippo, shipped from ZIP 28092, based on the package weight set on each listing. If Shippo can't price an address, checkout falls back to the listing's flat shipping price.
- **Payments** go through Stripe Checkout (cards, Apple Pay, Google Pay). If the Stripe key is ever removed, orders are saved as "Needs payment" requests instead.
- **Managers**: the owner can set an affiliate's access to "Manager" in the Affiliates tab. A manager signs in under "Team sign in" on the admin page with their code and PIN and can manage listings, orders and announcements. Managers cannot see, add, edit or delete affiliates; the Affiliates tab is owner-only. Five wrong PIN tries locks that login for 15 minutes.
- **Affiliates and codes**: each affiliate can have several discount codes (`affiliate_codes` table). Every code has its own percent or dollar discount and commission, and only discounts the product SKUs picked for it (or every item, if that box is ticked). Affiliates view their own orders at `/#affiliate` with their login code and PIN.
- **SKUs and SKU categories**: one SKU per piece/color. Each SKU category (`sku_groups` table, managed in the admin's SKU categories tab) has initials every SKU in it starts with: `NKM` Nike Men, `ALO` Alo, `NKK` Nike Kids Tech. A code can cover whole categories, single SKUs, or everything.

## Keys

No secret keys are stored in this repo. The Shippo and Stripe keys are stored encrypted in Supabase Vault (`SHIPPO_API_KEY`, `STRIPE_SECRET_KEY`). The Supabase key in `app.js` is the public (publishable) one.
