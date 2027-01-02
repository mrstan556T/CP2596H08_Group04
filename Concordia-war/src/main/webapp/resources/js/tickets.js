import { canAppeal, changeRefund } from './rules.js';
import { actions, modal, area as reason } from './ui.js';
import { records } from './records.js';
import { request } from './gateway.js';
import { $, btn, forms, changes, esc, toast, paint, icon, expandableText } from './ui.js';
import { empty, form, select, area, upload, panel, table } from './ui.js';
export const tickets = () =>
  panel(
    'Event tickets',
    select('Status', 'ticketStatus', ['All', 'Confirmed', 'Checked in', 'No-show', 'Canceled', 'Refunded']) +
      empty('No tickets yet', 'Your QR codes and locations will appear here.', 'ticket'),
  ) +
  panel(
    'Reviews',
    empty(
      'No eligible tickets',
      'You can review an event once, after checking in and the event ends.',
      'star',
    ),
  );
export function reviewForm() {
  return form(
    'review',
    `<div class="v6-rating-field">
      <span class="v6-field-label">Rating</span>
      <div class="v6-rating-pills" role="radiogroup" aria-label="Event rating">${[1, 2, 3, 4, 5]
        .map(
          (n) =>
            `<button type="button" class="v6-rate-btn" data-do="pickRating" data-id="${n}" role="radio" aria-checked="false">${icon('star', 14)}<span>${n}</span></button>`,
        )
        .join('')}</div>
      <select name="rating" class="v6-sr-select" required aria-label="Rating"><option value="">Choose a rating</option>${[1, 2, 3, 4, 5]
        .map((n) => `<option value="${n}">${n}</option>`)
        .join('')}</select>
    </div>` +
      area('Comments (optional)', 'comment', '', 'maxlength="500" placeholder="Share what stood out or what could be improved…"'),
    'Submit review',
  );
}
actions.pickRating = (val, btnEl) => {
  const f = btnEl?.closest('form');
  const sel = f?.querySelector('select[name="rating"]');
  if (!sel) return;
  sel.value = String(val);
  sel.setCustomValidity('');
  for (const b of f.querySelectorAll('.v6-rate-btn')) {
    const active = Number(b.dataset.id) <= Number(val);
    b.classList.toggle('is-lit', active);
    b.setAttribute('aria-checked', String(b.dataset.id === String(val)));
  }
};
let requestsCache = null;
document.addEventListener('sessionchange', () => {
  requestsCache = null;
});

const CASE_TONES = {
  OPEN: 'warn', PENDING: 'warn', ESCALATED: 'warn', APPEALED: 'neutral',
  RULED: 'neutral', RESOLVED: 'ok', APPROVED: 'ok', CLOSED: 'neutral', REJECTED: 'danger',
};
const humanLabel = (s) =>
  String(s ?? '—')
    .replaceAll('_', ' ')
    .toLowerCase()
    .replace(/^\w/, (c) => c.toUpperCase());

function renderRequestsTable(rows) {
  return table(
    ['Event', 'Request', 'Status', 'Outcome', 'Actions'],
    rows.map((r, i) => {
      const st = String(r.status || '').toUpperCase();
      return [
        esc(r.title),
        esc(humanLabel(r.type)),
        `<span class="status-badge" data-tone="${CASE_TONES[st] || 'neutral'}">${esc(humanLabel(r.status))}</span>`,
        expandableText(r.outcome, 'Case outcome', 52),
        `<div class="cell-actions">${btn('Details', 'inspectCase', i, 'outline tool-mini-btn')}${canAppeal(r) ? btn('Appeal', 'appeal', r.id, 'primary tool-mini-btn') : ''}</div>`,
      ];
    }),
    empty('No support requests yet', 'Submit a request if you need help with an event or ticket.', 'life-buoy'),
  );
}
actions.inspectCase = (idx) => {
  const r = Array.isArray(requestsCache) ? requestsCache[Number(idx)] : null;
  if (!r) return;
  const st = String(r.status || '').toUpperCase();
  modal(
    'Case details',
    `<div class="case-detail-sheet">
      <div class="case-detail-head">
        <h3>${esc(r.title)}</h3>
        <span class="status-badge" data-tone="${CASE_TONES[st] || 'neutral'}">${esc(humanLabel(r.status))}</span>
      </div>
      <dl class="checkin-facts">
        <div><dt>Request type</dt><dd>${esc(humanLabel(r.type))}</dd></div>
        <div><dt>Next owner</dt><dd>${esc(r.nextOwner || 'Completed / None')}</dd></div>
      </dl>
      <div class="case-outcome-box">
        <small>Outcome &amp; notes</small>
        <p>${esc(r.outcome || 'Pending moderator review. Updates will appear in your Notifications.')}</p>
      </div>
      ${canAppeal(r) ? `<div class="row" style="margin-top:12px">${btn('Submit appeal', 'appeal', r.id, 'primary')}</div>` : ''}
    </div>`,
  );
};

export const disputes = () =>
  `<section class="panel"><div class="table-toolbar smart-bar" data-dirty="false">
      <div class="smart-search">${icon('search', 15)}<input type="search" data-table-filter aria-label="Search requests" placeholder="Search requests"></div>
      <select name="caseStatus" data-local-filter="caseStatus" aria-label="Case status">${['All statuses', 'Open', 'Escalated', 'Ruled', 'Appealed', 'Resolved', 'Rejected'].map((t, i) => `<option value="${i}">${esc(t)}</option>`).join('')}</select>
      ${btn('Clear', 'clearToolbar', '', 'plain toolbar-reset')}
      <span class="toolbar-meta" data-row-count></span>
    </div>
    <div id="requests" role="status">${requestsCache ? renderRequestsTable(requestsCache) : '<div class="cc-skel-table" aria-label="Loading requests"></div>'}</div></section>`;
actions.openDisputeModal = () => {
  const d = modal(
    'New support request',
    form(
      'dispute',
      select('Request type', 'supportType', ['Report an event', 'Paid ticket refund', 'Report an attendee']) +
        '<label>Event or ticket<select name="target" required><option value="">No eligible events or tickets</option></select></label>' +
        area('Reason', 'reason') +
        upload('Evidence (optional)', 'evidenceFile'),
      'Send request',
    ),
  );
  changes.supportType($('[name=supportType]', d));
};
export const ledger = (coin = false) => {
  const opts = coin
    ? ['All', 'Check in', 'Games', 'Achievements', 'Redeem']
    : ['All', 'Add funds', 'Buy ticket', 'Escrow', 'Settlement', 'Withdraw', 'Ticket refund'];
  if (coin) {
    return `<section class="panel store-sub-panel coin-history-panel">
      <div class="store-panel-head">
        <div class="store-panel-title"><h2>Coin history</h2></div>
        <button type="button" class="outline store-export-btn" data-do="exportLedgerCsv" data-id="coins">${icon('download', 14)}<span>Export CSV</span></button>
      </div>
      <div class="table-toolbar smart-bar coin-toolbar" data-dirty="false">
        <div class="smart-search">${icon('search', 15)}<input type="search" data-coin-search aria-label="Filter transactions" placeholder="Search transactions"></div>
        <div class="quick-filter-pills" role="tablist" aria-label="Filter coin activity">${opts
          .map(
            (t, i) =>
              `<button type="button" role="tab" data-do="syncSelectPill" data-target="ledgerType" data-id="${i}" aria-selected="${i === 0}">${esc(t)}</button>`,
          )
          .join('')}</div>
        <select name="ledgerType" class="sr-select" data-coin-type aria-label="Transaction type">${opts
          .map((t, i) => `<option value="${i}">${esc(t)}</option>`)
          .join('')}</select>
        <span class="toolbar-meta coin-count-pill" data-row-count></span>
      </div>
      ${records('coins', table(['Time', 'Transaction', 'Change', 'New balance'], []))}
    </section>`;
  }
  return panel(
    'Transaction history',
    `<div class="table-toolbar smart-bar" data-dirty="false">
      <div class="smart-search">${icon('search', 15)}<input type="search" data-table-filter aria-label="Filter transactions" placeholder="Search transactions"></div>
      <select name="ledgerType" data-local-filter="ledgerType" aria-label="Transaction type">${opts
        .map((t, i) => `<option value="${i}">${esc(t)}</option>`)
        .join('')}</select>
      ${btn('Export CSV', 'exportLedgerCsv', 'ledger', 'outline tool-mini-btn')}
      ${btn('Clear', 'clearToolbar', '', 'plain toolbar-reset')}
      <span class="toolbar-meta" data-row-count></span>
    </div>` +
      records('ledger', table(['Time', 'Transaction', 'Change', 'New balance'], [])),
  );
};
actions.syncSelectPill = (idx, btnEl) => {
  const bar = btnEl?.closest('.table-toolbar');
  const selName = btnEl?.dataset.target;
  const sel = bar?.querySelector(`select[name="${selName}"]`);
  if (!sel) return;
  sel.value = String(idx);
  sel.dispatchEvent(new Event('change', { bubbles: true }));
  for (const b of bar.querySelectorAll('.quick-filter-pills button')) {
    b.setAttribute('aria-selected', String(b.dataset.id === String(idx)));
  }
};
document.addEventListener('change', (e) => {
  if (!['ledgerType', 'caseStatus', 'voucherStatus'].includes(e.target?.name)) return;
  const bar = e.target.closest('.table-toolbar');
  if (!bar) return;
  for (const b of bar.querySelectorAll('.quick-filter-pills button')) {
    b.setAttribute('aria-selected', String(b.dataset.id === String(e.target.value)));
  }
});
actions.exportLedgerCsv = (kind) => {
  const wrap = document.querySelector(`[data-records="${kind}"]`);
  if (wrap?._coinExport) {
    const { headers, rows } = wrap._coinExport();
    if (!rows.length) return toast('No matching rows to export.');
    const csv = [headers, ...rows]
      .map((r) => r.map((v) => '"' + String(v ?? '').trim().replaceAll('"', '""') + '"').join(','))
      .join('\r\n');
    const a = document.createElement('a');
    a.download = `concordia-${kind}.csv`;
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    return toast(`Exported ${rows.length.toLocaleString('en-US')} records.`);
  }
  const tbl = wrap?.querySelector('table');
  if (!tbl) return toast('No records to export.');
  const rows = [...tbl.querySelectorAll('tr')].filter((tr) => !tr.hidden && !tr.classList.contains('local-empty-row'));
  if (rows.length <= 1) return toast('No matching rows to export.');
  const csv = rows
    .map((tr) =>
      [...tr.children]
        .map((td) => '"' + (td.textContent || '').trim().replaceAll('"', '""') + '"')
        .join(','),
    )
    .join('\r\n');
  const a = document.createElement('a');
  a.download = `concordia-${kind}.csv`;
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  toast('CSV exported.');
};

const requestTypes = ['EVENT_REPORT', 'REFUND', 'ATTENDEE_REPORT'];
let lookup;
export async function mountRequests(force = false) {
  const root = $('#requests');
  if (!root) return;
  if ($('[name=supportType]')) changes.supportType($('[name=supportType]'));
  const cached = !force && requestsCache;
  if (cached) {
    if (!root.querySelector('.table')) root.innerHTML = renderRequestsTable(cached);
  } else {
    root.innerHTML = '<div class="cc-skel-table" aria-label="Loading requests"></div>';
  }
  try {
    const rows = await request('support.list', {});
    if (!root.isConnected) return;
    const changed = !cached || JSON.stringify(rows) !== JSON.stringify(cached);
    requestsCache = rows;
    if (changed) {
      root.innerHTML = renderRequestsTable(rows);
      paint();
      root.closest('.panel')?.querySelector('[data-table-filter]')?.dispatchEvent(new Event('input', { bubbles: true }));
    }
  } catch {
    if (!cached && root.isConnected) root.textContent = 'Could not load support requests.';
  }
}
changes.supportType = async (select) => {
  lookup?.abort();
  const controller = (lookup = new AbortController());
  const target = select.form.elements.target;
  const submit = $('button[type=submit]', select.form);
  target.disabled = submit.disabled = true;
  target.innerHTML = '<option value="">Loading…</option>';
  try {
    let rows = await request('support.targets', { type: requestTypes[select.value] }, controller.signal);
    if (select.value === '1')
      rows = rows.filter(
        (r) => r.isBuyer === true && !r.openClaim && (r.newStart ? changeRefund(r) : r.canRefund === true),
      );
    if (controller.signal.aborted || !target.isConnected) return;
    target.innerHTML =
      '<option value="">' +
      (rows.length ? 'Choose a record' : 'No eligible records') +
      '</option>' +
      rows.map((r) => `<option value="${esc(r.id)}">${esc(r.label)}</option>`).join('');
    target.disabled = submit.disabled = !rows.length;
  } catch {
    if (!controller.signal.aborted) target.innerHTML = '<option value="">Unable to load records</option>';
  }
};
forms.dispute = async (f) => {
  const button = $('button[type=submit]', f);
  if (button.disabled) return;
  const body = new FormData(f);
  body.set('supportType', requestTypes[f.elements.supportType.value]);
  button.disabled = f.elements.supportType.disabled = true;
  button.dataset.busy = 'true';
  try {
    const result = await request('support.create', body);
    if (!result?.id) throw new Error();
    const dlg = f.closest('dialog');
    if (dlg) dlg.close();
    else if (f.isConnected) {
      f.reset();
      $('[data-preview]', f).hidden = true;
    }
    toast('Request submitted.');
    requestsCache = null;
    mountRequests(true);
  } catch {
    $('.feedback', f).textContent = 'Request not confirmed. Check your requests before sending again.';
    button.disabled = false;
  } finally {
    delete button.dataset.busy;
    f.elements.supportType.disabled = false;
  }
};

actions.appeal = (id) => {
  const d = modal(
    'Appeal to Management',
    form(
      'appeal',
      reason('Reason', 'reason') + upload('Optional evidence', 'evidenceFile'),
      'Submit one appeal',
    ),
  );
  $('form', d).caseId = id;
};
forms.appeal = async (f) => {
  const b = $('button[type=submit]', f);
  if (b.disabled) return;
  b.disabled = true;
  b.dataset.busy = 'true';
  const data = new FormData(f);
  data.set('caseId', f.caseId);
  try {
    const r = await request('support.appeal', data);
    if (!r.id) throw Error();
    f.closest('dialog').close();
    requestsCache = null;
    mountRequests(true);
    toast('Appeal submitted.');
  } catch {
    b.disabled = false;
    $('.feedback', f).textContent = 'Not confirmed. Check the ruling and 48-hour deadline.';
  } finally {
    delete b.dataset.busy;
  }
};
