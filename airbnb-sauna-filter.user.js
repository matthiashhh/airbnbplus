// ==UserScript==
// @name         Airbnb sauna filter
// @namespace    airbnb-sauna-filter
// @version      1.3
// @description  Adds Sauna to the amenities in Airbnb's filter panel
// @include      /^https:\/\/([a-z-]+\.)?airbnb\.(com?\.)?[a-z]{2,3}\//
// @grant        none
// @noframes
// @run-at       document-end
// @updateURL    https://raw.githubusercontent.com/matthiashhh/airbnbplus/main/airbnb-sauna-filter.user.js
// @downloadURL  https://raw.githubusercontent.com/matthiashhh/airbnbplus/main/airbnb-sauna-filter.user.js
// ==/UserScript==

(function () {
  'use strict';

  // Airbnb's hidden amenity number: 223 = Sauna (465 = Infrared sauna)
  const AMENITY = '223';
  const LABEL = 'Sauna';

  // Heading of the amenities section: Norwegian, English, Swedish, Danish, German
  const HEADINGS = ['fasiliteter', 'amenities', 'bekvämligheter', 'faciliteter', 'ausstattung'];
  const NATIVE_SAUNA = /^(sauna|badstue|badstu|bastu)$/i;
  const EXPANDER = /^(vis|show|visa|mehr|weniger)\b/i;
  const CLEAR = /^(fjern|nullstill|clear|rensa|ryd|alles? l)/i;

  const KEY = 'amenities[]';
  const STORE = 'sauna-filter-intent';
  const CONTROL = 'button, a, label, [role="button"], [role="checkbox"]';

  const textOf = (el) => (el.textContent || '').trim();
  const visible = (el) => el.getClientRects().length > 0;

  // ---------- Airbnb's search address ----------

  function isStaySearch() {
    const p = location.pathname;
    return p.startsWith('/s/') && !/\/(experiences|services)\/?$/.test(p);
  }

  function isOn() {
    return new URL(location.href).searchParams.getAll(KEY).includes(AMENITY);
  }

  function urlWith(want) {
    const url = new URL(location.href);
    const q = url.searchParams;
    const others = q.getAll(KEY).filter((id) => id !== AMENITY);
    q.delete(KEY);
    for (const id of others) q.append(KEY, id);
    if (want) q.append(KEY, AMENITY);

    const order = q.getAll('selected_filter_order[]').filter((v) => v !== 'amenities:' + AMENITY);
    q.delete('selected_filter_order[]');
    for (const v of order) q.append('selected_filter_order[]', v);

    for (const k of ['cursor', 'items_offset', 'section_offset', 'pagination_search']) q.delete(k);
    return url.href;
  }

  // ---------- Finding the amenities section ----------

  function findSection() {
    for (const h of document.querySelectorAll('h1, h2, h3, h4, [role="heading"]')) {
      if (!HEADINGS.includes(textOf(h).toLowerCase()) || !visible(h)) continue;
      // Go up from the heading until the filter chips are included
      let el = h.parentElement;
      for (let i = 0; el && el !== document.body && i < 6; i++, el = el.parentElement) {
        const chips = [...el.querySelectorAll('button, label, [role="button"], [role="checkbox"]')].filter((c) =>
          c !== chip && !(chip && chip.contains(c)) && visible(c) && c.querySelector('svg, img') &&
          textOf(c) && !c.hasAttribute('aria-expanded') && !EXPANDER.test(textOf(c)));
        if (chips.length >= 2) return { el, chips };
      }
    }
    return null;
  }

  // ---------- The Sauna chip ----------

  let chip = null;      // the element we added (may be a wrapper)
  let control = null;   // the tappable part of it
  let section = null;
  let want = false;

  function icon(old) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 32 32');
    svg.setAttribute('aria-hidden', 'true');
    const r = old.getBoundingClientRect();
    const size = Math.round(r.width) || 24;
    svg.setAttribute('style', `display:block;flex:none;width:${size}px;height:${size}px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round`);
    const path = document.createElementNS(ns, 'path');
    // Three wisps of steam above a stove with stones
    path.setAttribute('d', 'M10 3c-2 2.5 2 4.5 0 7M16 3c-2 2.5 2 4.5 0 7M22 3c-2 2.5 2 4.5 0 7M6 18h20v11H6zM8 18a3 3 0 0 1 5.500-1.500 3 3 0 0 1 5 0A3 3 0 0 1 24 18M12 24h8');
    svg.append(path);
    return svg;
  }

  function paint() {
    for (const a of ['aria-pressed', 'aria-checked']) {
      if (a === 'aria-pressed' || control.hasAttribute(a)) control.setAttribute(a, String(want));
    }
    control.style.boxShadow = want ? 'inset 0 0 0 2px #222' : '';
    control.style.background = want ? '#f7f7f7' : '';
    control.style.borderRadius = want ? '999px' : '';
  }

  function build(chips) {
    const chosen = (c) => c.getAttribute('aria-pressed') === 'true' || c.getAttribute('aria-checked') === 'true';
    const model = chips.find((c) => !chosen(c)) || chips[0];

    // The row is the closest element that holds the first two chips
    let row = chips[0].parentElement;
    while (!row.contains(chips[1])) row = row.parentElement;
    const itemOf = (c) => { while (c.parentElement !== row) c = c.parentElement; return c; };

    const item = itemOf(model);
    chip = item.cloneNode(true);
    control = item === model ? chip : chip.querySelector(CONTROL);
    for (const el of [chip, ...chip.querySelectorAll('*')]) {
      for (const a of ['id', 'for', 'name', 'aria-label', 'aria-labelledby', 'data-testid']) el.removeAttribute(a);
    }
    for (const i of chip.querySelectorAll('input')) i.disabled = true;

    const oldIcon = model.querySelector('svg, img');
    control.querySelector('svg, img').replaceWith(icon(oldIcon));

    // Put our label where the old one was
    const walker = document.createTreeWalker(control, NodeFilter.SHOW_TEXT);
    let done = false;
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const n of nodes) {
      if (!n.data.trim()) continue;
      n.data = done ? '' : LABEL;
      done = true;
    }

    control.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      want = !want;
      paint();
    });

    const inRow = chips.filter((c) => row.contains(c));
    itemOf(inRow[inRow.length - 1]).after(chip);
    paint();
  }

  function removeChip() {
    if (chip) chip.remove();
    chip = control = section = null;
  }

  // ---------- Applying it together with Airbnb's other filters ----------

  const readIntent = () => { try { return JSON.parse(sessionStorage.getItem(STORE)); } catch { return null; } };
  const saveIntent = (v) => { try { v ? sessionStorage.setItem(STORE, JSON.stringify(v)) : sessionStorage.removeItem(STORE); } catch { /* storage blocked */ } };

  // Remember the choice when a text button outside the section is tapped, such
  // as "Vis 200 hjem". The X has no text, so closing the panel changes nothing.
  document.addEventListener('click', (e) => {
    if (!chip || !chip.isConnected || !(e.target instanceof Element)) return;
    if (section && section.contains(e.target)) return;
    const c = e.target.closest(CONTROL);
    const text = c ? textOf(c) : '';
    if (CLEAR.test(text)) {
      want = false;
      paint();
      saveIntent(null);
      return;
    }
    saveIntent(text ? { want, at: Date.now() } : null);
  }, true);

  let lastHref = location.href;
  let quietSince = Date.now();

  function applyIntent(panelOpen) {
    if (location.href !== lastHref) {
      lastHref = location.href;
      quietSince = Date.now();
    }
    const intent = readIntent();
    if (!intent) return;
    const age = Date.now() - intent.at;
    if (panelOpen) {
      if (age > 3000) saveIntent(null); // that button didn't close the panel
      return;
    }
    if (age > 10000) { saveIntent(null); return; }
    // Let Airbnb finish updating the address first
    if (age < 900 || Date.now() - quietSince < 700) return;
    saveIntent(null);
    if (isStaySearch() && isOn() !== intent.want) location.replace(urlWith(intent.want));
  }

  function tick() {
    const found = isStaySearch() ? findSection() : null;
    if (!found) {
      removeChip();
    } else {
      const native = found.chips.some((c) => NATIVE_SAUNA.test(textOf(c)));
      if (native) {
        removeChip(); // Airbnb is showing its own sauna option
      } else if (!chip || !chip.isConnected) {
        if (!section) want = isOn(); // panel was just opened
        build(found.chips);
      }
      if (chip) section = found.el;
    }
    applyIntent(Boolean(found));
  }

  tick();
  setInterval(tick, 300);
})();
