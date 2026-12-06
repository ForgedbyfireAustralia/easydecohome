// One-off rename of the store's placeholder brand, applied in place to every page and
// config file (the pipeline edits pages in place, so changing debrand.json alone would
// only affect text that still says ANTBOX). Safe to re-run: it does nothing once done.
// Usage: node _rebrand.js "<old name>" "<new name>" "<old domain>" "<new domain>"
// e.g.   node _rebrand.js "Your Store" "Easy Deco Home" yourstore.com easydecohome.com.au
'use strict';
const fs = require('fs');
const path = require('path');

const [OLD, NEW, OLD_DOMAIN, NEW_DOMAIN] = process.argv.slice(2);
if (!OLD || !NEW) { console.error('usage: node _rebrand.js "<old name>" "<new name>" [old-domain new-domain]'); process.exit(1); }
const ROOT = __dirname;
const SKIP = new Set(['node_modules', '_originals', '.git', '.netlify']);
const EXT = /\.(html|js|json|css|xml|txt|toml|md)$/i;
const SELF = path.basename(__filename);

let files = 0, names = 0, domains = 0;
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { walk(p); continue; }
    if (!EXT.test(e.name) || e.name === SELF) continue;
    const before = fs.readFileSync(p, 'utf8');
    let after = before.split(OLD).join(NEW);
    const n = (before.length - before.split(OLD).join('').length) / OLD.length;
    let d = 0;
    if (OLD_DOMAIN && NEW_DOMAIN) {
      d = after.split(OLD_DOMAIN).length - 1;
      after = after.split(OLD_DOMAIN).join(NEW_DOMAIN);
    }
    if (after !== before) { fs.writeFileSync(p, after, 'utf8'); files++; names += n; domains += d; }
  }
})(ROOT);
console.log(`rebrand: "${OLD}" -> "${NEW}" x${names}${OLD_DOMAIN ? `, ${OLD_DOMAIN} -> ${NEW_DOMAIN} x${domains}` : ''}, in ${files} files`);
