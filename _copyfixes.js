// Site copy that has to match the store policies (the owner's corrected copy and review checklist,
// 14 Dec 2026): the FAQ page, the homepage FAQ, the contact page's operator block, the footer email
// line, Australian spelling ("odour") and the LED display case door wording. Runs after
// _policies.js and before _scrub.js in _clean.js. Idempotent. Usage: node _copyfixes.js
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const D = JSON.parse(fs.readFileSync(path.join(ROOT, 'debrand.json'), 'utf8'));
const EMAIL = D.email;
const mail = `<a href="mailto:${EMAIL}">${EMAIL}</a>`;

function pages(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return ['assets', 'modern', 'extras', 'node_modules', 'checkout', 'netlify', 'tests', 'data', '.netlify', '_originals', '_productdata'].includes(e.name) ? [] : pages(p);
    return e.name.endsWith('.html') && !e.name.startsWith('_') ? [p] : [];
  });
}

// text outside tags, scripts and styles, plus description/alt/title attributes
function eachText(html, fn) {
  return html.replace(/(<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>|<!--[\s\S]*?-->)|(<[^>]+>)|([^<]+)/g, (m, skip, tag, text) => {
    if (skip) {
      // structured data carries the same product text
      return /^<script type="application\/ld\+json">/.test(skip) ? skip.replace(/>([\s\S]*)</, (a, b) => '>' + fn(b) + '<') : skip;
    }
    if (tag) return tag.replace(/(\s(?:content|alt|title)=")([^"]*)"/g, (a, pre, v) => pre + fn(v) + '"');
    return fn(text);
  });
}

// delivery window: 2–4 weeks (locale.json only rewrites the old store's wording, so text it wrote
// earlier with 4–8 weeks is updated here)
const delivery = (s) => s.replace(/\b4–8([ -]weeks?\b)/g, '2–4$1');

// Australian spelling
const spelling = (s) => s.replace(/\bOdor(s)?\b/g, 'Odour$1').replace(/\bodor(s)?\b/g, 'odour$1').replace(/\bODOR\b/g, 'ODOUR');

// LED display case door: the owner hasn't confirmed whether it is push-open or powered, so it is
// described only as a front-opening door (the "manual touch switch" line is about the lights)
const ledDoor = (s) => s
  .replace(/Does the display case have an automatic push door\?/g, 'How does the door open?')
  .replace(/Yes\. The display case features an automatic push door for convenient access to your sneakers\./g, 'The door opens at the front for easy access to your sneakers.')
  .replace(/A smooth push-and-retract door makes it easy/g, 'A front-opening door makes it easy')
  .replace(/a smooth push-and-retract door/g, 'a front-opening door')
  .replace(/Automatic Push Door/g, 'Front-Opening Door')
  .replace(/\ban automatic push door/g, 'a front-opening door')
  .replace(/\ban front-opening door/g, 'a front-opening door')
  .replace(/automatic push door/g, 'front-opening door');

// FAQ page (checklist B1)
const FAQ_INTRO = `Below are answers to our most common questions about assembly, delivery, returns and product features. If you can't find what you need, contact us at ${mail}.`;
const FAQ = [
  ['Which countries do you ship to?', '<p>We currently ship to Australian addresses only. We are unable to ship to other countries at this time.</p>'],
  ['How long will delivery take?', '<p>Most of our products are made to order and sent to Australia in batches. Estimated delivery is <strong>2–4 weeks</strong> from the date your order is placed. The estimated window for each item is shown on its product page and again at checkout before you pay. If a 2–4 week wait does not suit you, please do not order — you can cancel any time before dispatch for a full refund.</p>'],
  ['Can I cancel my order?', `<p>Yes. You may cancel any time <strong>before dispatch</strong> and receive a full refund to your original payment method, for any reason. Email ${mail} with your order number — this is the fastest way to get your refund. Once an order has been dispatched we cannot accept change-of-mind returns, but faulty, damaged or incorrect items are fixed at our cost.</p>`],
  ['What if my item arrives damaged, faulty or wrong?', `<p>Email ${mail} with your order number and photos. We will arrange a replacement, repair or full refund, and we cover return postage where our mistake or a fault is involved.</p>`],
  ['How long does a refund take?', '<p>Approved refunds are returned to your original payment method. Where a return is required, we process the refund after the item is received and inspected.</p>'],
  ['Is assembly required?', '<p>Our storage units snap together without tools or screws. Each product page lists its specific assembly steps and dimensions.</p>'],
  ['Where is my order sent from?', '<p>Orders are dispatched by our fulfilment partner overseas and delivered to your Australian address by our delivery partner.</p>'],
  ['Which payment methods do you accept?', '<p>We accept major cards, Apple Pay and Google Pay, processed through <strong>Airwallex</strong>. All prices are shown in Australian dollars (AUD). Your own bank may apply a currency conversion or overseas card fee.</p>'],
  ['Are prices GST-inclusive?', '<p>All prices are shown in Australian dollars (AUD). Any applicable GST, duty or clearance charges are shown at checkout before you pay.</p>'],
];

function fixFaqPage(html) {
  // intro under "Welcome to the Support Hub."
  html = html.replace(/(Welcome to the Support Hub\.\s*<\/h2>\s*<\/div>\s*<div\s+class="rte[^"]*"\s*>\s*)(?:<p><\/p>)?<p>[\s\S]*?<\/p>/, `$1<p>${FAQ_INTRO}</p>`);
  // the questions: rebuilt from the first one's markup
  return html.replace(/(<toggle-group>)([\s\S]*?)(<\/toggle-group>)/, (m, open, inner, close) => {
    const tpl = inner.match(/<toggle-tab[\s\S]*?<\/toggle-tab>/);
    if (!tpl) return m;
    const items = FAQ.map(([q, a], i) => tpl[0]
      .replace(/toggle-text_[\w]+/g, `toggle-text_edh${i + 1}`)
      .replace(/(<span class="text-weight--bold">)[\s\S]*?(<\/span>)/, `$1${q}$2`)
      .replace(/(data-js-content[^>]*>)[\s\S]*?(<\/div>\s*<\/toggle-tab>)/, `$1 ${a} $2`));
    return open + items.join('') + close;
  });
}

// homepage FAQ: delivery and "Australian online store" answers that implied local stock
function fixHomeFaq(html) {
  return html
    .replace(/Yes\. Easy Deco Home ships products within Australia through its Australian fulfilment network\. Shipping information and available delivery options are provided during the shopping and checkout process\./,
      'Yes. We ship to Australian addresses only. Orders are dispatched by our fulfilment partner overseas and delivered to your Australian address by our delivery partner. Estimated delivery is 2–4 weeks from the date your order is placed, and the estimated window is shown again at checkout before you pay.')
    .replace(/easydecohome\.com\.au is the Australian online store\./, 'easydecohome.com.au is the Easy Deco Home online store for customers in Australia.')
    .replace(/directly from easydecohome\.com\.au, the Australian online store\./, 'directly from easydecohome.com.au.');
}

// contact page: the old operator block (checklist B8)
const OPERATOR = `<h2>Website operator</h2>
<p>This website is operated by <strong>Pennystocks Ltd</strong>, registered in Hong Kong. For support, email ${mail}.</p>`;
const fixContact = (html) => html.replace(/<h2>Website Ownership and Operation<\/h2>[\s\S]*?(?=<\/article>)/, OPERATOR + '\n');

let changed = 0;
for (const file of pages(ROOT)) {
  const rel = path.relative(ROOT, file).replace(/\\/g, '/');
  const before = fs.readFileSync(file, 'utf8');
  let html = before;
  // footer: "Please mailto:" showed the word mailto to shoppers (checklist B9)
  html = html.replace(/Please mailto:<br\/>(<a href="mailto:[^"]+">)/g, 'Email us at $1');
  html = eachText(html, (s) => ledDoor(spelling(delivery(s))));
  if (rel === 'pages/faqs.html') html = fixFaqPage(html);
  if (rel === 'index.html') html = fixHomeFaq(html);
  if (rel === 'pages/contact.html') html = fixContact(html);
  if (html !== before) { fs.writeFileSync(file, html, 'utf8'); changed++; }
}
console.log(`copy fixes: ${changed} pages changed`);
