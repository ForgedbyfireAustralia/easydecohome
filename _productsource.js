// The old store's product data from each product page (its original
// <script type="application/ld+json">{"@context":"http:...ProductGroup}), which _checkout.js
// builds the catalogue from and _realprices.js maps page names to handles with. _scrub.js
// replaces that data on the published pages, so the original is kept in _productdata/<page>.json
// (not public: netlify.toml sends /_* to the 404 page). Saved the first time it is seen; delete
// the file to take it from the page again.
'use strict';
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '_productdata');
const MARK = '<script type="application/ld+json">{"@context":"http:';

/** Raw JSON text of the page's original product data, or null if it never had any. */
function sourceJsonText(file, html) {
  const h = html == null ? fs.readFileSync(file, 'utf8') : html;
  const cache = path.join(DIR, path.basename(file, '.html') + '.json');
  // the saved copy wins: later the page carries cleaned data
  if (fs.existsSync(cache)) return fs.readFileSync(cache, 'utf8');
  const s = h.indexOf(MARK);
  if (s < 0) return null;
  const text = h.slice(h.indexOf('>', s) + 1, h.indexOf('</script>', s));
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(cache, text, 'utf8');
  return text;
}

module.exports = { sourceJsonText };
