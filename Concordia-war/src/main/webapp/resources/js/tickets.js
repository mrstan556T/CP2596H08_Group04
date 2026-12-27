import { canAppeal, changeRefund } from './rules.js';
import { actions, modal, area as reason } from './ui.js';
import { records } from './records.js';
import { request } from './gateway.js';
import { $, btn, forms, changes, esc, toast, paint } from './ui.js';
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
    '<label>Rating<select name="rating" required><option value="">Choose a rating</option>' +
      [1, 2, 3, 4, 5].map((n) => '<option value="' + n + '">' + n + '</option>').join('') +
      '</select></label>' +
      area('Comments (optional)', 'comment', '', ''),
    'Submit review',
  );
}
let requestsCache = null;
document.addEventListener('sessionchange', () => {
  requestsCache = null;
});

function renderRequestsTable(rows) {
  return table(
    ['Event', 'Request', 'Status', 'Outcome', 'Next step'],
    rows.map((r) => [
      ...[r.title, r.type, r.status, r.outcome].map(esc),
      canAppeal(r) ? btn('Appeal', 'appeal', r.id) : esc(r.nextOwner || '—'),
    ]),
    empty('No support requests yet', 'Submit a request below if you need help with an event or ticket.', 'life-buoy'),
  );
}

export const disputes = () =>
  panel(
    'My requests',
    `<div id="requests" role="status">${requestsCache ? renderRequestsTable(requestsCache) : '<div class="cc-skel-table" aria-label="Loading requests"></div>'}</div>`,
  ) +
  panel(
    'Contact support',
    form(
      'dispute',
      select('Request type', 'supportType', ['Report an event', 'Paid ticket refund', 'Report an attendee']) +
        '<label>Event or ticket<select name="target" required><option value="">No eligible events or tickets</option></select></label>' +
        area('Reason', 'reason') +
        upload('Evidence (optional)', 'evidenceFile'),
      'Send request',
    ),
  );
export const ledger = (coin = false) =>
  panel(
    coin ? '' : 'Transaction history',
    select(
      'Transaction type',
      'ledgerType',
      coin
        ? ['All', 'Check in', 'Games', 'Achievements', 'Redeem']
        : ['All', 'Add funds', 'Buy ticket', 'Escrow', 'Settlement', 'Withdraw', 'Ticket refund'],
    ) + records(coin ? 'coins' : 'ledger', table(['Time', 'Transaction', 'Change', 'New balance'], [])),
  );

const requestTypes = ['EVENT_REPORT', 'REFUND', 'ATTENDEE_REPORT'];
let lookup;
export async function mountRequests(force = false) {
  const root = $('#requests');
  changes.supportType($('[name=supportType]'));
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
    if (!f.isConnected) return;
    f.reset();
    $('[data-preview]', f).hidden = true;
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
