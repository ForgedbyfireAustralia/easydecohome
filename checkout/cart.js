/* Cart + checkout (ported from Easy Deco Home).
   - Takes over the theme's Shopify "Add to cart" forms and cart icon (there is no Shopify here).
   - Cart lives in localStorage "store-cart"; prices come from data/products.json through
     checkout/pricing.js, in the shopper's region currency (AU/NZ switch, localStorage "store-region").
   - checkout.html: three steps (details, delivery, payment). "Continue to payment" calls the
     create-payment function, which works out the amount itself, then the Airwallex Drop-in takes
     cards, Apple Pay and Google Pay. An order only counts as paid once Airwallex's webhook confirms it.
   - Local preview (no Netlify functions): "Place test order (no payment)" instead. */
(function () {
  'use strict';
  var script = document.currentScript;
  var ROOT = script ? new URL('../', script.src).href : '/';
  var PX = window.StorePricing;
  var KEY = 'store-cart', RKEY = 'store-region';
  var PAY_ENDPOINT = '/.netlify/functions/create-payment';
  var AWX_SDK = 'https://static.airwallex.com/components/sdk/v1/index.js';
  var CAT = null, SHIP = null, INDEX = {};
  var isLocalPreview = function () {
    return location.protocol === 'file:' || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || /\.localhost$/.test(location.hostname);
  };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  /* marks [PLACEHOLDER] text so it's obvious it still needs a real value */
  function ph(s) { return esc(s).replace(/\[([^\]]+)\]/g, '<span class="abc-ph">[$1]</span>'); }
  function $(sel, root) { return (root || document).querySelector(sel); }

  /* ---------- data ---------- */
  var ready = Promise.all([
    fetch(ROOT + 'data/products.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }),
    fetch(ROOT + 'data/shipping.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }),
  ]).then(function (d) {
    CAT = d[0]; SHIP = d[1];
    CAT.products.forEach(function (p) { p.variants.forEach(function (v) { INDEX[v.id] = { product: p, variant: v }; }); });
  });
  var ctx = function () { return { products: CAT, shipping: SHIP, allowExamples: !!CAT.show_example_prices }; };

  /* ---------- region / country ---------- */
  function region() {
    if (window.AB_LOCALE && window.AB_LOCALE.nz === false) return 'au';
    if (document.documentElement.dataset.forceRegion) return document.documentElement.dataset.forceRegion;
    try { return localStorage.getItem(RKEY) === 'nz' ? 'nz' : 'au'; } catch (e) { return 'au'; }
  }
  function country() { return PX.findCountry(SHIP, region() === 'nz' ? 'NZ' : 'AU'); }
  function setCountry(code) {
    var r = code === 'NZ' ? 'nz' : 'au';
    if (window.ABRegion) window.ABRegion.set(r);
    else { try { localStorage.setItem(RKEY, r); } catch (e) { /* ignore */ } }
  }
  function money(n, cur) {
    var pre = cur === 'NZD' ? 'NZ$' : 'A$';
    var s = Math.round(n * 100) % 100 ? n.toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : n.toLocaleString('en-AU');
    return pre + s;
  }

  /* ---------- cart store ---------- */
  function read() {
    try { var c = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(c) ? c.filter(function (l) { return l && typeof l.id === 'string' && l.q > 0; }) : []; } catch (e) { return []; }
  }
  var memory = read();
  function lines() { var c = read(); return c.length || !memory.length ? c : memory; }
  function save(c) {
    memory = c;
    try { localStorage.setItem(KEY, JSON.stringify(c)); } catch (e) { /* this page only */ }
    badge(); renderAll();
  }
  function add(id, q) {
    var c = lines(), l = c.find(function (x) { return x.id === id; });
    if (l) l.q = Math.min(PX.MAX_QTY, l.q + q); else c.push({ id: id, q: Math.min(PX.MAX_QTY, q) });
    save(c);
  }
  function setQty(id, q) { save(lines().map(function (l) { return l.id === id ? { id: id, q: Math.max(1, Math.min(PX.MAX_QTY, q)) } : l; })); }
  function remove(id) { save(lines().filter(function (l) { return l.id !== id; })); }
  function count() { return lines().reduce(function (n, l) { return n + l.q; }, 0); }
  function known() { return lines().filter(function (l) { return INDEX[l.id]; }); }
  function quoteNow() { return PX.quote({ country: country().code, items: known().map(function (l) { return { id: l.id, q: l.q }; }) }, ctx()); }

  function badge() {
    var n = count();
    document.querySelectorAll('[data-cart-count]').forEach(function (b) { b.textContent = n; b.classList.toggle('hidden', n === 0); });
  }

  /* ---------- taking over the theme's add-to-cart ---------- */
  function variantFromForm(form) {
    var hid = form.querySelector('input[name="id"]'), hidId = hid && hid.value;
    var scope = form.closest('.product-item') || form.closest('product-page') || form.closest('.shopify-section') || form;
    var picked = Array.prototype.map.call(scope.querySelectorAll('input.product-variant__input:checked'), function (i) { return i.value; });
    var base = hidId && INDEX[hidId];
    if (base && picked.length) {
      var want = picked.join(' / ');
      var v = base.product.variants.find(function (x) { return x.match === want; });
      if (v) return v.id;
    }
    return hidId;
  }
  function qtyFromForm(form) {
    var scope = form.closest('product-page') || form;
    var q = form.querySelector('input[name="quantity"]') || scope.querySelector('.qty-selector');
    var n = q ? parseInt(q.value, 10) : 1;
    return n > 0 ? n : 1;
  }
  function addFromForm(form) {
    ready.then(function () {
      var id = variantFromForm(form), it = id && INDEX[id];
      if (!it) { toast("This product isn't available to buy here yet."); return; }
      if (it.variant.available === false) { toast(it.product.title + ' is sold out.'); return; }
      var qty = qtyFromForm(form);
      add(id, qty);
      openDrawer(id);
      trackAdd(id, qty);
    });
  }
  document.addEventListener('submit', function (e) {
    var f = e.target;
    if (f && f.matches && f.matches('form[action$="/cart/add"]')) { e.preventDefault(); e.stopImmediatePropagation(); addFromForm(f); }
  }, true);
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('button[name="add"], [data-js-product-add-to-cart]');
    if (b) {
      var f = b.form || b.closest('form');
      if (f && /\/cart\/add$/.test(f.getAttribute('action') || '')) { e.preventDefault(); e.stopImmediatePropagation(); addFromForm(f); return; }
    }
    var c = e.target.closest && e.target.closest('a.area--cart, [data-ab-open-cart]');
    if (c && !document.querySelector('[data-ab-cartpage]')) { e.preventDefault(); e.stopImmediatePropagation(); openDrawer(); }
  }, true);

  /* for the generated product pages (trifold mirror) */
  window.ABCart = {
    add: function (id, q) { return ready.then(function () { if (!INDEX[id]) { toast("This product isn't available to buy here yet."); return false; } add(id, q || 1); openDrawer(id); trackAdd(id, q || 1); return true; }); },
    open: function () { openDrawer(); },
  };

  /* ---------- Meta Pixel shopping events (the pixel itself is in every page's <head>: _pixel.js) ----------
     Products are identified by their handle, values are what the shopper is charged (delivery not
     included), in the region currency. Purchase carries the order number as its event id, so Meta
     counts it once, and fires only for real payments (not sandbox or preview test orders). */
  function track(ev, data, eventId) {
    if (typeof window.fbq !== 'function') return;
    try { if (eventId) window.fbq('track', ev, data, { eventID: eventId }); else window.fbq('track', ev, data); } catch (e) { /* never block the shop */ }
  }
  function pixelData(lines, currency, value) {
    var ids = [];
    lines.forEach(function (l) { if (ids.indexOf(l.handle) === -1) ids.push(l.handle); });
    return {
      content_type: 'product', content_ids: ids, currency: currency, value: value,
      contents: lines.map(function (l) { return { id: l.handle, quantity: l.qty, item_price: l.unit }; }),
      num_items: lines.reduce(function (n, l) { return n + l.qty; }, 0),
    };
  }
  function trackAdd(id, q) {
    var r = PX.quote({ country: country().code, items: [{ id: id, q: q }] }, ctx());
    if (r.ok && r.lines.length) track('AddToCart', pixelData(r.lines, r.currency, r.lines[0].amount));
  }
  function trackView() {
    var it = null, hid = $('product-page form[action$="/cart/add"] input[name="id"]');
    if (hid && INDEX[hid.value]) it = INDEX[hid.value];
    else {
      var m = location.pathname.match(/\/products\/([^\/?#]+?)(?:\.html)?$/);
      var p = m && CAT.products.find(function (x) { return x.handle === m[1]; });
      if (p) it = { product: p, variant: p.variants[0] };
    }
    if (!it) return;
    var r = PX.quote({ country: country().code, items: [{ id: it.variant.id, q: 1 }] }, ctx());
    var data = { content_type: 'product', content_ids: [it.product.handle], content_name: it.product.title };
    if (r.ok) { data.value = r.lines[0].amount; data.currency = r.currency; }
    track('ViewContent', data);
  }
  var PENDING = 'store-px-order';
  function trackPurchase(o) {
    if (!o || o.mode === 'test' || o.sandbox || !o.no) return;
    var flag = 'store-px-sent-' + o.no;
    try { if (localStorage.getItem(flag)) return; localStorage.setItem(flag, '1'); } catch (e) { /* track anyway */ }
    track('Purchase', pixelData(o.lines || [], o.currency, o.total), o.no);
  }

  function toast(msg) {
    var t = $('.abc-toast');
    if (!t) { t = document.createElement('div'); t.className = 'abc-toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.textContent = msg; t.classList.add('is-on');
    clearTimeout(toast.t); toast.t = setTimeout(function () { t.classList.remove('is-on'); }, 3200);
  }

  /* ---------- shared rendering ---------- */
  function lineHTML(l, editable) {
    var it = INDEX[l.id], cur = country().currency;
    if (!it) return '';
    var p = PX.unitPrice(it.variant, cur, ctx().allowExamples);
    return '<li class="abc-line" data-id="' + esc(l.id) + '">' +
      '<a class="abc-line__img" href="' + ROOT + 'products/' + esc(it.product.handle) + '.html">' + (it.product.image ? '<img src="' + ROOT + esc(it.product.image) + '" alt="" width="80" height="80" loading="lazy">' : '') + '</a>' +
      '<div class="abc-line__info"><a class="abc-line__name" href="' + ROOT + 'products/' + esc(it.product.handle) + '.html">' + esc(it.product.title) + '</a>' +
      (it.variant.title ? '<span class="abc-line__opt">' + esc(it.variant.title) + '</span>' : '') +
      '<span class="abc-line__unit">' + (p ? money(p.amount, cur) : 'Price coming soon') + '</span>' +
      (editable ? '<div class="abc-line__row"><div class="abc-qty"><button type="button" data-q="-1" aria-label="Decrease quantity">&minus;</button><input type="number" min="1" max="' + PX.MAX_QTY + '" value="' + l.q + '" aria-label="Quantity" inputmode="numeric"><button type="button" data-q="1" aria-label="Increase quantity">+</button></div><button type="button" class="abc-link" data-remove>Remove</button></div>' : '<span class="abc-line__opt">Qty ' + l.q + '</span>') +
      '</div><span class="abc-line__amt">' + (p ? money(p.amount * l.q, cur) : '') + '</span></li>';
  }
  function totalsHTML(q, cur) {
    var c = country();
    var sub = q.ok ? q.subtotal : known().reduce(function (s, l) { var p = PX.unitPrice(INDEX[l.id].variant, cur, ctx().allowExamples); return s + (p ? p.amount * l.q : 0); }, 0);
    var fr = q.ok ? (q.freight === 0 ? 'Free' : money(q.freight, cur)) : (q.code === 'freight_unavailable' ? 'Not available yet' : 'Calculated at checkout');
    return '<div class="abc-sum"><div class="abc-sum__row"><span>Subtotal</span><span>' + money(PX.r2(sub), cur) + '</span></div>' +
      '<div class="abc-sum__row"><span>Delivery to ' + esc(c.name) + '</span><span>' + fr + '</span></div>' +
      (q.ok ? '<div class="abc-sum__row abc-sum__total"><span>Total</span><span>' + money(q.total, cur) + ' <small>' + esc(cur) + '</small></span></div>' : '') +
      (q.ok && q.example ? '<p class="abc-note">Test prices: they can only be charged in sandbox mode.</p>' : '') +
      (!q.ok && q.code !== 'empty' ? '<p class="abc-err" role="alert">' + esc(q.error) + '</p>' : '') + '</div>';
  }
  function bindLines(root) {
    root.querySelectorAll('.abc-line').forEach(function (li) {
      var id = li.dataset.id, inp = li.querySelector('input');
      li.querySelectorAll('[data-q]').forEach(function (b) { b.addEventListener('click', function () { var l = lines().find(function (x) { return x.id === id; }); if (l) setQty(id, l.q + Number(b.dataset.q)); }); });
      if (inp) inp.addEventListener('change', function () { setQty(id, parseInt(inp.value, 10) || 1); });
      var rm = li.querySelector('[data-remove]'); if (rm) rm.addEventListener('click', function () { remove(id); });
    });
  }

  /* ---------- drawer ---------- */
  var drawer, veil, lastFocus = null, justAdded = null;
  function buildDrawer() {
    if (drawer) return;
    veil = document.createElement('div'); veil.className = 'abc-veil'; veil.hidden = true;
    drawer = document.createElement('aside');
    drawer.className = 'abc-drawer'; drawer.hidden = true;
    drawer.setAttribute('role', 'dialog'); drawer.setAttribute('aria-modal', 'true'); drawer.setAttribute('aria-labelledby', 'abc-title');
    drawer.innerHTML = '<header class="abc-drawer__head"><h2 id="abc-title">Your cart</h2><button type="button" class="abc-x" aria-label="Close cart">&times;</button></header><div class="abc-drawer__body"></div><footer class="abc-drawer__foot"></footer>';
    document.body.appendChild(veil); document.body.appendChild(drawer);
    veil.addEventListener('click', closeDrawer);
    drawer.querySelector('.abc-x').addEventListener('click', closeDrawer);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !drawer.hidden) closeDrawer(); });
  }
  function renderDrawer() {
    if (!drawer || drawer.hidden || !CAT) return;
    var ls = known(), cur = country().currency, q = quoteNow();
    var it = justAdded && INDEX[justAdded];
    drawer.querySelector('.abc-drawer__body').innerHTML =
      (it ? '<p class="abc-added" role="status">Added: ' + esc(it.product.title) + (it.variant.title ? ' (' + esc(it.variant.title) + ')' : '') + '</p>' : '') +
      (ls.length ? '<ul class="abc-lines">' + ls.map(function (l) { return lineHTML(l, true); }).join('') + '</ul>' : '<div class="abc-empty"><p>Your cart is empty.</p></div>');
    drawer.querySelector('.abc-drawer__foot').innerHTML = ls.length
      ? totalsHTML(q, cur) + '<a class="abc-btn" href="' + ROOT + 'checkout.html">Checkout</a><button type="button" class="abc-btn abc-btn--ghost" data-close>Continue shopping</button>'
      : '<button type="button" class="abc-btn" data-close>Continue shopping</button>';
    bindLines(drawer);
    drawer.querySelectorAll('[data-close]').forEach(function (b) { b.addEventListener('click', closeDrawer); });
  }
  function openDrawer(added) {
    ready.then(function () {
      buildDrawer();
      justAdded = added || null;
      lastFocus = document.activeElement;
      veil.hidden = false; drawer.hidden = false; document.documentElement.classList.add('abc-lock');
      renderDrawer();
      drawer.querySelector('.abc-x').focus();
    });
  }
  function closeDrawer() {
    if (!drawer) return;
    veil.hidden = true; drawer.hidden = true; document.documentElement.classList.remove('abc-lock'); justAdded = null;
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  /* ---------- cart page (cart.html) ---------- */
  function renderCartPage() {
    var root = $('[data-ab-cartpage]'); if (!root || !CAT) return;
    var ls = known(), cur = country().currency, q = quoteNow();
    root.innerHTML = ls.length
      ? '<div class="abc-page"><ul class="abc-lines">' + ls.map(function (l) { return lineHTML(l, true); }).join('') + '</ul><aside class="abc-page__sum">' + totalsHTML(q, cur) + '<a class="abc-btn" href="' + ROOT + 'checkout.html">Checkout</a></aside></div>'
      : '<div class="abc-empty"><p>Your cart is empty.</p><a class="abc-btn" href="' + ROOT + 'collections/all.html">Shop all products</a></div>';
    bindLines(root);
  }

  /* ---------- checkout (checkout.html) ---------- */
  var co = { name: '', email: '', phone: '', line1: '', line2: '', city: '', region: '', postcode: '', agree: false, pay: null, busy: false, order: null };
  function field(id, label, attrs, full) { return '<label class="abc-f' + (full ? ' abc-f--full' : '') + '"><span>' + label + '</span><input id="co-' + id + '" value="' + esc(co[id]) + '" ' + (attrs || '') + '></label>'; }
  function regionField(c) {
    if (c.regions && c.regions.length) return '<label class="abc-f"><span>' + esc(c.region_label) + '</span><select id="co-region" autocomplete="address-level1"><option value="">Choose</option>' + c.regions.map(function (r) { return '<option ' + (co.region === r ? 'selected' : '') + '>' + esc(r) + '</option>'; }).join('') + '</select></label>';
    return field('region', esc(c.region_label || 'Region') + ' (optional)', 'autocomplete="address-level1"');
  }
  function readCo() {
    ['name', 'email', 'phone', 'line1', 'line2', 'city', 'region', 'postcode'].forEach(function (k) { var el = $('#co-' + k); if (el) co[k] = el.value.trim(); });
    var a = $('#co-agree'); if (a) co.agree = a.checked;
  }
  function checkCo() {
    readCo(); var c = country();
    if (!co.name) return 'Add your full name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(co.email)) return 'Add an email so we can send your receipt.';
    if (!/^[0-9 +()-]{8,}$/.test(co.phone)) return 'Add a mobile number for delivery updates.';
    if (!co.line1 || !co.city) return 'Add your street address and ' + (c.code === 'AU' ? 'suburb' : 'town or city') + '.';
    if (c.regions && c.regions.length && c.regions.indexOf(co.region) === -1) return 'Choose your ' + String(c.region_label).toLowerCase() + '.';
    if (c.postcode_pattern && !new RegExp(c.postcode_pattern).test(co.postcode)) return 'Check your postcode.';
    if (!co.agree) return 'Tick the box to agree to the terms of sale.';
    var q = quoteNow(); if (!q.ok) return q.error;
    return '';
  }
  function showErr(m) { var el = $('#coErr'); if (el) el.textContent = m; }
  function summaryHTML(paying) {
    var cur = country().currency, q = quoteNow(), p = co.pay && co.pay.mode === 'awx' ? co.pay : null;
    return '<aside class="abc-cosum"><h2>Order summary</h2><ul class="abc-lines">' + known().map(function (l) { return lineHTML(l, false); }).join('') + '</ul>' +
      (p ? '<div class="abc-sum"><div class="abc-sum__row"><span>Subtotal</span><span>' + money(p.subtotal, p.currency) + '</span></div><div class="abc-sum__row"><span>Delivery</span><span>' + (p.freight === 0 ? 'Free' : money(p.freight, p.currency)) + '</span></div><div class="abc-sum__row abc-sum__total"><span>Total</span><span>' + money(p.amount, p.currency) + ' <small>' + esc(p.currency) + '</small></span></div></div>' : totalsHTML(q, cur)) +
      (paying ? '' : '<a class="abc-link" href="' + ROOT + 'cart.html">Edit cart</a>') + '</aside>';
  }
  function renderCheckout() {
    var root = $('[data-ab-checkout]'); if (!root || !CAT) return;
    if (co.order) return renderDone(root);
    if (!known().length) { root.innerHTML = '<div class="abc-empty"><h1>Checkout</h1><p>Your cart is empty.</p><a class="abc-btn" href="' + ROOT + 'collections/all.html">Shop all products</a></div>'; return; }
    if (co.pay && co.pay.mounted) return; // the Airwallex form is live: don't rebuild it
    var c = country(), q = quoteNow(), p = co.pay;
    if (p && p.mode === 'awx') {
      root.innerHTML = '<h1>Checkout</h1><div class="abc-cogrid"><div>' +
        '<section class="abc-step"><h2><i>1</i>Your details</h2><p class="abc-review"><b>' + esc(co.name) + '</b><br>' + esc(co.email) + ', ' + esc(co.phone) + '</p></section>' +
        '<section class="abc-step"><h2><i>2</i>Delivery</h2><p class="abc-review">' + [co.line1, co.line2, [co.city, co.region, co.postcode].filter(Boolean).join(' '), c.name].filter(Boolean).map(esc).join('<br>') + '</p></section>' +
        '<section class="abc-step"><h2><i>3</i>Payment</h2><div class="abc-paybox"><b>Pay ' + money(p.amount, p.currency) + ' ' + esc(p.currency) + (p.env === 'demo' ? ' <span class="abc-tag">sandbox</span>' : '') + '</b>' +
        '<div id="awxDropIn"><p class="abc-note">Loading secure payment…</p></div>' +
        '<p class="abc-note">Order ' + esc(p.orderId) + '. Card, Apple Pay and Google Pay payments are processed by Airwallex; we never see your card number.</p></div>' +
        '<p class="abc-err" id="coErr" role="alert"></p><button type="button" class="abc-btn abc-btn--ghost" data-editpay>Change details or cart</button></section>' +
        '</div>' + summaryHTML(true) + '</div>';
      $('[data-editpay]', root).addEventListener('click', function () { dropPayment(); renderCheckout(); });
      mountDropIn();
      return;
    }
    root.innerHTML = '<h1>Checkout</h1><div class="abc-cogrid"><div>' +
      '<section class="abc-step"><h2><i>1</i>Your details</h2><div class="abc-fields">' +
        field('name', 'Full name', 'autocomplete="name"') + field('phone', 'Mobile', 'type="tel" autocomplete="tel"') +
        field('email', 'Email for your receipt', 'type="email" autocomplete="email"', true) + '</div></section>' +
      '<section class="abc-step"><h2><i>2</i>Delivery</h2><div class="abc-fields">' +
        '<label class="abc-f abc-f--full"><span>Country</span><select id="co-country" autocomplete="country">' + SHIP.countries.map(function (x) { return '<option value="' + x.code + '"' + (x.code === c.code ? ' selected' : '') + '>' + esc(x.name) + ' (' + x.currency + ')</option>'; }).join('') + '</select></label>' +
        field('line1', 'Street address', 'autocomplete="address-line1"', true) +
        field('line2', 'Apartment, unit or building (optional)', 'autocomplete="address-line2"', true) +
        field('city', c.code === 'AU' ? 'Suburb' : 'Town or city', 'autocomplete="address-level2"') + regionField(c) +
        field('postcode', 'Postcode', 'inputmode="numeric" maxlength="8" autocomplete="postal-code"') + '</div>' +
        '<p class="abc-note">' + (q.ok ? 'Delivery to ' + esc(c.name) + ': <b>' + (q.freight === 0 ? 'free' : money(q.freight, c.currency)) + '</b>. ' : '') + 'Usually arrives in ' + ph(c.lead_time) + '. We\'ll email tracking once it\'s on its way.</p></section>' +
      '<section class="abc-step"><h2><i>3</i>Payment</h2>' +
        '<label class="abc-agree"><input type="checkbox" id="co-agree"' + (co.agree ? ' checked' : '') + '><span>I agree to the <a href="' + ROOT + 'pages/terms-and-conditions.html" target="_blank" rel="noopener">Terms of Service</a> and <a href="' + ROOT + 'pages/returns-and-refunds.html" target="_blank" rel="noopener">Returns &amp; Refunds policy</a> of ' + ph(SHIP.seller) + '.</span></label>' +
        '<p class="abc-err" id="coErr" role="alert">' + (q.ok ? '' : esc(q.error)) + '</p>' +
        (p && p.mode === 'test'
          ? '<div class="abc-paybox"><b>Preview mode</b><p class="abc-note">Card payments run on Netlify, so they aren\'t available in this local preview. Place a test order to check the flow: no payment is taken and nothing is sent.</p><button type="button" class="abc-btn" data-testorder>Place test order (no payment)</button></div>'
          : '<button type="button" class="abc-btn abc-btn--big" data-place' + (co.busy || !q.ok ? ' disabled' : '') + '>' + (co.busy ? 'Starting secure payment…' : 'Continue to payment' + (q.ok ? ' · ' + money(q.total, c.currency) : '')) + '</button>' +
            '<p class="abc-note abc-center">Pay by card, Apple Pay or Google Pay through Airwallex. Charged in ' + esc(c.currency) + '.</p>') +
      '</section></div>' + summaryHTML(false) + '</div>';
    // an error message goes away as soon as the shopper starts fixing things
    // (but a reason the order can't go through at all, like NZ being closed, stays)
    root.addEventListener('input', function () { var qq = quoteNow(); showErr(qq.ok ? '' : qq.error); });
    $('#co-country', root).addEventListener('change', function (e) { readCo(); co.region = ''; setCountry(e.target.value); co.pay = null; renderCheckout(); });
    var place = $('[data-place]', root); if (place) place.addEventListener('click', placeOrder);
    var test = $('[data-testorder]', root); if (test) test.addEventListener('click', placeTestOrder);
  }
  function cartPayload() { return known().map(function (l) { return { id: l.id, q: l.q }; }); }
  function placeOrder() {
    if (co.busy) return;
    var msg = checkCo(); if (msg) { showErr(msg); return; }
    var q = quoteNow(); co.busy = true; renderCheckout();
    var res = null;
    fetch(PAY_ENDPOINT, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        country: country().code, items: cartPayload(), expectedTotal: q.total, agree: true,
        customer: { name: co.name, email: co.email, phone: co.phone },
        address: { line1: co.line1, line2: co.line2, city: co.city, region: co.region, postcode: co.postcode },
      }),
    }).then(function (r) { res = r; return (r.headers.get('content-type') || '').indexOf('application/json') !== -1 ? r.json() : null; })
      .catch(function () { return null; })
      .then(function (data) {
        co.busy = false;
        if (!data || (!res.ok && data.code === 'payments_not_configured')) {
          if (isLocalPreview()) { co.pay = { mode: 'test' }; renderCheckout(); return; }
          renderCheckout(); showErr(data ? data.error : "We couldn't reach the payment service. Check your connection and try again."); return;
        }
        if (!res.ok) { renderCheckout(); showErr(data.error || 'Something went wrong. Please try again.'); return; }
        co.pay = Object.assign({ mode: 'awx' }, data);
        try { sessionStorage.setItem(PENDING, JSON.stringify({ mode: 'paid', no: data.orderId, sandbox: data.env === 'demo', lines: data.lines, total: data.amount, currency: data.currency })); } catch (e) { /* ignore */ }
        renderCheckout();
      });
  }
  var awxReady = null;
  function loadAwx(env) {
    if (!awxReady) awxReady = new Promise(function (res, rej) {
      if (window.AirwallexComponentsSDK) return res();
      var s = document.createElement('script'); s.src = AWX_SDK; s.async = true; s.onload = function () { res(); }; s.onerror = function () { rej(new Error('sdk')); }; document.head.appendChild(s);
    }).then(function () { return window.AirwallexComponentsSDK.init({ env: env, enabledElements: ['payments'], locale: 'en' }); })
      .catch(function (e) { awxReady = null; throw e; });
    return awxReady;
  }
  function mountDropIn() {
    var p = co.pay; if (!p || p.mode !== 'awx' || p.mounting || p.mounted) return; p.mounting = true;
    loadAwx(p.env).then(function () {
      if (co.pay !== p) return null;
      return window.AirwallexComponentsSDK.createElement('dropIn', {
        intent_id: p.intentId, client_secret: p.clientSecret, currency: p.currency,
        methods: ['card', 'applepay', 'googlepay'],
        applePayRequestOptions: { countryCode: SHIP.merchant_country, buttonType: 'buy' },
        googlePayRequestOptions: { countryCode: SHIP.merchant_country, merchantInfo: { merchantName: document.title.split('|').pop().trim() }, buttonType: 'buy', buttonColor: 'black', buttonSizeMode: 'fill' },
        /* match the site: ink Pay button (Airwallex's default is purple), ink focus borders */
        appearance: {
          mode: 'light',
          variables: { colorBrand: '#161514', colorText: '#161514', colorBackground: '#ffffff' },
          rules: {
            '.Button': { backgroundColor: '#161514', color: '#ffffff', borderRadius: '999px', minHeight: '52px', fontWeight: '600' },
            '.Button:hover': { backgroundColor: '#2a2825' },
            '.Input': { borderRadius: '10px' },
          },
        },
      });
    }).then(function (el) {
      if (!el) return;
      if (co.pay !== p) { try { el.destroy && el.destroy(); } catch (e) { /* ignore */ } return; }
      var box = $('#awxDropIn'); if (box) box.innerHTML = '';
      el.mount('awxDropIn'); p.el = el; p.mounted = true;
      el.on('success', function () { finish({ mode: 'paid', no: p.orderId, sandbox: p.env === 'demo', lines: p.lines, freight: p.freight, total: p.amount, currency: p.currency, email: co.email }); });
      el.on('error', function (e) { var m = e && e.detail && e.detail.error && e.detail.error.message; showErr(m ? "Payment didn't go through: " + m : "Payment didn't go through. Check your card details or try another way to pay."); });
    }).catch(function () {
      p.mounting = false;
      var box = $('#awxDropIn');
      if (box && co.pay === p) { box.innerHTML = '<p class="abc-err">We couldn\'t load the secure payment form.</p><button type="button" class="abc-btn abc-btn--ghost" data-retrypay>Try again</button>'; $('[data-retrypay]', box).addEventListener('click', mountDropIn); }
    });
  }
  function dropPayment() { var p = co.pay; co.pay = null; if (p && p.el) { try { if (p.el.unmount) p.el.unmount(); if (p.el.destroy) p.el.destroy(); } catch (e) { /* ignore */ } } }
  function placeTestOrder() {
    var msg = checkCo(); if (msg) { showErr(msg); return; }
    var q = quoteNow();
    finish({ mode: 'test', no: 'TEST-' + String(Date.now()).slice(-6), lines: q.lines, freight: q.freight, total: q.total, currency: q.currency, email: co.email });
  }
  function finish(o) { co.order = o; trackPurchase(o); dropPayment(); save([]); window.scrollTo(0, 0); }
  function renderDone(root) {
    var o = co.order, cur = o.currency;
    root.innerHTML = '<div class="abc-done"><span class="abc-tick" aria-hidden="true">&#10003;</span><h1>' + (o.mode === 'test' ? 'Test order ' + esc(o.no) + ' placed' : 'Thanks, order ' + esc(o.no) + ' is paid') + '</h1>' +
      '<p>' + (o.mode === 'test' ? 'Preview mode: no payment was taken and nothing was sent. On the live site this step goes through Airwallex.' : (o.sandbox ? 'Sandbox payment, so no real money moved. ' : '') + 'A confirmation email is on its way to ' + esc(o.email) + '.') + '</p>' +
      '<div class="abc-sum">' + o.lines.map(function (l) { return '<div class="abc-sum__row"><span>' + esc(l.name) + (l.option ? ' (' + esc(l.option) + ')' : '') + ' &times; ' + l.qty + '</span><span>' + money(l.amount, cur) + '</span></div>'; }).join('') +
      '<div class="abc-sum__row"><span>Delivery</span><span>' + (o.freight === 0 ? 'Free' : money(o.freight, cur)) + '</span></div>' +
      '<div class="abc-sum__row abc-sum__total"><span>' + (o.mode === 'test' ? 'Total' : 'Total paid') + '</span><span>' + money(o.total, cur) + ' ' + esc(cur) + '</span></div></div>' +
      '<a class="abc-btn" href="' + ROOT + 'index.html">Back to the shop</a></div>';
  }
  /* back from a redirect-based payment (e.g. 3-D Secure): Airwallex returns to checkout.html?order=...#paid */
  function showReturn() {
    var root = $('[data-ab-checkout]'); if (!root) return false;
    var id = new URLSearchParams(location.search).get('order'); if (!id || location.hash !== '#paid') return false;
    try { var po = JSON.parse(sessionStorage.getItem(PENDING) || 'null'); if (po && po.no === id) trackPurchase(po); } catch (e) { /* ignore */ }
    root.innerHTML = '<div class="abc-done"><span class="abc-tick" aria-hidden="true">&#10003;</span><h1>Thanks, we\'ve got order ' + esc(id) + '</h1><p>We\'re confirming your payment with Airwallex and will email you as soon as it\'s through. If the payment didn\'t go through, your cart is still saved so you can try again.</p><a class="abc-btn" href="' + ROOT + 'index.html">Back to the shop</a></div>';
    try { history.replaceState(null, '', location.pathname); } catch (e) { /* ignore */ }
    return true;
  }

  function renderAll() { renderDrawer(); renderCartPage(); if (!(co.pay && co.pay.mounted)) renderCheckout(); }

  ready.then(function () {
    badge();
    renderCartPage();
    var returned = showReturn();
    if (!returned) renderCheckout();
    if (/\/products\//.test(location.pathname)) trackView();
    if (!returned && $('[data-ab-checkout]') && known().length) {
      var q = quoteNow();
      if (q.ok) track('InitiateCheckout', pixelData(q.lines, q.currency, q.total));
    }
  }).catch(function () {
    var root = $('[data-ab-checkout]') || $('[data-ab-cartpage]');
    if (root) root.innerHTML = '<p class="abc-err">We couldn\'t load the product list. Refresh the page to try again.</p>';
  });
  document.addEventListener('store:region', function () { if (CAT) { co.pay = co.pay && co.pay.mounted ? co.pay : null; renderAll(); } });
})();
