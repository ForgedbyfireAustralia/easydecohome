// Luxury homepage hero: replaces the content of the theme's plain text hero (the brown
// "Easy Deco Home" banner) with a full-bleed showroom photo, a serif headline, two calls to action
// and the AU/NZ-aware delivery facts. Styles: modern/hero.css. Idempotent.
// Run by _clean.js after _checkout.js; or directly: node _hero.js
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const FILE = path.join(ROOT, 'index.html');
const L = JSON.parse(fs.readFileSync(path.join(ROOT, 'locale.json'), 'utf8'));
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const COPY = JSON.parse(JSON.stringify(L.copy));
if (L.nzShippingFlatNZD != null) COPY.shipping.nz = `Flat-rate NZ$${L.nzShippingFlatNZD} shipping to New Zealand`;
const said = (k) => `<span class="ab-region" data-k="${k}" data-au="${esc(COPY[k].au)}" data-nz="${esc(COPY[k].nz)}">${esc(COPY[k].au)}</span>`;

// the showroom photo, in every size the mirror holds
const IMG = 'assets/www.antboxstorage.com/cdn/shop/files/antbox_best_sellers_banner_us10_discount__';
const SIZES = [[640, 'a0d76431'], [1080, '175c05ca'], [1540, 'cfbf2f74'], [1860, '3b38e072'], [2460, 'cbff531c']];

const HERO = `<div class="ab-lux" data-ab-hero>
  <picture class="ab-lux__media">
    <img src="${IMG}3b38e072.jpg" srcset="${SIZES.map(([w, h]) => `${IMG}${h}.jpg ${w}w`).join(', ')}" sizes="100vw"
      alt="A sunlit showroom of foldable shoe cabinets, clear shoe boxes, a wardrobe and LED display cases" width="1860" height="1101" fetchpriority="high">
  </picture>
  <div class="ab-lux__inner container--large">
    <div class="ab-lux__copy">
      <span class="ab-lux__rule" aria-hidden="true"></span>
      <h1 class="ab-lux__title">Beautifully organised,<br>in minutes</h1>
      <p class="ab-lux__lead">Storage that sets up in minutes without tools, plus beauty, car and home finds that make everyday life easier.</p>
      <div class="ab-lux__ctas">
        <a class="ab-lux__btn ab-lux__btn--gold" href="collections/all.html">Shop the collection</a>
        <a class="ab-lux__btn ab-lux__btn--line" href="collections/best-sellers.html">Best sellers</a>
      </div>
      <ul class="ab-lux__facts">
        <li>${said('shipping')}</li>
        <li>${said('returns')}</li>
        <li>${said('tax')}</li>
      </ul>
    </div>
  </div>
</div>`;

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

let html = fs.readFileSync(FILE, 'utf8');
const open = html.match(/<div id="shopify-section-[^"]*__b33e6547-ef63-4a5b-9c3d-3ca5fb11b80f"[^>]*>/);
if (!open) { console.log('hero: section not found, skipped'); process.exit(0); }
const start = html.indexOf(open[0]);
const end = balancedDivEnd(html, start);
const inner = open[0] + '\n' + HERO + '\n</div>';
const next = html.slice(0, start) + inner + html.slice(end);
if (next !== html) fs.writeFileSync(FILE, next, 'utf8');
console.log(`hero: luxury hero ${next !== html ? 'written' : 'unchanged'}`);
