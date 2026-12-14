/* Theme product pages (_pdp.js): on desktop the stacked photo column becomes one photo with
   arrows and a row of thumbnails, like the newer product pages. Phones keep the theme's swipe slider. */
(function () {
  'use strict';
  var gal = document.querySelector('.product-gallery[data-js-product-gallery]');
  if (!gal || gal.classList.contains('abx-pgal')) return;
  var items = [].slice.call(gal.querySelectorAll('.product-gallery-item'));
  if (items.length < 2) return;
  var cur = 0;

  var thumbs = document.createElement('div');
  thumbs.className = 'abx-pthumbs';
  thumbs.setAttribute('role', 'group');
  thumbs.setAttribute('aria-label', 'Product photos');
  var btns = items.map(function (it, i) {
    var img = it.querySelector('img');
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'abx-pthumb';
    b.setAttribute('aria-label', 'Show photo ' + (i + 1) + ' of ' + items.length);
    if (img) {
      var t = document.createElement('img');
      t.src = img.getAttribute('src');
      t.alt = '';
      t.loading = 'lazy';
      t.width = 96; t.height = 96;
      b.appendChild(t);
    }
    b.addEventListener('click', function () { show(i); });
    thumbs.appendChild(b);
    return b;
  });

  function arrow(dir, label) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'abx-parrow abx-parrow--' + dir;
    b.setAttribute('aria-label', label);
    b.innerHTML = dir === 'prev' ? '&lsaquo;' : '&rsaquo;';
    b.addEventListener('click', function () { show(cur + (dir === 'prev' ? -1 : 1)); });
    return b;
  }
  var stage = gal.querySelector('css-slider') || gal;
  stage.classList.add('abx-pstage');
  stage.appendChild(arrow('prev', 'Previous photo'));
  stage.appendChild(arrow('next', 'Next photo'));
  gal.appendChild(thumbs);

  function show(i) {
    cur = (i + items.length) % items.length;
    items.forEach(function (it, k) { it.classList.toggle('abx-on', k === cur); });
    btns.forEach(function (b, k) {
      b.classList.toggle('is-active', k === cur);
      if (k === cur) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    });
    var img = items[cur].querySelector('img');
    if (img && img.loading === 'lazy') img.loading = 'eager';
  }
  gal.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowLeft') { show(cur - 1); e.preventDefault(); }
    if (e.key === 'ArrowRight') { show(cur + 1); e.preventDefault(); }
  });
  gal.classList.add('abx-pgal');
  show(0);
})();

/* Option prices: the theme can't re-render its price block without Shopify, so when another option
   is picked, show that option's price from data/products.json (real A$ price from prices.json,
   else its example price) in the price block and the sticky bar. */
(function () {
  'use strict';
  var page = document.querySelector('product-page');
  var idInput = page && page.querySelector('form[action$="/cart/add"] input[name="id"]');
  var me = document.currentScript || document.querySelector('script[src*="modern/pdp.js"]');
  if (!idInput || !me || !window.fetch) return;
  var ROOT = new URL('../', me.src).href;
  fetch(ROOT + 'data/products.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (cat) {
    var product = null;
    cat.products.forEach(function (p) { p.variants.forEach(function (v) { if (v.id === idInput.value) product = p; }); });
    if (!product || !product.variants.some(function (v) { return v.prices && typeof v.prices.AUD === 'number'; })) return;
    function fmt(n) { return 'A$' + n.toLocaleString('en-AU', n % 1 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : {}); }
    function sync() {
      var picked = [].map.call(page.querySelectorAll('input.product-variant__input:checked'), function (i) { return i.value; }).join(' / ');
      var v = product.variants.find(function (x) { return x.match === picked; }) || (product.variants.length === 1 ? product.variants[0] : null);
      if (!v) return;
      var n = v.prices && typeof v.prices.AUD === 'number' ? v.prices.AUD : (v.example_prices || {}).AUD;
      if (typeof n !== 'number') return;
      var text = fmt(n);
      document.querySelectorAll('.main-product-price .product-price--original .ab-price, .sticky-add-to-cart__price-original .ab-price').forEach(function (s) {
        if (s.textContent !== text) { s.textContent = text; s.setAttribute('data-aud', text); s.setAttribute('data-nzd', text); }
      });
    }
    page.addEventListener('change', function (e) { if (e.target.matches && e.target.matches('input.product-variant__input')) setTimeout(sync, 0); });
    // For the store's original options the theme also reloads the page to redraw its price block,
    // and that copy carries the page's starting price: whenever it redraws, put the picked price back.
    if (window.MutationObserver) {
      var queued = false;
      var mo = new MutationObserver(function () {
        if (queued) return;
        queued = true;
        requestAnimationFrame(function () { queued = false; sync(); });
      });
      [page, document.querySelector('.sticky-add-to-cart')].forEach(function (el) {
        if (el) mo.observe(el, { childList: true, subtree: true, characterData: true });
      });
    }
    sync();
  }).catch(function () { /* prices stay as built */ });
})();
