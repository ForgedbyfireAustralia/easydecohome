// Review moderation (reviews.json) for the Judge.me reviews that came with the old store's product
// pages: removes the listed reviews, repeated copies and Amazon-hosted photos, restores apostrophes
// lost to bad encoding, and makes the star badge, count and rating match what is left. Also drops
// the hidden Judge.me data copies of the reviews (its JSON was already broken, and it repeated every
// removed review and photo) and its Google review data, which still named the old store's product.
// Runs after _copyfixes.js in _clean.js. Idempotent. Usage: node _reviews.js
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const CFG = JSON.parse(fs.readFileSync(path.join(ROOT, 'reviews.json'), 'utf8'));
const REMOVE = new Set(Object.keys(CFG.remove || {}));
const DIR = path.join(ROOT, 'products');
const REV = /<div class='jdgm-rev jdgm-divider-top'[^>]*data-review-id='([^']+)'/g;

// end of the <div> that starts at i
function elementEnd(h, i) {
  const re = /<div\b|<\/div>/g;
  re.lastIndex = i;
  let depth = 0, m;
  while ((m = re.exec(h))) {
    depth += m[0] === '</div>' ? -1 : 1;
    if (depth === 0) return m.index + 6;
  }
  throw new Error('reviews: unbalanced review markup');
}
const text = (s) => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

function moderate(html) {
  const out = [];
  let last = 0;
  const seen = new Set();
  const kept = [];
  let removed = 0, photos = 0;
  for (const m of html.matchAll(REV)) {
    if (m.index < last) continue;
    const end = elementEnd(html, m.index);
    let el = html.slice(m.index, end);
    out.push(html.slice(last, m.index));
    last = end;
    const id = m[1];
    const author = text((el.match(/class='jdgm-rev__author'>([\s\S]*?)<\/span>/) || [])[1] || '');
    const body = text((el.match(/class='jdgm-rev__body'>([\s\S]*?)<\/div>/) || [])[1] || '');
    const key = author + '|' + body;
    if (REMOVE.has(id.slice(0, 8)) || (CFG.removeDuplicates && seen.has(key))) { removed++; continue; }
    seen.add(key);
    if (CFG.removeAmazonPhotos) {
      el = el.replace(/\s*<a class='jdgm-rev__pic-link[^>]*href='https:\/\/m\.media-amazon\.com\/[^']*'[^>]*>[\s\S]*?<\/a>/g, () => { photos++; return ''; });
    }
    // "it��s" (an apostrophe lost to bad encoding) -> "it’s"
    if (CFG.repairApostrophes) el = el.replace(/([A-Za-z])��([A-Za-z])/g, '$1’$2');
    if (/�/.test(el)) throw new Error(`reviews: review ${id.slice(0, 8)} still has garbled text: add it to reviews.json`);
    kept.push({ id, score: Number((el.match(/data-score='(\d)'/) || [])[1]) });
    out.push(el);
  }
  out.push(html.slice(last));
  return { html: out.join(''), kept, removed, photos };
}

const stars = (avg) => [1, 2, 3, 4, 5].map((i) => `<span class='jdgm-star ${avg >= i - 0.25 ? 'jdgm--on' : avg >= i - 0.75 ? 'jdgm--half' : 'jdgm--off'}'></span>`).join('');

// pass 1: moderate every product page
const pages = [];
const allKept = new Map();
let removedTotal = 0, photosTotal = 0;
for (const f of fs.readdirSync(DIR).filter((x) => x.endsWith('.html'))) {
  const file = path.join(DIR, f);
  const before = fs.readFileSync(file, 'utf8');
  if (!/jdgm-/.test(before)) continue;
  const r = moderate(before);
  removedTotal += r.removed; photosTotal += r.photos;
  for (const k of r.kept) allKept.set(k.id, k.score);
  pages.push({ file, before, ...r });
}
const shopCount = allKept.size;
const shopAvg = shopCount ? [...allKept.values()].reduce((a, b) => a + b, 0) / shopCount : 0;

// pass 2: counts, badges and the hidden data copies
let changed = 0;
for (const p of pages) {
  let html = p.html;
  const n = p.kept.length;
  const avg = n ? p.kept.reduce((a, k) => a + k.score, 0) / n : 0;
  const a2 = avg.toFixed(2);
  // the hidden data copies of every review (and its Google review data naming the old product)
  html = html.replace(/<div class='jdgm-review-widget-data-json'[^>]*>\s*<\/div>/g, '');
  html = html.replace(/<script type="application\/ld\+json" class="jdgm-server-jld">[\s\S]*?<\/script>/g, '');
  // star badge by the product title
  html = html.replace(/(<div style='display:none' class='jdgm-prev-badge') data-average-rating='[^']*' data-number-of-reviews='\d+'/g, `$1 data-average-rating='${a2}' data-number-of-reviews='${n}'`);
  html = html.replace(/(<span class='jdgm-prev-badge__stars' data-score=')[^']*('[^>]*>)\s*(?:<span class='jdgm-star[^']*'><\/span>)+/g, `$1${a2}$2 ${stars(avg)}`);
  html = html.replace(/(<span class='jdgm-prev-badge__text'>)\s*\d+ reviews?\s*(<\/span>)/g, `$1 ${n} review${n === 1 ? '' : 's'} $2`);
  // the review widget's shop-wide figures
  html = html.replace(/data-shop-average-rating="[^"]*" data-shop-review-count="\d+"/g, `data-shop-average-rating="${shopAvg.toFixed(2)}" data-shop-review-count="${shopCount}"`);
  if (html !== p.before) { fs.writeFileSync(p.file, html, 'utf8'); changed++; }
}
console.log(`reviews: ${pages.length} product pages, ${removedTotal} reviews and ${photosTotal} Amazon photos removed, ${shopCount} distinct reviews kept, ${changed} file writes`);
