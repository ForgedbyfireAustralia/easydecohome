// Real prices on the page: puts the owner's A$ prices (prices.json, via data/products.json) on
// every price the site shows for a product that has them:
//   - the product page's own price block and sticky bar: the price of the option selected on load
//     (modern/pdp.js switches it when another option is picked)
//   - product cards anywhere (collections, homepage, related products): the lowest real price,
//     as "From A$…" when the options differ
//   - "Regular price", "you save", struck-through "was" prices and "-17%" / "On Sale" photo badges
//     go: a real price is shown as it is, never against a made-up saving
// Products without real prices keep their example prices. A price is only touched when it sits in a
// price element and its product is known (the page itself, or the card's product link), so prices
// quoted in reviews and the cart total are left alone. Idempotent. Run by _clean.js after
// _checkout.js and _homepage.js; or directly: node _realprices.js
'use strict';
const fs = require('fs');
const path = require('path');
const { sourceJsonText } = require('./_productsource.js');

const ROOT = __dirname;
const CAT = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'products.json'), 'utf8'));
const fmt = (n) => 'A$' + n.toLocaleString('en-AU', Number.isInteger(n) ? {} : { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const span = (n) => `<span class="ab-price" data-aud="${fmt(n)}" data-nzd="${fmt(n)}">${fmt(n)}</span>`;
const num = (s) => Number(String(s).replace(/[^\d.]/g, ''));

// handle -> what to show
const INFO = new Map();
for (const p of CAT.products) {
  const real = p.variants.map((v) => (v.prices || {}).AUD).filter((n) => typeof n === 'number');
  if (!real.length) continue;
  const first = p.variants.find((v) => typeof (v.prices || {}).AUD === 'number');
  const known = new Set([...real, ...p.variants.map((v) => (v.example_prices || {}).AUD).filter((n) => typeof n === 'number')]);
  INFO.set(p.handle, { min: Math.min(...real), varies: new Set(real).size > 1, first: first.prices.AUD, known });
}

// page file name -> product handle (several mirrored URLs can share one product)
const HANDLE = new Map();
for (const f of fs.readdirSync(path.join(ROOT, 'products')).filter((x) => x.endsWith('.html'))) {
  const h = fs.readFileSync(path.join(ROOT, 'products', f), 'utf8');
  const src = sourceJsonText(path.join(ROOT, 'products', f), h); // _productsource.js
  let handle = f.replace(/\.html$/, '');
  if (src) {
    const m = src.match(/"@id":"\\?\/products\\?\/([\w-]+)/);
    if (m) handle = m[1];
  }
  HANDLE.set(f.replace(/\.html$/, ''), handle);
}

function pages(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return ['assets', 'modern', 'extras', 'node_modules', 'checkout', 'netlify', 'tests', 'data', '.netlify'].includes(e.name) ? [] : pages(p);
    return e.name.endsWith('.html') && !e.name.startsWith('_') ? [p] : [];
  });
}

const PRICE_SPAN = '<span class="ab-price" data-aud="[^"]*" data-nzd="[^"]*">[^<]*</span>';
const UNIT = new RegExp([
  // struck-through "Regular price" (theme price blocks, sticky bar)
  `<del class="(?:product-price--compare|sticky-add-to-cart__price-compare)">(?:(?!</del>)[\\s\\S])*?</del>`,
  // "you save A$…"
  `<span class="product-price--saving[^"]*"><span>you save ${PRICE_SPAN}</span></span>`,
  // plain struck-through price (homepage cards)
  `<del>\\s*${PRICE_SPAN}\\s*</del>`,
  // sale badges on product photos ("-17%", "On Sale")
  `<span class="product-item__badge"[^>]*>\\s*(?:-\\d+%|On Sale)\\s*</span>`,
  // a price, with the theme's "On Sale from" (or our "From") in front of it
  `((?:On Sale from )?(?:From )?)<span class="ab-price" data-aud="([^"]*)" data-nzd="[^"]*">[^<]*</span>`,
].map((s) => `(?:${s})`).join('|'), 'g');

// variant id -> real A$ price, for the quick-buy buttons on product cards
const VARIANT = new Map();
for (const p of CAT.products) for (const v of p.variants) if (typeof (v.prices || {}).AUD === 'number') VARIANT.set(String(v.id), v.prices.AUD);
const QUICK_BUY = new RegExp(`(name="id" value="(\\d+)">(?:(?!name="id")[\\s\\S]){0,1500}?Add to cart<span class="element--hide-on-small"> - )${PRICE_SPAN}`, 'g');

let changedFiles = 0, swaps = 0, drops = 0;
for (const file of pages(ROOT)) {
  const html = fs.readFileSync(file, 'utf8');
  const rel = path.relative(ROOT, file).replace(/\\/g, '/');
  const own = rel.startsWith('products/') ? HANDLE.get(path.basename(rel, '.html')) : null;
  const ppA = html.indexOf('<product-page'), ppB = html.indexOf('</product-page>');
  const out = html.replace(UNIT, (m, lead, aud, at) => {
    // the price element this sits in: the nearest class attribute before it must be a price one
    const before = html.slice(Math.max(0, at - 400), at);
    const cls = [...before.matchAll(/class="([^"]*)"/g)].filter((c) => !['visually-hidden', 'ab-price'].includes(c[1].trim())).pop();
    const ctx = cls ? cls[1] : '';
    if (!/price/.test(ctx) && !/^<(?:del|span class="product-price--saving|span class="product-item__badge")/.test(m)) return m;
    let handle = null, isOwn = false;
    if (own && ((at > ppA && at < ppB) || /sticky-add-to-cart__price/.test(before))) { handle = own; isOwn = true; }
    else {
      // the card it sits in: its product link comes after the card's start. A theme card's hidden
      // quick-buy block can sit far below that link, so look back to the card's start.
      const W = 120000, from0 = Math.max(0, at - W), win = html.slice(from0, at);
      const card = [...win.matchAll(/class="(?:product-item(?: [^"]*)?|abx-rcard|ab-best__item|ab-cube)"/g)].pop();
      const links = [...win.matchAll(/href="(?:\.\.\/)*products\/([\w-]+)\.html"/g)];
      const link = links.pop();
      const ok = link && (card ? link.index > card.index : at - (from0 + link.index) < 3000);
      if (ok) handle = HANDLE.get(link[1]) || link[1];
    }
    const info = handle && INFO.get(handle);
    if (!info) return m;
    if (aud === undefined) { drops++; return ''; } // a "was" price or saving
    if (!info.known.has(num(aud))) return m; // not one of this product's prices: leave it
    const n = isOwn ? info.first : info.min;
    const next = (!isOwn && info.varies ? 'From ' : '') + span(n);
    if (next !== m) swaps++;
    return next;
  }).replace(QUICK_BUY, (m, head, id) => {
    // a card's quick "Add to cart - A$…" button: the price of the option it adds
    const n = VARIANT.get(id);
    if (typeof n !== 'number') return m;
    const next = head + span(n);
    if (next !== m) swaps++;
    return next;
  });
  if (out !== html) { fs.writeFileSync(file, out, 'utf8'); changedFiles++; }
}

// og:price on the product pages: the price of the option selected on load
for (const [base, handle] of HANDLE) {
  const info = INFO.get(handle);
  if (!info) continue;
  const file = path.join(ROOT, 'products', base + '.html');
  const html = fs.readFileSync(file, 'utf8');
  const out = html.replace(/<meta property="og:price:amount" content="[^"]*"(?: data-ab-aud)?>/, `<meta property="og:price:amount" content="${info.first.toFixed(2)}" data-ab-aud>`);
  if (out !== html) { fs.writeFileSync(file, out, 'utf8'); changedFiles++; }
}

console.log(`real prices: ${INFO.size} products priced, ${swaps} prices updated, ${drops} was/saving prices removed, ${changedFiles} file writes`);
