// Homepage + navigation layer:
//   - every page: the header's lone "Mega menu" becomes "All categories", followed by
//     direct links to the main categories
//   - index.html: a "storage cube" hero whose tiles are the category navigation,
//     and a best-sellers grid (the store's own Best Sellers collection), both with
//     live A$/NZ$ prices taken from the localised product pages
// Section order/visibility for the homepage lives in modern/home.css.
// Idempotent. Run by _clean.js after _localise.js; or directly: node _home.js
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const L = JSON.parse(fs.readFileSync(path.join(ROOT, 'locale.json'), 'utf8'));
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const COPY = JSON.parse(JSON.stringify(L.copy));
if (L.nzShippingFlatNZD != null) COPY.shipping.nz = `Flat-rate NZ$${L.nzShippingFlatNZD} shipping to New Zealand`;
const said = (k) => `<span class="ab-region" data-au="${esc(COPY[k].au)}" data-nz="${esc(COPY[k].nz)}">${esc(COPY[k].au)}</span>`;

// ---------- categories (hero tiles + header links) ----------
const CATEGORIES = [
  { label: 'Shoe cabinets', note: 'Up to 40 pairs behind clear doors', href: 'collections/foldable-shoe-cabinets.html', products: ['6-tier-shoe-cabinet-small-spaces', '8-tier-shoe-cabinet-small-spaces', '10-tier-shoe-cabinet-small-spaces'], image: '8-tier-shoe-cabinet-small-spaces' },
  { label: 'Shoe boxes', note: 'Stackable, with magnetic doors', href: 'collections/foldable-shoe-box.html', products: ['foldable-shoe-organizer-6-10-tiers', 'double-row-shoe-box-4-10-layers', 'foldable-clear-shoe-box-4-10-tiers', 'foldable-brown-shoe-box-6-10-tiers'], image: 'foldable-clear-shoe-box-4-10-tiers' },
  { label: 'Wardrobes', note: 'Hanging rods and 15 cubes', href: 'collections/modular-wardrobes.html', products: ['foldable-wardrobe-with-hangers'], image: 'foldable-wardrobe-with-hangers' },
  { label: 'Vacuum storage', note: 'Shrink bulky bedding and coats', href: 'collections/antbox-folding-compression-storage-box.html', products: ['folding-vacuum-compression-storage-box-clothes-bedding-organizer'], image: 'folding-vacuum-compression-storage-box-clothes-bedding-organizer' },
  { label: 'Sneaker displays', note: 'LED-lit and stackable', href: 'collections/led-smart-shoe-display-boxes.html', products: ['led-sneaker-display-case-1-pack', 'led-sneaker-display-case-4-pack'], image: 'led-sneaker-display-case-4-pack' },
  { label: 'Beauty', note: 'Trifold LED makeup mirror', href: 'products/trifold-led-makeup-mirror.html', products: ['trifold-led-makeup-mirror'], image: 'trifold-led-makeup-mirror' },
];
const NAV = [
  ['Shoe storage', 'collections/foldable-shoe-cabinets.html'],
  ['Wardrobes', 'collections/modular-wardrobes.html'],
  ['Vacuum storage', 'collections/antbox-folding-compression-storage-box.html'],
  ['Sneaker displays', 'collections/led-smart-shoe-display-boxes.html'],
  ['Deals', 'collections/deals.html'],
];

// ---------- product data from the localised product pages ----------
function product(handle) {
  const f = path.join(ROOT, 'products', handle + '.html');
  if (!fs.existsSync(f)) return null;
  const h = fs.readFileSync(f, 'utf8');
  const t = (h.match(/<h1[^>]*class="[^"]*product__title[^"]*"[^>]*>([\s\S]*?)<\/h1>/) || [])[1];
  const block = (h.match(/class="main-product-price"[\s\S]*?<\/div>/) || [''])[0];
  const spans = [...block.matchAll(/class="ab-price" data-aud="([^"]+)" data-nzd="([^"]+)"/g)].map((m) => ({ aud: m[1], nzd: m[2] }));
  const img = (h.match(/data-product-media-type="image"[\s\S]*?<img\s+src="([^"]+)"/) || h.match(/class="abx-slide[^"]*"[^>]*>\s*<img src="([^"]+)"/) || [])[1];
  if (!t || !spans.length || !img) return null;
  const title = t.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
    .replace(/&amp;/g, '&').split(' | ')[0].replace(/\s+[–-]\s+Easy Deco Home$/, '');
  return { handle, title, now: spans[0], was: spans[1] || null, img: img.replace(/^\.\.\//, '') };
}
const num = (s) => Number(String(s).replace(/[^\d.]/g, ''));
const priceSpan = (p) => `<span class="ab-price" data-aud="${p.aud}" data-nzd="${p.nzd}">${p.aud}</span>`;

// ---------- markup ----------
function heroHtml() {
  const tiles = CATEGORIES.map((c) => {
    const items = c.products.map(product).filter(Boolean);
    const cover = product(c.image) || items[0];
    if (!cover) return '';
    const from = items.reduce((min, p) => (!min || num(p.now.aud) < num(min.aud) ? p.now : min), null);
    return `
        <li class="ab-cube">
          <a class="ab-cube__link" href="${c.href}">
            <span class="ab-cube__window"><img src="${cover.img}" alt="" width="600" height="600" loading="eager"></span>
            <span class="ab-cube__label">${esc(c.label)}</span>
            <span class="ab-cube__note">${esc(c.note)}</span>
            ${from ? `<span class="ab-cube__price">From ${priceSpan(from)}</span>` : ''}
          </a>
        </li>`;
  }).join('');
  return `<!-- ab-home-hero --><section id="ab-home-hero" class="ab-home-hero" aria-labelledby="ab-hero-title">
  <div class="ab-home-hero__inner container--large">
    <div class="ab-home-hero__copy">
      <h1 id="ab-hero-title">Fold-out storage for shoes, clothes and bedding</h1>
      <p class="ab-home-hero__lead">No tools and no assembly. Choose what you need to store and see what fits your space.</p>
      <div class="ab-home-hero__ctas">
        <a class="ab-btn ab-btn--primary" href="#ab-best">Shop best sellers</a>
        <a class="ab-btn ab-btn--ghost" href="collections/all.html">Browse everything</a>
      </div>
      <ul class="ab-home-hero__facts">
        <li>${said('shipping')}</li>
        <li>${said('returns')}</li>
        <li>${said('tax')}</li>
      </ul>
    </div>
    <nav class="ab-home-hero__cubes" aria-label="Shop by what you need to store">
      <ul>${tiles}
      </ul>
    </nav>
  </div>
</section><!-- /ab-home-hero -->`;
}

function bestHtml() {
  const page = fs.readFileSync(path.join(ROOT, 'collections', 'best-sellers.html'), 'utf8');
  const handles = [...page.matchAll(/class="product-item" data-js-product-item[^>]*><a href="\.\.\/products\/([^".]+)\.html"/g)].map((m) => m[1]);
  const items = [...new Set(handles)].map(product).filter(Boolean);
  const cards = items.map((p) => `
      <li class="ab-best__item">
        <a class="ab-best__card" href="products/${p.handle}.html">
          <span class="ab-best__media"><img src="${p.img}" alt="${esc(p.title)}" width="600" height="600" loading="lazy"></span>
          <span class="ab-best__title">${esc(p.title)}</span>
          <span class="ab-best__price">${priceSpan(p.now)}${p.was && num(p.was.aud) > num(p.now.aud) ? ` <del>${priceSpan(p.was)}</del>` : ''}</span>
          <span class="ab-best__cta">View product</span>
        </a>
      </li>`).join('');
  return `<!-- ab-best --><section id="ab-best" class="ab-best container--large" aria-labelledby="ab-best-title">
  <div class="ab-best__head">
    <h2 id="ab-best-title">Best sellers</h2>
    <a class="ab-best__all" href="collections/best-sellers.html">See all best sellers</a>
  </div>
  <ul class="ab-best__grid">${cards}
  </ul>
</section><!-- /ab-best -->`;
}

// ---------- header navigation (every page) ----------
function navHtml(up) {
  return NAV.map(([label, href]) => `<li class="ab-nav-item"><a class="menu-link" href="${up}${href}"><span><span class="text-animation--underline-in-header">${esc(label)}</span></span></a></li>`).join('');
}

function pages(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return ['assets', 'modern', 'extras', 'node_modules'].includes(e.name) ? [] : pages(p);
    return e.name.endsWith('.html') && !e.name.startsWith('_') ? [p] : [];
  });
}

let changed = 0;
for (const f of pages(ROOT)) {
  const before = fs.readFileSync(f, 'utf8');
  const up = path.relative(path.dirname(f), ROOT).split(path.sep).filter(Boolean).map(() => '../').join('');
  let html = before
    .replace(/(<span\s+class="[^"]*">)Mega menu(<\/span>)/g, '$1All categories$2')
    .replace(/<!-- ab-nav -->[\s\S]*?<!-- \/ab-nav -->/g, '');
  // after the desktop mega-menu item: the first <li> of the header link list, which
  // contains its own nested lists, so find its real closing tag by counting <li> depth
  const ul = html.indexOf('<ul class="link-list">');
  const liStart = ul >= 0 ? html.indexOf('<li', ul) : -1;
  if (liStart >= 0) {
    const re = /<li\b|<\/li>/g;
    re.lastIndex = liStart;
    let depth = 0, m, liEnd = -1;
    while ((m = re.exec(html))) {
      depth += m[0] === '</li>' ? -1 : 1;
      if (depth === 0) { liEnd = re.lastIndex; break; }
    }
    if (liEnd > 0) html = html.slice(0, liEnd) + `<!-- ab-nav -->${navHtml(up)}<!-- /ab-nav -->` + html.slice(liEnd);
  }
  if (path.relative(ROOT, f) === 'index.html') {
    // remove exactly what `inject` below adds ("\n" + hero + "\n" + best + "\n")
    html = html.replace(/\n?<!-- ab-home-hero -->[\s\S]*?<!-- \/ab-home-hero -->/g, '').replace(/\n?<!-- ab-best -->[\s\S]*?<!-- \/ab-best -->\n?/g, '');
    // function replacement: the markup contains "A$1…" prices, which a string replacement reads as $1
    const inject = `\n${heroHtml()}\n${bestHtml()}\n`;
    html = html.replace(/(<main id="main"[^>]*>)/, (m) => m + inject);
  }
  if (html !== before) { fs.writeFileSync(f, html, 'utf8'); changed++; }
}
console.log(`home: ${changed} pages changed (header links on every page; cube hero + best sellers on the homepage)`);
