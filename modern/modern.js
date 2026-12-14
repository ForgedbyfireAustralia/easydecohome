/* Modern + conversion layer (behaviour). Injected by _clean.js.
   Region-aware: copy and prices come from window.AB_LOCALE (built from locale.json by
   _localise.js). Prices are <span class="ab-price" data-aud data-nzd>; the AU/NZ switch
   flips them and the shipping wording in place. Only promises the store confirmed:
   free shipping Australia-wide, flat-rate NZ shipping, 30-day returns, card payments. */
(function () {
  'use strict';
  var script = document.currentScript;
  var ROOT = script ? new URL('../', script.src).href : '/';
  var url = function (p) { return ROOT + p; };
  var LOC = window.AB_LOCALE || { copy: {}, payments: '' };
  var KEY = 'store-region';
  var html = document.documentElement;
  var NZ_ON = LOC.nz !== false; // locale.json newZealand

  var ICON = {
    truck: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h11v9H3zM14 9h4l3 3v3h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/></svg>',
    tool: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12l5 5L20 6"/></svg>',
    ret: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9h11a5 5 0 0 1 0 10H9"/><path d="M8 5L4 9l4 4"/></svg>',
    tag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12V4h8l9 9-8 8z"/><circle cx="7.5" cy="8.5" r="1.3"/></svg>',
    card: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h3"/></svg>',
  };

  function el(markup) {
    var t = document.createElement('template');
    t.innerHTML = markup.trim();
    return t.content.firstChild;
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  // a phrase that follows the AU/NZ switch
  function said(key) {
    var c = LOC.copy[key];
    if (!c) return '';
    return '<span class="ab-region" data-au="' + esc(c.au) + '" data-nz="' + esc(c.nz) + '">' + esc(c.au) + '</span>';
  }

  /* ---------- AU / NZ region ---------- */
  function getRegion() {
    if (!NZ_ON) return 'au';
    if (html.dataset.forceRegion) return html.dataset.forceRegion;
    try { return localStorage.getItem(KEY) === 'nz' ? 'nz' : 'au'; } catch (e) { return 'au'; }
  }
  function applyRegion(r) {
    html.dataset.region = r;
    document.querySelectorAll('.ab-price').forEach(function (s) {
      var v = r === 'nz' ? s.dataset.nzd : s.dataset.aud;
      if (v && s.textContent !== v) s.textContent = v;
    });
    document.querySelectorAll('.ab-region').forEach(function (s) {
      var v = r === 'nz' ? s.dataset.nz : s.dataset.au;
      if (v && s.textContent !== v) s.textContent = v;
    });
    document.querySelectorAll('.ab-region-switch button').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.dataset.region === r));
    });
    // the cart and checkout (checkout/cart.js) re-price on this
    document.dispatchEvent(new CustomEvent('store:region', { detail: r }));
  }
  function setRegion(r) {
    try { localStorage.setItem(KEY, r); } catch (e) { /* per-page only */ }
    if (html.dataset.forceRegion && html.dataset.forceRegion !== r) {
      window.location.href = r === 'nz' ? url('nz.html') : url('index.html');
      return;
    }
    applyRegion(r);
  }
  window.ABRegion = { get: getRegion, set: setRegion };

  function addRegionSwitch() {
    if (!NZ_ON) { try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ } return; }
    var anchor = document.querySelector('.header__top .area--search') || document.querySelector('.header__top .area--cart');
    if (!anchor || document.querySelector('.ab-region-switch')) return;
    var sw = el(
      '<div class="ab-region-switch" role="group" aria-label="Shopping region">' +
        '<button type="button" data-region="au" aria-pressed="true" title="Australia, prices in AUD">AU</button>' +
        '<button type="button" data-region="nz" aria-pressed="false" title="New Zealand, prices in NZD">NZ</button>' +
      '</div>'
    );
    anchor.parentNode.insertBefore(sw, anchor);
    sw.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-region]');
      if (b) setRegion(b.dataset.region);
    });
    // links that pick a region on the way (homepage AU/NZ band, NZ page)
    document.addEventListener('click', function (e) {
      var a = e.target.closest('[data-set-region]');
      if (a) { try { localStorage.setItem(KEY, a.dataset.setRegion); } catch (err) { /* ignore */ } }
    });
  }

  /* ---------- Homepage hero: lead with shopping, not "About Us" ---------- */
  function upgradeHero() {
    var about = document.querySelector('main .card__text a.button[href$="about-us.html"]');
    var card = about && about.closest('.card__text');
    if (!card || card.dataset.abDone) return;
    card.dataset.abDone = '1';
    var wrap = about.parentElement;
    wrap.classList.add('ab-hero-ctas');
    about.classList.add('ab-btn-ghost');
    wrap.insertBefore(el('<a href="' + url('collections/best-sellers.html') + '" class="button button--solid ab-btn-gold"><span>Shop Best Sellers</span></a>'), about);
    wrap.insertAdjacentElement('afterend', el(
      '<ul class="ab-chips">' +
        '<li>' + ICON.ret + said('returns') + '</li>' +
        '<li>' + ICON.tag + said('tax') + '</li>' +
      '</ul>'
    ));
  }

  /* ---------- Product page: savings pill + trust strip at the decision point ---------- */
  function money(text) {
    var m = (text || '').replace(/,/g, '').match(/(\d+(?:\.\d+)?)/);
    return m ? parseFloat(m[1]) : NaN;
  }
  function currency(text) {
    var m = (text || '').match(/(NZ\$|A\$|\$)/);
    return m ? m[1] : '$';
  }
  function updateSavings(scope) {
    var price = scope.querySelector('.product-price');
    if (!price) return;
    var nowEl = price.querySelector('.product-price--original');
    var now = money(nowEl && nowEl.textContent);
    var was = money((price.querySelector('.product-price--compare') || {}).textContent);
    var pill = price.querySelector('.ab-save');
    var pct = was > now && now > 0 ? Math.round((1 - now / was) * 100) : 0;
    if (pct < 1) { if (pill) pill.remove(); return; }
    var text = 'Save ' + currency(nowEl.textContent) + Math.round(was - now).toLocaleString('en-AU') + ' (' + pct + '%)';
    if (!pill) { pill = el('<span class="ab-save"></span>'); price.appendChild(pill); }
    if (pill.textContent !== text) pill.textContent = text;
  }

  function upgradeProduct() {
    var compact = document.querySelector('.main-product-price');
    if (compact) {
      updateSavings(compact);
      // the theme re-renders this block on variant change, and the region switch flips its prices
      new MutationObserver(function () { updateSavings(compact); }).observe(compact, { childList: true, subtree: true, characterData: true });
    }
    var form = document.querySelector('.product-text product-form, .product-text .product-form');
    if (form && !document.querySelector('.ab-trust')) {
      form.insertAdjacentElement('afterend', el(
        '<ul class="ab-trust" aria-label="Delivery, returns and payment">' +
          '<li>' + ICON.ret + '<span><a href="' + url('pages/shipping-amp-delivery-policy.html') + '">' + said('returns') + '</a></span></li>' +
          '<li>' + ICON.tag + '<span>' + said('tax') + '</span></li>' +
          '<li>' + ICON.card + '<span>Visa, Mastercard &amp; Amex</span></li>' +
        '</ul>'
      ));
    }
  }

  /* ---------- Footer: accepted payment methods ---------- */
  function addPayments() {
    var footer = document.querySelector('[id$="__footer"]');
    if (!footer || footer.querySelector('.ab-payments') || !LOC.payments) return;
    footer.appendChild(el(
      '<div class="ab-payments container--large" aria-label="Accepted payment methods">' +
        '<span class="ab-payments__label">' + esc(LOC.payments) + '</span>' +
        '<span class="ab-pay">Visa</span><span class="ab-pay">Mastercard</span><span class="ab-pay">Amex</span>' +
      '</div>'
    ));
  }

  /* Image check legend: green = our photo, red = old store photo (see ourimages.json) */
  function addImageCheck() {
    const imgs = document.querySelectorAll('img[data-ab-img]');
    if (!imgs.length) return;
    const ours = document.querySelectorAll('img[data-ab-img="ours"]').length, old = imgs.length - ours;
    let off = false;
    try { off = localStorage.getItem('ab-img-check') === 'off'; } catch (e) {}
    document.documentElement.classList.toggle('ab-img-check-off', off);
    const bar = document.createElement('div');
    bar.className = 'ab-img-legend';
    bar.setAttribute('role', 'status');
    const paint = () => {
      bar.innerHTML = `<b>Image check</b><span><i class="dot ours"></i>Ours ${ours}</span><span><i class="dot old"></i>Old ${old}</span><button type="button">${off ? 'Show' : 'Hide'}</button>`;
      bar.querySelector('button').onclick = () => {
        off = !off;
        try { localStorage.setItem('ab-img-check', off ? 'off' : 'on'); } catch (e) {}
        document.documentElement.classList.toggle('ab-img-check-off', off);
        paint();
      };
    };
    paint();
    document.body.appendChild(bar);
  }

  /* ---------- Main menu (_nav.js): department panels open on hover, click or keyboard ----------
     Delegated on document, because the theme's sticky header is a later copy of this markup. */
  function initNav() {
    var finePointer = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    var closeTimer = null;
    function setOpen(item, open) {
      if (!item) return;
      item.classList.toggle('is-open', open);
      if (!open) delete item.dataset.hoverOpen;
      var b = item.querySelector(':scope > .abx-nav__link');
      if (b) b.setAttribute('aria-expanded', String(open));
    }
    function closeAll(except) {
      document.querySelectorAll('.abx-nav__item.is-open').forEach(function (it) { if (it !== except) setOpen(it, false); });
    }
    document.addEventListener('click', function (e) {
      var btn = e.target.closest('.abx-nav__item--has-panel > .abx-nav__link');
      if (btn) {
        var item = btn.parentElement;
        // the mouse opened this panel and is still on it: a click means "open", never "close it
        // again" (mouse users close it by moving away; touch and keyboard clicks still toggle)
        if (item.classList.contains('is-open') && item.dataset.hoverOpen === '1' && e.detail > 0) return;
        var open = !item.classList.contains('is-open');
        closeAll(item);
        setOpen(item, open);
        return;
      }
      if (!e.target.closest('.abx-nav__panel')) closeAll();
    });
    // Keyboard: Enter/Space toggle (native button); Arrow Down opens a panel and moves into it;
    // Arrow keys move between the links in an open panel and between the top-level items;
    // Escape closes and puts focus back on the item that opened it.
    function panelLinks(item) { return Array.prototype.slice.call(item.querySelectorAll('.abx-nav__panel a')); }
    function topLinks(nav) { return Array.prototype.slice.call(nav.querySelectorAll('.abx-nav__list > .abx-nav__item > .abx-nav__link')); }
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        var open = document.querySelector('.abx-nav__item.is-open');
        if (!open) return;
        setOpen(open, false);
        var b = open.querySelector(':scope > .abx-nav__link');
        if (b && open.contains(document.activeElement)) b.focus();
        return;
      }
      var el = document.activeElement;
      var nav = el && el.closest && el.closest('.abx-nav');
      if (!nav || ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].indexOf(e.key) < 0) return;
      var item = el.closest('.abx-nav__item');
      var inPanel = !!el.closest('.abx-nav__panel');
      if (!inPanel && el.classList.contains('abx-nav__link')) {
        if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && item.classList.contains('abx-nav__item--has-panel')) {
          e.preventDefault();
          closeAll(item);
          setOpen(item, true);
          var links = panelLinks(item);
          if (links.length) links[e.key === 'ArrowUp' ? links.length - 1 : 0].focus();
          return;
        }
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End') {
          e.preventDefault();
          var tops = topLinks(nav), i = tops.indexOf(el);
          var next = e.key === 'Home' ? 0 : e.key === 'End' ? tops.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + tops.length) % tops.length;
          closeAll();
          tops[next].focus();
        }
        return;
      }
      if (inPanel) {
        e.preventDefault();
        var list = panelLinks(item), j = list.indexOf(el);
        if (e.key === 'Home') return list[0].focus();
        if (e.key === 'End') return list[list.length - 1].focus();
        var step = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : -1;
        if (j + step < 0) { setOpen(item, false); return item.querySelector(':scope > .abx-nav__link').focus(); }
        list[Math.min(j + step, list.length - 1)].focus();
      }
    });
    document.addEventListener('focusout', function (e) {
      var item = e.target.closest && e.target.closest('.abx-nav__item--has-panel');
      if (item && !item.contains(e.relatedTarget)) setOpen(item, false);
    });
    if (!finePointer) return;
    // hover opens after a short pause (so sweeping the mouse across the bar doesn't flash panels);
    // once one panel is open, moving to the next item switches straight away
    var openTimer = null;
    document.addEventListener('pointerover', function (e) {
      if (e.pointerType !== 'mouse') return;
      var item = e.target.closest('.abx-nav__item--has-panel');
      if (!item) return;
      clearTimeout(closeTimer);
      if (item.classList.contains('is-open')) return;
      clearTimeout(openTimer);
      var anyOpen = !!document.querySelector('.abx-nav__item.is-open');
      openTimer = setTimeout(function () { closeAll(item); setOpen(item, true); item.dataset.hoverOpen = '1'; }, anyOpen ? 0 : 120);
    });
    document.addEventListener('pointerout', function (e) {
      if (e.pointerType !== 'mouse') return;
      var item = e.target.closest('.abx-nav__item--has-panel');
      if (item && !item.contains(e.relatedTarget)) { clearTimeout(openTimer); delete item.dataset.hoverOpen; }
    });
    document.addEventListener('pointerout', function (e) {
      if (e.pointerType !== 'mouse') return;
      var item = e.target.closest('.abx-nav__item--has-panel');
      if (!item || item.contains(e.relatedTarget)) return;
      clearTimeout(closeTimer);
      // stay open only for a keyboard user working inside it (a mouse click also leaves focus here)
      closeTimer = setTimeout(function () { if (!item.querySelector(':focus-visible')) setOpen(item, false); }, 160);
    });
  }

  /* ---------- Homepage hero slider (_hero.js) ----------
     The gold bar on the active range tab is the timer: when its CSS animation ends, the next
     slide shows. Hovering or focusing the hero holds it; the button pauses it for good. No
     autoplay when the visitor prefers reduced motion. */
  function initHeroSlider() {
    var root = document.querySelector('[data-ab-slider]');
    if (!root || root.dataset.ready !== undefined) return;
    var slides = root.querySelectorAll('.ab-lux__slide');
    var shots = root.querySelectorAll('.ab-lux__shot');
    var tabs = root.querySelectorAll('.ab-lux__tab');
    var tabRow = root.querySelector('.ab-lux__tabs');
    var pauseBtn = root.querySelector('.ab-lux__pause');
    if (slides.length < 2) return;
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var stopped = reduce;
    var current = 0;
    root.dataset.ready = '';

    function restartTimer() {
      root.classList.remove('is-playing');
      if (stopped) return;
      void root.offsetWidth; // restart the CSS timer
      root.classList.add('is-playing');
    }
    function show(i) {
      current = (i + slides.length) % slides.length;
      slides.forEach(function (s, n) { var on = n === current; s.classList.toggle('is-active', on); s.hidden = !on; });
      shots.forEach(function (s, n) {
        var on = n === current;
        if (on && s.loading === 'lazy') s.loading = 'eager';
        s.classList.toggle('is-active', on);
      });
      tabs.forEach(function (t, n) { var on = n === current; t.classList.toggle('is-active', on); t.setAttribute('aria-pressed', String(on)); });
      var tab = tabs[current];
      if (tabRow && tab && tabRow.scrollWidth > tabRow.clientWidth) {
        tabRow.scrollTo({ left: Math.max(0, tab.offsetLeft - 16), behavior: reduce ? 'auto' : 'smooth' });
      }
      restartTimer();
    }
    function setStopped(v) {
      stopped = v;
      if (pauseBtn) {
        pauseBtn.setAttribute('aria-pressed', String(v));
        pauseBtn.setAttribute('aria-label', v ? 'Play the slideshow' : 'Pause the slideshow');
      }
      restartTimer();
    }

    root.addEventListener('animationend', function (e) {
      if (e.animationName === 'ab-lux-timer' && !stopped) show(current + 1);
    });
    tabs.forEach(function (t, n) {
      t.addEventListener('click', function () { show(n); });
      t.addEventListener('keydown', function (e) {
        var d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (!d) return;
        e.preventDefault();
        show(n + d);
        tabs[current].focus();
      });
    });
    if (pauseBtn) pauseBtn.addEventListener('click', function () { setStopped(!stopped); });
    // hold while the visitor is reading or using the hero, or the tab is in the background
    function hold(on) { root.classList.toggle('is-held', on); }
    root.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') hold(true); });
    root.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') hold(false); });
    root.addEventListener('focusin', function () { hold(true); });
    root.addEventListener('focusout', function (e) { if (!root.contains(e.relatedTarget)) hold(false); });
    document.addEventListener('visibilitychange', function () { hold(document.hidden || root.matches(':hover') || root.contains(document.activeElement)); });
    if (pauseBtn && reduce) pauseBtn.hidden = true;
    show(0);
  }

  /* Collection filters and sort. The theme asks the (Shopify) server for a filtered grid, which a
     static site can't answer, so the same page came back unfiltered. Here the theme's form, URL
     and slider keep working and the cards already on the page are filtered and ordered instead.
     Starting values (A$ range, in-stock counts, sort options) come from _scrub.js. */
  function initFilters() {
    var grid = document.getElementById('main-collection-product-grid');
    if (!grid || !window.customElements) return;
    // the theme's class (window.FacetFiltersForm is the <form id="FacetFiltersForm"> itself)
    var F = customElements.get('facet-filters-form');
    if (!F) { customElements.whenDefined('facet-filters-form').then(initFilters); return; }
    if (typeof F.renderPage !== 'function' || grid.dataset.abxFilters) return;
    grid.dataset.abxFilters = '1';
    var num = function (t) { return Number(String(t).replace(/[^\d.]/g, '')); };
    var cards = Array.prototype.map.call(grid.children, function (el, i) {
      var prices = Array.prototype.map.call(el.querySelectorAll('.ab-price'), function (p) { return num(p.dataset.aud || p.textContent); })
        .filter(function (n) { return n > 0; });
      var title = el.querySelector('.product-item__title, .card__title, a[href*="products/"]');
      return {
        el: el, i: i,
        name: (title ? title.textContent : el.textContent).replace(/\s+/g, ' ').trim().toLowerCase(),
        min: prices.length ? Math.min.apply(null, prices) : 0,
        max: prices.length ? Math.max.apply(null, prices) : 0,
        sold: /sold out/i.test(el.textContent)
      };
    });
    var countEl = document.getElementById('CollectionProductCount');
    var empty = document.createElement('p');
    empty.className = 'abx-filter-empty';
    empty.setAttribute('role', 'status');
    empty.hidden = true;
    empty.innerHTML = 'No products match these filters. <button type="button" class="link">Clear filters</button>';
    grid.parentNode.insertBefore(empty, grid.nextSibling);
    empty.querySelector('button').addEventListener('click', function () {
      document.querySelectorAll('.facets__form').forEach(function (f) {
        f.querySelectorAll('input[type=checkbox]').forEach(function (c) { c.checked = false; });
        f.querySelectorAll('price-range input').forEach(function (n) { n.value = ''; });
      });
      F.renderPage('', null, true);
    });

    function apply(params) {
      var q = new URLSearchParams(params || '');
      var avail = q.getAll('filter.v.availability');
      var lo = q.get('filter.v.price.gte'), hi = q.get('filter.v.price.lte');
      lo = lo === null || lo === '' ? -Infinity : num(lo);
      hi = hi === null || hi === '' ? Infinity : num(hi);
      var sort = q.get('sort_by') || 'manual';
      var shown = cards.filter(function (c) {
        if (avail.length && avail.indexOf(c.sold ? '0' : '1') < 0) return false;
        return c.max >= lo && c.min <= hi;
      });
      var order = cards.slice();
      var by = {
        'title-ascending': function (a, b) { return a.name.localeCompare(b.name, 'en', { numeric: true }); },
        'title-descending': function (a, b) { return b.name.localeCompare(a.name, 'en', { numeric: true }); },
        'price-ascending': function (a, b) { return a.min - b.min || a.i - b.i; },
        'price-descending': function (a, b) { return b.min - a.min || a.i - b.i; }
      }[sort];
      order.sort(by || function (a, b) { return a.i - b.i; });
      order.forEach(function (c) { c.el.hidden = shown.indexOf(c) < 0; grid.appendChild(c.el); });
      grid.classList.remove(F._prefix + 'loading', 'loading');
      if (countEl) countEl.textContent = 'Showing ' + shown.length + (shown.length === 1 ? ' product' : ' products');
      empty.hidden = shown.length > 0;
      // the sort menus show the same order (desktop and phone forms)
      document.querySelectorAll('select[name="sort_by"]').forEach(function (s) { if (s.value !== sort) s.value = sort; });
    }

    F.renderPage = function (searchParams, event, updateURLHash) {
      F.searchParamsPrev = searchParams;
      apply(searchParams);
      if (updateURLHash !== false) F.updateURLHash(searchParams);
    };
    // a link or refresh with filters in the address
    if (location.search) {
      var q0 = new URLSearchParams(location.search);
      document.querySelectorAll('.facets__form').forEach(function (f) {
        f.querySelectorAll('input[name="filter.v.availability"]').forEach(function (c) { c.checked = q0.getAll(c.name).indexOf(c.value) >= 0; });
        f.querySelectorAll('price-range input').forEach(function (n) { if (q0.has(n.name)) n.value = q0.get(n.name); });
      });
      apply(location.search.slice(1));
    }
  }

  function run() {
    addRegionSwitch();
    initFilters();
    initNav();
    initHeroSlider();
    upgradeHero();
    if (document.querySelector('.product-text product-form, .product-text .product-form')) upgradeProduct();
    addPayments();
    applyRegion(getRegion());
    addImageCheck();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
  else run();
})();

/* Product cards with options (category pages, About Us): the theme asked Shopify's server for each
   picked option, which a static site doesn't have, so the price and button never changed. Here the
   card answers from data/products.json: an "Add to cart - A$…" button with the picked option's price
   and the right item in the form. The option the card was built with starts selected. */
(function () {
  'use strict';
  var me = document.currentScript;
  if (!me || !window.fetch || !document.querySelector('quick-buy')) return;
  var ROOT = new URL('../', me.src).href;
  var INDEX = null;
  function fmt(n) { return 'A$' + n.toLocaleString('en-AU', n % 1 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : {}); }
  function productOf(qb) {
    if (qb._abProduct) return qb._abProduct;
    var hid = qb.querySelector('form input[name="id"]');
    var hit = hid && INDEX[hid.value];
    return (qb._abProduct = hit ? hit.product : null);
  }
  function sync(qb) {
    var p = INDEX && productOf(qb);
    if (!p) return;
    var picked = [].map.call(qb.querySelectorAll('input.product-variant__input:checked'), function (i) { return i.value; }).join(' / ');
    var v = p.variants.find(function (x) { return x.match === picked; }) || (p.variants.length === 1 ? p.variants[0] : null);
    var btn = qb.querySelector('[data-js-product-add-to-cart]');
    var label = btn && btn.querySelector('[data-js-product-add-to-cart-text]');
    var hid = qb.querySelector('form input[name="id"]');
    if (!btn || !label || !hid) return;
    var n = v && (v.prices && typeof v.prices.AUD === 'number' ? v.prices.AUD : (v.example_prices || {}).AUD);
    if (!v || typeof n !== 'number') { label.textContent = 'Choose an option'; btn.classList.add('disabled'); return; }
    hid.value = v.id;
    if (v.available === false) { label.textContent = 'Sold out'; btn.classList.add('disabled'); }
    else { label.textContent = 'Add to cart - ' + fmt(n); btn.classList.remove('disabled'); btn.removeAttribute('disabled'); }
    // the card's own price stays as built ("From" the lowest price when options differ)
  }
  // the theme's own handler would ask Shopify and fail: the card is handled here instead
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (!t.matches || !t.matches('quick-buy input.product-variant__input')) return;
    e.stopPropagation();
    sync(t.closest('quick-buy'));
  }, true);
  fetch(ROOT + 'data/products.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (cat) {
    INDEX = {};
    cat.products.forEach(function (p) { p.variants.forEach(function (v) { INDEX[v.id] = { product: p, variant: v }; }); });
    document.querySelectorAll('quick-buy').forEach(function (qb) {
      var hid = qb.querySelector('form input[name="id"]');
      var hit = hid && INDEX[hid.value];
      if (!hit) return;
      if (!qb.querySelector('input.product-variant__input:checked')) {
        String(hit.variant.match || '').split(' / ').forEach(function (part) {
          var inp = [].find.call(qb.querySelectorAll('input.product-variant__input'), function (i) { return i.value === part; });
          if (inp) inp.checked = true;
        });
      }
      sync(qb);
      // the theme sets a card up again when it scrolls into view and resets the button: put it back
      var btn = qb.querySelector('[data-js-product-add-to-cart]');
      if (btn && window.MutationObserver) {
        var busy = false;
        new MutationObserver(function () {
          if (busy) return;
          busy = true;
          sync(qb);
          setTimeout(function () { busy = false; }, 0);
        }).observe(btn, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['class', 'disabled'] });
      }
    });
  }).catch(function () { /* cards keep their built price */ });
})();
