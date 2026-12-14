// Checkout layer (ported from Easy Deco Home):
//   - data/products.json: every product variant with its example A$/NZ$ price (the price the site
//     shows) and its real A$ price from prices.json (`prices`). Regenerated each run. Checks each
//     product's generated A$ price against the price its page shows.
//   - cart.html: the theme's Shopify cart page becomes the store's own cart page
//   - checkout.html: three-step checkout (details, delivery, payment through Airwallex)
//   - every page: loads checkout/pricing.js + checkout/cart.js + checkout/cart.css
// Idempotent. Run by _clean.js after _localise.js; or directly: node _checkout.js
'use strict';
const fs = require('fs');
const path = require('path');
const { sourceJsonText } = require('./_productsource.js');
const { adjustProduct } = require('./_storefront.js');

const ROOT = __dirname;
const L = JSON.parse(fs.readFileSync(path.join(ROOT, 'locale.json'), 'utf8'));
const D = JSON.parse(fs.readFileSync(path.join(ROOT, 'debrand.json'), 'utf8'));
const OUT = path.join(ROOT, 'data', 'products.json');

// same rounding as _localise.js, so checkout totals equal the prices on the page
function charm(v) {
  if (v <= 0) return 0;
  if (v < 20) return Math.max(1, Math.round(v));
  let n = Math.ceil(v - 1e-9);
  while (n % 10 !== 9) n++;
  return n;
}
const local = (usd) => ({ AUD: charm(usd * L.rates.AUD), NZD: charm(usd * L.rates.NZD) });

const decode = (s) => String(s).replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const cleanOption = (s) => s.replace(/[\p{Extended_Pictographic}️‍]/gu, '').replace(/\b(Essential|Most Popular|Best Value)\b/g, '')
  .replace(/\s*\(\s*/g, ' (').replace(/\s{2,}/g, ' ').trim();

function productFromPage(file) {
  const h = fs.readFileSync(file, 'utf8');
  const src = sourceJsonText(file, h); // the old store's product data (_productsource.js)
  if (!src) return null;
  const j = JSON.parse(src);
  const handle = String(j['@id'] || '').replace(/^\/products\//, '').replace(/#.*$/, '');
  const t = (h.match(/<h1[^>]*class="[^"]*product__title[^"]*"[^>]*>([\s\S]*?)<\/h1>/) || [])[1] || j.name;
  const title = decode(t.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()).split(' | ')[0].replace(new RegExp(`\\s+[–-]\\s+${D.storeName}$`), '');
  const img = (h.match(/data-product-media-type="image"[\s\S]*?<img\s+src="([^"]+)"/) || [])[1];
  const raw = j.hasVariant || [j];
  // option label (e.g. "Select Hangers") so a bare value like "2" reads as "Hangers: 2"
  const optionLabel = decode((h.match(/class="product-variant__name[^"]*">([^<]+)</) || [])[1] || '').replace(/^Select\s+/i, '').trim();
  const variants = raw.map((v) => {
    const offer = Array.isArray(v.offers) ? v.offers[0] : v.offers || {};
    const id = ([v['@id'], offer['@id'], offer.url].join(' ').match(/variant=(\d+)/) || [])[1];
    const name = decode(v.name || '');
    const match = j.hasVariant ? name.slice(name.lastIndexOf(' - ') + 3) : '';
    let title = cleanOption(match);
    if (/^\d+$/.test(title) && optionLabel) title = `${optionLabel}: ${title}`;
    return { id, match, title, available: !/OutOfStock/.test(offer.availability || ''), usd: parseFloat(offer.price) };
  }).filter((v) => v.id);
  // the price the page shows for its first variant, to prove the rounding matches
  const shown = (h.match(/class="main-product-price"[\s\S]*?class="ab-price" data-aud="A\$([\d,]+)"/) || [])[1];
  return { handle, title, image: img ? img.replace(/^\.\.\//, '') : null, variants, shownAud: shown ? Number(shown.replace(/,/g, '')) : null };
}

// the owner's real A$ prices (prices.json) are the only source of real prices
const REAL = (() => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'prices.json'), 'utf8')).AUD || {}; } catch (e) { return {}; } })();
const realAud = (id) => (typeof REAL[id] === 'number' && REAL[id] > 0 ? REAL[id] : null);

function buildCatalogue() {
  const prev = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : { products: [] };
  const kept = new Map(prev.products.flatMap((p) => p.variants.map((v) => [v.id, v.prices])));
  const unknown = new Set(Object.keys(REAL));
  const byHandle = new Map();
  const warnings = [];
  for (const f of fs.readdirSync(path.join(ROOT, 'products')).filter((x) => x.endsWith('.html')).sort()) {
    const p = adjustProduct(productFromPage(path.join(ROOT, 'products', f)));
    if (!p || !p.variants.length || byHandle.has(p.handle)) continue; // alias URLs share a canonical handle
    // a product with a real price shows that instead (_realprices.js), so only example prices are checked
    if (p.shownAud != null && realAud(p.variants[0].id) == null && local(p.variants[0].usd).AUD !== p.shownAud) warnings.push(`${p.handle}: page shows A$${p.shownAud}, catalogue A$${local(p.variants[0].usd).AUD}`);
    byHandle.set(p.handle, p);
  }
  // products added from extras/*.json (the trifold mirror)
  for (const f of fs.readdirSync(path.join(ROOT, 'extras')).filter((x) => x.endsWith('.json'))) {
    const x = JSON.parse(fs.readFileSync(path.join(ROOT, 'extras', f), 'utf8'));
    const ids = x.variants.map((v) => `${x.handle}:${v.name.toLowerCase()}`);
    const hasExample = typeof x.price === 'number';
    // "Price coming soon" products (no example price, no real price) can't be bought yet
    if (!hasExample && !ids.some(realAud)) continue;
    byHandle.set(x.handle, {
      handle: x.handle, title: x.title, image: `assets/extras/${x.handle}/${x.images[0].file}`,
      variants: x.variants.map((v, i) => ({ id: ids[i], match: v.name, title: v.name, available: hasExample || realAud(ids[i]) != null, usd: hasExample ? x.price : null })),
    });
  }
  const products = [...byHandle.values()].map((p) => ({
    handle: p.handle, title: p.title, image: p.image,
    variants: p.variants.map((v) => {
      unknown.delete(v.id);
      const was = kept.get(v.id) || {};
      return {
        id: v.id, title: v.title, match: v.match, available: v.available,
        prices: { AUD: realAud(v.id), NZD: typeof was.NZD === 'number' ? was.NZD : null },
        example_prices: v.usd == null ? { AUD: null, NZD: null } : local(v.usd),
      };
    }),
  }));
  for (const id of unknown) warnings.push(`prices.json has a price for "${id}", which is not a product option`);
  const data = {
    _readme: 'Generated by _checkout.js from the product pages. example_prices = the prices the site shows; they are charged in the Airwallex sandbox only. Real A$ prices ("prices") come from prices.json: edit that file, not this one, then run node _clean.js.',
    show_example_prices: true,
    products,
  };
  const next = JSON.stringify(data, null, 2) + '\n';
  if (!fs.existsSync(OUT) || fs.readFileSync(OUT, 'utf8') !== next) fs.writeFileSync(OUT, next);
  return { products, warnings };
}

// ---------- pages ----------
const replaceMain = (html, main) => {
  const s = html.indexOf('<main id="main"');
  const e = html.indexOf('</main>', s);
  return s < 0 || e < 0 ? html : html.slice(0, s) + main + html.slice(e + '</main>'.length);
};
const CART_MAIN = `<main id="main" class="main-content">
<!-- ab-cart-page: generated by _checkout.js -->
<div class="ab-cartpage container--large"><h1>Your cart</h1><div data-ab-cartpage><p>Loading your cart…</p></div></div>
</main>`;
const CHECKOUT_MAIN = `<main id="main" class="main-content">
<!-- ab-checkout: generated by _checkout.js -->
<div class="ab-co container--large" data-ab-checkout><p>Loading checkout…</p></div>
</main>`;

function pages(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return ['assets', 'modern', 'extras', 'node_modules', 'checkout', 'netlify', 'tests', 'data'].includes(e.name) ? [] : pages(p);
    return e.name.endsWith('.html') && !e.name.startsWith('_') ? [p] : [];
  });
}

const { products, warnings } = buildCatalogue();

// checkout.html from the cart page's shell
const cartFile = path.join(ROOT, 'cart.html');
let cart = fs.readFileSync(cartFile, 'utf8');
cart = replaceMain(cart, CART_MAIN);
fs.writeFileSync(cartFile, cart, 'utf8');
let co = replaceMain(cart, CHECKOUT_MAIN)
  .replace(/<title>[\s\S]*?<\/title>/i, `<title>Checkout | ${D.storeName}</title>`)
  .replace(/(<meta name="robots" content=")[^"]*"/i, '$1noindex"');
if (!/<meta name="robots"/i.test(co)) co = co.replace(/<\/head>/i, '<meta name="robots" content="noindex">\n</head>');
fs.writeFileSync(path.join(ROOT, 'checkout.html'), co, 'utf8');

// assets on every page
let changed = 0;
for (const f of pages(ROOT)) {
  const before = fs.readFileSync(f, 'utf8');
  const up = path.relative(path.dirname(f), ROOT).split(path.sep).filter(Boolean).map(() => '../').join('');
  // remove exactly what's inserted below ("\n" + block + "\n"), so re-runs don't add blank lines
  let html = before.replace(/\n?<!-- ab-checkout-assets -->[\s\S]*?<!-- \/ab-checkout-assets -->\n?/g, '');
  html = html.replace(/<\/head>/i, `\n<!-- ab-checkout-assets --><link rel="stylesheet" href="${up}checkout/cart.css"><script src="${up}checkout/pricing.js" defer></script><script src="${up}checkout/cart.js" defer></script><!-- /ab-checkout-assets -->\n</head>`);
  if (html !== before) { fs.writeFileSync(f, html, 'utf8'); changed++; }
}
const variants = products.reduce((n, p) => n + p.variants.length, 0);
console.log(`checkout: ${products.length} products / ${variants} variants in data/products.json, cart.html + checkout.html written, assets on ${changed} pages`);
if (warnings.length) console.log('  PRICE MISMATCH (page vs catalogue):\n  ' + warnings.join('\n  '));
