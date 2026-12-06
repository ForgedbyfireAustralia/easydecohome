// Antbox Storage (antboxstorage.com, Shopify) offline clone.
// Crawls the homepage plus every collection/product/info page it links to,
// localises all first-party CSS/JS/images/fonts/videos, and rewrites links
// between mirrored pages so the clone browses offline.
// Usage: node _mirror.js
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = __dirname;
const ASSET_DIR = path.join(ROOT, 'assets');
const ORIGIN = 'https://www.antboxstorage.com';
const DELAY_MS = 200;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';

const EXTRA_PAGES = ['/', '/cart', '/search', '/blogs/news', '/collections', '/collections/all'];
const PAGE_LINK = /href="(\/(?:collections|products|pages|blogs)(?:\/[^"?#]*)?)(?:[?#][^"]*)?"/g;

const ASSET_EXT = /\.(css|js|png|jpe?g|gif|webp|avif|svg|ico|woff2?|ttf|eot|otf|mp4|webm)$/i;
const ASSET_HOSTS = /^(www\.antboxstorage\.com|cdn\.shopify\.com|fonts\.shopifycdn\.com)$/;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stats = { pages: 0, assets: 0, failed: [] };
const assetMap = new Map();

async function fetchBuf(url) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' }, redirect: 'follow' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return { buf: Buffer.from(await res.arrayBuffer()), finalUrl: res.url };
    } catch (e) {
      if (attempt === 3) throw e;
      await sleep(1000 * attempt);
    }
  }
}

function localPathFor(absUrl) {
  const u = new URL(absUrl);
  let p = decodeURIComponent(u.pathname);
  const q = new URLSearchParams(u.search);
  q.delete('v');
  const qs = q.toString();
  if (qs) {
    const h = crypto.createHash('md5').update(qs).digest('hex').slice(0, 8);
    const ext = path.extname(p);
    p = p.slice(0, p.length - ext.length) + '__' + h + ext;
  }
  return path.join(ASSET_DIR, u.hostname, ...p.split('/').filter(Boolean));
}

const rel = (fromFile, toFile) => path.relative(path.dirname(fromFile), toFile).split(path.sep).join('/');

function isAsset(absUrl) {
  try {
    const u = new URL(absUrl);
    return ASSET_HOSTS.test(u.hostname) && ASSET_EXT.test(u.pathname) && !/\/(checkouts|cart)\b/.test(u.pathname);
  } catch { return false; }
}

async function getAsset(absUrl) {
  absUrl = absUrl.replace(/&amp;/g, '&');
  if (absUrl.startsWith('//')) absUrl = 'https:' + absUrl;
  if (assetMap.has(absUrl)) return assetMap.get(absUrl);
  const dest = localPathFor(absUrl);
  assetMap.set(absUrl, dest);
  try {
    if (!fs.existsSync(dest)) {
      const { buf } = await fetchBuf(absUrl);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      if (/\.css$/i.test(dest)) fs.writeFileSync(dest, await rewriteCss(buf.toString('utf8'), absUrl, dest), 'utf8');
      else fs.writeFileSync(dest, buf);
      stats.assets++;
    }
    return dest;
  } catch (e) {
    stats.failed.push(absUrl + '  (' + e.message + ')');
    assetMap.set(absUrl, null);
    return null;
  }
}

async function rewriteCss(css, cssUrl, cssFile, absoluteOnly = false) {
  const refs = new Set();
  css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (m, q, ref) => { refs.add(ref.trim()); return m; });
  const map = new Map();
  for (const ref of refs) {
    if (/^(data:|#|about:)/i.test(ref)) continue;
    if (absoluteOnly && !/^(https?:)?\//i.test(ref)) continue;
    let abs;
    try { abs = new URL(ref.replace(/&amp;/g, '&'), cssUrl).href; } catch { continue; }
    if (!isAsset(abs)) continue;
    const local = await getAsset(abs);
    if (local) map.set(ref, rel(cssFile, local));
  }
  return css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (m, q, ref) => (map.has(ref.trim()) ? `url(${q}${map.get(ref.trim())}${q})` : m));
}

function pageFile(p) {
  if (p === '/') return path.join(ROOT, 'index.html');
  return path.join(ROOT, ...p.split('/').filter(Boolean)) + '.html';
}

// Shopify JS references URLs inside JSON with escaped slashes; capture both forms.
const ABS_RE = /(?:https?:)?\/\/(?:www\.antboxstorage\.com|cdn\.shopify\.com|fonts\.shopifycdn\.com)\/[^"'\s)<>\\,]+/g;
const ESC_RE = /(?:https?:)?\\\/\\\/(?:www\.antboxstorage\.com|cdn\.shopify\.com)(?:\\\/[^"'\s)<>\\,]+)+/g;

async function mirrorPage(pagePath, pageSet) {
  const url = new URL(pagePath, ORIGIN).href;
  await sleep(DELAY_MS);
  const { buf, finalUrl } = await fetchBuf(url);
  let html = buf.toString('utf8');
  const file = pageFile(pagePath);

  // HLS sources need a streaming player; keep only the progressive mp4 sources
  html = html.replace(/<source[^>]*type="application\/x-mpegURL"[^>]*>/gi, '');
  // the "leave site" interstitial and preconnects are pointless offline
  html = html.replace(/<script data-source-attribution="shopify\.exit_interstitial">[\s\S]*?<\/script>/, '');
  html = html.replace(/<head([^>]*)>/i, `<head$1>\n<!-- offline clone of ${finalUrl}, captured ${new Date().toISOString().slice(0, 10)} -->`);

  const found = new Map();
  for (const m of html.matchAll(ABS_RE)) if (isAsset(m[0].replace(/&amp;/g, '&').replace(/^\/\//, 'https://'))) found.set(m[0], m[0]);
  for (const m of html.matchAll(ESC_RE)) {
    const abs = m[0].replace(/\\\//g, '/');
    if (isAsset(abs.replace(/^\/\//, 'https://'))) found.set(m[0], abs);
  }
  const rootRe = /((?:src|href|data-src|srcset|poster)=")(\/cdn\/[^"\s,]+)/g;
  for (const m of html.matchAll(rootRe)) {
    const abs = ORIGIN + m[2];
    if (isAsset(abs.replace(/&amp;/g, '&'))) found.set(m[1] + m[2], abs);
  }

  const keys = [...found.keys()].sort((a, b) => b.length - a.length);
  // prefetch with a small worker pool; the rewrite loop below then hits the cache
  const queue = [...new Set(found.values())];
  await Promise.all(Array.from({ length: 8 }, async () => { while (queue.length) await getAsset(queue.shift()); }));
  for (const key of keys) {
    const local = await getAsset(found.get(key));
    if (!local) continue;
    const r = rel(file, local);
    let replacement;
    if (key.includes('\\/')) replacement = r.replace(/\//g, '\\/');
    else if (/^(src|href|data-src|srcset|poster)="/.test(key)) replacement = key.replace(/="[^"]+$/, '="' + r);
    else replacement = r;
    html = html.split(key).join(replacement);
  }
  html = await rewriteCss(html, finalUrl, file, true).catch(() => html);

  // links to mirrored pages -> local file; anything else -> live site
  html = html.replace(/href="(\/(?!\/)[^"?#]*)([?#][^"]*)?"/g, (m, p, tail = '') => {
    let target = p.replace(/\/$/, '') || '/';
    const nested = target.match(/^\/collections\/[^/]+(\/products\/[^/]+)$/);
    if (nested && pageSet.has(nested[1])) target = nested[1];
    if (pageSet.has(target)) return `href="${rel(file, pageFile(target))}${tail.startsWith('#') ? tail : ''}"`;
    return `href="${ORIGIN}${p}${tail}"`;
  });
  html = html.split(`href="${ORIGIN}/"`).join(`href="${rel(file, pageFile('/'))}"`);

  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, html, 'utf8');
  stats.pages++;
}

(async () => {
  const { buf } = await fetchBuf(ORIGIN + '/');
  const home = buf.toString('utf8');
  const pageSet = new Set(EXTRA_PAGES);
  for (const m of home.matchAll(PAGE_LINK)) pageSet.add(m[1].replace(/\/$/, ''));
  console.log(`${pageSet.size} pages to mirror`);
  for (const p of pageSet) {
    try {
      await mirrorPage(p, pageSet);
      console.log(`ok  ${p}  (assets so far: ${stats.assets})`);
    } catch (e) {
      console.log(`ERR ${p}: ${e.message}`);
      stats.failed.push(`PAGE ${p}: ${e.message}`);
    }
  }
  fs.writeFileSync(path.join(ROOT, '_failed.txt'), stats.failed.join('\n'), 'utf8');
  fs.writeFileSync(path.join(ROOT, '_pages.json'), JSON.stringify([...pageSet], null, 2));
  console.log(`\nDone: ${stats.pages} pages, ${stats.assets} assets, ${stats.failed.length} failures`);
})();
