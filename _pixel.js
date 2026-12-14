// Meta Pixel (owner's code, 14 Dec 2026) in the <head> of every page: PageView on each page load.
// Idempotent: the block between the markers is replaced, never added twice. Run by _clean.js last;
// or directly: node _pixel.js
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const PIXEL_ID = '2750092845331950';
const START = '<!-- Meta Pixel Code -->';
const END = '<!-- End Meta Pixel Code -->';
const BLOCK = `${START}
<script>
!function(f,b,e,v,n,t,s)
{if(f.fbq)return;n=f.fbq=function(){n.callMethod?
n.callMethod.apply(n,arguments):n.queue.push(arguments)};
if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
n.queue=[];t=b.createElement(e);t.async=!0;
t.src=v;s=b.getElementsByTagName(e)[0];
s.parentNode.insertBefore(t,s)}(window, document,'script',
'https://connect.facebook.net/en_US/fbevents.js');
fbq('init', '${PIXEL_ID}');
fbq('track', 'PageView');
</script>
<noscript><img height="1" width="1" style="display:none"
src="https://www.facebook.com/tr?id=${PIXEL_ID}&ev=PageView&noscript=1"
/></noscript>
${END}
`;

function pages(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return ['assets', 'modern', 'extras', 'node_modules', 'checkout', 'netlify', 'tests', 'data', '.netlify', '_productdata', '_originals', '.impeccable'].includes(e.name) ? [] : pages(p);
    return e.name.endsWith('.html') && !e.name.startsWith('_') ? [p] : [];
  });
}

const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const OLD = new RegExp(`${reEsc(START)}[\\s\\S]*?${reEsc(END)}\\n?`, 'g');

let changed = 0, missing = 0;
for (const file of pages(ROOT)) {
  const before = fs.readFileSync(file, 'utf8');
  let html = before.replace(OLD, '');
  const head = html.search(/<\/head>/i);
  if (head < 0) { missing++; continue; }
  html = html.slice(0, head) + BLOCK + html.slice(head);
  if (html !== before) { fs.writeFileSync(file, html, 'utf8'); changed++; }
}
console.log(`meta pixel: ${changed} pages changed${missing ? `, ${missing} pages without a <head> skipped` : ''}`);
