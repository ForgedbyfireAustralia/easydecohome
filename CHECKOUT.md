# Checkout (ported from Easy Deco Home)

The store has its own cart and an Airwallex checkout, built the same way as easydecohome.com.au.

## How it works
- **Cart:** any "Add to cart" button, the cart icon, `cart.html`. Saved in the shopper's browser.
- **Checkout:** `checkout.html` has three steps: your details, delivery (Australia or New Zealand + address), payment.
- **Payment:** "Continue to payment" calls `netlify/functions/create-payment`, which works out the total itself from `data/products.json` + `data/shipping.json` (never from the browser), saves a pending order, and opens an Airwallex payment. The Airwallex Drop-in takes cards, Apple Pay and Google Pay.
- **After payment:** Airwallex calls `netlify/functions/airwallex-webhook`, which checks the signature, marks the order paid and emails the customer and the supplier.
- **Local preview** (localhost): there are no payment functions, so checkout offers "Place test order (no payment)".

## What's left before taking real money
1. **Real prices:** in `data/products.json`, fill each variant's `"prices": { "AUD": ..., "NZD": ... }`. Until then the shown prices (`example_prices`) only work in the Airwallex sandbox, and live checkout says the item "hasn't been priced yet". Re-running the build keeps the prices you enter.
2. **Delivery:** in `data/shipping.json`:
   - Replace `[DELIVERY TIME]` for both countries.
   - New Zealand stays closed until `freight_per_order` is set (e.g. `29`). Also set `nzShippingFlatNZD` in `locale.json` so the site says the amount.
3. **Seller:** set the selling company in three places, which must all match the Airwallex account:
   - `seller` in `data/shipping.json`
   - `SELLER` and `DOMAIN` in `netlify/lib/env.mts`
   - `merchant_country` in `data/shipping.json`
4. **Terms:** the checkout tick box links to `[TERMS OF SALE]` and `[RETURNS POLICY]` placeholders. They need real pages.
5. **Hosting:** a new Netlify site for this folder (`netlify.toml` is ready), then a domain.
6. **Airwallex** (owner, in the dashboard):
   - Sandbox keys go in the Netlify Deploy Preview variables first.
   - Live keys go in Production only.
   - The webhook points at `https://<domain>/.netlify/functions/airwallex-webhook` and subscribes to `payment_intent.succeeded`.
   - Turn on Cards, Apple Pay and Google Pay. Apple Pay also needs its domain file in `.well-known/`.
7. **Environment variables:** see `.env.example`:
   - Airwallex: `AIRWALLEX_ENV`, `AIRWALLEX_CLIENT_ID`, `AIRWALLEX_API_KEY`, `AIRWALLEX_WEBHOOK_SECRET`
   - Emails: `ORDER_FROM_EMAIL`, `ORDER_EMAIL`, plus either `SMTP_PASSWORD` (Zoho app-specific password for the ORDER_FROM_EMAIL mailbox; optional `SMTP_HOST`/`SMTP_PORT`/`SMTP_USER`) or `RESEND_API_KEY`
   - Never put keys in files.

## Commands
- `npm test`: 16 tests (order maths + both functions against a fake Airwallex and email service).
- `node _clean.js`: rebuild the site (it also regenerates `data/products.json`, `cart.html` and `checkout.html`).
