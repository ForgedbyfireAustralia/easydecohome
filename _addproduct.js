// Generate extra (non-ANTBOX-crawled) product pages from extras/*.json.
// Uses a mirrored product page only as the shell (head, header, footer, theme
// CSS/JS) and renders its own <main>, because the theme's variant switching
// needs Shopify's server. Also adds a card to collections/all.html.
// Idempotent; run after _clean.js (which calls it). Usage: node _addproduct.js
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const TEMPLATE = path.join(ROOT, 'products', '8-tier-shoe-cabinet-small-spaces.html');
const T = {
  title: '8-Tier Shoe Cabinet for Small Spaces | ANTBOX',
  desc: 'Shop the ANTBOX 8-tier shoe cabinet for small spaces. Store up to 32 pairs with foldable, dust-resistant storage and tool-free setup. Shop now!',
  url: 'https://www.antboxstorage.com/products/8-tier-shoe-cabinet-small-spaces',
  image: '../assets/www.antboxstorage.com/cdn/shop/files/antbox-7-tier-brown-shoe-cabinet-boot-storage-main.jpg',
  price: '219.99',
  name: '8 Tier Shoe Cabinet for Small Spaces | Storage Organizer – ANTBOX',
  handle: '8-tier-shoe-cabinet-small-spaces',
};

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const usd = (n) => '$' + n.toFixed(2);
const imgPath = (p, file) => `../assets/extras/${p.handle}/${file}`;
// Real A$ prices per option come from prices.json ("<handle>:<option in lower case>"). Without
// one, a "price" (USD) in the product's JSON gives an example price that _localise.js converts.
// A product with neither is shown as "Price coming soon" with an enquiry button instead of
// add-to-cart, and is left out of the checkout catalogue (_checkout.js).
const REAL = (() => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'prices.json'), 'utf8')).AUD || {}; } catch (e) { return {}; } })();
const realOf = (p, v) => { const n = REAL[`${p.handle}:${v.name.toLowerCase()}`]; return typeof n === 'number' && n > 0 ? n : null; };
const reals = (p) => (p.variants || []).map((v) => realOf(p, v)).filter((n) => n != null);
const hasReal = (p) => reals(p).length > 0;
const isPriced = (p) => hasReal(p) || typeof p.price === 'number';
const aud = (n) => 'A$' + n.toLocaleString('en-AU', Number.isInteger(n) ? {} : { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const audSpan = (n) => `<span class="ab-price" data-aud="${aud(n)}" data-nzd="${aud(n)}">${aud(n)}</span>`;
// what a listing shows: the real price ("From" when options differ), or the example price
const nowHtml = (p) => {
  if (!hasReal(p)) return usd(p.price);
  const r = reals(p);
  return (new Set(r).size > 1 ? 'From ' : '') + audSpan(Math.min(...r));
};
// a "was" price only goes with example prices: real prices are shown as they are, with no made-up saving
const wasPrice = (p) => (!hasReal(p) && typeof p.compareAt === 'number' && typeof p.price === 'number' && p.compareAt > p.price ? p.compareAt : null);
// the option selected when the page opens: the first one that can be bought
const firstIndex = (p) => (hasReal(p) ? Math.max(0, p.variants.findIndex((v) => realOf(p, v) != null)) : 0);
const unitHtml = (p, i) => (hasReal(p) ? audSpan(realOf(p, p.variants[i])) : usd(p.price));
const STORE_EMAIL = (() => {
  try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'debrand.json'), 'utf8')).email || 'sales@easydecohome.com.au'; } catch (e) { return 'sales@easydecohome.com.au'; }
})();
const enquireHref = (p) => `mailto:${STORE_EMAIL}?subject=${encodeURIComponent('Enquiry: ' + p.title)}`;
const SOON = 'Price coming soon';

function renderMain(p) {
  const imgs = p.images;
  const priced = isPriced(p);
  const sel = firstIndex(p);
  const was = wasPrice(p);
  // with real prices, each option carries its own; an option without one can't be picked yet
  const optAttrs = (v) => {
    if (!hasReal(p)) return '';
    const n = realOf(p, v);
    return n == null ? ' disabled data-off' : ` data-price="${aud(n)}"`;
  };
  // colour options get a dot; other options (sizes, widths) are plain text pills
  const dot = (v) => (v.swatch ? `<span class="abx-swatch__dot" style="--swatch:${v.swatch}"></span>` : '');
  const slides = imgs.map((im, i) => `
          <figure class="abx-slide${i === 0 ? ' is-active' : ''}" data-index="${i}">
            <img src="${imgPath(p, im.file)}" alt="${esc(im.alt)}" width="1080" height="1080" ${i === 0 ? 'fetchpriority="high"' : 'loading="lazy"'}>
          </figure>`).join('');
  const thumbs = imgs.map((im, i) => `
          <button type="button" class="abx-thumb${i === 0 ? ' is-active' : ''}" data-index="${i}" aria-label="Show image ${i + 1} of ${imgs.length}">
            <img src="${imgPath(p, im.file)}" alt="" width="96" height="96" loading="lazy">
          </button>`).join('');
  const swatches = p.variants.map((v, i) => {
    const off = hasReal(p) && realOf(p, v) == null;
    return `
              <label class="abx-swatch${v.swatch ? '' : ' abx-swatch--text'}${off ? ' abx-swatch--off' : ''}"${off ? ' title="Not available yet"' : ''}>
                <input type="radio" name="abx-${p.optionName.toLowerCase()}" value="${esc(v.name)}" data-image="${v.image}"${optAttrs(v)}${i === sel ? ' checked' : ''}>
                ${dot(v)}
                <span class="abx-swatch__name">${esc(v.name)}</span>${off ? '<span class="visually-hidden"> (not available yet)</span>' : ''}
              </label>`;
  }).join('');
  const highlights = p.highlights.map((h) => `<li>${esc(h)}</li>`).join('');
  const features = p.features.map((f) => `
          <div class="abx-feature"><h3>${esc(f.title)}</h3><p>${esc(f.text)}</p></div>`).join('');
  const specs = p.specs.map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`).join('');
  // optional short vertical videos ("videos": [{ file, title, text }]), shown as a swipeable row.
  // "#t=0.1" makes browsers paint the first frame as the poster; nothing autoplays.
  const reels = p.videos && p.videos.length ? `
  <section class="abx-reels" aria-labelledby="abx-reels-title">
    <h2 id="abx-reels-title">Watch it work</h2>
    <div class="abx-reels__rail">${p.videos.map((v) => `
      <figure class="abx-reel">
        <video src="../assets/extras/${p.handle}/${v.file}#t=0.1" controls muted playsinline preload="metadata" width="360" height="640"></video>
        <figcaption><strong>${esc(v.title)}</strong>${v.text ? `<span>${esc(v.text)}</span>` : ''}</figcaption>
      </figure>`).join('')}
    </div>
  </section>
` : '';
  const priceHtml = priced
    ? `<span class="product-price--original"><span class="visually-hidden">${was ? 'Sale price' : 'Price'}:</span> <span data-abx-price>${unitHtml(p, sel)}</span></span>${was ? `
          <del class="product-price--compare"><span class="visually-hidden">Regular price:</span><span>${usd(was)}</span></del>` : ''}`
    : `<span class="product-price--original abx-soon">${SOON}</span>`;
  const formHtml = priced
    ? `<div class="product-form abx-form">
        <div class="abx-qty">
          <button type="button" data-qty="-1" aria-label="Decrease quantity">&minus;</button>
          <input type="number" value="1" min="1" max="10" aria-label="Quantity" data-abx-qty>
          <button type="button" data-qty="1" aria-label="Increase quantity">+</button>
        </div>
        <button type="button" class="add-to-cart button button--solid" data-abx-add>
          <span class="button__text">Add to cart &middot; <span data-abx-price>${unitHtml(p, sel)}</span></span>
        </button>
      </div>`
    : `<div class="product-form abx-form abx-form--enquire">
        <a class="add-to-cart button button--solid" href="${esc(enquireHref(p))}" data-abx-enquire>
          <span class="button__text">Ask about this product</span>
        </a>
      </div>${p.leadTime ? `
      <p class="abx-lead">${esc(p.leadTime)}</p>` : ''}`;
  const stickyBtn = priced
    ? '<button type="button" class="button button--solid" data-abx-add tabindex="-1">Add to cart</button>'
    : `<a class="button button--solid" href="${esc(enquireHref(p))}" tabindex="-1">Ask about it</a>`;
  const stickyPrice = priced ? `<span data-abx-price>${unitHtml(p, sel)}</span>${was ? ` <del>${usd(was)}</del>` : ''}` : SOON;
  const options = p.variants.length > 1 ? `
      <fieldset class="abx-options">
        <legend>${esc(p.optionName)}: <strong data-abx-selected>${esc(p.variants[sel].name)}</strong></legend>
        <div class="abx-swatches">${swatches}
        </div>
      </fieldset>
` : '';

  return `
    <main id="main" class="main-content">
<!-- abx-product: generated by _addproduct.js from extras/${p.handle}.json -->
<div class="abx-product container--large">
  <nav class="abx-crumbs" aria-label="breadcrumbs">
    <a href="../index.html">Home</a><span aria-hidden="true">/</span><a href="../collections/all.html">All products</a><span aria-hidden="true">/</span><span>${esc(p.title)}</span>
  </nav>
  <div class="abx-layout">
    <div class="abx-gallery" data-abx-gallery>
      <div class="abx-stage">${slides}${imgs.length > 1 ? `
        <button type="button" class="abx-arrow abx-arrow--prev" data-step="-1" aria-label="Previous image">&#8249;</button>
        <button type="button" class="abx-arrow abx-arrow--next" data-step="1" aria-label="Next image">&#8250;</button>` : ''}
      </div>${imgs.length > 1 ? `
      <div class="abx-thumbs">${thumbs}
      </div>` : ''}
    </div>

    <div class="product-text abx-buy">
      <span class="abx-new">New arrival</span>
      <h1 class="product__title heading-size--page-title">${esc(p.title)}</h1>
      <p class="abx-tagline">${esc(p.tagline)}</p>
      <div class="main-product-price">
        <div class="product-price">
          ${priceHtml}
        </div>
      </div>
      ${highlights ? `<ul class="abx-highlights">${highlights}</ul>` : ''}${p.featurePage ? `
      <a class="abx-featlink" href="../pages/${esc(p.featurePage.slug)}.html">See how it works, from box to backyard <span aria-hidden="true">&rarr;</span></a>` : ''}
${options}
      ${formHtml}
      <p class="abx-note" role="status" data-abx-status hidden></p>
    </div>
  </div>
${reels}${features || specs ? `
  <section class="abx-details"${features ? ' aria-labelledby="abx-features-title"' : ''}>${features ? `
    <h2 id="abx-features-title">Why you'll love it</h2>
    <div class="abx-features">${features}
    </div>` : ''}${specs ? `
    <h2>Specifications</h2>
    <table class="abx-specs"><tbody>${specs}</tbody></table>` : ''}
  </section>` : ''}
</div>

<div class="abx-sticky" data-abx-sticky aria-hidden="true">
  <div class="abx-sticky__inner">
    <img src="${imgPath(p, imgs[0].file)}" alt="" width="48" height="48">
    <div class="abx-sticky__text"><strong>${esc(p.title)}</strong><span>${stickyPrice}</span></div>
    ${stickyBtn}
  </div>
</div>

<script>
(function () {
  var root = document.querySelector('[data-abx-gallery]');
  var slides = root.querySelectorAll('.abx-slide');
  var thumbs = root.querySelectorAll('.abx-thumb');
  var current = 0;
  function show(i) {
    current = (i + slides.length) % slides.length;
    slides.forEach(function (s, n) { s.classList.toggle('is-active', n === current); });
    thumbs.forEach(function (t, n) { t.classList.toggle('is-active', n === current); t.setAttribute('aria-current', n === current); });
  }
  thumbs.forEach(function (t) { t.addEventListener('click', function () { show(+t.dataset.index); }); });
  root.querySelectorAll('.abx-arrow').forEach(function (b) { b.addEventListener('click', function () { show(current + +b.dataset.step); }); });
  var x0 = null;
  root.querySelector('.abx-stage').addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; }, { passive: true });
  root.querySelector('.abx-stage').addEventListener('touchend', function (e) {
    if (x0 === null) return;
    var dx = e.changedTouches[0].clientX - x0; x0 = null;
    if (Math.abs(dx) > 40) show(current + (dx < 0 ? 1 : -1));
  });

  var label = document.querySelector('[data-abx-selected]');
  document.querySelectorAll('.abx-swatch input').forEach(function (r) {
    r.addEventListener('change', function () {
      label.textContent = r.value; show(+r.dataset.image);
      // each option has its own real price: show it in the price, the button and the sticky bar
      if (r.dataset.price) document.querySelectorAll('[data-abx-price]').forEach(function (el) {
        el.innerHTML = '<span class="ab-price" data-aud="' + r.dataset.price + '" data-nzd="' + r.dataset.price + '">' + r.dataset.price + '</span>';
      });
    });
  });
  var picked = document.querySelector('.abx-swatch input:checked');
  if (picked && picked.dataset.image && +picked.dataset.image !== current) show(+picked.dataset.image);

  var qty = document.querySelector('[data-abx-qty]');
  document.querySelectorAll('[data-qty]').forEach(function (b) {
    b.addEventListener('click', function () { qty.value = Math.min(10, Math.max(1, (+qty.value || 1) + +b.dataset.qty)); });
  });

  // Add to cart goes into the store cart (checkout/cart.js); cart ids are "<handle>:<option>"
  var status = document.querySelector('[data-abx-status]');
  document.querySelectorAll('[data-abx-add]').forEach(function (b) {
    b.addEventListener('click', function () {
      // a product with one option has no picker: use that option
      var opt = document.querySelector('.abx-swatch input:checked');
      var color = opt ? opt.value : ${JSON.stringify(p.variants[0].name).replace(/</g, '\\u003c')};
      var n = +qty.value || 1;
      if (window.ABCart) { window.ABCart.add('${p.handle}:' + color.toLowerCase(), n); return; }
      status.hidden = false;
      status.textContent = 'The cart is still loading. Try again in a moment.';
    });
  });

  var sticky = document.querySelector('[data-abx-sticky]');
  var form = document.querySelector('.abx-form');
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (e) {
      var off = !e[0].isIntersecting && e[0].boundingClientRect.top < 0;
      sticky.classList.toggle('is-visible', off);
      sticky.setAttribute('aria-hidden', String(!off));
      sticky.querySelector('.button').tabIndex = off ? 0 : -1;
    }).observe(form);
  }
})();
</script>
    </main>`;
}

// spec (optional, for non-product pages): { main, path: 'collections/<handle>', image }
function renderPage(p, spec) {
  let html = fs.readFileSync(TEMPLATE, 'utf8');
  const start = html.indexOf('<main id="main"');
  const end = html.indexOf('</main>', start);
  if (start < 0 || end < 0) throw new Error('template has no <main>');
  const lineStart = html.lastIndexOf('\n', start) + 1;
  html = html.slice(0, lineStart) + (spec ? spec.main : renderMain(p)).replace(/^\n/, '') + html.slice(end + '</main>'.length);

  // head metadata: swap the template product's for this one
  const url = `https://www.antboxstorage.com/${spec ? spec.path : 'products/' + p.handle}`;
  // match the tags rather than the template's text, which _debrand.js rewrites
  html = html.replace(/<title>[^<]*<\/title>/, `<title>${esc(p.seoTitle)}</title>`);
  html = html.replace(/(<meta (?:name|property)="(?:og:title|twitter:title)" content=")[^"]*"/g, `$1${esc(p.seoTitle)}"`);
  html = html.replace(/(<meta (?:name|property)="(?:description|og:description|twitter:description)" content=")[^"]*"/g, `$1${esc(p.seoDescription)}"`);
  html = html.split(T.title).join(esc(p.seoTitle));
  html = html.split(T.desc).join(esc(p.seoDescription));
  html = html.split(T.url).join(url);
  html = html.split(T.image).join(spec ? spec.image : imgPath(p, p.images[0].file));
  if (spec) html = html.replace('<meta property="og:type" content="product">', '<meta property="og:type" content="website">');
  if (hasReal(p) && !spec) {
    // real A$ price: marked data-ab-aud so _localise.js leaves it as it is
    const n = realOf(p, p.variants[firstIndex(p)]);
    html = html.replace(/<meta property="og:price:amount" content="[^"]*"(?: data-ab-aud)?/, `<meta property="og:price:amount" content="${n.toFixed(2)}" data-ab-aud`);
    html = html.replace(/(<meta property="og:price:currency" content=")[^"]*"/, '$1AUD"');
  } else if (isPriced(p) && typeof p.price === 'number') {
    html = html.split(`content="${T.price}"`).join(`content="${p.price.toFixed(2)}"`);
    // the template may already be localised (A$ figure + marker): reset to this product's USD price
    html = html.replace(/(<meta property="og:price:amount" content=")[^"]*"(?: data-ab-aud)?/, `$1${p.price.toFixed(2)}"`);
  } else {
    // no price yet: don't advertise one to link previews
    html = html.replace(/[ \t]*<meta property="og:price:(?:amount|currency)"[^>]*>\r?\n?/g, '');
  }
  // hidden JSON (breadcrumb structured data, analytics meta) still names the template product
  html = html.split(T.name).join(p.title);
  html = html.split(T.handle).join(p.handle);
  html = html.replace(/<meta property="og:image:width" content="\d+">/, '<meta property="og:image:width" content="1200">');
  html = html.replace(/<meta property="og:image:height" content="\d+">/, '<meta property="og:image:height" content="1200">');
  // drop the template product's structured data and review markup
  html = html.replace(/<script type="application\/ld\+json">\{"@context":"http:\\\/\\\/schema\.org\\\/","@id":[\s\S]*?<\/script>/, '');
  html = html.replace(/<script type="application\/ld\+json" class="jdgm-server-jld">[\s\S]*?<\/script>/, '');
  html = html.replace('<!-- offline clone of', `<!-- generated ${spec ? 'collection' : 'product'} page (${p.source}); shell from`);
  if (html.includes('Shoe Cabinet')) {
    const left = (html.match(/.{0,60}Shoe Cabinet.{0,60}/g) || []).slice(0, 3);
    console.warn('  note: template text still present:', left);
  }
  return html;
}

function cardHtml(p) {
  const img = (f) => `../assets/extras/${p.handle}/${f}`;
  // optional "cardImage": index of a clean lifestyle photo for listing cards (images[0] may be an infographic)
  const ci = Number.isInteger(p.cardImage) && p.images[p.cardImage] ? p.cardImage : 0;
  const priced = isPriced(p);
  const was = wasPrice(p);
  const badge = was ? `
    <span class="product-item__badges"><span class="product-item__badge">-${Math.round((1 - p.price / was) * 100)}%</span></span>` : '';
  const price = priced ? `<span>${nowHtml(p)}</span>${was ? ` <del>${usd(was)}</del>` : ''}` : `<span class="abx-soon">${SOON}</span>`;
  const colours = p.variants.filter((v) => v.swatch);
  const dots = colours.length > 1 ? `
    <div class="abx-card__swatches" aria-label="${colours.length} ${esc(p.optionName.toLowerCase())}s">${colours.map((v) => `<span style="--swatch:${v.swatch}" title="${esc(v.name)}"></span>`).join('')}</div>` : '';
  return `<!-- abx-card:${p.handle} --><div class="product-item abx-card" data-abx-card>
  <a href="../products/${p.handle}.html" class="abx-card__media">
    <img src="${img(p.images[ci].file)}" alt="${esc(p.images[ci].alt)}" width="1080" height="1080" loading="lazy">
${p.images.length > 1 ? `    <img class="abx-card__alt" src="${img(p.images[ci === 1 ? 0 : 1].file)}" alt="" width="1080" height="1080" loading="lazy">` : ''}${badge}
    <span class="abx-card__new">New</span>
  </a>
  <div class="card__text product-item__text abx-card__text">
    <a class="product-item__title" href="../products/${p.handle}.html">${esc(p.title)}</a>
    <div class="product-item__price">${price}</div>${dots}
    <a class="button button--solid abx-card__cta" href="../products/${p.handle}.html">View product</a>
  </div>
</div><!-- /abx-card:${p.handle} -->`;
}

function addCard(p) {
  const file = path.join(ROOT, 'collections', 'all.html');
  let html = fs.readFileSync(file, 'utf8');
  const re = new RegExp(`\\n?<!-- abx-card:${p.handle} -->[\\s\\S]*?<!-- /abx-card:${p.handle} -->`);
  const had = re.test(html);
  html = html.replace(re, '');
  const gridOpen = html.match(/<div\s+id="main-collection-product-grid"[^>]*>/);
  if (!gridOpen) throw new Error('collection grid not found');
  html = html.replace(gridOpen[0], gridOpen[0] + '\n' + cardHtml(p));
  if (!had) html = html.replace(/Showing (\d+) products/, (m, n) => `Showing ${+n + 1} products`);
  fs.writeFileSync(file, html, 'utf8');
}

// Homepage "New arrival" band, placed after the collection list ("Shop ANTBOX Directly")
// and before "Customer Favorites"; falls back to the end of <main>.
function spotlightHtml(p) {
  const img = (f) => `assets/extras/${p.handle}/${f}`;
  const href = `products/${p.handle}.html`;
  const was = wasPrice(p);
  const pct = was ? Math.round((1 - p.price / was) * 100) : 0;
  const dots = p.variants.map((v, i) => `<button type="button" class="abx-spot__dot${i === 0 ? ' is-active' : ''}" style="--swatch:${v.swatch}" data-src="${img(p.images[v.image].file)}" data-alt="${esc(p.images[v.image].alt)}" aria-label="Show ${esc(v.name)}" aria-pressed="${i === 0}"></button>`).join('');
  return `<!-- abx-spotlight:${p.handle} --><section class="abx-spot container--large" aria-labelledby="abx-spot-${p.handle}">
  <div class="abx-spot__card">
    <a class="abx-spot__media" href="${href}" tabindex="-1" aria-hidden="true">
      <img src="${img(p.images[0].file)}" alt="${esc(p.images[0].alt)}" width="1080" height="1080" loading="lazy" data-abx-spot-img>
${pct ? `      <span class="product-item__badge abx-spot__badge">-${pct}%</span>` : ''}
    </a>
    <div class="abx-spot__body">
      <span class="abx-spot__eyebrow">New arrival</span>
      <h2 id="abx-spot-${p.handle}" class="abx-spot__title">${esc(p.title)}</h2>
      <p class="abx-spot__tagline">${esc(p.tagline)}</p>
      <ul class="abx-spot__list">${p.highlights.slice(0, 3).map((h) => `<li>${esc(h)}</li>`).join('')}</ul>
      <div class="abx-spot__colors"><span>${p.variants.length} colors</span>${dots}</div>
      <div class="abx-spot__buy">
        <div class="abx-spot__price"><strong>${nowHtml(p)}</strong>${was ? ` <del>${usd(was)}</del>` : ''}</div>
        <a class="button button--solid abx-spot__cta" href="${href}">Shop the mirror</a>
      </div>
    </div>
  </div>
  <script>
  (function () {
    var s = document.currentScript.parentElement, im = s.querySelector('[data-abx-spot-img]');
    s.querySelectorAll('.abx-spot__dot').forEach(function (d) {
      d.addEventListener('click', function () {
        im.src = d.dataset.src; im.alt = d.dataset.alt;
        s.querySelectorAll('.abx-spot__dot').forEach(function (x) { x.classList.toggle('is-active', x === d); x.setAttribute('aria-pressed', x === d); });
      });
    });
  })();
  </script>
</section><!-- /abx-spotlight:${p.handle} -->`;
}

function addSpotlight(p) {
  const file = path.join(ROOT, 'index.html');
  let html = fs.readFileSync(file, 'utf8');
  html = html.replace(new RegExp(`<!-- abx-spotlight:${p.handle} -->[\\s\\S]*?<!-- /abx-spotlight:${p.handle} -->\\n?`), '');
  const anchor = html.match(/<div id="shopify-section-[^"]*__b7761801-629d-44e7-861f-5c39bcca07a0"/);
  if (anchor) html = html.replace(anchor[0], spotlightHtml(p) + '\n' + anchor[0]);
  else html = html.replace('</main>', spotlightHtml(p) + '\n</main>');
  fs.writeFileSync(file, html, 'utf8');
  return anchor ? 'before Why Easy Deco Home' : 'at end of main (anchor not found)';
}

// Homepage "Keep your cool" pair: every extra with a homepageFeature block, side by side,
// placed after the mirror spotlight and before Why Easy Deco Home. The heading is written
// for the current pair (sunshade + wine chiller); change it if the pair changes.
const DUO = {
  eyebrow: 'New to the range',
  title: 'Keep your cool, in the car and at the table',
  lead: 'Two new arrivals for the hottest months. Prices are on the way: ask about either one and we’ll get back to you.',
  leadPriced: 'Two new arrivals for the hottest months, ready to order now.',
};
function duoHtml(list) {
  const tiles = list.map((p) => {
    const h = p.homepageFeature;
    const href = `products/${p.handle}.html`;
    const price = isPriced(p) ? `<span class="abx-duo__price">${nowHtml(p)}</span>` : `<span class="abx-duo__soon">${SOON}</span>`;
    return `
    <article class="abx-duo__tile">
      <a class="abx-duo__media" href="${href}" tabindex="-1" aria-hidden="true">
        <img src="assets/extras/${p.handle}/${h.image}" alt="" width="1000" height="1000" loading="lazy" style="object-position:${h.position || '50% 50%'}">
      </a>
      <div class="abx-duo__body">
        <span class="abx-duo__tag">${esc(h.eyebrow)}</span>
        <h3 class="abx-duo__name"><a href="${href}">${esc(p.title)}</a></h3>
        <p class="abx-duo__pitch">${esc(h.pitch)}</p>
        <ul class="abx-duo__facts">${h.facts.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
        <div class="abx-duo__foot">
          ${price}
          <div class="abx-duo__ctas">
            <a class="button button--solid abx-duo__cta" href="${href}">See the details</a>
            ${isPriced(p) ? '' : `<a class="abx-duo__ask" href="${esc(enquireHref(p))}">Ask about it</a>`}
          </div>
        </div>
      </div>
    </article>`;
  }).join('');
  return `<!-- abx-duo --><section class="abx-duo container--large" aria-labelledby="abx-duo-title">
  <div class="abx-duo__head">
    <span class="abx-duo__eyebrow">${esc(DUO.eyebrow)}</span>
    <h2 id="abx-duo-title" class="abx-duo__title">${esc(DUO.title)}</h2>
    <p class="abx-duo__lead">${esc(list.every(isPriced) ? DUO.leadPriced : DUO.lead)}</p>
  </div>
  <div class="abx-duo__grid">${tiles}
  </div>
</section><!-- /abx-duo -->`;
}
function addDuo(list) {
  const file = path.join(ROOT, 'index.html');
  let html = fs.readFileSync(file, 'utf8');
  html = html.replace(/<!-- abx-duo -->[\s\S]*?<!-- \/abx-duo -->\n?/, '');
  if (!list.length) { fs.writeFileSync(file, html, 'utf8'); return 'none'; }
  const anchor = html.match(/<div id="shopify-section-[^"]*__b7761801-629d-44e7-861f-5c39bcca07a0"/);
  if (anchor) html = html.replace(anchor[0], duoHtml(list) + '\n' + anchor[0]);
  else html = html.replace('</main>', duoHtml(list) + '\n</main>');
  fs.writeFileSync(file, html, 'utf8');
  return anchor ? 'before Why Easy Deco Home' : 'at end of main (anchor not found)';
}

const dir = path.join(ROOT, 'extras');
const featured = [];
const byHandle = {};
for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
  const p = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  if (p.homepageFeature) featured.push(p);
  byHandle[p.handle] = p;
  fs.writeFileSync(path.join(ROOT, 'products', p.handle + '.html'), renderPage(p), 'utf8');
  addCard(p);
  console.log(`product page: products/${p.handle}.html  (+ card in collections/all.html)`);
  if (p.homepageSpotlight && !isPriced(p)) console.warn(`  note: ${p.handle} has no price, so it is left off the homepage spotlight`);
  else if (p.homepageSpotlight) console.log(`  homepage spotlight: ${addSpotlight(p)}`);
}
const duoAt = addDuo(featured);
if (featured.length) console.log(`homepage "keep your cool" pair (${featured.map((p) => p.handle).join(", ")}): ${duoAt}`);

// Collection pages made only of extras (homepage.json "collections"), e.g. Car & Travel.
// Same shell as the product pages; <main> is a heading plus the products' collection cards.
function collectionMain(c, prods) {
  return `
    <main id="main" class="main-content">
<!-- abx-collection: generated by _addproduct.js from homepage.json (${c.handle}) -->
<div class="abx-coll container--large">
  <nav class="abx-crumbs" aria-label="breadcrumbs">
    <a href="../index.html">Home</a><span aria-hidden="true">/</span><a href="all.html">All products</a><span aria-hidden="true">/</span><span>${esc(c.title)}</span>
  </nav>
  <header class="abx-coll__head">
    <h1 class="abx-coll__title">${esc(c.title)}</h1>
    <p class="abx-coll__lead">${esc(c.lead)}</p>
    <p class="abx-coll__count">${prods.length} product${prods.length === 1 ? '' : 's'}</p>
  </header>
  <div class="abx-coll__grid">
${prods.map((p) => cardHtml(p)).join('\n')}
  </div>
</div>
    </main>`;
}
const HOME = JSON.parse(fs.readFileSync(path.join(ROOT, 'homepage.json'), 'utf8'));
for (const c of HOME.collections || []) {
  const prods = c.products.map((h) => {
    if (!byHandle[h]) throw new Error(`collection ${c.handle}: no extras/${h}.json`);
    return byHandle[h];
  });
  const first = prods[0];
  const page = renderPage(
    { handle: c.handle, title: c.title, seoTitle: c.seoTitle, seoDescription: c.seoDescription, source: 'homepage.json', price: null },
    { main: collectionMain(c, prods), path: `collections/${c.handle}`, image: imgPath(first, first.images[0].file) },
  );
  fs.writeFileSync(path.join(ROOT, 'collections', c.handle + '.html'), page, 'utf8');
  console.log(`collection page: collections/${c.handle}.html (${prods.map((p) => p.handle).join(', ')})`);
}

// Long-form feature pages ("featurePage" in extras/<handle>.json) -> pages/<slug>.html.
// Features, specs and sizes come from the product; the block adds the hero, steps and pairing.
function featureMain(p) {
  const F = p.featurePage;
  const img = imgPath(p, p.images[0].file);
  const href = `../products/${p.handle}.html`;
  const pair = F.pair && byHandle[F.pair];
  if (F.pair && !pair) throw new Error(`feature ${F.slug}: no extras/${F.pair}.json`);
  const inBox = (p.specs.find(([k]) => k === 'In the box') || [])[1];
  const price = isPriced(p) ? `<strong class="abx-feat__price">${nowHtml(p)}</strong>` : `<span class="abx-feat__soon">${SOON}</span>`;
  const ask = isPriced(p) ? '' : `<a class="abx-feat__ghost" href="${esc(enquireHref(p))}">Ask about it</a>`;
  return `
    <main id="main" class="main-content">
<!-- abx-feature: generated by _addproduct.js from extras/${p.handle}.json (featurePage) -->
<div class="abx-feat">
  <div class="container--large">
    <nav class="abx-crumbs" aria-label="breadcrumbs">
      <a href="../index.html">Home</a><span aria-hidden="true">/</span><a href="${href}">${esc(p.title)}</a><span aria-hidden="true">/</span><span>How it works</span>
    </nav>
  </div>

  <section class="abx-feat__hero container--large" aria-labelledby="abx-feat-title">
    <div class="abx-feat__copy">
      <span class="abx-feat__eyebrow">${esc(F.eyebrow)}</span>
      <h1 id="abx-feat-title" class="abx-feat__title">${esc(F.title)}</h1>
      <p class="abx-feat__lead">${esc(F.lead)}</p>
      <ul class="abx-feat__chips">${F.chips.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>
      <div class="abx-feat__buy">
        ${price}
        <div class="abx-feat__ctas">
          <a class="button button--solid abx-feat__cta" href="${href}">See sizes and details</a>
          ${ask}
        </div>
      </div>
    </div>
    <div class="abx-feat__media">
      <img src="${img}" alt="${esc(p.images[0].alt)}" width="720" height="900" fetchpriority="high">
    </div>
  </section>

  <section class="abx-feat__band container--large" aria-labelledby="abx-feat-why">
    <h2 id="abx-feat-why" class="abx-feat__h2">${esc(F.featuresTitle)}</h2>
    <div class="abx-feat__features">${p.features.map((f, i) => `
      <div class="abx-feat__feature"><span class="abx-feat__num">${String(i + 1).padStart(2, '0')}</span><h3>${esc(f.title)}</h3><p>${esc(f.text)}</p></div>`).join('')}
    </div>
  </section>

  <section class="abx-feat__band abx-feat__split container--large" aria-labelledby="abx-feat-sizes">
    <div>
      <h2 id="abx-feat-sizes" class="abx-feat__h2">Two sizes</h2>
      <div class="abx-feat__sizes">${F.sizes.map((s) => `
        <a class="abx-feat__size" href="${href}"><strong>${esc(s.name)}</strong><span>${esc(s.text)}</span></a>`).join('')}
      </div>
    </div>${inBox ? `
    <div class="abx-feat__box">
      <h2 class="abx-feat__h2">In the box</h2>
      <ul>${inBox.split(/,\s*/).map((x) => `<li>${esc(x.charAt(0).toUpperCase() + x.slice(1))}</li>`).join('')}</ul>
    </div>` : ''}
  </section>

  <section class="abx-feat__band container--large" aria-labelledby="abx-feat-steps">
    <h2 id="abx-feat-steps" class="abx-feat__h2">From box to backyard</h2>
    <ol class="abx-feat__steps">${F.steps.map((s) => `
      <li><h3>${esc(s.title)}</h3><p>${esc(s.text)}</p></li>`).join('')}
    </ol>${F.safety ? `
    <p class="abx-feat__safety" role="note"><strong>Water safety:</strong> ${esc(F.safety)}</p>` : ''}
  </section>${pair ? `

  <section class="abx-feat__band container--large" aria-labelledby="abx-feat-pair">
    <div class="abx-feat__pair">
      <div>
        <h2 id="abx-feat-pair" class="abx-feat__h2">${esc(F.pairTitle)}</h2>
        <p class="abx-feat__lead">${esc(F.pairText)}</p>
      </div>
      <div class="abx-feat__paircard">
${cardHtml(pair)}
      </div>
    </div>
  </section>` : ''}

  <section class="abx-feat__end container--large">
    <div class="abx-feat__endcard">
      <h2>${isPriced(p) ? 'Ready for summer?' : 'Prices are on the way'}</h2>
      <p>${isPriced(p) ? 'Pick your size and we\'ll get it on its way.' : 'Ask about the pool and we\'ll get back to you with prices for both sizes.'}</p>
      <div class="abx-feat__ctas">
        ${isPriced(p) ? `<a class="button button--solid abx-feat__cta abx-feat__cta--gold" href="${href}">Shop the pool</a>` : `<a class="button button--solid abx-feat__cta abx-feat__cta--gold" href="${esc(enquireHref(p))}">Ask about the pool</a>
        <a class="abx-feat__ghost abx-feat__ghost--light" href="${href}">See sizes and details</a>`}
      </div>
    </div>
  </section>
</div>
    </main>`;
}
for (const p of Object.values(byHandle)) {
  if (!p.featurePage) continue;
  const F = p.featurePage;
  const page = renderPage(
    { handle: F.slug, title: F.title, seoTitle: F.seoTitle, seoDescription: F.seoDescription, source: `extras/${p.handle}.json featurePage`, price: null },
    { main: featureMain(p), path: `pages/${F.slug}`, image: imgPath(p, p.images[0].file) },
  );
  fs.writeFileSync(path.join(ROOT, 'pages', F.slug + '.html'), page, 'utf8');
  console.log(`feature page: pages/${F.slug}.html (${p.handle})`);
}
