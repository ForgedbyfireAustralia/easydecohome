// Post-process the mirrored pages: strip third-party apps and analytics that
// would phone home to the real store (Klaviyo signups, Clarity, Shopify chat,
// web pixels, Shop login, region blocker) and inject the modern/ override
// layer. Idempotent. Usage: node _clean.js
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;

const DROP_APPS = [
  'bm-country-blocker-ip-blocker',
  'coupon-x-discount-code-pop-up',
  'inbox',
  'klaviyo-email-marketing-sms',
  'microsoft-clarity',
  'searchanise-search-filter',
];
const DROP_SCRIPT = [
  /\/checkouts\/internal\/preloads\.js/,
  /wpmLoader/,
  /<script class="analytics">/,
  /shopify-perf-kit/,
  /shop-js\/modules\/v2\/loader/,
  /window\.Shopify\.featureAssets\['shop-js'\]/,
  /web-components\/(chat|account)\.js/,
  /static\.klaviyo\.com|clarity\.ms|searchanise|coupon-x|coupon-app-public/,
  /storefront\/origin_trials/,
];

function pages(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== 'assets' && e.name !== 'node_modules') out.push(...pages(p)); }
    else if (e.name.endsWith('.html')) out.push(p);
  }
  return out;
}

let total = 0;
for (const file of pages(ROOT)) {
  let html = fs.readFileSync(file, 'utf8');
  const before = html.length;
  for (const app of DROP_APPS) {
    const re = new RegExp(`<!-- BEGIN app block: shopify://apps/${app}/[\\s\\S]*?<!-- END app block -->`, 'g');
    html = html.replace(re, `<!-- removed app block: ${app} -->`);
  }
  html = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, (tag) => (DROP_SCRIPT.some((re) => re.test(tag)) ? '' : tag));
  html = html.replace(/<shopify-chat\b[\s\S]*?<\/shopify-chat>/g, '');

  // modern + conversion layer (modern/modern.css, modern/modern.js), loaded after the theme
  html = html.replace(/\n?<!-- ab-modern -->[\s\S]*?<!-- \/ab-modern -->/g, '');
  const up = path.relative(path.dirname(file), ROOT).split(path.sep).filter(Boolean).map(() => '..').join('/');
  const pre = up ? up + '/' : '';
  html = html.replace(/<\/head>/i, `<!-- ab-modern --><link rel="stylesheet" href="${pre}modern/modern.css"><!-- /ab-modern -->\n</head>`);
  html = html.replace(/<\/body>(?![\s\S]*<\/body>)/i, `<!-- ab-modern --><script src="${pre}modern/modern.js" defer></script><!-- /ab-modern -->\n</body>`);
  if (html.length !== before) { fs.writeFileSync(file, html, 'utf8'); total++; }
  console.log(`${path.relative(ROOT, file).padEnd(70)} -${before - html.length} bytes`);
}
console.log(`\ncleaned ${total} pages`);

// extra products (extras/*.json) are rebuilt from the cleaned template every run
require('./_addproduct.js');

// then strip the original store's branding everywhere (debrand.json)
require('./_debrand.js');

// and localise for Australia, with the New Zealand page and AU/NZ switch (locale.json)
require('./_localise.js');

// what the store sells: removed products, cards and options; added options (storefront.json)
require('./_storefront.js').run();

// and the store's own cart + Airwallex checkout (data/products.json, cart.html, checkout.html)
require('./_checkout.js');

// and the luxury homepage hero (modern/hero.css)
require('./_hero.js');

// and the homepage banners, 'Shop by category' and 'Shop the range' (homepage.json)
require('./_homepage.js');

// then swap in our own product photos and mark ours/old for the image check (ourimages.json)
require('./_ourimages.js');

// theme product pages: short buy box, details + FAQs below, desktop photo viewer (modern/pdp.*)
require('./_pdp.js');

// the main menu on every page: department bar on desktop, grouped drawer on phones (nav.json)
require('./_nav.js');

// the owner's real A$ prices (prices.json) on every price shown for those products
require('./_realprices.js');

// last: the store's own policy pages and footer policy links (policies.json), so no earlier
// step rewrites the policy text
require('./_policies.js');
// FAQ, contact block, footer email line, spelling and LED wording that must match the policies
require('./_copyfixes.js');
// review moderation (reviews.json)
require('./_reviews.js');

// and finally: old-store traces in page data, comments and descriptions, canonical links, and the
// collection filters' starting values (_scrub.js)
require('./_scrub.js');

// the owner's Meta Pixel in every page's <head> (_pixel.js)
require('./_pixel.js');
