// Homepage hero slider: replaces the content of the theme's plain text hero (the brown
// "Easy Deco Home" banner). One slide per range: the words sit on espresso at the left, the
// range's photo fills the right, and a row of range tabs along the bottom shows what's in the
// store and switches slides (the gold bar on the active tab is the autoplay timer). First slide
// carries the page's <h1>. Behaviour: modern/modern.js (initHeroSlider). Styles: modern/hero.css.
// Delivery times are deliberately not shown here (owner, 2026-12-07). Idempotent.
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

const F = 'assets/www.antboxstorage.com/cdn/shop/files/';
const series = (name) => ({ src: `${F}${name}__d59abb10.jpg`, srcset: `${F}${name}__d59abb10.jpg 840w, ${F}${name}__283a637c.jpg 1080w`, w: 840, h: 1008 });
const SHOWROOM = 'antbox_best_sellers_banner_us10_discount__';

// tab = the short name in the tab row; only facts the product pages already state
const SLIDES = [
  {
    tab: 'All ranges',
    title: 'Everything for a tidier home, in one place',
    lead: 'Shoe storage, wardrobes, vacuum storage, makeup mirrors, and gear for the car and the backyard.',
    cta: ['Shop everything', 'collections/all.html'],
    alt: ['Best sellers', 'collections/best-sellers.html'],
    img: { src: `${F}${SHOWROOM}175c05ca.jpg`, srcset: [[640, 'a0d76431'], [1080, '175c05ca'], [1540, 'cfbf2f74'], [1860, '3b38e072']].map(([w, h]) => `${F}${SHOWROOM}${h}.jpg ${w}w`).join(', '), w: 1860, h: 1101 },
    imgAlt: 'A sunlit room with clear shoe boxes, a wardrobe and LED display cases',
    pos: '58% 50%',
  },
  {
    tab: 'Shoe boxes',
    title: 'Every pair stacked, sorted and easy to see',
    lead: 'Clear foldable shoe boxes from 4 to 10 tiers. They set up in minutes, with no tools.',
    cta: ['Shop shoe boxes', 'collections/foldable-shoe-box.html'],
    img: series('antbox_foldable_shoe_box_series'),
    imgAlt: 'A tall stack of clear foldable shoe boxes holding sneakers and heels',
    pos: '50% 40%',
  },
  {
    tab: 'Wardrobes',
    title: 'A wardrobe that fits the room you have',
    lead: 'Foldable and modular wardrobes with hanging space and shelves for small bedrooms.',
    cta: ['Shop wardrobes', 'collections/modular-wardrobes.html'],
    img: series('antbox_modular_wardrobe_series'),
    imgAlt: 'A white modular wardrobe with clear doors, shelves of folded clothes and a hanging rail',
    pos: '50% 35%',
  },
  {
    tab: 'Display cases',
    title: 'Put your best sneakers on show',
    lead: 'Clear LED display cases, sold single or in a 4-pack. Stack them as the collection grows.',
    cta: ['Shop display cases', 'collections/led-smart-shoe-display-boxes.html'],
    img: series('antbox_led_smart_shoe_box_series-01'),
    imgAlt: 'Stacked clear LED display cases, each lighting up a pair of sneakers',
    pos: '50% 45%',
  },
  {
    tab: 'Vacuum storage',
    title: 'Pack away bedding and winter clothes',
    lead: 'Folding vacuum storage boxes that squeeze bulky bedding down and stack neatly away.',
    cta: ['Shop vacuum storage', 'collections/antbox-folding-compression-storage-box.html'],
    img: series('antbox-vacuum-compression-storage-boxes-clothes-bedding'),
    imgAlt: 'White folding vacuum storage boxes stacked against a wall',
    pos: '62% 50%',
  },
  {
    tab: 'Makeup mirror',
    title: 'Good light for every detail',
    lead: 'A tri-fold LED makeup mirror for the vanity or the bathroom bench.',
    cta: ['Shop the mirror', 'products/trifold-led-makeup-mirror.html'],
    img: { src: 'assets/extras/trifold-led-makeup-mirror/mirror-1.png', srcset: '', w: 1200, h: 1200 },
    imgAlt: 'A white tri-fold LED makeup mirror with a quilted back',
    pos: '50% 50%',
  },
  {
    tab: 'Backyard pool',
    title: 'Summer, sorted, in your own backyard',
    lead: 'An above-ground family pool in 2 m and 3 m sizes.',
    cta: ['See the family pool', 'pages/family-pool.html'],
    img: { src: 'assets/extras/above-ground-family-pool/pool-01.jpg', srcset: '', w: 720, h: 900 },
    imgAlt: 'A round blue family pool on a backyard lawn',
    pos: '50% 55%',
  },
];

const shot = (s, i) => `    <img class="ab-lux__shot${i === 0 ? ' is-active' : ''}" src="${s.img.src}"${s.img.srcset ? ` srcset="${s.img.srcset}" sizes="(max-width: 767px) 100vw, 56vw"` : ''} alt="${esc(s.imgAlt)}" width="${s.img.w}" height="${s.img.h}" style="object-position:${s.pos}"${i === 0 ? ' fetchpriority="high"' : ' loading="lazy"'} data-slide="${i}">`;

const slide = (s, i) => {
  const h = i === 0 ? 'h1' : 'h2';
  return `      <div class="ab-lux__slide${i === 0 ? ' is-active' : ''}" data-slide="${i}" role="group" aria-roledescription="slide" aria-label="${i + 1} of ${SLIDES.length}: ${esc(s.tab)}"${i === 0 ? '' : ' hidden'}>
        <${h} class="ab-lux__title">${esc(s.title)}</${h}>
        <p class="ab-lux__lead">${esc(s.lead)}</p>
        <div class="ab-lux__ctas">
          <a class="ab-lux__btn ab-lux__btn--gold" href="${s.cta[1]}">${esc(s.cta[0])}</a>
          <a class="ab-lux__btn ab-lux__btn--line" href="${(s.alt || ['Shop everything', 'collections/all.html'])[1]}">${esc((s.alt || ['Shop everything'])[0])}</a>
        </div>
      </div>`;
};

const HERO = `<section class="ab-lux" data-ab-hero data-ab-slider aria-roledescription="carousel" aria-label="Shop by range">
  <div class="ab-lux__media" aria-hidden="false">
${SLIDES.map(shot).join('\n')}
  </div>
  <div class="ab-lux__inner container--large">
    <div class="ab-lux__copy">
      <span class="ab-lux__rule" aria-hidden="true"></span>
${SLIDES.map(slide).join('\n')}
      <ul class="ab-lux__facts">
        <li>${said('returns')}</li>
        <li>${said('tax')}</li>
        <li>Card, Apple Pay or Google Pay</li>
      </ul>
    </div>
  </div>
  <div class="ab-lux__tabs-wrap container--large">
    <div class="ab-lux__tabs" role="group" aria-label="Choose a range">
${SLIDES.map((s, i) => `      <button class="ab-lux__tab${i === 0 ? ' is-active' : ''}" type="button" data-slide="${i}" aria-pressed="${i === 0}"><span class="ab-lux__bar" aria-hidden="true"></span>${esc(s.tab)}</button>`).join('\n')}
    </div>
    <button class="ab-lux__pause" type="button" aria-pressed="false" aria-label="Pause the slideshow"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path class="ab-lux__pause-i" d="M4 3h3v10H4zM9 3h3v10H9z" fill="currentColor"/><path class="ab-lux__play-i" d="M5 3l8 5-8 5z" fill="currentColor"/></svg></button>
  </div>
</section>`;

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
console.log(`hero: slider (${SLIDES.length} slides) ${next !== html ? 'written' : 'unchanged'}`);
