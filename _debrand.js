// Remove the original store's branding from every page of the clone, keeping
// the layout, theme, styling layer and products. Settings live in debrand.json.
//   - visible text + alt/title/aria-label/placeholder/meta text: brand name -> store name
//     (or dropped where it prefixes a product name), promo codes -> placeholder,
//     support email / domain -> placeholders
//   - header logo image -> text wordmark; favicon and brand share image removed
//   - social-media icon blocks and WhatsApp links removed; links to the original
//     site's unmirrored pages neutralised
//   - images with the logo baked in (debrand.json brandedImages) removed
// Scripts, styles and asset URLs are left alone (not visible, and the theme needs them).
// Idempotent. Run by _clean.js after _addproduct.js; or directly: node _debrand.js
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'debrand.json'), 'utf8'));
const S = cfg.storeName;
const BRANDED = new Set(cfg.brandedImages);

const B = '(?:ANTBOX|AntBox|Antbox|ANT BOX)[®™]?';
const rx = (src, flags = 'g') => new RegExp(src, flags);

function swapText(t) {
  if (!/antbox|ant box|quickfold/i.test(t)) return t;
  return t
    .replace(/\bQuick\s?Fold\b[®™]?\s*/gi, '') // the original store's product-line name
    .replace(/support@antboxstorage\.com/gi, cfg.email)
    .replace(/(?:https?:\/\/)?(?:www\.)?antboxstorage\.com/gi, cfg.domain)
    .replace(/\bANTBOX([A-Z]{2,})\b/g, cfg.promoCode)
    .replace(/\bantbox-([a-z0-9-]+)/gi, (m, s) => s.replace(/-/g, ' '))
    .replace(rx(`\\bAbout ${B}`), 'About Us')
    .replace(rx(`\\b${B}\\s+(?:Official U\\.?S\\.? Store|Official|Storage Solutions|Store|Original)\\b`), S)
    .replace(rx(`\\b(the|The|our|Our|this|This|your|Your)\\s+${B}\\s+`), '$1 ')
    .replace(rx(`\\b${B}\\s+(?=[A-Z0-9])`), '')
    .replace(rx(`\\b${B}(?=\\s+[a-z])`), S)
    .replace(rx(`\\b${B}`, 'gi'), S);
}

const TEXT_ATTRS = /^(alt|title|aria-label|placeholder|data-title|data-alt)$/i;

function swapTag(tag) {
  // meta text (description, og:/twitter: title & description, site_name)
  if (/^<meta\b/i.test(tag)) {
    if (/(og:image|twitter:image)/i.test(tag)) return /IMG_20260312_160154|logo/i.test(tag) ? '' : tag;
    return tag.replace(/(\scontent=")([^"]*)"/i, (m, a, v) => {
      if (/^https?:\/\/(www\.)?antboxstorage\.com/i.test(v)) return a + v.replace(/^https?:\/\/(www\.)?antboxstorage\.com/i, 'https://' + cfg.domain) + '"';
      return /^(https?:|\.\.?\/|assets\/)/.test(v) ? m : a + swapText(v) + '"';
    });
  }
  return tag.replace(/(\s)([a-z-]+)="([^"]*)"/gi, (m, sp, attr, val) => {
    if (TEXT_ATTRS.test(attr)) return `${sp}${attr}="${swapText(val)}"`;
    // review-widget JSON carries product names the widget can display
    if (/^data-jdgm-/i.test(attr)) return `${sp}${attr}="${swapText(val.replace(/(?:https?:\/\/)?(?:www\.)?antboxstorage\.com/gi, cfg.domain))}"`;
    if (/^href$/i.test(attr)) {
      if (/^mailto:support@antboxstorage\.com/i.test(val)) return `${sp}href="mailto:${cfg.email}"`;
      if (/^https?:\/\/(www\.)?antboxstorage\.com/i.test(val)) return `${sp}href="#"`;
    }
    return m;
  });
}

// index of `needle` outside <script> blocks (product JSON mentions media ids too)
function visibleIndexOf(html, needle) {
  let i = html.indexOf(needle);
  while (i >= 0) {
    if (html.lastIndexOf('<script', i) <= html.lastIndexOf('</script>', i)) return i;
    i = html.indexOf(needle, i + needle.length);
  }
  return -1;
}
// start of the nearest enclosing <div ...> before `i` whose opening tag matches `re`
function lastOpenDiv(html, i, re) {
  let pos = i;
  while ((pos = html.lastIndexOf('<div', pos - 1)) >= 0) {
    const tag = html.slice(pos, html.indexOf('>', pos) + 1);
    if (re.test(tag) && balancedDivEnd(html, pos) > i) return pos;
    if (pos === 0) break;
  }
  return -1;
}
// end index (exclusive) of the <div> element opening at `start`, counting nested divs
function balancedDivEnd(html, start) {
  const re = /<\/?div\b[^>]*>/g;
  re.lastIndex = start;
  let depth = 0, m;
  while ((m = re.exec(html))) {
    depth += m[0][1] === '/' ? -1 : 1;
    if (depth === 0) return re.lastIndex;
  }
  return html.length;
}
// path (relative to the page) of the largest mirrored size of a replacement image
const FILES_DIR = path.join(ROOT, 'assets', 'www.antboxstorage.com', 'cdn', 'shop', 'files');
function replacementPath(baseName, file) {
  const stem = baseName.replace(/\.\w+$/, '');
  const cands = fs.readdirSync(FILES_DIR).filter((f) => f.startsWith(stem + '__') || f === baseName);
  if (!cands.length) return null;
  cands.sort((a, b) => fs.statSync(path.join(FILES_DIR, b)).size - fs.statSync(path.join(FILES_DIR, a)).size);
  return path.relative(path.dirname(file), path.join(FILES_DIR, cands[0])).split(path.sep).join('/');
}

function processHtml(html, file) {
  const stats = { images: 0 };

  // 1. structure-level removals
  html = html.replace(/<div class="social-icons"[\s\S]*?<\/div>/g, '');
  html = html.replace(/<a\b[^>]*href="https:\/\/wa\.me\/[^"]*"[\s\S]*?<\/a>/g, '');
  html = html.replace(/<link rel="shortcut icon"[^>]*>/gi, '<link rel="icon" href="data:,">');
  html = html.replace(/<img\b[^>]*logo_9b41784a[^>]*>/g, `<span class="ab-wordmark">${S}</span>`);

  // 2a. sections that only exist to show a branded video (debrand.json removeSections)
  for (const suffix of cfg.removeSections || []) {
    const m = html.match(new RegExp(`<div id="shopify-section-[^"]*__${suffix}"`));
    if (m) { const s = html.indexOf(m[0]); html = html.slice(0, s) + html.slice(balancedDivEnd(html, s)); stats.videos = (stats.videos || 0) + 1; }
  }
  // 2b. branded videos: drop the gallery slide or slideshow slide holding them, else just the
  //     video player element (never a whole section: a product page's main section holds videos too)
  for (const id of cfg.brandedVideos || []) {
    for (let guard = 0; guard < 20; guard++) {
      const i = visibleIndexOf(html, id);
      if (i < 0) break;
      let start = [
        lastOpenDiv(html, i, /^<div\s+id="FeaturedMedia-[^"]*"[^>]*data-product-media-type="video"/),
        lastOpenDiv(html, i, /^<div\b[^>]*class="[^"]*\bjs-slider-item\b/),
      ].find((s) => s >= 0);
      let end = start === undefined ? -1 : balancedDivEnd(html, start);
      if (start === undefined) {
        const vc = html.lastIndexOf('<video-component', i);
        const vcEnd = vc < 0 ? -1 : html.indexOf('</video-component>', vc);
        const v = html.lastIndexOf('<video', i);
        const vEnd = v < 0 ? -1 : html.indexOf('</video>', v);
        if (vc >= 0 && vcEnd > i) { start = vc; end = vcEnd + '</video-component>'.length; }
        else if (v >= 0 && vEnd > i) { start = v; end = vEnd + '</video>'.length; }
        else break;
      }
      html = html.slice(0, start) + html.slice(end);
      stats.videos = (stats.videos || 0) + 1;
    }
  }

  // 2b. branded images with a replacement: point them at the clean photo
  const base = (u) => u.split('/').pop().split('?')[0].replace(/__[0-9a-f]{8}(\.\w+)$/, '$1');
  html = html.replace(/<img\b[\s\S]*?>/g, (img) => {
    const m = img.match(/\ssrc="([^"]+)"/);
    const rep = m && (cfg.replaceImages || {})[base(m[1])];
    if (!rep) return img;
    const to = replacementPath(rep, file);
    return to ? img.replace(/\ssrc="[^"]+"/, ` src="${to}"`).replace(/\ssrcset="[^"]*"/, '') : img;
  });

  // 2c. branded images: drop the gallery slide, else the image's <figure>, else the <img>
  const isBranded = (tag) => { const m = tag.match(/\ssrc="([^"]+)"/); return m && BRANDED.has(base(m[1])); };
  html = html.replace(/<div\s+id="FeaturedMedia-[^"]*"[^>]*data-product-media-type="image"[\s\S]*?<\/div>/g, (block) => {
    const img = block.match(/<img\b[^>]*>/);
    if (img && isBranded(img[0])) { stats.images++; return ''; }
    return block;
  });
  html = html.replace(/<figure\b[^>]*>[\s\S]*?<\/figure>/g, (fig) => {
    const img = fig.match(/<img\b[\s\S]*?>/);
    if (img && isBranded(img[0])) { stats.images++; return ''; }
    return fig;
  });
  html = html.replace(/<img\b[\s\S]*?>/g, (img) => {
    if (isBranded(img)) { stats.images++; return ''; }
    return img;
  });
  // the theme sizes background images with an inline script that looks the image
  // up by id; drop the script when its image was removed (else: null.offsetWidth)
  html = html.replace(/<script>\s*rbi\.push\(document\.getElementById\('([^']+)'\)\);\s*rbiSetSize\(document\.getElementById\('\1'\)\);\s*<\/script>/g,
    (m, id) => (html.includes(`id="${id}"`) ? m : ''));
  // then mark rich-text image columns left empty, so CSS can let the text span the panel
  html = html.replace(/<div\s+class="(\s*rich-text__image\s*)"([^>]*)>\s*<\/div>/g, '<div class="$1 ab-empty"$2></div>');

  // 3. text + tag attributes, skipping script/style/comments
  const parts = html.split(/(<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>|<!--[\s\S]*?-->|<[^>]+>)/);
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (!p || /^<(script|style)\b/i.test(p) || p.startsWith('<!--')) continue;
    parts[i] = p.startsWith('<') ? swapTag(p) : swapText(p);
  }
  html = parts.join('');
  return { html, stats };
}

function pages(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return ['assets', 'modern', 'extras', 'node_modules'].includes(e.name) ? [] : pages(p);
    return e.name.endsWith('.html') && !e.name.startsWith('_') ? [p] : [];
  });
}

let changed = 0, images = 0, videos = 0;
const leftovers = [];
for (const f of pages(ROOT)) {
  const before = fs.readFileSync(f, 'utf8');
  const { html, stats } = processHtml(before, f);
  images += stats.images;
  videos += stats.videos || 0;
  if (html !== before) { fs.writeFileSync(f, html, 'utf8'); changed++; }
  // visible-text check: anything brand-like left outside scripts/styles/URLs?
  const visible = html.replace(/<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>|<!--[\s\S]*?-->/g, '')
    .replace(/<[^>]+>/g, (tag) => (tag.match(/\s(alt|title|aria-label|placeholder|content)="(?!https?:|\.\.?\/|assets\/)[^"]*"/gi) || []).join(' '));
  const hit = visible.match(/.{0,40}(antbox|ant box|quickfold).{0,40}/i);
  if (hit) leftovers.push(path.relative(ROOT, f) + ': ' + hit[0].replace(/\s+/g, ' '));
}
console.log(`debrand: ${changed} pages changed, ${images} branded images and ${videos} branded videos removed`);
if (leftovers.length) console.log('  still visible:\n  ' + leftovers.slice(0, 15).join('\n  '));
