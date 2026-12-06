// Checkout layer (ported from Easy Deco Home):
//   - data/products.json: every product variant with its example A$/NZ$ price (the price the site
//     shows) and a `prices` slot for the real price. Regenerated each run; real `prices` you have
//     entered are kept. Checks each product's generated A$ price against the price its page shows.
//   - cart.html: the theme's Shopify cart page becomes the store's own cart page
//   - checkout.html: three-step checkout (details, delivery, payment through Airwallex)
//   - every page: loads checkout/pricing.js + checkout/cart.js + checkout/cart.css
// Idempotent. Run by _clean.js after _localise.js; or directly: node _checkout.js
'use strict';
const fs = require('fs');
const path = require('path');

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
  const s = h.indexOf('<script type="application/ld+json">{"@context":"http:');
  if (s < 0) return null;
  const j = JSON.parse(h.slice(h.indexOf('>', s) + 1, h.indexOf('</script>', s)));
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

function buildCatalogue() {
  const prev = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : { products: [] };
  const kept = new Map(prev.products.flatMap((p) => p.variants.map((v) => [v.id, v.prices])));
  const byHandle = new Map();
  const warnings = [];
  for (const f of fs.readdirSync(path.join(ROOT, 'products')).filter((x) => x.endsWith('.html')).sort()) {
    const p = productFromPage(path.join(ROOT, 'products', f));
    if (!p || !p.variants.length || byHandle.has(p.handle)) continue; // alias URLs share a canonical handle
    if (p.shownAud != null && local(p.variants[0].usd).AUD !== p.shownAud) warnings.push(`${p.handle}: page shows A$${p.shownAud}, catalogue A$${local(p.variants[0].usd).AUD}`);
    byHandle.set(p.handle, p);
  }
  // products added from extras/*.json (the trifold mirror)
  for (const f of fs.readdirSync(path.join(ROOT, 'extras')).filter((x) => x.endsWith('.json'))) {
    const x = JSON.parse(fs.readFileSync(path.join(ROOT, 'extras', f), 'utf8'));
    if (typeof x.price !== 'number') continue; // "Price coming soon" products can't be bought yet
    byHandle.set(x.handle, {
      handle: x.handle, title: x.title, image: `assets/extras/${x.handle}/${x.images[0].file}`,
      variants: x.variants.map((v) => ({ id: `${x.handle}:${v.name.toLowerCase()}`, match: v.name, title: v.name, available: true, usd: x.price })),
    });
  }
  const products = [...byHandle.values()].map((p) => ({
    handle: p.handle, title: p.title, image: p.image,
    variants: p.variants.map((v) => ({
      id: v.id, title: v.title, match: v.match, available: v.available,
      prices: kept.get(v.id) || { AUD: null, NZD: null },
      example_prices: local(v.usd),
    })),
  }));
  const data = {
    _readme: 'Generated by _checkout.js from the product pages. example_prices = the prices the site shows; they are charged in the Airwallex sandbox only. To sell for real, fill each variant\'s "prices" (AUD and NZD). Those are kept when this file is regenerated.',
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
