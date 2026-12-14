// What the store sells (storefront.json), applied to the mirrored pages and the checkout catalogue:
//   - removed products: page deleted, cards removed everywhere (netlify.toml redirects the address)
//   - card-only products (no page, not in the checkout): cards removed
//   - removed collections: page deleted, tiles and links to it removed
//   - options: removed from pickers, renamed, or added (pages and cards); adjustProduct() applies
//     the same to the catalogue in _checkout.js, so the cart and checkout match the pickers
// Idempotent. Run by _clean.js before _checkout.js; or directly: node _storefront.js
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const CFG = JSON.parse(fs.readFileSync(path.join(ROOT, 'storefront.json'), 'utf8'));
const GONE = new Set([...(CFG.removeProducts || []), ...(CFG.removeCards || [])]);
const GONE_COLLECTIONS = new Set(CFG.removeCollections || []);
const OPTIONS = CFG.options || {};

const optionId = (handle, name) => `${handle}:${name.toLowerCase()}`;
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const attr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

/** The catalogue side (_checkout.js): drop, rename and add options of a product. */
function adjustProduct(p) {
  if (!p || !OPTIONS[p.handle]) return p;
  const o = OPTIONS[p.handle];
  const drop = new Set(o.remove || []);
  const rename = o.rename || {};
  let variants = p.variants.filter((v) => !String(v.match).split(' / ').some((part) => drop.has(part.trim())));
  variants = variants.map((v) => {
    const to = rename[v.match];
    return to ? { ...v, match: to, title: rename[v.title] || to } : v;
  });
  const added = (o.addBefore || []).map((name) => ({ id: optionId(p.handle, name), match: name, title: name, available: true, usd: null }));
  return { ...p, variants: [...added.filter((a) => !variants.some((v) => v.id === a.id)), ...variants] };
}

// ---------- pages ----------
function pages(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return ['assets', 'modern', 'extras', 'node_modules', 'checkout', 'netlify', 'tests', 'data', '.netlify', '_productdata', '_originals', '.impeccable'].includes(e.name) ? [] : pages(p);
    return e.name.endsWith('.html') && !e.name.startsWith('_') ? [p] : [];
  });
}

/** end index of the element whose open tag starts at i (balanced on tag name) */
function elementEnd(html, i, tag = 'div') {
  const re = new RegExp(`<${tag}\\b|</${tag}>`, 'g');
  re.lastIndex = i;
  let depth = 0, m;
  while ((m = re.exec(html))) {
    depth += m[0][1] === '/' ? -1 : 1;
    if (depth === 0) return m.index + tag.length + 3;
  }
  return -1;
}

/** remove every product card (div.product-item) that points at a product in GONE */
function removeCards(html) {
  let out = '', last = 0, n = 0;
  const re = /<div id="product-item-\d+" class="product-item"/g;
  let m;
  while ((m = re.exec(html))) {
    const end = elementEnd(html, m.index);
    if (end < 0) break;
    const card = html.slice(m.index, end);
    const handle = (card.match(/(?:href="(?:\.\.\/)*products\/|data-url="\/products\/)([a-z0-9-]+)/) || [])[1];
    if (handle && GONE.has(handle)) {
      out += html.slice(last, m.index).replace(/\s+$/, '');
      last = end;
      n++;
    }
    re.lastIndex = end;
  }
  return { html: n ? out + html.slice(last) : html, n };
}

/** remove the tile/slide that wraps a link to a removed collection */
function removeCollectionLinks(html) {
  let n = 0;
  for (const c of GONE_COLLECTIONS) {
    const link = new RegExp(`<div\\b[^>]*>\\s*<a\\b[^>]*href="(?:\\.\\./)*collections/${reEsc(c)}\\.html"`, 'g');
    let m;
    while ((m = link.exec(html))) {
      const end = elementEnd(html, m.index);
      if (end < 0) break;
      html = html.slice(0, m.index) + html.slice(end);
      link.lastIndex = m.index;
      n++;
    }
  }
  return { html, n };
}

const ITEM = (value) => new RegExp(`<div class="product-variant__item[^"]*">\\s*<input[^>]*\\svalue="${reEsc(attr(value))}"[^>]*>\\s*<label[^>]*>[\\s\\S]*?</label>\\s*</div>`, 'g');

/** option pickers of one product: the page's own and every card's (<product-variants data-url>) */
function fixPickers(html) {
  let n = 0;
  for (const [handle, o] of Object.entries(OPTIONS)) {
    const open = new RegExp(`<product-variants\\b[^>]*data-url="/products/${reEsc(handle)}"[^>]*>`, 'g');
    let m;
    while ((m = open.exec(html))) {
      const end = elementEnd(html, m.index, 'product-variants');
      if (end < 0) break;
      let block = html.slice(m.index, end);
      const before = block;
      for (const v of o.remove || []) block = block.replace(ITEM(v), '');
      for (const [from, to] of Object.entries(o.rename || {})) {
        block = block.replace(new RegExp(`(\\svalue=")${reEsc(attr(from))}"`, 'g'), `$1${attr(to)}"`)
          .replace(new RegExp(`(<label[^>]*>\\s*)${reEsc(from)}(\\s*</label>)`, 'g'), `$1${to}$2`);
      }
      if (o.label) block = block.replace(new RegExp(`(>\\s*Select )${reEsc(o.label.from)}(\\s*<)`, 'g'), `$1${o.label.to}$2`);
      const adds = (o.addBefore || []).filter((name) => !block.includes(` value="${attr(name)}"`));
      if (adds.length) {
        const first = block.match(/<div class="product-variant__item[^"]*">\s*<input[^>]*>\s*<label[^>]*>[\s\S]*?<\/label>\s*<\/div>/);
        if (first) {
          const tpl = first[0];
          const id = (tpl.match(/\sid="([^"]+)"/) || [])[1];
          const made = adds.map((name, i) => {
            const nid = `${id}-add${i + 1}`;
            return tpl
              .replace(/\sid="[^"]+"/, ` id="${nid}"`)
              .replace(/\sfor="[^"]+"/, ` for="${nid}"`)
              .replace(/\svalue="[^"]*"/, ` value="${attr(name)}"`)
              .replace(/\sdata-variant-id="[^"]*"/, ` data-variant-id="${attr(optionId(handle, name))}"`)
              .replace(/\sdata-option-value-id="[^"]*"/, '')
              .replace(/\s(?:data-selected|checked)(?=[\s>])/g, '')
              .replace(/(<label[^>]*>)[\s\S]*?(<\/label>)/, `$1 ${name} $2`);
          }).join('');
          block = block.replace(tpl, made + tpl);
        }
      }
      if (block !== before) { html = html.slice(0, m.index) + block + html.slice(end); n++; }
      open.lastIndex = m.index + block.length;
    }
  }
  return { html, n };
}

/** "Showing N products" on a collection page = the cards left in its grid */
function recount(html) {
  const g = html.indexOf('id="main-collection-product-grid"');
  if (g < 0) return html;
  const open = html.lastIndexOf('<div', g);
  const end = elementEnd(html, open);
  const cards = (html.slice(open, end).match(/<div id="product-item-\d+" class="product-item"/g) || []).length;
  return html.replace(/Showing \d+ products?/, `Showing ${cards} product${cards === 1 ? '' : 's'}`);
}

function run() {
  let deleted = 0;
  for (const h of CFG.removeProducts || []) {
    const f = path.join(ROOT, 'products', h + '.html');
    if (fs.existsSync(f)) { fs.unlinkSync(f); deleted++; }
  }
  for (const c of GONE_COLLECTIONS) {
    const f = path.join(ROOT, 'collections', c + '.html');
    if (fs.existsSync(f)) { fs.unlinkSync(f); deleted++; }
  }
  let changed = 0, cards = 0, links = 0, pickers = 0;
  for (const file of pages(ROOT)) {
    const before = fs.readFileSync(file, 'utf8');
    let html = before;
    const a = removeCards(html); html = a.html; cards += a.n;
    const b = removeCollectionLinks(html); html = b.html; links += b.n;
    const c = fixPickers(html); html = c.html; pickers += c.n;
    html = recount(html);
    // collection pages built from a product page template still give /products/<name> as their address
    const rel = path.relative(ROOT, file).split(path.sep).join('/');
    const col = (rel.match(/^collections\/([a-z0-9-]+)\.html$/) || [])[1];
    if (col) html = html.replace(new RegExp(`(https://[^"/\\s]+)/products/${reEsc(col)}"`, 'g'), `$1/collections/${col}"`);
    if (html !== before) { fs.writeFileSync(file, html, 'utf8'); changed++; }
  }
  console.log(`storefront: ${deleted} pages deleted, ${cards} cards and ${links} collection links removed, ${pickers} option pickers updated, ${changed} pages changed`);
}

module.exports = { adjustProduct, optionId, run };
if (require.main === module) run();
