// Order maths shared by the cart and the create-payment function.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const P = require("../checkout/pricing.js");
const products = JSON.parse(readFileSync(new URL("../data/products.json", import.meta.url)));
const shipping = JSON.parse(readFileSync(new URL("../data/shipping.json", import.meta.url)));
const clone = (o) => JSON.parse(JSON.stringify(o));
const withUnpriced = (p) => ({ ...p, products: [...p.products, UNPRICED_PRODUCT] });
const ctx = (over = {}) => ({ products: withUnpriced(products), shipping, allowExamples: true, ...over });
const CAB7 = "45151299797131"; // 8 Tier Shoe Cabinet, 7 Tiers: real price A$439 (prices.json); example A$329 / NZ$399
const MIRROR = "trifold-led-makeup-mirror:pink"; // real price A$179
// an option with only an example price (none of the store's options is like that any more)
const UNPRICED = "test-unpriced:one";
const UNPRICED_PRODUCT = { handle: "test-unpriced", title: "Test item", image: null, variants: [{ id: UNPRICED, title: "One", match: "One", available: true, prices: { AUD: null, NZD: null }, example_prices: { AUD: 139, NZD: 169 } }] };
const variant = (p, id) => p.products.flatMap((x) => x.variants).find((v) => v.id === id);
const REAL = JSON.parse(readFileSync(new URL("../prices.json", import.meta.url))).AUD;

test("every variant has a real A$ price or an example price that matches the site's rounding (ends in 9)", () => {
  for (const p of products.products) for (const v of p.variants) {
    const real = v.prices.AUD;
    if (real != null) assert.ok(typeof real === "number" && real > 0, `${p.handle} ${v.id} real=${real}`);
    if (v.example_prices.AUD == null) {
      // added products with no example price: buyable only with a real price
      assert.equal(v.available, real != null, `${p.handle} ${v.id} has no price but is available`);
      continue;
    }
    for (const cur of ["AUD", "NZD"]) {
      const n = v.example_prices[cur];
      assert.ok(Number.isInteger(n) && n > 0 && (n < 20 || n % 10 === 9), `${p.handle} ${v.id} ${cur}=${n}`);
    }
  }
});

test("data/products.json carries exactly the real prices in prices.json", () => {
  const got = Object.fromEntries(products.products.flatMap((p) => p.variants).filter((v) => v.prices.AUD != null).map((v) => [v.id, v.prices.AUD]));
  const want = Object.fromEntries(Object.entries(REAL).filter(([, n]) => typeof n === "number" && n > 0));
  assert.deepEqual(got, want);
});

test("AU order in the sandbox: real prices win, unpriced items use example prices, free delivery", () => {
  const q = P.quote({ country: "AU", items: [{ id: CAB7, q: 1 }, { id: MIRROR, q: 2 }] }, ctx());
  assert.equal(q.ok, true, q.error);
  assert.equal(q.currency, "AUD");
  assert.equal(q.subtotal, 439 + 179 * 2);
  assert.equal(q.freight, 0);
  assert.equal(q.total, 797);
  assert.equal(q.example, false);
  assert.equal(q.lines[1].option, "Pink");
  const q2 = P.quote({ country: "AU", items: [{ id: UNPRICED, q: 1 }] }, ctx());
  assert.equal(q2.total, 139);
  assert.equal(q2.example, true);
});

test("production (no examples) refuses unpriced items; a real price is charged", () => {
  const q = P.quote({ country: "AU", items: [{ id: UNPRICED, q: 1 }] }, ctx({ allowExamples: false }));
  assert.equal(q.code, "no_price");
  const q2 = P.quote({ country: "AU", items: [{ id: CAB7, q: 2 }] }, ctx({ allowExamples: false }));
  assert.equal(q2.ok, true, q2.error);
  assert.equal(q2.total, 878);
  assert.equal(q2.example, false);
});

test("Australia only: New Zealand orders are refused", () => {
  assert.deepEqual(shipping.countries.map((c) => c.code), ["AU"]);
  const q = P.quote({ country: "NZ", items: [{ id: CAB7, q: 1 }] }, ctx());
  assert.equal(q.ok, false);
  assert.equal(q.code, "unknown_country");
});

test("a country is blocked until its freight is set, even in the sandbox", () => {
  // NZ added back as data/shipping.json would hold it if New Zealand were switched on again
  const nzClosed = { code: "NZ", name: "New Zealand", currency: "NZD", freight_per_order: null, example_freight_per_order: null, lead_time: "4–8 weeks", region_label: "Region", regions: [], postcode_pattern: "^\\d{4}$", consumer_law: "the Consumer Guarantees Act" };
  const closed = clone(shipping);
  closed.countries.push(nzClosed);
  const q = P.quote({ country: "NZ", items: [{ id: CAB7, q: 1 }] }, ctx({ shipping: closed }));
  assert.equal(q.ok, false);
  assert.equal(q.code, "freight_unavailable");
  const ship = clone(closed);
  ship.countries.find((c) => c.code === "NZ").freight_per_order = 29;
  const q2 = P.quote({ country: "NZ", items: [{ id: CAB7, q: 1 }] }, ctx({ shipping: ship }));
  assert.equal(q2.ok, true);
  assert.equal(q2.currency, "NZD");
  assert.equal(q2.total, 399 + 29);
});

test("rejects bad quantities, duplicates, unknown items, sold-out items and unknown countries", () => {
  assert.equal(P.quote({ country: "AU", items: [{ id: CAB7, q: 0 }] }, ctx()).code, "bad_qty");
  assert.equal(P.quote({ country: "AU", items: [{ id: CAB7, q: 1.5 }] }, ctx()).code, "bad_qty");
  assert.equal(P.quote({ country: "AU", items: [{ id: CAB7, q: 21 }] }, ctx()).code, "bad_qty");
  assert.equal(P.quote({ country: "AU", items: [{ id: CAB7, q: 1 }, { id: CAB7, q: 1 }] }, ctx()).code, "bad_item");
  assert.equal(P.quote({ country: "AU", items: [{ id: "nope", q: 1 }] }, ctx()).code, "bad_item");
  assert.equal(P.quote({ country: "AU", items: [] }, ctx()).code, "empty");
  assert.equal(P.quote({ country: "US", items: [{ id: CAB7, q: 1 }] }, ctx()).code, "unknown_country");
  const sold = clone(products);
  variant(sold, CAB7).available = false;
  assert.equal(P.quote({ country: "AU", items: [{ id: CAB7, q: 1 }] }, ctx({ products: sold })).code, "sold_out");
});
