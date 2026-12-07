// Localise the clone for Australia (default) with a New Zealand option. Settings: locale.json.
//   - every visible price -> A$ (GST-incl.), wrapped as <span class="ab-price" data-aud data-nzd>
//     so the AU/NZ switch (modern.js) can flip currencies without a rebuild
//   - US delivery/returns promises -> the AU/NZ ones the store confirmed (region-aware spans)
//   - imperial units in text -> metric; US spelling -> Australian spelling (visible text only)
//   - homepage "Delivering to Australia & New Zealand" band, nz.html landing page,
//     (the policy pages themselves come from _policies.js)
// Idempotent. Run by _clean.js after _debrand.js; or directly: node _localise.js
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const L = JSON.parse(fs.readFileSync(path.join(ROOT, 'locale.json'), 'utf8'));
const D = JSON.parse(fs.readFileSync(path.join(ROOT, 'debrand.json'), 'utf8'));
const STORE = D.storeName;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---------- copy ----------
const COPY = JSON.parse(JSON.stringify(L.copy));
if (L.nzShippingFlatNZD != null) COPY.shipping.nz = `Flat-rate NZ$${L.nzShippingFlatNZD} shipping to New Zealand`;
const regionSpan = (key) => `<span class="ab-region" data-k="${key}" data-au="${esc(COPY[key].au)}" data-nz="${esc(COPY[key].nz)}">${esc(COPY[key].au)}</span>`;
// Region spans already in the pages are re-rendered from the current copy, so editing
// locale.json "copy" updates every page. Spans from before data-k existed are matched by their
// old wording (locale.json "legacyCopy": old AU text -> copy key).
const LEGACY = L.legacyCopy || {};
const unesc = (s) => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
function rekeyRegions(html) {
  return html.replace(/<span class="ab-region"([^>]*)>[^<]*<\/span>/g, (m, attrs) => {
    const k = (attrs.match(/data-k="(\w+)"/) || [])[1] || LEGACY[unesc((attrs.match(/data-au="([^"]*)"/) || [])[1] || '')];
    return k && COPY[k] ? regionSpan(k) : m;
  });
}

// ---------- prices ----------
function charm(v) {
  if (v <= 0) return 0;
  if (v < 20) return Math.max(1, Math.round(v));
  let n = Math.ceil(v - 1e-9);
  while (n % 10 !== 9) n++;
  return n;
}
const fmt = (cur, n) => (n === 0 ? `${cur}0.00` : `${cur}${n.toLocaleString('en-AU')}`);
function prices(usd) {
  return { aud: fmt('A$', charm(usd * L.rates.AUD)), nzd: fmt('NZ$', charm(usd * L.rates.NZD)) };
}
const priceSpan = (usd) => { const p = prices(usd); return `<span class="ab-price" data-aud="${p.aud}" data-nzd="${p.nzd}">${p.aud}</span>`; };
const PRICE_RE = /(?<![A-Za-z$])\$\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?(?!\d)/g;
const usdOf = (int, dec) => parseFloat(int.replace(/,/g, '') + '.' + (dec || '0'));

// ---------- text transforms ----------
const PHRASES = L.phrases.map(([from, to]) => [new RegExp(from, 'g'), to]);
const SPELL = L.spelling.map(([from, to]) => [new RegExp(from, 'g'), to]);
const r1 = (n) => Math.round(n * 10) / 10;
const cm = (inch) => { const v = inch * 2.54; return v >= 10 ? Math.round(v) : r1(v); };
const QUOTE = '(?:&quot;|&#8243;|&#34;|["”″])';

function units(t) {
  return t
    // 32.95 × 13.38 × 67.52 in
    .replace(new RegExp(`(\\d+(?:\\.\\d+)?)((?:\\s*[x×X]\\s*\\d+(?:\\.\\d+)?)+)\\s*(?:inches|inch|in\\b|${QUOTE})`, 'g'), (m, a, rest) => {
      const nums = [a, ...rest.split(/[x×X]/).map((s) => s.trim()).filter(Boolean)].map(Number);
      return nums.map(cm).join(' × ') + ' cm';
    })
    .replace(new RegExp(`(\\d+(?:\\.\\d+)?)(?:\\s?(?:${QUOTE}|inches\\b|inch\\b)|-inch\\b|\\s?in(?=\\s*(?:[).,;:]|$)))`, 'g'), (m, a) => `${cm(Number(a))} cm`)
    .replace(/(\d+(?:\.\d+)?)\s?(?:lbs?|pounds?)\b/gi, (m, a) => { const kg = Number(a) * 0.4536; return `${kg >= 10 ? Math.round(kg) : r1(kg)} kg`; })
    .replace(/(\d+(?:\.\d+)?)\s?sq\.?\s?ft\.?/gi, (m, a) => `${(Number(a) * 0.0929).toFixed(2)} m²`);
}
function words(t, tokens) {
  for (const [re, to] of PHRASES) {
    t = t.replace(re, () => to.replace(/\{\{(\w+)\}\}/g, (m, k) => (tokens ? `\u0000${k}\u0000` : COPY[k].au)));
  }
  for (const [re, to] of SPELL) t = t.replace(re, to);
  return units(t);
}
// visible text node -> may gain HTML (price/region spans)
function textNode(t) {
  if (!/\S/.test(t)) return t;
  t = words(t, true);
  t = t.replace(PRICE_RE, (m, int, dec) => priceSpan(usdOf(int, dec)));
  return t.replace(/\u0000(\w+)\u0000/g, (m, k) => regionSpan(k));
}
// text that can't hold markup (attributes, <title>)
const plain = (t) => words(t, false).replace(PRICE_RE, (m, int, dec) => prices(usdOf(int, dec)).aud);

const TEXT_ATTRS = /^(alt|title|aria-label|placeholder)$/i;
function tag(tg) {
  if (/^<meta\b/i.test(tg)) {
    if (/property="og:price:currency"/i.test(tg)) return tg.replace(/content="USD"/, 'content="AUD"');
    // converted once, then marked so re-runs don't convert the A$ figure again
    if (/property="og:price:amount"/i.test(tg)) return /data-ab-aud/.test(tg) ? tg : tg.replace(/content="([\d.]+)"/, (m, v) => `content="${charm(Number(v) * L.rates.AUD)}.00" data-ab-aud`);
    return tg.replace(/(\scontent=")([^"]*)"/i, (m, a, v) => (/^(https?:|\.\.?\/|assets\/|data:)/.test(v) ? m : a + plain(v) + '"'));
  }
  return tg.replace(/(\s)([a-z-]+)="([^"]*)"/gi, (m, sp, attr, val) => (TEXT_ATTRS.test(attr) ? `${sp}${attr}="${plain(val)}"` : m));
}

function localiseHtml(html) {
  const parts = html.split(/(<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>|<!--[\s\S]*?-->|<title>[\s\S]*?<\/title>|<textarea\b[\s\S]*?<\/textarea>|<span class="ab-(?:price|region)"[^>]*>[^<]*<\/span>|<[^>]+>)/);
  let inSelect = false;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (!p) continue;
    if (/^<(script|style|textarea)\b/i.test(p) || p.startsWith('<!--') || /^<span class="ab-(price|region)"/.test(p)) continue;
    if (/^<title>/i.test(p)) { parts[i] = p.replace(/^(<title>)([\s\S]*?)(<\/title>)$/i, (m, a, b, c) => a + plain(b) + c); continue; }
    if (p.startsWith('<')) {
      if (/^<select\b/i.test(p)) inSelect = true;
      if (/^<\/select>/i.test(p)) inSelect = false;
      parts[i] = tag(p);
      continue;
    }
    parts[i] = inSelect ? plain(p) : textNode(p); // <option> can't contain spans
  }
  return parts.join('');
}

// ---------- shared building blocks ----------
const NZ_SHIP_DETAIL = L.nzShippingFlatNZD != null ? `A flat NZ$${L.nzShippingFlatNZD} per order, wherever you are in New Zealand.` : 'One flat rate per order to New Zealand, shown at checkout.';

function regionsBand(up) {
  return `<!-- ab-regions --><section class="abx-regions container--large" aria-labelledby="abx-regions-title">
  <div class="abx-regions__head">
    <h2 id="abx-regions-title">Delivering to Australia &amp; New Zealand</h2>
    <p>Shop in your own currency with delivery and returns that are spelled out up front.</p>
  </div>
  <div class="abx-regions__grid">
    <article class="abx-region-card abx-region-card--au">
      <span class="abx-region-card__tag">Australia</span>
      <h3>${esc(COPY.shipping.au)}</h3>
      <ul>
        <li>${esc(COPY.returns.au)}</li>
        <li>${esc(COPY.tax.au)}</li>
        <li>${esc(L.copy.payments)}</li>
      </ul>
      <a class="button button--solid" href="${up}collections/all.html" data-set-region="au">Shop the range</a>
    </article>
    <article class="abx-region-card abx-region-card--nz">
      <span class="abx-region-card__tag">New Zealand</span>
      <h3>${esc(COPY.shipping.nz)}</h3>
      <ul>
        <li>${esc(COPY.returns.nz)}</li>
        <li>${esc(COPY.tax.nz)}</li>
        <li>${esc(L.copy.payments)}</li>
      </ul>
      <a class="button button--solid" href="${up}nz.html">Shop in NZ dollars</a>
    </article>
  </div>
</section><!-- /ab-regions -->`;
}

function collectProducts() {
  const seen = new Set();
  const out = [];
  const dir = path.join(ROOT, 'products');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.html')).sort()) {
    const h = fs.readFileSync(path.join(dir, f), 'utf8');
    const t = (h.match(/<h1[^>]*class="[^"]*product__title[^"]*"[^>]*>([\s\S]*?)<\/h1>/) || [])[1];
    if (!t) continue;
    const title = t.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
      .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
      .split(' | ')[0]                                   // drop SEO suffixes ("| Portable Organiser")
      .replace(new RegExp(`\\s*[–-]\\s*${STORE}$`), '')  // and a trailing store name
      .replace(/\s+[–-]\s+[^–-]+$/, (m) => (m.length > 40 ? '' : m)); // long "– Space-Saving …" tails
    if (seen.has(title)) continue; // alias URLs of the same product
    seen.add(title);
    const priceBlock = (h.match(/class="main-product-price"[\s\S]*?<\/div>/) || [''])[0];
    const span = priceBlock.match(/class="ab-price" data-aud="([^"]+)" data-nzd="([^"]+)"/g) || [];
    const raw = priceBlock.replace(/<[^>]+>/g, ' ').match(/(?<![A-Za-z])\$\s?[\d,]+(?:\.\d{1,2})?/g) || [];
    let now, was;
    if (span.length) {
      const pick = (s) => { const m = s.match(/data-aud="([^"]+)" data-nzd="([^"]+)"/); return { aud: m[1], nzd: m[2] }; };
      now = pick(span[0]); was = span[1] ? pick(span[1]) : null;
    } else if (raw.length) {
      const num = (s) => Number(s.replace(/[^\d.]/g, ''));
      now = prices(num(raw[0])); was = raw[1] ? prices(num(raw[1])) : null;
    } else continue;
    const img = (h.match(/data-product-media-type="image"[\s\S]*?<img\s+src="([^"]+)"/) || h.match(/class="abx-slide[^"]*"[^>]*>\s*<img src="([^"]+)"/) || [])[1];
    if (!img) continue;
    out.push({ href: 'products/' + f, title, now, was, img: img.replace(/^\.\.\//, '') });
  }
  return out;
}

const spanFor = (p) => (p ? `<span class="ab-price" data-aud="${p.aud}" data-nzd="${p.nzd}">${p.nzd}</span>` : '');

function nzMain(products) {
  const cards = products.map((p) => `
      <li class="product-item abx-card">
        <a href="${p.href}" class="abx-card__media"><img src="${p.img}" alt="${esc(p.title)}" width="600" height="600" loading="lazy"></a>
        <div class="card__text product-item__text abx-card__text">
          <a class="product-item__title" href="${p.href}">${esc(p.title)}</a>
          <div class="product-item__price">${spanFor(p.now)}${p.was ? ` <del>${spanFor(p.was)}</del>` : ''}</div>
          <a class="button button--solid abx-card__cta" href="${p.href}">View product</a>
        </div>
      </li>`).join('');
  return `<main id="main" class="main-content">
<!-- ab-nz: generated by _localise.js -->
<div class="abx-nz">
  <section class="abx-nz__hero">
    <div class="container--large">
      <span class="abx-nz__eyebrow">Kia ora, New Zealand</span>
      <h1>Space-saving storage, delivered to Aotearoa</h1>
      <p>The full ${esc(STORE)} range with prices in New Zealand dollars, ${esc(COPY.shipping.nz.charAt(0).toLowerCase() + COPY.shipping.nz.slice(1))} and ${esc(COPY.returns.nz.charAt(0).toLowerCase() + COPY.returns.nz.slice(1))}.</p>
      <div class="abx-nz__ctas">
        <a class="button button--solid" href="#nz-shop">Shop NZ prices</a>
        <a class="button button--outline" href="pages/shipping-amp-delivery-policy.html#nz">Delivery &amp; returns</a>
      </div>
    </div>
  </section>
  <section class="container--large abx-nz__perks" aria-label="Shopping from New Zealand">
    <div class="abx-nz__perk"><h2>${esc(COPY.shipping.nz)}</h2><p>${esc(NZ_SHIP_DETAIL)}</p></div>
    <div class="abx-nz__perk"><h2>${esc(COPY.returns.nz)}</h2><p>Changed your mind? Cancel any time before dispatch for a full refund.</p></div>
    <div class="abx-nz__perk"><h2>${esc(COPY.tax.nz)}</h2><p>Every price on this page is shown in New Zealand dollars.</p></div>
  </section>
  <section id="nz-shop" class="container--large abx-nz__shop" aria-labelledby="nz-shop-title">
    <div class="abx-nz__shop-head">
      <h2 id="nz-shop-title">Shop the range</h2>
      <p>${products.length} products · ${esc(L.copy.payments)}</p>
    </div>
    <ul class="abx-nz__grid">${cards}
    </ul>
  </section>
  <section class="container--large abx-nz__faq" aria-labelledby="nz-faq-title">
    <h2 id="nz-faq-title">Shipping to New Zealand: quick answers</h2>
    <details><summary>Do you deliver to New Zealand?</summary><p>Yes. ${esc(NZ_SHIP_DETAIL)}</p></details>
    <details><summary>Can I return an order from New Zealand?</summary><p>You can cancel any time before dispatch for a full refund. Faulty or wrong items are covered by the Consumer Guarantees Act.</p></details>
    <details><summary>Which payment methods can I use?</summary><p>${esc(L.copy.payments)}.</p></details>
    <p class="abx-nz__switch">Shopping from Australia? <a href="index.html" data-set-region="au">Switch to Australian prices</a>.</p>
  </section>
</div>
</main>`;
}

const replaceMain = (html, main) => {
  const s = html.indexOf('<main id="main"');
  const e = html.indexOf('</main>', s);
  return s < 0 || e < 0 ? html : html.slice(0, s) + main + html.slice(e + '</main>'.length);
};
const NZ_ON = L.newZealand !== false;
const LOCALE_SCRIPT = `<!-- ab-locale --><script>window.AB_LOCALE=${JSON.stringify({ copy: COPY, payments: L.copy.payments, nz: NZ_ON })};</script><!-- /ab-locale -->`;

// Owner (2026-12-07): the delivery time stays in the policies and checkout, not on the banners,
// hero or product pages. Top announcement bar shows the cancel-before-dispatch line instead; the
// scrolling strip and the product "✔" lists drop it; the product icon row loses its delivery card.
function dropDeliveryBanner(html) {
  html = html.replace(/(<span class="announcement"\s*>)<span class="ab-region" data-k="shipping"[^>]*>[^<]*<\/span>/g, (m, open) => open + regionSpan('returns'));
  html = html.replace(/<span class="ab-region" data-k="shipping"[^>]*>[^<]*<\/span>\s*\|\s*/g, '');
  html = html.replace(/✔ <span class="ab-region" data-k="shipping"[^>]*>[^<]*<\/span>\s*<br\/>/g, '');
  html = html.replace(/\s*<p>Shipping: <span class="ab-region" data-k="shipping"[^>]*>[^<]*<\/span><\/p>/g, '');
  // icon card whose heading is the delivery promise: cut from its <div to the next card's <div
  let at;
  while ((at = html.search(/<span class="ab-region" data-k="shippingShort"[^>]*>[^<]*<\/span><\/span>\s*<\/h3>/)) >= 0) {
    const id = html.slice(0, at).match(/id="(element-image_\w+)"(?![\s\S]*id="element-image_)/);
    if (!id) break;
    const start = html.lastIndexOf('<div', html.lastIndexOf(`id="${id[1]}"`, at));
    const next = html.indexOf('id="element-image_', at);
    if (start < 0 || next < 0) break;
    const end = html.lastIndexOf('<div', next);
    const grid = html.lastIndexOf('grid-3 ', start);
    html = html.slice(0, start) + html.slice(end);
    if (grid >= 0 && start - grid < 2000) html = html.slice(0, grid) + 'grid-2 ' + html.slice(grid + 'grid-3 '.length);
  }
  return html;
}

// ---------- run ----------
function pages(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return ['assets', 'modern', 'extras', 'node_modules'].includes(e.name) ? [] : pages(p);
    return e.name.endsWith('.html') && !e.name.startsWith('_') && e.name !== 'nz.html' ? [p] : [];
  });
}

let changed = 0;
for (const f of pages(ROOT)) {
  const before = fs.readFileSync(f, 'utf8');
  let html = before.replace(/<!-- ab-locale -->[\s\S]*?<!-- \/ab-locale -->\n?/g, '');
  html = html.replace(/<\/head>/i, LOCALE_SCRIPT + '\n</head>');
  html = html.replace(/<html\b([^>]*)\slang="en"/i, '<html$1 lang="en-AU"');
  const rel = path.relative(ROOT, f).split(path.sep).join('/');
  // (the Delivery & Returns page is now the owner's Shipping & Delivery policy, written by _policies.js)
  html = rekeyRegions(html);
  html = localiseHtml(html);
  html = dropDeliveryBanner(html);
  if (rel === 'index.html') {
    html = html.replace(/<!-- ab-regions -->[\s\S]*?<!-- \/ab-regions -->\n?/g, '');
    const faq = html.match(/<div id="shopify-section-[^"]*__content_toggles_[^"]*"/);
    if (NZ_ON) html = faq ? html.replace(faq[0], regionsBand('') + '\n' + faq[0]) : html.replace('</main>', regionsBand('') + '\n</main>');
  }
  if (html !== before) { fs.writeFileSync(f, html, 'utf8'); changed++; }
}

// NZ landing page: homepage shell, own <main>, NZ prices forced (removed when NZ is off)
const NZ_FILE = path.join(ROOT, 'nz.html');
if (!NZ_ON) { if (fs.existsSync(NZ_FILE)) fs.unlinkSync(NZ_FILE); } else {
const shell = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
let nz = replaceMain(shell, nzMain(collectProducts()));
nz = nz.replace(/<html\b([^>]*?)(\sdata-force-region="nz")?>/i, (m, a) => `<html${a} data-force-region="nz">`);
nz = nz.replace(/<title>[\s\S]*?<\/title>/i, `<title>New Zealand | ${esc(STORE)}</title>`);
nz = nz.replace(/(<meta name="description" content=")[^"]*"/i, `$1Shop ${esc(STORE)} in New Zealand dollars with ${esc(COPY.shipping.nz.toLowerCase())}. Cancel any time before dispatch for a full refund."`);
nz = nz.replace(/<html\b([^>]*)\slang="en-AU"/i, '<html$1 lang="en-NZ"');
fs.writeFileSync(NZ_FILE, nz, 'utf8');
}

// report anything US-specific still visible
const left = [];
for (const f of [...pages(ROOT), ...(NZ_ON ? [NZ_FILE] : [])]) {
  const vis = fs.readFileSync(f, 'utf8').replace(/<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>|<!--[\s\S]*?-->/g, ' ').replace(/<[^>]+>/g, ' ');
  const m = vis.match(/.{0,40}((?<![A-Za-z])\$\d|United States|\bU\.S\.|\bUS orders|organiz|\bcolor\b|\d+\s?(?:lbs|inch))(.{0,40})/i);
  if (m) left.push(path.relative(ROOT, f) + ': ' + m[0].replace(/\s+/g, ' ').trim());
}
console.log(`localise: ${changed} pages changed, ${NZ_ON ? `nz.html written (${collectProducts().length} products)` : 'New Zealand off (no nz.html, no switch)'}, rates AUD ${L.rates.AUD} / NZD ${L.rates.NZD}`);
if (left.length) console.log('  still US-specific:\n  ' + left.slice(0, 15).join('\n  '));
