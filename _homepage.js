// Homepage sections built from homepage.json, each written into one of the theme's old
// section wrappers (the wrapper keeps its id; its slider class is dropped so the theme JS
// leaves it alone):
//   flex_slideshow_HFbkyN   -> range banners (one per range, bento layout)
//   collection_list_rYaxeF  -> "Shop by category" (every category at once)
//   flex_cards_36adtC       -> "Shop the range" (every product, grouped by department)
// Prices come from data/products.json (written by _checkout.js, which runs first) as AU/NZ
// .ab-price spans; products without a price show "Price coming soon".
// Styles: modern/extras.css (.abx-bn, .abx-cats, .abx-range). Idempotent.
// Run by _clean.js after _hero.js; or directly: node _homepage.js
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const FILE = path.join(ROOT, 'index.html');
const H = JSON.parse(fs.readFileSync(path.join(ROOT, 'homepage.json'), 'utf8'));
const CAT = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'products.json'), 'utf8'));
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const must = (rel, what) => { if (!fs.existsSync(path.join(ROOT, rel.split('#')[0]))) throw new Error(`homepage: missing ${what} ${rel}`); };
const fmt = (cur, n) => `${cur}${n.toLocaleString('en-AU')}`;

// ---------- banners ----------
function bannersHtml() {
  const items = H.banners.items.map((b, i) => {
    must(b.image, 'banner image');
    return `
    <a class="abx-bn__item abx-bn__item--${esc(b.key)}${i === 0 ? ' abx-bn__item--lead' : ''}${b.light ? ' abx-bn__item--light' : ''}" href="${esc(b.href)}">
      <img src="${esc(b.image)}" alt="${esc(b.alt)}" width="1200" height="900" ${i === 0 ? 'fetchpriority="high"' : 'loading="lazy"'} style="object-position:${esc(b.position || '50% 50%')}">
      <span class="abx-bn__copy">
        <span class="abx-bn__eyebrow">${esc(b.eyebrow)}</span>
        <span class="abx-bn__title">${esc(b.title)}</span>
        <span class="abx-bn__text">${esc(b.text)}</span>
        <span class="abx-bn__cta">${esc(b.cta)} <span aria-hidden="true">&rarr;</span></span>
      </span>
    </a>`;
  }).join('');
  return `<!-- abx-banners --><section class="abx-bn container--large" aria-label="Shop across the range">
  <div class="abx-bn__grid">${items}
  </div>
</section><!-- /abx-banners -->`;
}

// ---------- shop by category ----------
function categoriesHtml() {
  const C = H.categories;
  const tiles = C.categories.map((c) => {
    must(c.image, 'category image'); must(c.href, 'category page');
    return `
    <li class="abx-cats__item">
      <a class="abx-cats__link" href="${esc(c.href)}">
        <span class="abx-cats__media">
          <img src="${esc(c.image)}" alt="" width="480" height="600" loading="lazy"${c.position ? ` style="object-position:${esc(c.position)}"` : ''}>${c.isNew ? '\n          <span class="abx-cats__new">New</span>' : ''}
        </span>
        <span class="abx-cats__name">${esc(c.name)}</span>
      </a>
    </li>`;
  }).join('');
  return `<!-- abx-cats --><section class="abx-cats container--large" aria-labelledby="abx-cats-title">
  <div class="abx-cats__head">
    <div>
      <span class="abx-cats__eyebrow">${esc(C.eyebrow)}</span>
      <h2 id="abx-cats-title" class="abx-cats__title">${esc(C.title)}</h2>
      <p class="abx-cats__lead">${esc(C.lead)}</p>
    </div>
    <a class="abx-cats__all" href="collections/all.html">View all products</a>
  </div>
  <ul class="abx-cats__grid" style="--n:${C.categories.length}">${tiles}
  </ul>
</section><!-- /abx-cats -->`;
}

// ---------- shop the range ----------
function productInfo(handle) {
  const c = CAT.products.find((p) => p.handle === handle);
  if (c) {
    // the owner's real A$ prices (prices.json, via _checkout.js) win over the example prices
    const real = c.variants.map((v) => (v.prices || {}).AUD).filter((n) => typeof n === 'number');
    const aud = real.length ? real : c.variants.map((v) => v.example_prices.AUD).filter((n) => n != null);
    const nzd = c.variants.map((v) => v.example_prices.NZD).filter((n) => n != null);
    const lo = Math.min(...aud), hi = Math.max(...aud);
    const nz = real.length ? fmt('A$', lo) : fmt('NZ$', Math.min(...nzd)); // NZ is off; no real NZ$ prices
    const span = `<span class="ab-price" data-aud="${fmt('A$', lo)}" data-nzd="${nz}">${fmt('A$', lo)}</span>`;
    return { title: c.title, image: c.image, price: (hi > lo ? 'From ' : '') + span, isNew: c.image.startsWith('assets/extras/') };
  }
  const x = path.join(ROOT, 'extras', handle + '.json');
  if (!fs.existsSync(x)) throw new Error(`homepage: range product ${handle} is not in data/products.json or extras/`);
  const p = JSON.parse(fs.readFileSync(x, 'utf8'));
  return { title: p.title, image: `assets/extras/${handle}/${p.images[0].file}`, price: '<span class="abx-soon">Price coming soon</span>', isNew: true };
}
function rangeHtml() {
  const R = H.range;
  let total = 0;
  const depts = R.departments.map((d) => {
    if (d.promo) {
      // wide banner card that fills the rest of a row (e.g. after a one-product department)
      must(d.image, 'promo image'); must(d.href, 'promo page');
      return `
    <a class="abx-range__promo" id="range-${esc(d.key)}" href="${esc(d.href)}" style="--span:${d.span || 4}">
      <img src="${esc(d.image)}" alt="${esc(d.alt || '')}" width="1200" height="900" loading="lazy" style="object-position:${esc(d.position || '50% 50%')}">
      <span class="abx-range__promo-copy">
        <span class="abx-range__promo-eyebrow">${esc(d.eyebrow)}</span>
        <span class="abx-range__promo-title">${esc(d.title)}</span>
        <span class="abx-range__promo-text">${esc(d.text)}</span>
        <span class="abx-range__promo-cta">${esc(d.cta)} <span aria-hidden="true">&rarr;</span></span>
      </span>
    </a>`;
    }
    const cards = d.products.map((it) => {
      const info = productInfo(it.handle);
      if (it.image) info.image = it.image;
      const href = `products/${it.handle}.html`;
      must(href, 'product page'); must(info.image, 'product image');
      total++;
      return `
        <li class="abx-rcard">
          <a class="abx-rcard__link" href="${esc(href)}">
            <span class="abx-rcard__media"><img src="${esc(info.image)}" alt="" width="480" height="480" loading="lazy"${it.position ? ` style="object-position:${esc(it.position)}"` : ""}>${info.isNew ? '<span class="abx-rcard__new">New</span>' : ''}</span>
            <span class="abx-rcard__name">${esc(it.name || info.title)}</span>
            <span class="abx-rcard__price">${info.price}</span>
          </a>
        </li>`;
    }).join('');
    const n = d.products.length;
    const more = d.href ? ` <a class="abx-range__more" href="${esc(d.href)}">View all</a>` : '';
    return `
    <div class="abx-range__dept" id="range-${esc(d.key)}" style="--span:${Math.min(n, 4)}">
      <h3 class="abx-range__name">${esc(d.name)} <span class="abx-range__count">${n}</span>${more}</h3>
      <ul class="abx-range__cards">${cards}
      </ul>
    </div>`;
  }).join('');
  return `<!-- abx-range --><section class="abx-range container--large" aria-labelledby="abx-range-title">
  <div class="abx-range__head">
    <span class="abx-range__eyebrow">${esc(R.eyebrow)}</span>
    <h2 id="abx-range-title" class="abx-range__title">${esc(R.title)}</h2>
    <p class="abx-range__lead">${esc(R.lead)} <span class="abx-range__total">${total} products</span></p>
  </div>
  <div class="abx-range__grid">${depts}
  </div>
</section><!-- /abx-range -->`;
}

// ---------- write ----------
function balancedDivEnd(html, start) {
  const re = /<\/?div\b[^>]*>/g;
  re.lastIndex = start;
  let depth = 0, m;
  while ((m = re.exec(html))) {
    depth += m[0][1] === '/' ? -1 : 1;
    if (depth === 0) return re.lastIndex;
  }
  return -1;
}
function fill(html, suffix, content, label) {
  const open = html.match(new RegExp(`<div id="shopify-section-[^"]*__${suffix}"[^>]*>`));
  if (!open) { console.log(`homepage: ${label} section not found, skipped`); return html; }
  const start = html.indexOf(open[0]);
  const end = balancedDivEnd(html, start);
  if (end < 0) throw new Error(`homepage: ${label} section end not found`);
  const wrapper = open[0].replace(/\sclass="[^"]*"/, ' class="shopify-section"');
  return html.slice(0, start) + wrapper + content + '</div>' + html.slice(end);
}

// no process.exit here: _clean.js require()s this file and has steps after it
(function run() {
  const before = fs.readFileSync(FILE, 'utf8');
  let html = before;
  html = fill(html, 'flex_slideshow_HFbkyN', bannersHtml(), 'banners');
  html = fill(html, 'collection_list_rYaxeF', categoriesHtml(), 'categories');
  html = fill(html, 'flex_cards_36adtC', rangeHtml(), 'range');
  if (html !== before) fs.writeFileSync(FILE, html, 'utf8');
  console.log(`homepage: ${H.banners.items.length} banners, ${H.categories.categories.length} categories, ${H.range.departments.filter((d) => !d.promo).length} departments ${html === before ? 'unchanged' : 'written'}`);
})();
