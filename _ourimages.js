// Swap the old store's product photos for our own (ourimages.json), then mark every image on
// every page as ours (green outline) or old (red outline) for the image check.
// Idempotent: originals are kept in _originals/ and always used as the size reference.
// Runs at the end of _clean.js; can also be run on its own: node _ourimages.js
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = __dirname;
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'ourimages.json'), 'utf8'));
const BACKUP = path.join(ROOT, '_originals');
const SKIP_DIRS = new Set(['node_modules', '_originals', 'netlify', 'tests', 'data', 'checkout', 'modern', '.git']);

const baseOf = (file) => path.basename(file).replace(/\.[a-z0-9]+$/i, '').replace(/__[0-9a-f]{8}$/i, '');

// stem -> our photo (absolute path)
const replace = new Map();
for (const p of cfg.products || []) {
  for (const [stem, file] of Object.entries(p.replace || {})) {
    const src = path.join(ROOT, p.dir, file);
    if (!fs.existsSync(src)) { console.error(`ourimages: missing ${path.relative(ROOT, src)}`); process.exitCode = 1; continue; }
    replace.set(stem, src);
  }
}

function walk(dir, out, filter) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name) && !(dir === path.join(ROOT, 'assets') && e.name === 'ours')) walk(full, out, filter); }
    else if (filter(e.name)) out.push(full);
  }
  return out;
}

// 1. image files: every size variant of a replaced photo gets our photo at the same size
const jobs = [];
const found = new Set();
for (const file of walk(path.join(ROOT, 'assets'), [], (n) => /\.(jpe?g|png|webp)$/i.test(n))) {
  const src = replace.get(baseOf(file));
  if (!src) continue;
  const rel = path.relative(ROOT, file);
  const ref = path.join(BACKUP, rel);
  if (!fs.existsSync(ref)) { fs.mkdirSync(path.dirname(ref), { recursive: true }); fs.copyFileSync(file, ref); }
  jobs.push({ src, dst: file, ref });
  found.add(baseOf(file));
}
for (const stem of replace.keys()) if (!found.has(stem)) console.warn(`ourimages: no files found for ${stem}`);
if (jobs.length) {
  const list = path.join(BACKUP, 'jobs.json');
  fs.writeFileSync(list, JSON.stringify(jobs));
  const r = spawnSync('python', [path.join(ROOT, '_ourimages_fit.py'), list], { encoding: 'utf8' });
  if (r.status !== 0) { console.error('ourimages: python failed\n' + (r.stderr || r.error)); process.exit(1); }
  process.stdout.write('ourimages: ' + r.stdout);
}

// 2. pages: mark each <img> as ours / old (only while the image check is on)
const urlsOf = (tag) => {
  const v = [];
  for (const m of tag.matchAll(/\s(?:src|srcset|data-src|data-srcset)\s*=\s*"([^"]*)"/gi)) v.push(...m[1].split(',').map((s) => s.trim().split(/\s+/)[0]));
  return v.filter(Boolean);
};
let ours = 0, old = 0;
for (const file of walk(ROOT, [], (n) => n.endsWith('.html'))) {
  let html = fs.readFileSync(file, 'utf8');
  const before = html;
  html = html.replace(/<img\b[^>]*>/gi, (tag) => {
    tag = tag.replace(/\sdata-ab-img="[^"]*"/g, '');
    if (!cfg.audit) return tag;
    const urls = urlsOf(tag).filter((u) => !u.startsWith('data:'));
    if (!urls.length) return tag;
    const isOurs = urls.some((u) => replace.has(baseOf(u.split('?')[0])) || u.includes('assets/ours/'));
    isOurs ? ours++ : old++;
    return tag.replace(/^<img\b/i, `<img data-ab-img="${isOurs ? 'ours' : 'old'}"`);
  });
  if (html !== before) fs.writeFileSync(file, html);
}
console.log(`ourimages: ${replace.size} photos replaced (${jobs.length} files); image check ${cfg.audit ? `on: ${ours} ours, ${old} old` : 'off'}`);
