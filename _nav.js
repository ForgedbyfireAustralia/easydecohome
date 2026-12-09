// Main menu on every page, from nav.json. Replaces the theme's single "Mega menu" dropdown:
//   - desktop: a department bar across the page (.abx-nav) in the header's bottom row; items with
//     children open a small panel (image tiles for departments, a link list for Help)
//   - phones: the menu drawer's <mobile-navigation> becomes grouped, expandable sections (.abx-mnav)
// No ids and no theme classes (.site-nav), because the theme's sticky header copies this markup and
// its script resizes anything called .site-nav. Behaviour: modern/modern.js (initNav). Styles:
// modern/nav.css. Idempotent. Run by _clean.js; or directly: node _nav.js
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const NAV = JSON.parse(fs.readFileSync(path.join(ROOT, 'nav.json'), 'utf8'));
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const CHEVRON = '<svg class="abx-nav__chev" viewBox="0 0 12 7" width="12" height="7" aria-hidden="true"><path d="M1 1l5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>';

function pages(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return ['assets', 'modern', 'extras', 'node_modules', '_originals', 'netlify', 'data', 'tests', 'checkout'].includes(e.name) ? [] : pages(p);
    return e.name.endsWith('.html') ? [p] : [];
  });
}

// the element that starts at `start` (an opening tag) and its matching close, by tag name
function elementEnd(html, start, tag) {
  const re = new RegExp(`<\\/?${tag}\\b[^>]*>`, 'g');
  re.lastIndex = start;
  let depth = 0, m;
  while ((m = re.exec(html))) {
    depth += m[0][1] === '/' ? -1 : 1;
    if (depth === 0) return re.lastIndex;
  }
  return -1;
}

function desktop(up, current) {
  const link = (href) => up + href;
  const here = (href) => (href === current ? ' aria-current="page"' : '');
  const items = NAV.items.map((it) => {
    if (!it.children) return `<li class="abx-nav__item"><a class="abx-nav__link" href="${link(it.href)}"${here(it.href)}>${esc(it.label)}</a></li>`;
    const tiles = it.children.map((c) => `<li><a class="abx-nav__tile" href="${link(c.href)}"${here(c.href)}><img src="${link(c.image)}" alt="" width="160" height="192" loading="lazy"><span>${esc(c.label)}</span></a></li>`).join('');
    return `<li class="abx-nav__item abx-nav__item--has-panel"><button class="abx-nav__link" type="button" aria-expanded="false">${esc(it.label)}${CHEVRON}</button><div class="abx-nav__panel"><ul class="abx-nav__tiles">${tiles}</ul></div></li>`;
  }).join('');
  const help = NAV.help.map((h) => `<li><a href="${link(h.href)}"${here(h.href)}>${esc(h.label)}</a></li>`).join('');
  return `<nav class="abx-nav" aria-label="Main"><ul class="abx-nav__list">${items}<li class="abx-nav__item abx-nav__item--has-panel abx-nav__item--end"><button class="abx-nav__link" type="button" aria-expanded="false">Help${CHEVRON}</button><div class="abx-nav__panel abx-nav__panel--list"><ul class="abx-nav__help">${help}</ul></div></li></ul></nav>`;
}

function mobile(up, current) {
  const link = (href) => up + href;
  const here = (href) => (href === current ? ' aria-current="page"' : '');
  const rows = NAV.items.map((it) => {
    if (!it.children) return `<li><a class="abx-mnav__row" href="${link(it.href)}"${here(it.href)}>${esc(it.label)}</a></li>`;
    const open = it.children.some((c) => c.href === current) ? ' open' : '';
    const kids = it.children.map((c) => `<li><a class="abx-mnav__sub" href="${link(c.href)}"${here(c.href)}><img src="${link(c.image)}" alt="" width="48" height="58" loading="lazy"><span>${esc(c.label)}</span></a></li>`).join('');
    return `<li><details class="abx-mnav__group"${open}><summary class="abx-mnav__row">${esc(it.label)}${CHEVRON}</summary><ul class="abx-mnav__subs">${kids}</ul></details></li>`;
  }).join('');
  const help = NAV.help.map((h) => `<li><a href="${link(h.href)}"${here(h.href)}>${esc(h.label)}</a></li>`).join('');
  return `<nav class="abx-mnav" aria-label="Main"><ul class="abx-mnav__list">${rows}</ul><div class="abx-mnav__help"><h2>Help</h2><ul>${help}</ul></div></nav>`;
}

let changed = 0, missing = 0;
for (const file of pages(ROOT)) {
  const before = fs.readFileSync(file, 'utf8');
  const rel = path.relative(ROOT, file).split(path.sep).join('/');
  const up = rel.includes('/') ? '../'.repeat(rel.split('/').length - 1) : '';
  let html = before;

  // desktop: the theme's classic menu, or our bar from an earlier run
  const d = html.search(/<div class="site-nav style--classic">|<nav class="abx-nav"/);
  if (d >= 0) {
    const isOurs = html.startsWith('<nav', d);
    const end = elementEnd(html, d, isOurs ? 'nav' : 'div');
    if (end > 0) html = html.slice(0, d) + desktop(up, rel) + html.slice(end);
  } else missing++;

  // phones: the drawer's <mobile-navigation>, or ours
  const m = html.search(/<mobile-navigation>|<nav class="abx-mnav"/);
  if (m >= 0) {
    const isOurs = html.startsWith('<nav', m);
    const end = isOurs ? elementEnd(html, m, 'nav') : html.indexOf('</mobile-navigation>', m) + '</mobile-navigation>'.length;
    if (end > m) html = html.slice(0, m) + mobile(up, rel) + html.slice(end);
  }

  if (html !== before) { fs.writeFileSync(file, html, 'utf8'); changed++; }
}
console.log(`nav: ${changed} pages updated${missing ? `, ${missing} without a header menu` : ''}`);
