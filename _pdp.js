// Product pages built on the theme template (products/*.html with <product-page>): make them read like
// the newer extras pages. The buy box keeps only what you need to buy; the long description and the
// FAQs move to a full-width "About this product" / "Questions" section under the photos; leftover promo
// codes, coloured subtitle text and the share links (which still pointed at the old store) go.
// The desktop gallery becomes one photo with arrows and thumbnails (modern/pdp.js + modern/pdp.css).
// Idempotent. Run by _clean.js; or directly: node _pdp.js
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const DIR = path.join(ROOT, 'products');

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

function cleanBuyBox(s) {
  // placeholder promo codes (there is no real code)
  s = s.replace(/<p>🔖 <strong>Exclusive Entryway Offer<\/strong>[\s\S]*?<\/p>/g, '');
  s = s.replace(/<span\s+class="product__subtitle[^"]*"\s+style="[^"]*"\s*>\s*<p>✨ Enter code <strong>YOURCODE<\/strong>[\s\S]*?<\/p>\s*<\/span>/g, '');
  // other wordings of the same placeholder: "Exclusive ... Offer / Use code **YOURCODE**" after the tax line,
  // "Wardrobe Exclusive Offer ... Use code: YOURCODE", and a subtitle span "Apply code YOURCODE"
  s = s.replace(/<p>🔖 <strong>Exclusive [^<]*Offer<\/strong>(?:(?!<\/p>)[\s\S])*?YOURCODE(?:(?!<\/p>)[\s\S])*<\/p>/g, '');
  s = s.replace(/<p>🎁 <strong>Wardrobe Exclusive Offer<\/strong><\/p><p>Unlock your special price at checkout\.<\/p><p>Use code:\s*<strong>YOURCODE<\/strong><\/p>(?:<p><\/p>)?/g, '');
  s = s.replace(/<span\s+class="product__subtitle[^"]*"\s+style="[^"]*"\s*>\s*<p>(?:(?!<\/p>)[\s\S])*?YOURCODE(?:(?!<\/p>)[\s\S])*<\/p>\s*<\/span>/g, '');
  // red / green inline text colours on the subtitles: the stylesheet sets one calm colour instead
  s = s.replace(/(<span\s+class="product__subtitle[^"]*"\s+style=")([^"]*)"/g, (m, a, style) => a + style.replace(/\s*color:\s*#[0-9a-fA-F]{3,6};?/g, '') + '"');
  // visible titles: drop the SEO tail (" | Storage Organiser – Easy Deco Home", " | Easy Deco Home")
  const tail = /\s*\|\s*(?:[^<|]*?\s+–\s+)?Easy Deco Home(?=\s*<)/g;
  s = s.replace(/(<h1 class="product__title[^>]*>)([\s\S]*?)(<\/h1>)/, (m, a, t, b) => a + t.replace(tail, '') + b);
  s = s.replace(/(class="sticky-add-to-cart__title[^>]*>)([\s\S]*?)(<\/)/g, (m, a, t, b) => a + t.replace(tail, '') + b);
  return s;
}

function moveDetails(s) {
  if (s.includes('class="abx-pdp-more')) return s; // already moved on an earlier run
  const ts = s.indexOf('<div class="product-text');
  if (ts < 0) return s;
  const te = balancedDivEnd(s, ts);
  let text = s.slice(ts, te);
  const toggles = (text.match(/<toggle-tab\b[\s\S]*?<\/toggle-tab>/g) || []).filter((t) => !/YOURCODE/.test(t))
    .map((t) => t.replace(/(<span\s+class="toggle__title"[^>]*>)\s*(?:❓|❔|💬)\s*/, '$1'));
  text = text.replace(/<toggle-tab\b[\s\S]*?<\/toggle-tab>/g, '');
  let desc = '';
  const ds = text.indexOf('<div class="product__description');
  if (ds >= 0) {
    const de = balancedDivEnd(text, ds);
    desc = text.slice(ds, de);
    text = text.slice(0, ds) + text.slice(de);
  }
  const ss = text.indexOf('<div class="product-sharing"');
  if (ss >= 0) text = text.slice(0, ss) + text.slice(balancedDivEnd(text, ss));
  if (!toggles.length && !desc) return s;
  const section = `<!-- abx-pdp: details moved out of the buy box by _pdp.js -->
<section class="abx-pdp-more container container--large" aria-label="Product details">
  ${desc ? `<div class="abx-pdp-more__about">
    <h2>About this product</h2>
    ${desc}
  </div>` : ''}
  ${toggles.length ? `<div class="abx-pdp-more__faq">
    <h2>Questions</h2>
    ${toggles.join('')}
  </div>` : ''}
</section>`;
  s = s.slice(0, ts) + text + s.slice(te);
  const pe = s.indexOf('</product-page>');
  if (pe < 0) return s;
  // after the theme's container that wraps <product-page>
  const after = s.indexOf('</div>', pe) + '</div>'.length;
  return s.slice(0, after) + '\n' + section + s.slice(after);
}

function assets(s) {
  s = s.replace(/\n?<!-- abx-pdp-assets -->[\s\S]*?<!-- \/abx-pdp-assets -->/g, '');
  s = s.replace(/<\/head>/i, '<!-- abx-pdp-assets --><link rel="stylesheet" href="../modern/pdp.css"><!-- /abx-pdp-assets -->\n</head>');
  return s.replace(/<\/body>(?![\s\S]*<\/body>)/i, '<!-- abx-pdp-assets --><script src="../modern/pdp.js" defer></script><!-- /abx-pdp-assets -->\n</body>');
}

let changed = 0, pages = 0;
for (const f of fs.readdirSync(DIR).filter((f) => f.endsWith('.html'))) {
  const file = path.join(DIR, f);
  const before = fs.readFileSync(file, 'utf8');
  if (!before.includes('<product-page')) continue; // extras pages already use the newer layout
  pages++;
  const after = assets(moveDetails(cleanBuyBox(before)));
  if (after !== before) { fs.writeFileSync(file, after, 'utf8'); changed++; }
  if (/YOURCODE/.test(after.replace(/<script\b[\s\S]*?<\/script>/g, ''))) console.log(`  note: YOURCODE still visible in ${f}`);
}
console.log(`pdp: ${pages} theme product pages, ${changed} changed`);
