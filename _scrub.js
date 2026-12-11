// Last build step: removes what the earlier steps leave for search engines and page-source readers,
// and makes the collection filters start from the store's own data. Idempotent. Run by _clean.js
// after _policies.js; or directly: node _scrub.js
//   - structured data (<script type="application/ld+json">): the site and organisation are
//     Easy Deco Home at https://easydecohome.com.au; breadcrumbs point at this site; product data
//     is rebuilt from data/products.json with the owner's real A$ prices only (options without a
//     real price get no offer), and removed from pages whose data belongs to another product
//   - the old store's name left in script config (merchantName) and single-quoted review-widget
//     attributes (data-product-title='ANTBOX ...')
//   - HTML comments naming the old store or its address
//   - contact email: hello@ -> debrand.json "email"
//   - canonical links that point at "#" or a relative file -> the page's https address
//   - US-only claims in meta descriptions ("fast US shipping", "Official", "at storage")
//   - product and collection names shown on the page keep no "| ... Easy Deco Home" tail
//   - collection filters: price range in A$ up to the dearest product shown, real in-stock
//     counts, and only the sort orders the page can do (modern/modern.js filters in the browser)
'use strict';
const fs = require('fs');
const path = require('path');
const { sourceJsonText } = require('./_productsource.js');

const ROOT = __dirname;
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'debrand.json'), 'utf8'));
const S = cfg.storeName;
const SITE = 'https://' + cfg.domain;
const CAT = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'products.json'), 'utf8')).products;
const BY_HANDLE = new Map(Object.values(CAT).map((p) => [p.handle, p]));
const OLD = /(?:https?:\\?\/\\?\/)?(?:www\.)?antboxstorage\.com/gi;

function pages(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return ['assets', 'modern', 'extras', 'node_modules', '_originals', 'tests', 'netlify', 'checkout', 'data'].includes(e.name) ? [] : pages(p);
    return e.name.endsWith('.html') && !e.name.startsWith('_') ? [p] : [];
  });
}

const brandless = (t) => String(t)
  .replace(/\s*\|\s*ANTBOX[®™]?\s*/g, '')
  .replace(/\bANTBOX[®™]?\s+(?=[A-Z0-9])/g, '')
  .replace(/\bANTBOX[®™]?/gi, S);
const pageUrl = (rel) => {
  const p = rel.split(path.sep).join('/').replace(/\.html$/, '');
  return SITE + '/' + (p === 'index' ? '' : p);
};
const absAsset = (src) => {
  const clean = String(src || '').replace(/^(\.\.\/)+/, '').replace(/^\//, '').replace(/[&?]width=\d+$/, '');
  return clean && fs.existsSync(path.join(ROOT, decodeURI(clean))) ? SITE + '/' + clean : null;
};
const descOf = (html) => {
  const m = html.match(/<meta name="description" content="([^"]*)"/);
  return m ? m[1].replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'") : undefined;
};

function productData(j, handle, html) {
  const p = BY_HANDLE.get(handle);
  if (!p) return null; // the page carries another product's data (old-store redirect): drop it
  // start from the old store's original data (saved by _productsource.js), not this page's
  // copy, which is already rebuilt after the first run
  const src = sourceJsonText(path.join(ROOT, 'products', handle + '.html'), html);
  try { j = src ? JSON.parse(src) : {}; } catch (e) { j = {}; }
  // pages built from a template (extras/) carry the template product's old data: don't reuse it
  const oldHandle = String(j['@id'] || '').replace(/^\/?products\//, '').replace(/[#?].*$/, '');
  if (oldHandle !== handle) j = {};
  const url = SITE + '/products/' + handle;
  // variants from the catalogue; sku and photo from the old data where it has them
  const old = new Map((j.hasVariant || [j]).map((v) => [(String(v['@id'] || '') + ' ' + String((v.offers && v.offers.url) || '')).match(/variant=(\d+)/)?.[1], v]));
  const variants = p.variants.map((cv) => {
    const v = old.get(cv.id) || {};
    const id = cv.id;
    const out = { '@type': 'Product', name: p.variants.length > 1 && cv.title ? `${p.title} - ${cv.title}` : p.title };
    if (v.sku) out.sku = v.sku;
    const img = absAsset(Array.isArray(v.image) ? v.image[0] : v.image) || absAsset(p.image);
    if (img) out.image = img;
    const price = cv.prices && cv.prices.AUD;
    if (price) {
      out.offers = {
        '@type': 'Offer', price: String(price), priceCurrency: 'AUD',
        availability: 'https://schema.org/' + (cv.available ? 'InStock' : 'OutOfStock'),
        url: /^\d+$/.test(id) ? url + '?variant=' + id : url,
      };
    }
    return out;
  });
  const out = { '@context': 'https://schema.org', '@type': 'ProductGroup', name: p.title, brand: { '@type': 'Brand', name: S }, url };
  if (j.productGroupID) out.productGroupID = j.productGroupID;
  if (j.category) out.category = j.category;
  const d = descOf(html);
  if (d) out.description = d;
  if (variants.length) out.hasVariant = variants;
  return out;
}

function fixJsonLd(html, rel) {
  const handle = rel.startsWith('products' + path.sep) ? path.basename(rel, '.html') : null;
  return html.replace(/<script type="application\/ld\+json">([\s\S]*?)<\/script>\s*/g, (all, body) => {
    let j;
    try { j = JSON.parse(body); } catch (e) { return all.replace(OLD, SITE); }
    const list = Array.isArray(j) ? j : [j];
    if (list.some((x) => x && (x['@type'] === 'WebSite' || x['@type'] === 'Organization'))) {
      j = [
        { '@context': 'https://schema.org', '@type': 'WebSite', name: S, url: SITE },
        { '@context': 'https://schema.org', '@type': 'Organization', name: S, url: SITE, email: cfg.email },
      ];
    } else if (j && j['@type'] === 'BreadcrumbList') {
      const cat = handle && BY_HANDLE.get(handle);
      const last = (j.itemListElement || [])[(j.itemListElement || []).length - 1];
      if (cat && last && last.position > 1) { last.name = cat.title; last.item = SITE + '/products/' + handle; }
      for (const it of j.itemListElement || []) {
        it.name = brandless(it.name).replace(/\s*\|\s*(?:[^|]{0,40}?\s*[–-]\s*)?Easy Deco Home\s*$/, '');
        if (it.item) it.item = String(it.item).replace(/^https?:\/\/(?:www\.)?antboxstorage\.com/i, SITE).replace(/\.html$/, '');
      }
    } else if (j && (j['@type'] === 'ProductGroup' || (j['@type'] === 'Product' && (j.offers || j.aggregateRating)))) {
      j = handle ? productData(j, handle, html) : null;
      if (!j) return '';
    } else {
      return all.replace(OLD, SITE);
    }
    return `<script type="application/ld+json">\n${JSON.stringify(j, null, 2)}\n</script>\n`;
  });
}

const US_CLAIMS = [
  [/\s*(?:,\s*|\s+(?:&amp;|&|and)\s+)(?:fast|free) US shipping/gi, ''],
  [/\s*(?:Fast|Free) US shipping[.!]?/gi, ''],
  [/^Official\s+/i, ''],
  [/\s+at storage\./gi, ` at ${S}.`],
];
function fixMeta(tag) {
  if (!/^<meta\b/i.test(tag) || !/(name|property)="(description|og:description|twitter:description)"/i.test(tag)) return tag;
  return tag.replace(/(\scontent=")([^"]*)"/i, (m, a, v) => {
    let t = v;
    for (const [re, to] of US_CLAIMS) t = t.replace(re, to);
    t = t.replace(/^(\p{Ll})/u, (c) => c.toUpperCase()).replace(/\s{2,}/g, ' ').trim();
    return a + t + '"';
  });
}

// "| Portable Organiser – Easy Deco Home" after a name shown on the page
const TAIL = /\s*\|\s*(?:[^|<>]{1,40}?\s*[–-]\s*)?Easy Deco Home\s*$/;
function fixText(t) {
  return t.replace(/1-Yr Warranty \+ US Support/g, '1-Yr Warranty');
}

function fixFacets(html) {
  const start = html.indexOf('id="main-collection-product-grid"');
  if (start < 0 || !/<price-range\b/.test(html)) return html;
  // the grid's cards: from the grid to the end of its <div>
  const open = html.lastIndexOf('<div', start);
  const re = /<\/?div\b[^>]*>/g;
  re.lastIndex = open;
  let depth = 0, end = html.length, m;
  while ((m = re.exec(html))) { depth += m[0][1] === '/' ? -1 : 1; if (depth === 0) { end = re.lastIndex; break; } }
  const grid = html.slice(open, end);
  const prices = [...grid.matchAll(/data-aud="A\$([\d,.]+)"/g)].map((x) => Number(x[1].replace(/,/g, '')));
  if (!prices.length) return html;
  const max = Math.ceil(Math.max(...prices) / 10) * 10;
  // one card per direct child of the grid
  let cards = 0, sold = 0;
  { const r = /<\/?div\b[^>]*>/g; r.lastIndex = html.indexOf('>', open) + 1; let d = 0, s = -1, x;
    while ((x = r.exec(html)) && x.index < end) {
      if (x[0][1] !== '/') { if (d === 0) s = x.index; d++; }
      else { d--; if (d === 0 && s >= 0) { cards++; if (/sold out/i.test(html.slice(s, r.lastIndex).replace(/<[^>]+>/g, ' '))) sold++; } }
      if (d < 0) break;
    } }
  let out = html.replace(/<div id="Filter-filter-v-price-[\s\S]*?(?=<div id="Filter-filter-v-|<\/form>)/g, (block) => {
    const old = (block.match(/\smax="(\d+)"/) || [])[1];
    if (!old) return block;
    return block
      .replace(new RegExp(`(\\s(?:max|placeholder|aria-valuemax)=")${old}"`, 'g'), `$1${max}"`)
      .replace(new RegExp(`(<input type="range"[^>]*value=")${old}"`, 'g'), `$1${max}"`)
      .replace(new RegExp(`(data-upper=""[^>]*aria-valuenow=")${old}("[^>]*aria-valuetext=")${old}"`, 'g'), `$1${max}$2${max}"`)
      .replace(/<span class="field__currency">\$<\/span>/g, '<span class="field__currency">A$</span>');
  });
  out = out.replace(/(<input type="checkbox"[^>]*name="filter\.v\.availability"\s+value="(1|0)"[^>]*?)(\sdisabled)?(\s*>\s*<span[^>]*>)(In stock|Out of stock) \(\d+\)/g,
    (all, inp, v, dis, mid, label) => {
      const n = v === '1' ? cards - sold : sold;
      return `${inp}${n ? '' : ' disabled'}${mid}${label} (${n})`;
    });
  // sort orders the page can actually do (no sales, relevance or date data offline)
  out = out.replace(/<select name="sort_by"[\s\S]*?<\/select>/g, (sel) => sel
    .replace(/<option value="(?:most-relevant|best-selling|created-ascending|created-descending)"[^>]*>[^<]*<\/option>/g, '')
    .replace(/\sselected="selected"/g, '')
    .replace('<option value="manual">', '<option value="manual" selected="selected">'));
  return out;
}

// text inside scripts and styles: names, emails and the old domain (not asset paths or review photos)
function scrubCode(code) {
  // never reword customer review text (it isn't ours to edit)
  if (!/antbox/i.test(code) || /reviewBody/.test(code)) return code;
  return code
    .replace(/support@antboxstorage\.com/gi, cfg.email)
    .replace(/antbox-storage\.myshopify\.com/gi, cfg.domain)
    .replace(/(?<!assets\\?\/)(?<!judgeme\.com\\?\/)www\.antboxstorage\.com/gi, cfg.domain)
    .replace(/(?<![\w./\\-])antboxstorage\.com/gi, cfg.domain)
    .replace(/\s+by antbox - storage/gi, '')
    .replace(/\s*\|\s*ANTBOX\s*-\s*/g, ' - ')
    .replace(/\s*\|\s*ANTBOX(?=\\?")/g, '')
    .replace(/(["'>])ANTBOX[®™]?\s+(?=[A-Z0-9])/g, '$1')
    .replace(/\bANTBOX(?:®|™|\\u00ae)?/g, S)
    .replace(/\bAntbox\b/g, S);
}

let changed = 0;
const stats = { ld: 0, comments: 0, canon: 0 };
for (const file of pages(ROOT)) {
  const rel = path.relative(ROOT, file);
  const before = fs.readFileSync(file, 'utf8');
  let html = fixJsonLd(before, rel);

  // script config and inline styles that name the old store (Shopify globals, wallet params,
  // review-widget settings, product JSON). Asset paths and review-photo URLs are left alone.
  html = html.replace(/(<script\b[^>]*>)([\s\S]*?)(<\/script>)|(<style\b[^>]*>)([\s\S]*?)(<\/style>)/g,
    (all, so, sb, sc, to, tb, tc) => (so ? so + scrubCode(sb) + sc : to + scrubCode(tb) + tc));
  html = html.replace(/(&quot;|")merchantName\1:\1ANTBOX\1/g, (m, q) => `${q}merchantName${q}:${q}${S}${q}`);
  html = html.replace(/(<body id="[^"]*?)(?:-antbox(?=")|antbox-)/, '$1');
  html = html.replace(/<shopify-store store-domain="[^"]*" country="US"/g, `<shopify-store store-domain="${SITE}" country="AU"`);
  // video fallback links to the old store's stream -> the same video saved with the site
  html = html.replace(/href="\/\/www\.antboxstorage\.com\/cdn\/shop\/videos\/c\/vp\/([0-9a-f]+)\/[^"]*"/g, (m, id) => {
    const dir = path.join(ROOT, 'assets', 'www.antboxstorage.com', 'cdn', 'shop', 'videos', 'c', 'vp', id);
    const mp4 = fs.existsSync(dir) && fs.readdirSync(dir).filter((f) => f.endsWith('.mp4')).sort().pop();
    if (!mp4) return 'href="#"';
    const up = rel.split(path.sep).slice(1).map(() => '..').join('/');
    return `href="${up ? up + '/' : ''}assets/www.antboxstorage.com/cdn/shop/videos/c/vp/${id}/${mp4}"`;
  });
  // comments naming the old store
  html = html.replace(/<!--(?:(?!-->)[\s\S])*?(?:antbox|ANTBOX)(?:(?!-->)[\s\S])*?-->\n?/g, () => { stats.comments++; return ''; });
  // contact email
  html = html.replace(/hello@easydecohome\.com\.au/g, cfg.email);
  // canonical
  html = html.replace(/<link rel="canonical" href="([^"]*)"/g, (m, href) => {
    // keep a real address (aliases point at their main page), but checkout.html is built from the cart page
    if (/^https:\/\//.test(href) && !OLD.test(href) && rel !== 'checkout.html') { OLD.lastIndex = 0; return m; }
    OLD.lastIndex = 0;
    stats.canon++;
    return `<link rel="canonical" href="${pageUrl(rel)}"`;
  });

  // tags and visible text (scripts, styles and <title> untouched)
  const parts = html.split(/(<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>|<title>[\s\S]*?<\/title>|<!--[\s\S]*?-->|<[^>]+>)/);
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (!p || /^<(script|style|title)\b/i.test(p) || p.startsWith('<!--')) continue;
    if (p.startsWith('<')) {
      let t = fixMeta(p);
      t = t.replace(/(\sdata-product-title=')([^']*)'/g, (mm, a, v) => a + brandless(v) + "'");
      t = t.replace(/(\salt=")([^"]*)"/g, (mm, a, v) => a + v.replace(TAIL, '') + '"');
      parts[i] = t;
    } else {
      parts[i] = fixText(p).replace(TAIL, (mm) => (/\S/.test(p.replace(TAIL, '')) ? (/\s$/.test(mm) ? ' ' : '') : mm));
    }
  }
  html = parts.join('');
  html = fixFacets(html);

  if (html !== before) { fs.writeFileSync(file, html, 'utf8'); changed++; }
}
console.log(`scrub: ${changed} pages changed (${stats.comments} comments, ${stats.canon} canonical links)`);
