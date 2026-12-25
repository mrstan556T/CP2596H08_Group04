import { records } from './records.js';
import { catalog } from './data.js';

import { eventType } from './categories.js';
import { $, esc } from './ui.js';
import { categoryField } from './categories.js';
import { changes, icon, panel, field, select, empty } from './ui.js';
export const kpis = (labels) =>
  `<div class="kpis">${labels.map((label, i) => panel('', `<small>${icon((labels[0] === 'Net sales' ? ['ticket', 'chart-column', 'users', 'hourglass'] : ['wallet', 'lock', 'clock', 'coins'])[i])} ${label}</small><h3 aria-label="No data yet">—</h3>`)).join('')}</div>`;
changes.reportName = (select) => {
  if (select.closest('.report-picker').querySelector('[data-records]')) return;
  select.closest('.report-picker').querySelector('[role=status] h3').textContent =
    'No data for ' + select.selectedOptions[0].text;
};
export const reports = (labels) =>
  `<section class="panel stack report-picker">
    ${select('Report', 'reportName', labels)}
    ${records('report', `<div role="status">${empty('No data for ' + labels[0], 'Figures will appear when activity is recorded.', 'chart-column')}</div>`)}
  </section>`;
export const dates = () =>
  `<div class="grid">${field('From', 'from', '', 'date', '')}${field('To', 'to', '', 'date', '')}</div>`;
function breakdown(from = '', to = '', category = '') {
  if (from && to && from > to)
    return '<p class="feedback">Choose an end date on or after the start date.</p>';
  const counts = new Map(),
    rows = [];
  let total = 0;
  const localDate = (value) => new Date(Date.parse(value) + 7 * 3600000).toISOString().slice(0, 10);
  for (const event of catalog) {
    const key = eventType(event);
    const start = localDate(event.startDate);
    const end = event.endDate ? localDate(event.endDate) : start;
    if ((category && key?.id !== category) || (from && end < from) || (to && start > to)) continue;
    total++;
    const name = key?.name || event.category || 'Other';
    rows.push({ name, start, title: event.title });
    counts.set(name, (counts.get(name) || 0) + 1);
  }
  if (!total) return '<p>No scheduled events match these filters.</p>';
  const ordered = [...counts].sort((a, b) => b[1] - a[1]);
  const color = (i) => 'hsl(' + ((235 + i * 107) % 360) + ' 63% 53%)';
  let current = 0;
  const slices = ordered.map(([, n], i) => {
    const prev = current;
    current += n;
    return color(i) + ' ' + (prev / total) * 100 + '% ' + (current / total) * 100 + '%';
  });
  return `<div class="report-legend"><div class="report-ring" style="background:conic-gradient(${slices.join(',')})"><div class="report-total"><strong>${total}</strong> ${total === 1 ? 'event' : 'events'}</div></div>
 <div class="report-key">${ordered.map(([name, n], i) => `<div><i style="background:${color(i)}"></i><span>${esc(name)}</span><small>${Math.round((n / total) * 100)}%</small><strong>${n}</strong></div>`).join('')}</div></div>
    <section class="schedule-rows"><h3>Matching events</h3>
    ${rows
      .sort((a, b) => a.start.localeCompare(b.start))
      .map(
        ({ name, start, title }) =>
          `<div><time datetime="${start}">${new Date(start + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</time><strong>${esc(title)}</strong><small>${esc(name)}</small></div>`,
      )
      .join('')}</section>`;
}
function repaint() {
  const root = $('#schedule-report');
  if (!root) return;
  root.innerHTML = breakdown(
    $('.filters [name=from]').value,
    $('.filters [name=to]').value,
    $('.filters [name=categoryId]').value,
  );
}
document.addEventListener('change', (e) => {
  if (e.target.closest('.filters')) repaint();
});
document.addEventListener('categorieschange', repaint);
export const dashboard = (manager) =>
  `<section class="panel schedule-panel"><div class="between"><h3>Events by category</h3><small>${catalog == null ? 'Public schedule · Can Tho' : 'Published events'}</small></div>
    <div class="filters">${dates()}${categoryField('report')}</div>
    <div id="schedule-report" role="status">${breakdown()}</div>
  </section><details class="service-reports"${manager ? ' open' : ''}><summary>${manager ? 'Platform reports' : 'Moderation reports'}</summary>
    ${manager ? '<h3>Platform totals · All time</h3>' + kpis(['Net sales', 'Fees collected', 'Accounts', 'Pending payouts']) : ''}
    ${reports(
      manager
        ? [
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
          ]
        : [
            'Moderation',
            'Dispute resolution',
            'Rating distribution',
            'Achievements by category and tier',
            'Saved events and categories',
            'Booking conversion',
            'Coin circulation',
            'Voucher redemptions',
            'Check-ins and games',
          ],
    )}</details>`;
