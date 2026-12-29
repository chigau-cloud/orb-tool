/* Hand-built control panel. Builds sections from a schema and talks to app.js
 * through a small handler object; it never touches the renderer directly. */
(function () {
  'use strict';

  const ICONS = {
    reset: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3.5 8a4.5 4.5 0 1 0 1.32-3.18" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><path d="M3.2 2.6v2.6h2.6" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    shuffle: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M2 4.5h2.2c1.2 0 2 .5 2.7 1.5l2.2 4c.7 1 1.5 1.5 2.7 1.5H14M2 11.5h2.2c1.2 0 2-.5 2.7-1.5M9.1 6c.7-1 1.5-1.5 2.7-1.5H14M12.2 2.8 14 4.5l-1.8 1.7M12.2 9.8l1.8 1.7-1.8 1.7" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    chevron: '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  };

  function el(tag, cls, html) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html != null) n.innerHTML = html;
    return n;
  }

  /* One shared tooltip, positioned with fixed coords so the scrolling panel never clips it.
     Timing follows Notion/Attio-style tooltips: a short hover intent delay before the first
     one, then a "warm" window where moving to the next help icon swaps instantly (no
     replayed fade), a quick fade-and-slide on enter and a faster fade on exit. */
  const OPEN_DELAY = 200;   /* hover intent before the first tooltip */
  const WARM_FOR = 450;     /* after a tooltip closes, the next one opens without delay */
  const tip = el('div', 'tooltip');
  tip.setAttribute('role', 'tooltip');
  tip.id = 'orb-tooltip';
  document.body.appendChild(tip);
  let openTimer = 0, current = null, warmUntil = 0;

  function place(anchor) {
    const r = anchor.getBoundingClientRect();
    const w = tip.offsetWidth, h = tip.offsetHeight;
    let x = r.left + r.width / 2 - w / 2;
    x = Math.max(8, Math.min(window.innerWidth - w - 8, x));
    let y = r.top - h - 8, side = 'top';
    if (y < 8) { y = r.bottom + 8; side = 'bottom'; }
    tip.style.left = Math.round(x) + 'px';
    tip.style.top = Math.round(y) + 'px';
    tip.dataset.side = side;
  }
  function open(anchor, text, instant) {
    clearTimeout(openTimer);
    if (current && current !== anchor) current.removeAttribute('aria-describedby');
    const swap = tip.classList.contains('is-visible');
    tip.textContent = text;
    place(anchor);
    current = anchor;
    anchor.setAttribute('aria-describedby', tip.id);
    if (swap || instant) {
      /* already open or warm: move without replaying the entrance */
      tip.classList.add('no-anim');
      tip.classList.add('is-visible');
      void tip.offsetWidth;
      tip.classList.remove('no-anim');
    } else {
      tip.classList.add('is-visible');
    }
  }
  function showTip(anchor, text, immediate) {
    clearTimeout(openTimer);
    const warm = tip.classList.contains('is-visible') || performance.now() < warmUntil;
    if (immediate || warm) { open(anchor, text, warm); return; }
    openTimer = setTimeout(() => open(anchor, text, false), OPEN_DELAY);
  }
  function hideTip(anchor) {
    clearTimeout(openTimer);
    if (anchor && anchor !== current) return;
    if (tip.classList.contains('is-visible')) warmUntil = performance.now() + WARM_FOR;
    tip.classList.remove('is-visible');
    if (current) current.removeAttribute('aria-describedby');
    current = null;
  }
  /* any click, scroll or Escape dismisses it, like the references */
  document.addEventListener('pointerdown', () => { hideTip(); warmUntil = 0; }, true);
  document.addEventListener('scroll', () => hideTip(), true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideTip(); });

  function helpButton(label, text) {
    const b = el('button', 'help', '?');
    b.type = 'button';
    b.setAttribute('aria-label', 'About ' + label + ': ' + text);
    b.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') showTip(b, text, false); });
    b.addEventListener('pointerleave', () => hideTip(b));
    /* keyboard focus shows it right away; a click-focus doesn't re-open it */
    b.addEventListener('focus', () => { if (b.matches(':focus-visible')) showTip(b, text, true); });
    b.addEventListener('blur', () => hideTip(b));
    b.addEventListener('click', () => (current === b ? hideTip(b) : open(b, text, false)));
    return b;
  }

  function formatValue(c, v) {
    const d = (String(c.step).split('.')[1] || '').length;
    const n = d ? String(parseFloat(Number(v).toFixed(d))) : String(v);
    if (c.unit === 'turns') return n + ' turns';
    return n + (c.unit || '');
  }

  /* ── slider row ── */
  function sliderRow(c, h) {
    const row = el('div', 'row');
    const head = el('div', 'row-head');
    const label = el('span', 'label', c.label);
    const value = el('span', 'value');
    head.append(label, helpButton(c.label, c.tip), value);

    const s = el('div', 'slider');
    s.tabIndex = 0;
    s.setAttribute('role', 'slider');
    s.setAttribute('aria-label', c.label);
    s.setAttribute('aria-valuemin', c.min);
    s.setAttribute('aria-valuemax', c.max);
    s.innerHTML = '<div class="track"><div class="fill"></div></div><div class="thumb"></div>';
    row.append(head, s);

    let current = c.def;
    function render(v) {
      current = v;
      const p = (v - c.min) / (c.max - c.min);
      s.style.setProperty('--p', p.toFixed(4));
      value.textContent = formatValue(c, v);
      s.setAttribute('aria-valuenow', v);
      s.setAttribute('aria-valuetext', formatValue(c, v));
    }
    function commit(v) {
      v = Math.round(v / c.step) * c.step;
      v = Math.min(c.max, Math.max(c.min, v));
      v = +v.toFixed(4);
      if (v === current) return;
      render(v);
      h.onChange(c.key, v);
    }
    function fromPointer(e) {
      const r = s.getBoundingClientRect();
      const THUMB = 12;
      const p = (e.clientX - r.left - THUMB / 2) / (r.width - THUMB);
      commit(c.min + Math.min(1, Math.max(0, p)) * (c.max - c.min));
    }

    let dragging = false;
    s.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      s.focus({ preventScroll: true });
      s.setPointerCapture(e.pointerId);
      dragging = true;
      s.classList.add('is-dragging');
      h.onInteract(true);
      fromPointer(e);
    });
    s.addEventListener('pointermove', (e) => { if (dragging) fromPointer(e); });
    const end = (e) => {
      if (!dragging) return;
      dragging = false;
      s.classList.remove('is-dragging');
      if (s.hasPointerCapture(e.pointerId)) s.releasePointerCapture(e.pointerId);
      h.onInteract(false);
    };
    s.addEventListener('pointerup', end);
    s.addEventListener('pointercancel', end);
    s.addEventListener('dblclick', () => commit(c.def));
    s.addEventListener('keydown', (e) => {
      const big = e.shiftKey ? 10 : 1;
      let d = 0;
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') d = c.step * big;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') d = -c.step * big;
      else if (e.key === 'PageUp') d = c.step * 10;
      else if (e.key === 'PageDown') d = -c.step * 10;
      else if (e.key === 'Home') { e.preventDefault(); commit(c.min); return; }
      else if (e.key === 'End') { e.preventDefault(); commit(c.max); return; }
      else return;
      e.preventDefault();
      commit(current + d);
    });

    return { node: row, set: render };
  }

  /* ── colour pair ── */
  function colorField(c, h) {
    const wrap = el('div', 'color-field');
    const head = el('div', 'row-head');
    head.append(el('span', 'label', c.label), helpButton(c.label, c.tip));

    const box = el('div', 'color-box');
    const sw = el('label', 'swatch');
    const picker = el('input');
    picker.type = 'color';
    picker.setAttribute('aria-label', c.label + ' colour picker');
    sw.appendChild(picker);
    const hex = el('input', 'hex');
    hex.type = 'text';
    hex.spellcheck = false;
    hex.autocomplete = 'off';
    hex.maxLength = 7;
    hex.setAttribute('aria-label', c.label + ' hex value');
    box.append(sw, hex);
    wrap.append(head, box);

    let current = c.def;
    function render(v) {
      current = v;
      sw.style.setProperty('--swatch', v);
      picker.value = v.toLowerCase();
      if (document.activeElement !== hex) hex.value = v.replace('#', '');
    }
    function apply(v) {
      if (v === current) return;
      render(v);
      h.onChange(c.key, v);
    }
    picker.addEventListener('input', () => apply(picker.value.toUpperCase()));
    function commitHex() {
      const n = normalizeHex(hex.value);
      if (n) apply(n);
      hex.value = current.replace('#', '');
    }
    hex.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { commitHex(); hex.select(); }
      if (e.key === 'Escape') { hex.value = current.replace('#', ''); hex.blur(); }
    });
    hex.addEventListener('blur', commitHex);
    hex.addEventListener('focus', () => hex.select());

    return { node: wrap, set: render };
  }

  /* ── choice (a native select, styled like the colour fields) ── */
  function selectRow(c, h) {
    const row = el('div', 'row');
    const head = el('div', 'row-head');
    head.append(el('span', 'label', c.label), helpButton(c.label, c.tip));
    const box = el('div', 'select-box');
    const sel = el('select', 'select');
    sel.setAttribute('aria-label', c.label);
    c.options.forEach((o) => { const opt = el('option', null, o.label); opt.value = o.value; sel.appendChild(opt); });
    box.append(sel, el('span', 'select-chevron', ICONS.chevron));
    row.append(head, box);
    let current = c.def;
    function render(v) { current = v; sel.value = v; }
    sel.addEventListener('change', () => { if (sel.value !== current) { current = sel.value; h.onChange(c.key, current); } });
    return { node: row, set: render };
  }

  /* ── on/off switch ── */
  function toggleRow(c, h) {
    const row = el('div', 'row toggle-row');
    const head = el('div', 'row-head');
    const sw = el('button', 'switch');
    sw.type = 'button';
    sw.setAttribute('role', 'switch');
    sw.setAttribute('aria-label', c.label);
    head.append(el('span', 'label', c.label), helpButton(c.label, c.tip), sw);
    row.append(head);
    let current = c.def;
    function render(v) { current = !!v; sw.setAttribute('aria-checked', String(current)); }
    sw.addEventListener('click', () => { render(!current); h.onChange(c.key, current); });
    return { node: row, set: render };
  }

  function normalizeHex(s) {
    if (typeof s !== 'string') return null;
    let t = s.trim().replace(/^#/, '');
    if (/^[0-9a-f]{3}$/i.test(t)) t = t.split('').map((ch) => ch + ch).join('');
    if (!/^[0-9a-f]{6}$/i.test(t)) return null;
    return '#' + t.toUpperCase();
  }

  /* ── panel ── */
  /* Segmented style picker. styles: [{ id, label, tip }] */
  function buildStylePicker(root, styles, current, onChange) {
    root.setAttribute('role', 'radiogroup');
    root.setAttribute('aria-label', 'Style');
    const buttons = styles.map((s) => {
      const b = el('button', 'style-btn', s.label);
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-label', s.label);
      b.title = s.tip || '';
      b.addEventListener('click', () => onChange(s.id));
      b.addEventListener('keydown', (e) => {
        const i = styles.indexOf(s);
        const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
        if (!d) return;
        e.preventDefault();
        const next = styles[(i + d + styles.length) % styles.length];
        onChange(next.id);
        buttons[styles.indexOf(next)].focus();
      });
      root.appendChild(b);
      return b;
    });
    function set(id) {
      styles.forEach((s, i) => {
        const on = s.id === id;
        buttons[i].setAttribute('aria-checked', String(on));
        buttons[i].tabIndex = on ? 0 : -1;
      });
    }
    set(current);
    return { set };
  }

  /* Left dock: style cards with a rendered preview, in titled groups. One radio group;
     arrows move through every card (left/right by one, up/down by a row of two). */
  function buildStyleDock(root, groups, current, onChange) {
    const all = [];
    const cards = {};
    const radios = el('div', 'dock-groups');
    radios.setAttribute('role', 'radiogroup');
    radios.setAttribute('aria-label', 'Style');
    groups.forEach((g) => {
      const head = el('h2', 'dock-head', g.title);
      const grid = el('div', 'dock-grid');
      g.styles.forEach((s) => {
        const b = el('button', 'style-card');
        b.type = 'button';
        b.setAttribute('role', 'radio');
        b.setAttribute('aria-label', s.label);
        b.title = s.tip || '';
        const thumb = el('span', 'style-thumb');
        const img = document.createElement('img');
        img.alt = '';
        img.decoding = 'async';
        thumb.appendChild(img);
        b.append(thumb, el('span', 'style-name', s.label));
        b.addEventListener('click', () => onChange(s.id));
        b.addEventListener('keydown', (e) => {
          const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 2, ArrowUp: -2 }[e.key];
          if (!step) return;
          e.preventDefault();
          const i = all.indexOf(s);
          const next = all[Math.min(all.length - 1, Math.max(0, i + step))];
          onChange(next.id);
          cards[next.id].btn.focus();
        });
        grid.appendChild(b);
        all.push(s);
        cards[s.id] = { btn: b, img };
      });
      radios.append(head, grid);
    });
    root.appendChild(radios);
    function set(id) {
      all.forEach((s) => {
        const on = s.id === id;
        cards[s.id].btn.setAttribute('aria-checked', String(on));
        cards[s.id].btn.tabIndex = on ? 0 : -1;
      });
    }
    set(current);
    return {
      set,
      setThumb(id, url) { if (cards[id]) { cards[id].img.src = url; cards[id].btn.classList.add('has-thumb'); } },
      reveal(id) { if (cards[id]) cards[id].btn.scrollIntoView({ block: 'nearest' }); },
    };
  }

  function buildPanel(root, schema, ui, h) {
    const setters = {};
    const scoped = []; /* [node, styles[]] shown only for those styles */
    const conditional = []; /* [node, when(values)] shown only while it applies; values are kept */
    schema.forEach((sec) => {
      const section = el('section', 'section');
      if (sec.styles) scoped.push([section, sec.styles]);
      const head = el('div', 'section-head');
      const title = el('h2', 'section-title', sec.title);
      const reset = el('button', 'icon-btn', ICONS.reset);
      reset.type = 'button';
      reset.title = 'Reset ' + sec.title;
      reset.setAttribute('aria-label', 'Reset ' + sec.title + ' section');
      const toggle = el('button', 'collapse-btn', ICONS.chevron);
      toggle.type = 'button';
      const bodyId = 'sec-' + sec.id;
      toggle.setAttribute('aria-controls', bodyId);
      head.append(title, reset, toggle);

      const body = el('div', 'section-body');
      body.id = bodyId;
      const inner = el('div', 'section-inner');
      body.appendChild(inner);
      section.append(head, body);

      sec.controls.forEach((c) => {
        if (c.type === 'button') {
          const b = el('button', 'wide-btn', (ICONS[c.icon] || '') + '<span>' + c.label + '</span>');
          b.type = 'button';
          b.addEventListener('click', () => h.onAction(c.action));
          if (c.styles) scoped.push([b, c.styles]);
          inner.appendChild(b);
        } else if (c.type === 'colors') {
          const pair = el('div', 'color-pair' + (c.items.length === 1 ? ' is-single' : ''));
          c.items.forEach((item) => {
            const f = colorField(item, h);
            setters[item.key] = f.set;
            pair.appendChild(f.node);
          });
          if (c.styles) scoped.push([pair, c.styles]);
          if (c.when) conditional.push([pair, c.when]);
          inner.appendChild(pair);
        } else {
          const r = c.type === 'select' ? selectRow(c, h) : c.type === 'toggle' ? toggleRow(c, h) : sliderRow(c, h);
          setters[c.key] = r.set;
          if (c.styles) scoped.push([r.node, c.styles]);
          inner.appendChild(r.node);
        }
      });

      function setCollapsed(v) {
        section.classList.toggle('is-collapsed', v);
        toggle.setAttribute('aria-expanded', String(!v));
        toggle.setAttribute('aria-label', (v ? 'Expand ' : 'Collapse ') + sec.title);
        body.inert = v;
      }
      setCollapsed(!!ui.collapsed[sec.id]);
      toggle.addEventListener('click', () => {
        const v = !section.classList.contains('is-collapsed');
        setCollapsed(v);
        h.onCollapse(sec.id, v);
      });
      reset.addEventListener('click', () => h.onResetSection(sec.id));
      root.appendChild(section);
    });

    return {
      set(values) { Object.keys(setters).forEach((k) => { if (k in values) setters[k](values[k]); }); },
      sync(values) { conditional.forEach(([node, when]) => { node.hidden = !when(values); }); },
      /* hide controls and sections that don't apply; their values are kept */
      setStyle(style) { scoped.forEach(([node, styles]) => { node.hidden = !styles.includes(style); }); },
    };
  }

  /* Licences & credits list: one row per source (name links out, licence on the right) */
  function buildCredits(root, data) {
    const list = el('ul', 'credits');
    data.items.forEach((item) => {
      const li = el('li', 'credit');
      const name = el('a', 'credit-name', item.name);
      name.href = item.url;
      name.target = '_blank';
      name.rel = 'noopener noreferrer';
      const top = el('div', 'credit-top');
      top.append(name, el('span', 'credit-licence', item.licence));
      li.append(top, el('p', 'credit-meta', item.by + ' · ' + item.use));
      if (item.note) li.appendChild(el('p', 'credit-note', item.note));
      list.appendChild(li);
    });
    root.appendChild(list);
    if (data.footer) root.appendChild(el('p', 'credit-footer', data.footer));
  }

  window.OrbPanel = { buildPanel, buildStylePicker, buildStyleDock, buildCredits, normalizeHex };
})();
