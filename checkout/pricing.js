/* Store pricing: the one copy of the order maths (ported from Easy Deco Home's pricing.js).
   The cart and checkout use it to show totals; the create-payment function uses the same file to
   work out the amount actually charged, from data/products.json and data/shipping.json.
   The server never trusts an amount sent by the browser.
   Prices are held per currency (AUD, NZD) because the site shows separately rounded A$ and NZ$
   prices: what the shopper sees is exactly what is charged.
   Pure functions only: no DOM, no network. Loaded as a plain <script> (window.StorePricing)
   and as a CommonJS module by Netlify Functions. */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.StorePricing = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var MAX_QTY = 20;

  function num(v) { return typeof v === "number" && isFinite(v) ? v : null; }
  function r2(x) { return Math.round((x + Number.EPSILON) * 100) / 100; }

  function findCountry(shipping, code) {
    var list = (shipping && shipping.countries) || [];
    for (var i = 0; i < list.length; i++) if (list[i].code === code) return list[i];
    return null;
  }

  /* Cart ids are variant ids (Shopify-style numbers for mirrored products, "<handle>:<option>" for added ones). */
  function resolveItem(id, products) {
    if (typeof id !== "string" || !products) return null;
    var list = products.products || [];
    for (var i = 0; i < list.length; i++) {
      var vs = list[i].variants || [];
      for (var j = 0; j < vs.length; j++) if (vs[j].id === id) return { product: list[i], variant: vs[j] };
    }
    return null;
  }

  /* Real price wins; the example price is used only when examples are allowed (sandbox / preview). */
  function unitPrice(variant, currency, allowExamples) {
    if (!variant) return null;
    var real = num((variant.prices || {})[currency]);
    if (real != null) return { amount: real, example: false };
    var ex = num((variant.example_prices || {})[currency]);
    if (allowExamples && ex != null) return { amount: ex, example: true };
    return null;
  }

  /* One flat freight charge per order, in the country's currency. */
  function freightFor(country, allowExamples) {
    if (!country) return { amount: null, example: false };
    var real = num(country.freight_per_order);
    if (real != null) return { amount: r2(real), example: false };
    var ex = num(country.example_freight_per_order);
    if (allowExamples && ex != null) return { amount: r2(ex), example: true };
    return { amount: null, example: false };
  }

  function label(it) { return it.product.title + (it.variant.title ? " (" + it.variant.title + ")" : ""); }
  function fail(status, code, message) { return { ok: false, status: status, code: code, error: message }; }

  /* order = { country: "AU", items: [{ id, q }] }
     ctx   = { products, shipping, allowExamples } */
  function quote(order, ctx) {
    var country = findCountry(ctx.shipping, order && order.country);
    if (!country) return fail(400, "unknown_country", "We don't deliver to that country.");
    var items = (order && order.items) || [];
    if (!Array.isArray(items) || !items.length) return fail(400, "empty", "Your cart is empty.");
    if (items.length > 50) return fail(400, "bad_item", "Too many lines in one order.");

    var seen = {}, lines = [], subtotal = 0, example = false;
    for (var i = 0; i < items.length; i++) {
      var row = items[i] || {}, q = row.q;
      if (typeof q !== "number" || q % 1 !== 0 || q < 1 || q > MAX_QTY) return fail(400, "bad_qty", "Quantities must be whole numbers from 1 to " + MAX_QTY + ".");
      if (seen[row.id]) return fail(400, "bad_item", "Duplicate cart line.");
      seen[row.id] = true;
      var it = resolveItem(row.id, ctx.products);
      if (!it) return fail(400, "bad_item", "One item in your cart is no longer available. Remove it and try again.");
      if (it.variant.available === false) return fail(409, "sold_out", label(it) + " is sold out. Remove it to place the order.");
      var p = unitPrice(it.variant, country.currency, ctx.allowExamples);
      if (!p) return fail(409, "no_price", label(it) + " hasn't been priced yet.");
      var amount = r2(p.amount * q);
      example = example || p.example;
      subtotal = r2(subtotal + amount);
      lines.push({ id: row.id, name: it.product.title, option: it.variant.title || "", handle: it.product.handle, qty: q, unit: p.amount, amount: amount });
    }
    var f = freightFor(country, ctx.allowExamples);
    if (f.amount == null) return fail(409, "freight_unavailable", "We're not delivering to " + country.name + " yet.");
    example = example || f.example;
    return {
      ok: true, country: country.code, currency: country.currency,
      lines: lines, subtotal: subtotal, freight: f.amount, total: r2(subtotal + f.amount),
      example: example, leadTime: country.lead_time
    };
  }

  return { MAX_QTY: MAX_QTY, num: num, r2: r2, findCountry: findCountry, resolveItem: resolveItem, unitPrice: unitPrice, freightFor: freightFor, quote: quote };
});
