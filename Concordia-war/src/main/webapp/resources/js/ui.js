export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
export const actions = {},
  forms = {},
  changes = {};
export const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
export const icon = (name, size = 18) =>
  `<i data-lucide="${name}" width="${size}" height="${size}" aria-hidden="true"></i>`;

// Use the same relative luminance for the editor preview and the published hero.
export function heroPalette(hex) {
  const [r, g, b] = [1, 3, 5].map((offset) => {
    const v = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
  });
  const light = .2126 * r + .7152 * g + .0722 * b;
  if (light > .179) return { ink: '#000000', accent: light > .65 ? '#44444c' : '#000000' };
  return { ink: '#ffffff', accent: light < .09 ? '#dedee4' : '#ffffff' };
}
export const btn = (label, action, id = '', cls = '', attrs = '') =>
  `<button type="button" class="${cls}" data-do="${action}" data-id="${esc(id)}" ${attrs}>${label}</button>`;
export const ib = (name, title, action, id = '', cls = '') =>
  btn(icon(name), action, id, 'round ' + cls, `aria-label="${title}" title="${title}"`);
export const submit = (label) => `<button class="primary" type="submit">${label}</button>`;
export const img = (n, alt = '', cls = '') =>
  `<img src="resources/assets/${n}.jpg" alt="${esc(alt)}" class="${cls}">`;
export const field = (title, name, value = '', type = 'text', extra = 'required') =>
  `<label>${title}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
export const area = (title, name, value = '', attrs = 'required') =>
  `<label>${title}<textarea name="${name}" rows="3" ${attrs}>${esc(value)}</textarea></label>`;
export const select = (label, name, options, current = 0, attr = '') =>
  `<label>${label}<select name="${name}" ${attr}>${options.map((t, i) => `<option value="${i}" ${i == current ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
export const toggle = (label, name, on = false, id = '') =>
  `<label class="toggle"><input type="checkbox" name="${name}" data-id="${esc(id)}" ${on ? 'checked' : ''}>${label}</label>`;
export const badge = (t) => `<span class="badge">${t}</span>`;
export const panel = (title, body, cls = '') =>
  `<section class="panel ${cls}">${title ? `<h2>${title}</h2>` : ''}${body}</section>`;
export const tabs = (names, action, active) =>
  `<div class="row tabs">${names.map((n, i) => btn(n, action, i, active == i ? 'active' : '', `aria-pressed="${active == i}"`)).join('')}</div>`;
export const table = (cols, rows, blank = '<p>No records yet.</p>') =>
  !rows.length
    ? `<div class="table table-blank">${blank}</div>`
    : (() => {
        const numCols = cols.map((_, ci) =>
          rows.some((r) => typeof r[ci] === 'string' && r[ci].includes('cell-num')),
        );
        return `<div class="table"><table><thead><tr>${cols
          .map((t, ci) => `<th${numCols[ci] ? ' class="cell-num"' : ''}>${t}</th>`)
          .join('')}</tr></thead><tbody>${rows
          .map((row) => `<tr>${row.map((t, i) => `<td data-column="${esc(cols[i])}">${t}</td>`).join('')}</tr>`)
          .join('')}</tbody></table></div>`;
      })();
export const stack = (body) => `<div class="stack">${body}</div>`;
export function paint() {
  lucide.createIcons({ attrs: { 'stroke-width': 1.7 } });
  $$('svg[data-lucide]').forEach((el) => el.removeAttribute('data-lucide'));
}
export function modal(title, html, cls = '') {
  const el = document.createElement('dialog');
  el.className = cls;
  el.setAttribute('aria-label', title);
  el.innerHTML = `<div class="modalbar"><h2>${title}</h2>${ib('x', 'Close', 'close')}</div><div class="body stack">${html}</div>`;
  const isChat = /\btalk-panel\b/.test(cls);
  const keepUntilClose = isChat || /\bauth\b/.test(cls);
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  el.addEventListener('close', () => {
    if (el.contains($('#toast'))) document.body.append($('#toast'));
    el.remove();
    if (isChat && opener?.isConnected) opener.focus({ preventScroll: true });
  });
  if (keepUntilClose) {
    el.addEventListener('cancel', (e) => e.preventDefault());
  } else {
    el.onclick = (e) => {
      if (
        e.target === el &&
        (e.clientX < el.getBoundingClientRect().left ||
          e.clientX > el.getBoundingClientRect().right ||
          e.clientY < el.getBoundingClientRect().top ||
          e.clientY > el.getBoundingClientRect().bottom)
      )
        el.close();
    };
  }
  document.body.append(el);
  assignIds(el);
  if (isChat) el.show();
  else el.showModal();
  paint();
  return el;
}
export const topModal = () => $$('dialog[open]:not(.talk-panel)').at(-1);
export const topDialog = () => $$('dialog[open]').at(-1);
export const close = (_, b) => (b?.closest?.('dialog[open]') || topModal() || topDialog())?.close();
actions.close = close;
actions.inspectText = (_, b) => {
  if (!b) return;
  const full = b.dataset.full || '';
  const d = modal(
    b.dataset.title || 'Full details',
    `<p class="full-text-body">${esc(full)}</p><div class="row">${btn(icon('copy', 14) + ' Copy', 'copyInspectText', '', 'outline')}</div>`,
  );
  const cp = $('[data-do=copyInspectText]', d);
  if (cp) {
    cp.onclick = async () => {
      try {
        await navigator.clipboard.writeText(full);
        toast('Copied.');
      } catch {
        toast('Select the text to copy.');
      }
    };
  }
};
export const expandableText = (text, title = 'Details', max = 56) => {
  const raw = String(text ?? '').trim();
  if (!raw) return '—';
  if (raw.length <= max) return esc(raw);
  const shortVal = raw.slice(0, max - 2).trimEnd() + '…';
  return `<div class="cell-expand-wrap"><span>${esc(shortVal)}</span><button type="button" class="cell-expand-btn" data-do="inspectText" data-title="${esc(title)}" data-full="${esc(raw)}">Details</button></div>`;
};
export const segTabs = (groupId, labels, activeIndex = 0) =>
  `<div class="seg-tabs" role="tablist" data-tab-group="${esc(groupId)}">${labels
    .map(
      (label, i) =>
        `<button type="button" role="tab" data-do="segTab" data-id="${esc(groupId)}:${i}" aria-selected="${i === activeIndex}" aria-pressed="${i === activeIndex}">${esc(label)}</button>`,
    )
    .join('')}</div>`;
actions.segTab = (id) => {
  const [groupId, rawIdx] = String(id || '').split(':');
  const idx = Number(rawIdx);
  if (!groupId || !Number.isInteger(idx)) return;
  for (const b of $$(`[data-tab-group="${groupId}"] [role="tab"]`)) {
    const active = b.dataset.id === `${groupId}:${idx}`;
    b.setAttribute('aria-selected', String(active));
    b.setAttribute('aria-pressed', String(active));
  }
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  for (const p of $$(`[data-tab-panel="${groupId}"]`)) {
    const show = Number(p.dataset.tabIndex) === idx;
    p.hidden = !show;
    if (show && !reduce) {
      p.classList.remove('cc-enter');
      void p.offsetWidth;
      p.classList.add('cc-enter');
    }
  }
};
function syncToolbarState(bar) {
  if (!bar) return;
  const dirty = $$('input,select', bar).some((el) =>
    el.tagName === 'SELECT' ? el.selectedIndex > 0 : el.value.trim().length > 0,
  );
  bar.dataset.dirty = String(dirty);
}
const LOCAL_FILTER_RULES = {
  ledgerType: [
    null,
    /top[\s_-]?up|add funds|deposit/,
    /ticket[\s_-]?pay|buy ticket|booking/,
    /escrow/,
    /release|settle/,
    /payout|withdraw/,
    /refund/,
  ],
  coinType: [
    null,
    /check[\s_-]?in|daily/,
    /game|wheel|quiz|crossword|play/,
    /achieve|milestone|bonus/,
    /redeem|voucher|spend/,
  ],
  disputeType: [
    null,
    /paid[\s_-]?refund|refund/,
    /attendee/,
    /event/,
    /service/,
  ],
  caseStatus: [
    null,
    /\bopen\b/,
    /\bescalated\b/,
    /\bruled\b/,
    /\bappealed\b/,
    /\bresolved\b|\bapproved\b/,
    /\brejected\b/,
  ],
};
function applyLocalTableFilter(bar) {
  const input = $('[data-table-filter]', bar);
  const selectEl = $('select[data-local-filter]', bar);
  const panelEl = bar.closest('.panel');
  if (!panelEl) return;
  const tbody = $('tbody', panelEl);
  if (!tbody) return;
  tbody.querySelector('tr.local-empty-row')?.remove();
  const rows = $$('tr', tbody);
  const q = (input?.value || '').trim().toLowerCase();
  const kind = selectEl?.dataset.localFilter;
  const selIdx = selectEl ? selectEl.selectedIndex : 0;
  const rule = kind && LOCAL_FILTER_RULES[kind] ? LOCAL_FILTER_RULES[kind][selIdx] : null;
  let visible = 0;
  for (const tr of rows) {
    const text = tr.textContent.toLowerCase();
    const matchText = !q || text.includes(q);
    const matchSelect = !rule || rule.test(text);
    const match = matchText && matchSelect;
    tr.hidden = !match;
    if (match) visible++;
  }
  if (rows.length > 0 && visible === 0) {
    const cols = panelEl.querySelectorAll('thead th').length || 1;
    const emptyTr = document.createElement('tr');
    emptyTr.className = 'local-empty-row';
    emptyTr.innerHTML = `<td colspan="${cols}" style="text-align:center;color:var(--ink-soft);padding:24px 12px">No matching records.</td>`;
    tbody.append(emptyTr);
  }
  const counter = $('[data-row-count]', bar);
  if (counter) {
    counter.textContent = rows.length
      ? q || selIdx > 0
        ? `${visible} of ${rows.length} shown`
        : `${rows.length} ${rows.length === 1 ? 'record' : 'records'}`
      : '';
  }
}
document.addEventListener('input', (e) => {
  const bar = e.target.closest?.('.table-toolbar');
  if (!bar) return;
  syncToolbarState(bar);
  if (e.target.matches('[data-table-filter]')) applyLocalTableFilter(bar);
});
document.addEventListener('change', (e) => {
  const bar = e.target.closest?.('.table-toolbar');
  if (!bar) return;
  syncToolbarState(bar);
  if (e.target.matches('select[data-local-filter]')) applyLocalTableFilter(bar);
});
actions.clearToolbar = (_, button) => {
  const bar = button?.closest('.table-toolbar');
  if (!bar) return;
  let lastSearch = null;
  let lastSelect = null;
  for (const el of $$('input,select', bar)) {
    if (el.tagName === 'SELECT') {
      el.selectedIndex = 0;
      lastSelect = el;
    } else {
      el.value = '';
      if (el.type === 'search') lastSearch = el;
      else el.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }
  syncToolbarState(bar);
  applyLocalTableFilter(bar);
  if (lastSelect) lastSelect.dispatchEvent(new Event('change', { bubbles: true }));
  if (lastSearch && !lastSearch.matches('[data-table-filter]')) lastSearch.dispatchEvent(new Event('input', { bubbles: true }));
};
let timer;
export function toast(message) {
  const t = $('#toast');
  (topModal() || document.body).append(t);
  t.textContent = message;
  t.title = 'Click to dismiss';
  t.onclick = () => t.classList.remove('show');
  t.classList.add('show');
  clearTimeout(timer);
  timer = setTimeout(() => t.classList.remove('show'), 2800);
}
export function wire() {
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-do]');
    if (b) actions[b.dataset.do]?.(b.dataset.id, b, e);
  });
  document.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target;
    if (!f.reportValidity()) return;
    const handler = forms[f.dataset.form];
    if (handler) handler(f);
    else showUnavailable(f);
  });
  document.addEventListener('change', (e) => changes[e.target.name]?.(e.target));
  document.addEventListener(
    'error',
    (e) => {
      if (e.target.tagName === 'IMG') {
        e.target.classList.add('fallback');
        e.target.removeAttribute('src');
        e.target.alt = '';
      }
    },
    true,
  );
}

export const empty = (title, body, name = 'inbox') =>
  `<div class="empty">${icon(name, 32)}<strong class="empty-title">${title}</strong><p>${body}</p></div>`;
export const form = (key, content, button) =>
  `<form class="stack" method="post" data-form="${key}">${content}${submit(button)}<p class="feedback" role="status"></p></form>`;
export function showUnavailable(f) {
  $('.feedback', f).textContent = 'Server unavailable. Nothing was sent.';
}
export const upload = (title, name = 'avatarFile', required = false) =>
  field(title, name, '', 'file', 'accept="image/jpeg,image/png,image/webp" ' + (required ? 'required' : '')) +
  `<img data-preview="${name}" hidden class="preview" alt="Image preview">`;
document.addEventListener('input', ({ target: b }) => {
  if (!b.form) return;
  for (const el of b.form.querySelectorAll('input,textarea')) el.setCustomValidity('');
  const msg = $('.feedback', b.form);
  if (msg) msg.textContent = '';
  if (b.type === 'file') {
    const image = $(`[data-preview="${b.name}"]`, b.form);
    if (!image) return;
    const file = b.files[0];
    image.hidden = true;
    if (file && ['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      const url = URL.createObjectURL(file);
      image.onload = () => {
        URL.revokeObjectURL(url);
        image.hidden = false;
      };
      image.onerror = () => {
        URL.revokeObjectURL(url);
        image.hidden = true;
      };
      image.src = url;
    }
  }
});
document.addEventListener(
  'submit',
  (e) => {
    const f = e.target,
      fields = f.elements;
    for (const el of f.querySelectorAll('input,textarea')) {
      if (el.disabled) continue;
      if (el.required && el.type !== 'password' && !el.value.trim()) el.setCustomValidity('Enter a value.');
      if (
        el.type === 'file' &&
        el.files[0] &&
        !['image/jpeg', 'image/png', 'image/webp'].includes(el.files[0].type)
      )
        el.setCustomValidity('Choose a JPEG, PNG or WebP image.');
    }
    if (
      fields.confirmPassword &&
      fields.confirmPassword.value !== (fields.newPassword || fields.password).value
    )
      fields.confirmPassword.setCustomValidity('Passwords do not match.');
    if (
      fields.minCommissionFloor &&
      Number(fields.minCommissionFloor.value) > Number(fields.defaultCommission.value)
    )
      fields.minCommissionFloor.setCustomValidity('The minimum fee cannot exceed the platform fee.');
    if (fields.refundEarlyPct) {
      if (
        +fields.refundEarlyPct.value < +fields.refundStandardPct.value ||
        +fields.refundStandardPct.value < +fields.refundLatePct.value
      )
        fields.refundStandardPct.setCustomValidity(
          'Refund percentages cannot rise as the start time approaches.',
        );
      if (Date.parse(fields.effectiveAt.value + ':00+07:00') <= Date.now())
        fields.effectiveAt.setCustomValidity('Choose a future date and time in Vietnam.');
    }
    if (
      fields.perUserLimit &&
      fields.stockQuantity &&
      +fields.perUserLimit.value > +fields.stockQuantity.value
    )
      fields.perUserLimit.setCustomValidity('The member limit cannot exceed the campaign quantity.');
    if (fields.startDate && Date.parse(fields.startDate.value + '+07:00') <= Date.now())
      fields.startDate.setCustomValidity('Choose a future start time in Vietnam.');
    if (fields.endDate && fields.endDate.value <= fields.startDate.value)
      fields.endDate.setCustomValidity('The end time must be after the start time.');
    if (
      fields.newPassword &&
      fields.currentPassword &&
      fields.newPassword.value === fields.currentPassword.value
    )
      fields.newPassword.setCustomValidity('Choose a different password.');
    if (
      fields.expiryDate?.value &&
      fields.expiryDate.value < new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10)
    )
      fields.expiryDate.setCustomValidity('Choose today or a later date.');
    if (
      fields.validFrom?.value &&
      fields.expiryDate?.value &&
      fields.expiryDate.value < fields.validFrom.value
    )
      fields.expiryDate.setCustomValidity('Redeem until must be on or after Redeem from.');
    if (
      fields.usageExpiryDate?.value &&
      fields.expiryDate?.value &&
      fields.usageExpiryDate.value < fields.expiryDate.value
    )
      fields.usageExpiryDate.setCustomValidity('Use until must be on or after Redeem until.');
    if (!f.reportValidity()) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  },
  true,
);
export function assignIds(root = document) {
  for (const [i, el] of [...root.querySelectorAll('input,select,textarea,button')].entries()) {
    if (el.id) continue;
    const prefix = el.matches('button')
      ? 'btn'
      : el.matches('select')
        ? 'sel'
        : el.type === 'number'
          ? 'num'
          : 'txt';
    const name = el.name || el.dataset.do || el.closest('form')?.dataset.form || 'control';
    el.id = (el.closest('dialog') ? 'dialog' : '') + prefix + name[0].toUpperCase() + name.slice(1) + i;
  }
}

// Internal pages share the same heading hierarchy and seasonal cover.
export function pageHeader(title, description, controls = '', crumb = '') {
  return `<header class="desk-title"><div>${crumb ? `<span class="page-crumb">${esc(crumb)}</span>` : ''}<h1>${esc(title)}</h1>${description ? `<p>${esc(description)}</p>` : ''}</div>${controls ? `<div class="row">${controls}</div>` : ''}</header>`;
}
