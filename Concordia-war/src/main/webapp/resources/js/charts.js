import { records } from './records.js';
import { catalog } from './data.js';
import { request } from './gateway.js';
import { eventType, categoryField } from './categories.js';
import { $, $$, esc, actions, changes, icon, panel, field, select, empty, paint } from './ui.js';
import { PALETTE, renderBarChart, renderDoughnutChart } from './analytics-charts.js';

const KPI_META = {
  'Net sales': { icon: 'ticket', sub: 'View settlements', href: '#/admin/settlements' },
  'Fees collected': { icon: 'chart-column', sub: 'Fee policies', href: '#/admin/policies' },
  Accounts: { icon: 'users', sub: 'Manage accounts', href: '#/admin/accounts' },
  'Pending payouts': { icon: 'hourglass', sub: 'Review payouts', href: '#/admin/settlements' },
  'Available balance': { icon: 'wallet', sub: 'Ready to spend' },
  'In escrow': { icon: 'lock', sub: 'Held until settlement' },
  'Pending payout': { icon: 'clock', sub: 'In withdrawal queue' },
  Coins: { icon: 'coins', sub: 'Rewards balance' },
};

export const kpis = (labels) =>
  `<div class="kpis">${labels
    .map((label, i) => {
      const m = KPI_META[label] || {
        icon: (labels[0] === 'Net sales' ? ['ticket', 'chart-column', 'users', 'hourglass'] : ['wallet', 'lock', 'clock', 'coins'])[i],
        sub: '',
      };
      const inner = `<div class="kpi-top"><small>${icon(m.icon, 16)} <span>${label}</span></small>${m.href ? icon('arrow-up-right', 15) : ''}</div><h3 aria-label="No data yet">—</h3>${m.sub ? `<span class="kpi-sub">${m.sub}</span>` : ''}`;
      return m.href
        ? `<a class="panel kpi-link" href="${m.href}">${inner}</a>`
        : panel('', inner);
    })
    .join('')}</div>`;

changes.reportName = (el) => {
  const picker = el.closest('.report-picker');
  if (!picker) return;
  const active = el.selectedOptions[0]?.text || el.value;
  for (const pill of $$('.report-shortcuts button', picker)) {
    const match = pill.dataset.report === active;
    pill.setAttribute('aria-pressed', String(match));
    pill.setAttribute('aria-selected', String(match));
  }
};

actions.pickReport = (name, button) => {
  const picker = button.closest('.report-picker');
  const sel = picker?.querySelector('select[name=reportName]');
  if (!sel) return;
  const idx = [...sel.options].findIndex((o) => o.text === name);
  if (idx >= 0) {
    sel.selectedIndex = idx;
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  }
};

export const reports = (labels, heading = 'Report explorer', shortcuts = labels.slice(0, 4)) =>
  `<section class="panel stack report-picker">
    <div class="explorer-bar">
      <div class="explorer-head">
        <h2>${esc(heading)}</h2>
        <div class="seg-tabs report-shortcuts" role="tablist" aria-label="Quick reports">
          ${shortcuts
            .map(
              (label, i) =>
                `<button type="button" role="tab" data-do="pickReport" data-id="${esc(label)}" data-report="${esc(label)}" aria-selected="${!i}" aria-pressed="${!i}">${esc(label)}</button>`,
            )
            .join('')}
        </div>
      </div>
      <div class="explorer-select"${labels.length <= shortcuts.length ? ' hidden' : ''}>${select('All reports', 'reportName', labels)}</div>
    </div>
    ${records('report', `<div role="status">${empty('No data for ' + labels[0], 'Figures will appear when activity is recorded.', 'chart-column')}</div>`)}
  </section>`;

export const dates = () =>
  `<div class="grid">${field('From', 'from', '', 'date', '')}${field('To', 'to', '', 'date', '')}</div>`;

const vnToday = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
const addDays = (iso, days) => {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

actions.datePreset = (preset, button) => {
  const root = button.closest('.content') || document;
  const fromEl = $('.filters [name=from]', root);
  const toEl = $('.filters [name=to]', root);
  if (!fromEl || !toEl) return;
  const today = vnToday();
  if (preset === 'all') {
    fromEl.value = '';
    toEl.value = '';
  } else if (preset === '7d') {
    fromEl.value = today;
    toEl.value = addDays(today, 7);
  } else if (preset === '30d') {
    fromEl.value = today;
    toEl.value = addDays(today, 30);
  }
  for (const b of $$('.date-presets button', root)) {
    b.setAttribute('aria-pressed', String(b.dataset.id === preset));
  }
  fromEl.dispatchEvent(new Event('change', { bubbles: true }));
};

actions.filterCategory = (catId) => {
  const sel = $('.filters [name=categoryId]');
  if (!sel) return;
  sel.value = sel.value === String(catId) ? '' : String(catId);
  sel.dispatchEvent(new Event('change', { bubbles: true }));
};

function scheduleStats(from = '', to = '', category = '') {
  const counts = new Map();
  const catIds = new Map();
  const rows = [];
  const localDate = (value) => new Date(Date.parse(value) + 7 * 3600000).toISOString().slice(0, 10);
  for (const event of catalog) {
    const key = eventType(event);
    const start = localDate(event.startDate);
    const end = event.endDate ? localDate(event.endDate) : start;
    if ((category && String(key?.id) !== String(category)) || (from && end < from) || (to && start > to)) continue;
    const name = key?.name || event.category || 'Other';
    rows.push({ id: event.id, name, start, title: event.title, venue: event.venue || '' });
    counts.set(name, (counts.get(name) || 0) + 1);
    if (key?.id) catIds.set(name, String(key.id));
  }
  rows.sort((a, b) => a.start.localeCompare(b.start));
  const ordered = [...counts].sort((a, b) => b[1] - a[1]);
  return { total: rows.length, ordered, catIds, rows };
}

function renderSchedulePanel(from = '', to = '', category = '') {
  const listRoot = $('#bento-schedule-list');
  const mixRoot = $('#bento-category-mix');
  if (!listRoot && !mixRoot) return;
  if (from && to && from > to) {
    if (listRoot) listRoot.innerHTML = '<p class="feedback">Choose an end date on or after the start date.</p>';
    return;
  }
  const { total, ordered, catIds, rows } = scheduleStats(from, to, category);
  const formatDay = (iso) =>
    new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

  if (mixRoot) {
    if (!total) {
      mixRoot.innerHTML = '<p class="bento-empty">No events match these filters.</p>';
    } else {
      mixRoot.innerHTML = `<div class="bento-donut-wrap">
        <div class="bento-donut-canvas"><canvas id="cat-mix-canvas"></canvas><div class="donut-center"><strong>${total}</strong><span>events</span></div></div>
        <div class="bento-legend">${ordered
          .map(([name, n], i) => {
            const pct = Math.round((n / total) * 100);
            const cid = catIds.get(name) || '';
            const active = category && String(category) === cid;
            return `<button type="button" class="legend-chip${active ? ' active' : ''}" data-do="filterCategory" data-id="${esc(cid)}" title="Click to filter by ${esc(name)}">
              <i style="background:${PALETTE[i % PALETTE.length]}"></i><span>${esc(name)}</span><strong>${n} <em>${pct}%</em></strong>
            </button>`;
          })
          .join('')}</div>
      </div>`;
      const canvas = $('#cat-mix-canvas', mixRoot);
      renderDoughnutChart(
        canvas,
        ordered.map(([n]) => n),
        ordered.map(([, c]) => c),
        {
          onClick: (_, label) => {
            const cid = catIds.get(label);
            if (cid) actions.filterCategory(cid);
          },
        },
      );
    }
  }

  if (listRoot) {
    const badge = $('#schedule-count-pill');
    if (badge) badge.textContent = String(total);
    listRoot.innerHTML = total
      ? rows
          .map(
            ({ id, name, start, title }) =>
              `<a class="schedule-item" href="#/events/${encodeURIComponent(id)}">
                <time datetime="${start}">${formatDay(start)}</time>
                <div class="schedule-item-main"><strong>${esc(title)}</strong><span>${esc(name)}</span></div>
                ${icon('chevron-right', 15)}
              </a>`,
          )
          .join('')
      : '<p class="bento-empty">No scheduled events match these filters.</p>';
  }
}

function moderatorStrip(from = '', to = '', category = '') {
  const { total, ordered, rows } = scheduleStats(from, to, category);
  const topCat = ordered[0] ? `${ordered[0][0]} (${ordered[0][1]})` : 'No categories';
  const today = vnToday();
  const next = rows.find((r) => r.start >= today) || rows[0];
  const nextLabel = next
    ? new Date(next.start + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    : '—';
  const nextHref = next ? `#/events/${encodeURIComponent(next.id)}` : '#/moderator/event-queue';
  return `<div class="kpis">
    <a class="panel kpi-link" href="#/moderator/event-queue">
      <div class="kpi-top"><small>${icon('calendar-check', 16)} <span>Published events</span></small>${icon('arrow-up-right', 15)}</div>
      <h3>${total}</h3><span class="kpi-sub">Open review queue</span>
    </a>
    <a class="panel kpi-link" href="#/moderator/categories">
      <div class="kpi-top"><small>${icon('tags', 16)} <span>Active categories</span></small>${icon('arrow-up-right', 15)}</div>
      <h3>${ordered.length}</h3><span class="kpi-sub">Top: ${esc(topCat)}</span>
    </a>
    <a class="panel kpi-link" href="${nextHref}">
      <div class="kpi-top"><small>${icon('clock', 16)} <span>Next upcoming</span></small>${icon('arrow-up-right', 15)}</div>
      <h3>${esc(nextLabel)}</h3><span class="kpi-sub">${next ? esc(next.title) : 'No upcoming dates'}</span>
    </a>
    <a class="panel kpi-link" href="#/moderator/cases">
      <div class="kpi-top"><small>${icon('scale', 16)} <span>Disputes</span></small>${icon('arrow-up-right', 15)}</div>
      <h3 id="mod-kpi-disputes">—</h3><span class="kpi-sub">Open case queue</span>
    </a>
  </div>`;
}

let bentoController;
async function hydrateBento() {
  const zone = document.body.dataset.zone;
  if (!['admin', 'moderator'].includes(zone)) return;
  const primaryBox = $('#bento-primary-chart');
  const secondaryBox = $('#bento-secondary-chart');
  if (!primaryBox || !secondaryBox) return;
  bentoController?.abort();
  const ctrl = (bentoController = new AbortController());
  const from = $('.filters [name=from]')?.value || '';
  const to = $('.filters [name=to]')?.value || '';
  const categoryId = $('.filters [name=categoryId]')?.value || '';
  const base = { view: 'report', zone, from, to, categoryId };

  const primaryReport = zone === 'admin' ? 'Sales and platform fees' : 'Moderation';
  const secondaryReport = zone === 'admin' ? 'Wallet balances by status' : 'Dispute resolution';
  try {
    const [r1, r2] = await Promise.all([
      request('records.list', { ...base, reportName: primaryReport }, ctrl.signal),
      request('records.list', { ...base, reportName: secondaryReport }, ctrl.signal),
    ]);
    if (ctrl.signal.aborted || !primaryBox.isConnected) return;

    if (zone === 'admin') {
      if (r1?.rows?.length) {
        const top = [...r1.rows].sort((a, b) => Number(b.cells[2]) - Number(a.cells[2])).slice(0, 6);
        primaryBox.innerHTML = '<div class="bento-canvas-box"><canvas id="bento-c1"></canvas></div>';
        renderBarChart(
          $('#bento-c1', primaryBox),
          top.map((r) => (r.cells[0].length > 22 ? r.cells[0].slice(0, 21) + '…' : r.cells[0])),
          [
            { label: 'Confirmed paid', data: top.map((r) => Number(r.cells[2])), color: '#234ec6', unit: '$' },
            { label: 'Platform fees', data: top.map((r) => Number(r.cells[4])), color: '#0d9488', unit: '$' },
            { label: 'Refunded', data: top.map((r) => Number(r.cells[3])), color: '#e11d48', unit: '$' },
          ],
          { unit: '$' },
        );
      } else {
        primaryBox.innerHTML = '<p class="bento-empty">No paid event sales in this filter range.</p>';
      }

      if (r2?.rows?.length) {
        const avail = r2.rows.reduce((s, r) => s + Number(r.cells[2] || 0), 0);
        const escAmt = r2.rows.reduce((s, r) => s + Number(r.cells[3] || 0), 0);
        const pend = r2.rows.reduce((s, r) => s + Number(r.cells[4] || 0), 0);
        const total = avail + escAmt + pend;
        secondaryBox.innerHTML = `<div class="bento-donut-wrap">
          <div class="bento-donut-canvas"><canvas id="bento-c2"></canvas><div class="donut-center"><strong>$${total.toLocaleString('en-US', { maximumFractionDigits: 0 })}</strong><span>held</span></div></div>
          <div class="bento-legend">
            <a class="legend-chip" href="#/admin/accounts"><i style="background:#234ec6"></i><span>Available</span><strong>$${avail.toFixed(2)}</strong></a>
            <a class="legend-chip" href="#/admin/settlements"><i style="background:#0d9488"></i><span>In escrow</span><strong>$${escAmt.toFixed(2)}</strong></a>
            <a class="legend-chip" href="#/admin/settlements"><i style="background:#d97706"></i><span>Pending payout</span><strong>$${pend.toFixed(2)}</strong></a>
          </div>
        </div>`;
        renderDoughnutChart(
          $('#bento-c2', secondaryBox),
          ['Available', 'In escrow', 'Pending payout'],
          [avail, escAmt, pend],
          { colors: ['#234ec6', '#0d9488', '#d97706'], unit: '$' },
        );
      } else {
        secondaryBox.innerHTML = '<p class="bento-empty">No wallet balances recorded.</p>';
      }
    } else {
      const fmtEnum = (s) =>
        String(s ?? '')
          .replace(/_/g, ' ')
          .toLowerCase()
          .replace(/\b\w/g, (c) => c.toUpperCase());
      if (r1?.rows?.length) {
        const sorted = [...r1.rows].sort((a, b) => Number(b.cells[2]) - Number(a.cells[2])).slice(0, 7);
        primaryBox.innerHTML = '<div class="bento-canvas-box"><canvas id="bento-c1"></canvas></div>';
        renderBarChart(
          $('#bento-c1', primaryBox),
          sorted.map((r) => `${fmtEnum(r.cells[0])} · ${fmtEnum(r.cells[1])}`),
          [{ label: 'Events', data: sorted.map((r) => Number(r.cells[2])), colors: PALETTE }],
          { horizontal: true, showLegend: false },
        );
      } else {
        primaryBox.innerHTML = '<p class="bento-empty">No moderation activity in this range.</p>';
      }

      if (r2?.rows?.length) {
        const sorted = [...r2.rows].sort((a, b) => Number(b.cells[2]) - Number(a.cells[2]));
        const total = sorted.reduce((s, r) => s + Number(r.cells[2] || 0), 0);
        const modDisputesKpi = $('#mod-kpi-disputes');
        if (modDisputesKpi) modDisputesKpi.textContent = String(total);
        secondaryBox.innerHTML = `<div class="bento-donut-wrap">
          <div class="bento-donut-canvas"><canvas id="bento-c2"></canvas><div class="donut-center"><strong>${total}</strong><span>cases</span></div></div>
          <div class="bento-legend">${sorted
            .map(
              (r, i) =>
                `<a class="legend-chip" href="#/moderator/cases"><i style="background:${PALETTE[i % PALETTE.length]}"></i><span>${esc(fmtEnum(r.cells[0]))} · ${esc(fmtEnum(r.cells[1]))}</span><strong>${esc(r.cells[2])}</strong></a>`,
            )
            .join('')}</div>
        </div>`;
        renderDoughnutChart(
          $('#bento-c2', secondaryBox),
          sorted.map((r) => `${fmtEnum(r.cells[0])} (${fmtEnum(r.cells[1])})`),
          sorted.map((r) => Number(r.cells[2])),
        );
      } else {
        secondaryBox.innerHTML = '<p class="bento-empty">No disputes in this range.</p>';
      }
    }
  } catch {
    if (!ctrl.signal.aborted && primaryBox.isConnected) {
      primaryBox.innerHTML = '<p class="bento-empty">Live chart unavailable.</p>';
      secondaryBox.innerHTML = '<p class="bento-empty">Live chart unavailable.</p>';
    }
  }
}

function repaint() {
  if (!$('#bento-schedule-list') && !$('#bento-category-mix')) return;
  const from = $('.filters [name=from]')?.value || '';
  const to = $('.filters [name=to]')?.value || '';
  const cat = $('.filters [name=categoryId]')?.value || '';
  renderSchedulePanel(from, to, cat);
  const strip = $('#mod-summary-strip');
  if (strip) strip.innerHTML = moderatorStrip(from, to, cat);
  hydrateBento();
  paint();
}

document.addEventListener('change', (e) => {
  if (!e.target.closest('.filters')) return;
  if (e.isTrusted) {
    const from = $('.filters [name=from]')?.value || '';
    const to = $('.filters [name=to]')?.value || '';
    for (const b of $$('.date-presets button')) {
      b.setAttribute('aria-pressed', String(b.dataset.id === 'all' && !from && !to));
    }
  }
  repaint();
});
document.addEventListener('categorieschange', repaint);
document.addEventListener('pagerendered', () => {
  if ($('#bento-schedule-list') || $('#bento-category-mix')) repaint();
});

const ADMIN_REPORTS = [
  'Sales and platform fees',
  'Account growth',
  'Account status',
  'Wallet balances by status',
  'Payout rate',
  'Event activity',
  'Disputes',
  'Achievements',
  'Favorites',
  'Reward inventory',
  'Games',
];

const MOD_REPORTS = [
  'Moderation',
  'Dispute resolution',
  'Rating distribution',
  'Achievements by category and tier',
  'Saved events and categories',
  'Booking conversion',
  'Coin circulation',
  'Voucher redemptions',
  'Check-ins and games',
];

export const dashboard = (manager) => `
  ${
    manager
      ? kpis(['Net sales', 'Fees collected', 'Accounts', 'Pending payouts'])
      : `<div id="mod-summary-strip">${moderatorStrip()}</div>`
  }

  <section class="panel filter-strip">
    <div class="filter-strip-top">
      <div class="date-presets" role="group" aria-label="Quick date range">
        <button type="button" data-do="datePreset" data-id="all" aria-pressed="true">All dates</button>
        <button type="button" data-do="datePreset" data-id="7d" aria-pressed="false">Next 7 days</button>
        <button type="button" data-do="datePreset" data-id="30d" aria-pressed="false">Next 30 days</button>
      </div>
    </div>
    <div class="filters">${dates()}${categoryField('report')}</div>
  </section>

  <div class="bento-grid">
    <section class="panel bento-card bento-wide">
      <div class="bento-head">
        <div>
          <h3>${manager ? 'Revenue & platform fees' : 'Moderation pipeline'}</h3>
          <small>${manager ? 'Confirmed paid sales vs platform fees and refunds' : 'Live distribution by review & lifecycle state'}</small>
        </div>
        <a class="bento-action" href="${manager ? '#/admin/settlements' : '#/moderator/event-queue'}">${manager ? 'Settlements' : 'Review queue'} ${icon('arrow-up-right', 14)}</a>
      </div>
      <div id="bento-primary-chart"><div class="cc-skel-table" aria-label="Loading chart"></div></div>
    </section>

    <section class="panel bento-card">
      <div class="bento-head">
        <div>
          <h3>Category mix</h3>
          <small>Click any slice or category to filter</small>
        </div>
        <a class="bento-action" href="${manager ? '#/member/discover' : '#/moderator/categories'}">${manager ? 'Catalog' : 'Categories'} ${icon('arrow-up-right', 14)}</a>
      </div>
      <div id="bento-category-mix"></div>
    </section>

    <section class="panel bento-card">
      <div class="bento-head">
        <div>
          <h3>${manager ? 'Wallet liquidity' : 'Dispute resolution'}</h3>
          <small>${manager ? 'Available, escrow & pending payout funds' : 'Cases grouped by type and status'}</small>
        </div>
        <a class="bento-action" href="${manager ? '#/admin/accounts' : '#/moderator/cases'}">${manager ? 'Accounts' : 'Disputes'} ${icon('arrow-up-right', 14)}</a>
      </div>
      <div id="bento-secondary-chart"><div class="cc-skel-table" aria-label="Loading chart"></div></div>
    </section>

    <section class="panel bento-card bento-wide">
      <div class="bento-head">
        <div>
          <h3>Published schedule <span id="schedule-count-pill" class="pill-count">0</span></h3>
          <small>Click any event to inspect its public details</small>
        </div>
        <a class="bento-action" href="${manager ? '#/member/discover' : '#/moderator/event-queue'}">${manager ? 'Explore all' : 'Review queue'} ${icon('arrow-up-right', 14)}</a>
      </div>
      <div id="bento-schedule-list" class="schedule-scroll"></div>
    </section>
  </div>

  ${reports(
    manager ? ADMIN_REPORTS : MOD_REPORTS,
    'Reports',
    manager
      ? ['Sales and platform fees', 'Account growth', 'Payout rate', 'Disputes']
      : ['Moderation', 'Booking conversion', 'Rating distribution', 'Coin circulation'],
  )}`;
