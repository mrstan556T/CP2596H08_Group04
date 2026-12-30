import { privateVenue } from './review-tools.js';
import { admissionAllowed, scheduleCommitted } from './rules.js';
import {
  $,
  actions,
  changes,
  forms,
  icon,
  btn,
  esc,
  panel,
  empty,
  table,
  form,
  field,
  area,
  modal,
  toast,
  paint,
  assignIds,
  expandableText,
} from './ui.js';
import { request } from './gateway.js';
import { reports } from './charts.js';

const states = {
  PENDING_REVIEW: 'Pending review',
  CHANGES_REQUESTED: 'Changes requested',
  APPROVED: 'Approved',
  CANCELLED: 'Cancelled',
  PUBLISHED: 'Published',
  POSTPONED: 'Postponed',
  REJECTED: 'Rejected',
  REMOVED: 'Removed',
};
const status = (key) => (Object.hasOwn(states, key) ? states[key] : 'Unknown');
const hostStatusTone = (key) =>
  ({ PUBLISHED: 'ok', APPROVED: 'ok', PENDING_REVIEW: 'warn', CHANGES_REQUESTED: 'warn', POSTPONED: 'warn', REJECTED: 'danger', CANCELLED: 'danger', REMOVED: 'danger' })[key] || 'neutral';
const date = (iso) =>
  new Date(iso).toLocaleString('en-US', {
    timeZone: 'Asia/Ho_Chi_Minh',
    dateStyle: 'medium',
    timeStyle: 'short',
  });
let pending,
  events = [],
  hostingCache = null,
  moderationCache = new Map(),
  submissions = [],
  selectedId = '';
document.addEventListener('hostingchange', () => {
  hostingCache = null;
});
function put(root, html) {
  if (!root.isConnected) return;
  root.innerHTML = html;
  assignIds(root);
  paint();
}
async function read(root, operation, data, render) {
  pending?.abort();
  const controller = (pending = new AbortController());
  root.innerHTML = '<div class="cc-skel-card" role="status" aria-label="Loading"></div>';
  try {
    const rows = await request(operation, data, controller.signal);
    if (!Array.isArray(rows)) throw new Error();
    if (!controller.signal.aborted && root.isConnected) put(root, render(rows));
  } catch {
    if (!controller.signal.aborted) {
      put(root, `<div class="cc-error-box" role="alert"><span>Unable to load records.</span>${btn('Retry', 'retryRecords', '', 'outline')}</div>`);
      actions.retryRecords = () => read(root, operation, data, render);
    }
  }
}
const PRIMARY_QUEUE_STATES = ['PENDING_REVIEW', 'CHANGES_REQUESTED', 'APPROVED', 'PUBLISHED', 'REJECTED', 'CANCELLED'];
let queueSearch = '';
export const queue = () =>
  panel(
    '',
    `<div class="table-toolbar triage-bar smart-bar" data-dirty="false">
      <div class="seg-tabs queue-tabs" role="tablist" aria-label="Review status">${PRIMARY_QUEUE_STATES.map((k, i) => btn(states[k], 'queueStatus', k, '', `role="tab" aria-selected="${!i}" aria-pressed="${!i}"`)).join('')}</div>
      <div class="triage-controls">
        <select name="eventStatus" hidden aria-hidden="true">${Object.entries(states)
          .map(([k, v]) => `<option value="${k}">${v}</option>`)
          .join('')}</select>
        <div class="smart-search">${icon('search', 15)}<input type="search" name="queueQuery" aria-label="Filter queue" placeholder="Search event or organizer…" value="${esc(queueSearch)}"></div>
        ${btn(icon('x', 14) + ' Clear', 'clearToolbar', '', 'plain toolbar-reset')}
      </div>
    </div>
    <div id="review-queue"></div>`,
  );
function drawQueueRows(root, key, rows) {
  const q = queueSearch.trim().toLowerCase();
  const base = rows.filter((e) => e.status === key && e.assigned !== false);
  submissions = q
    ? base.filter((e) => `${e.title || ''} ${e.organizer || ''}`.toLowerCase().includes(q))
    : base;
  put(
    root,
    table(
      ['Event', 'Organizer', 'Submitted (GMT+7)', 'Action'],
      submissions.map((e, i) => [
        esc(e.title),
        esc(e.organizer),
        date(e.submittedAt),
        `<div class="cell-actions">${btn('Review', 'inspectSubmission', i)}${e.attendanceClosed ? btn('Reviews', 'eventReviews', e.id) : ''}</div>`,
      ]),
      empty('No events in this view', 'Try another review status or clear your filter.', 'calendar-check'),
    ),
  );
}
document.addEventListener('input', (e) => {
  if (e.target.name !== 'queueQuery') return;
  queueSearch = e.target.value;
  const key = $('[name=eventStatus]')?.value;
  const root = $('#review-queue');
  if (key && root && moderationCache.has(key)) drawQueueRows(root, key, moderationCache.get(key));
});
actions.queueStatus = (id) => {
  const select = $('[name=eventStatus]');
  if (!select) return;
  select.value = id;
  changes.eventStatus(select);
};
changes.eventStatus = (field) => {
  document.querySelectorAll('[data-do=queueStatus]').forEach((b) => {
    const active = b.dataset.id === field.value;
    b.setAttribute('aria-pressed', String(active));
    b.setAttribute('aria-selected', String(active));
  });
  const root = $('#review-queue');
  if (!root) return;
  const key = field.value;
  pending?.abort();
  const controller = (pending = new AbortController());
  const cached = moderationCache.get(key);
  if (cached) {
    drawQueueRows(root, key, cached);
  } else {
    submissions = [];
    root.innerHTML = '<div class="cc-skel-table" role="status" aria-label="Loading"></div>';
  }
  request('moderation.list', { status: key }, controller.signal)
    .then((rows) => {
      if (!Array.isArray(rows)) throw new Error();
      if (controller.signal.aborted || !root.isConnected) return;
      const changed = !cached || JSON.stringify(rows) !== JSON.stringify(cached);
      moderationCache.set(key, rows);
      if (changed) drawQueueRows(root, key, rows);
    })
    .catch(() => {
      if (!cached && !controller.signal.aborted && root.isConnected) {
        put(root, '<p role="alert">Unable to load records.</p>' + btn('Retry', 'retryRecords'));
        actions.retryRecords = () => {
          moderationCache.delete(key);
          changes.eventStatus(field);
        };
      }
    });
};
const decisions = {
  APPROVE: 'Approve',
  REQUEST_CHANGES: 'Request changes',
  REJECT: 'Reject',
  REMOVE: 'Remove event',
  POSTPONE: 'Postpone event',
  CANCEL: 'Cancel event',
  CLEAR_ADMISSION: 'Clear admission only',
};
actions.inspectSubmission = (i) => {
  const e = submissions[i];
  if (!e) return;
  if (e.approved?.startDate && e.approved.startDate !== e.startDate) e.scheduleChange = true;
  const choices =
    e.status === 'PENDING_REVIEW'
      ? ['APPROVE', 'REQUEST_CHANGES', 'REJECT']
      : e.status === 'APPROVED'
        ? ['REMOVE']
        : [];
  for (const key of ['POSTPONE', 'CANCEL', 'CLEAR_ADMISSION'])
    if (e.assigned && e.actions?.includes(key)) choices.push(key);
  const priceLabel = Number(e.ticketPrice) > 0 ? `${esc(e.ticketPrice)} ${esc(e.currency || 'USD')}` : 'Free';
  const html = `${e.approved ? '<div class="review-diff"><strong>Approved version</strong><p>' + esc(e.approved.title) + ' · ' + date(e.approved.startDate) + '</p></div>' : ''}
 ${e.scheduleChange || (e.approved?.startDate && e.approved.startDate !== e.startDate) ? '<p class="review-alert">Schedule changed: sales paused until buyer &amp; holder notices commit.</p>' : ''}
 <div class="review-summary">
   <div class="review-head"><h3>${esc(e.title)}</h3><span class="status-badge" data-tone="${hostStatusTone(e.status)}">${status(e.status)}</span></div>
   <dl class="review-meta-grid">
     <div><dt>Organizer</dt><dd>${esc(e.organizer)}</dd></div>
     <div><dt>Category</dt><dd>${esc(e.category)} · ${priceLabel}</dd></div>
     <div><dt>Schedule</dt><dd>${date(e.startDate)} – ${date(e.endDate)}</dd></div>
     <div><dt>Capacity</dt><dd>${esc(e.maxCapacity)} guests</dd></div>
     <div class="full"><dt>Venue</dt><dd class="private-location">${e.hideVenue ? 'Private venue' : esc(e.venue)}</dd></div>
   </dl>
   ${e.description ? `<p class="review-desc">${esc(e.description)}</p>` : ''}
   ${e.evidenceSummary ? `<p class="review-note">${esc(e.evidenceSummary)}</p>` : ''}
   ${e.note ? `<p class="review-note">${esc(e.note)}</p>` : ''}
   ${(e.history || []).map((item) => '<p class="review-note">' + esc(item.status) + ' · ' + esc(item.reason) + '</p>').join('')}
 </div>`;
  const d = modal(
    'Review submission',
    html +
      (choices.length
        ? form(
            'decision',
            '<label>Decision<select name="decision" required><option value="">Choose a decision</option>' +
              choices.map((key) => `<option value="${key}">${decisions[key]}</option>`).join('') +
              '</select></label>' +
              area('Reason', 'reason', '', 'required maxlength="1500"'),
            'Confirm decision',
          )
        : ''),
  );
  if (e.hideVenue && e.assigned === true) privateVenue(e.id, $('.private-location', d));
  if (choices.length) $('form', d).record = e;
};
forms.decision = async (form) => {
  const e = form.record;
  const button = $('button[type=submit]', form);
  if (button.disabled) return;
  button.disabled = true;
  button.dataset.busy = 'true';
  form.elements.decision.disabled = true;
  form.elements.reason.readOnly = true;
  try {
    const result = await request('moderation.decide', {
      eventId: e.id,
      version: e.version,
      ...(e.scheduleChange && form.elements.decision.value === 'APPROVE'
        ? { requireNoticeCommit: true }
        : {}),
      decision: form.elements.decision.value,
      reason: form.elements.reason.value.trim(),
    });
    if (
      (e.scheduleChange && form.elements.decision.value === 'APPROVE' && !scheduleCommitted(result)) ||
      result?.id !== e.id ||
      (!Object.hasOwn(states, result.status) &&
        !['ADMISSION_CLEARED', 'CANCELLED'].includes(result.status)) ||
      result.status !==
        {
          APPROVE: 'APPROVED',
          REQUEST_CHANGES: 'CHANGES_REQUESTED',
          REJECT: 'REJECTED',
          REMOVE: 'REMOVED',
          POSTPONE: 'POSTPONED',
          CANCEL: 'CANCELLED',
          CLEAR_ADMISSION: 'ADMISSION_CLEARED',
        }[form.elements.decision.value]
    )
      throw new Error();
    if (!form.isConnected) return;
    form.closest('dialog').close();
    moderationCache.clear();
    toast('Review recorded.');
    changes.eventStatus($('[name=eventStatus]'));
  } catch {
    $('.feedback', form).textContent =
      e.scheduleChange || (e.approved?.startDate && e.approved.startDate !== e.startDate)
        ? 'Schedule and notices not confirmed. Refresh before retrying.'
        : 'Decision not confirmed. Reopen the queue to check for changes.';
    if (e.scheduleChange) {
      button.disabled = false;
      form.elements.decision.disabled = false;
      form.elements.reason.readOnly = false;
      button.textContent = 'Retry decision';
    }
  } finally {
    delete button.dataset.busy;
  }
};

const toolsCopy = {
  checkin: [
    'Admission',
    'Scan a holder’s ticket or enter the admission code. A connected, open event and an active assignment are required.',
    'scan-line',
  ],
  attendees: [
    'Attendee roster',
    'Hosts manage helpers and attendance. Assigned helpers can look up a guest and check them in.',
    'users',
  ],
  hostReports: [
    'Sales and attendance',
    'Only an event owner can view the event’s sales and attendance. Roster exports require a recorded authorization.',
    'chart-column',
  ],
};
export const eventTools = (id) =>
  `<section class="panel host-tool-panel">
    <div class="host-tool-picker-bar">
      <label class="host-event-select"><span>Hosted event</span><select name="hostedEvent" disabled><option value="">Select event</option></select></label>
      <div id="host-event-chips" class="host-event-chips"></div>
    </div>
    <div id="guest-tools" data-mode="${id}" role="region" aria-label="Event tools"><div class="cc-skel-card" aria-label="Loading event tools"></div></div>
  </section>` +
  (id === 'hostReports'
    ? reports(['Free and paid tickets', 'Occupancy', 'Registrations, check-ins and no-shows'], 'Event analytics')
    : '');
actions.jumpHostTool = (spec) => {
  const [mode, eid] = String(spec || '').split(':');
  if (eid) selectedId = eid;
  if (mode) actions.navigate('member/' + mode);
};
function syncHostKpis(rows) {
  const el = $('#host-kpis');
  if (!el) return;
  const approved = rows.filter((e) => ['APPROVED', 'PUBLISHED'].includes(e.status)).length;
  const regs = rows.reduce((s, e) => s + (Number(e.registrationCount) || 0), 0);
  const reqs = rows.reduce((s, e) => s + (Number(e.requests) || 0), 0);
  el.innerHTML = `
    <div class="kpi-tile"><small>Total events</small><strong>${rows.length}</strong><span>Created &amp; assigned</span></div>
    <div class="kpi-tile"><small>Approved &amp; live</small><strong class="num-pos">${approved}</strong><span>Active on Concordia</span></div>
    <div class="kpi-tile"><small>Registrations</small><strong>${regs.toLocaleString('en-US')}</strong><span>Across hosted events</span></div>
    <div class="kpi-tile"><small>Pending requests</small><strong${reqs > 0 ? ' class="num-warn"' : ''}>${reqs}</strong><span>Awaiting approval</span></div>`;
}
function renderHosting(target, hosting, root, rawRows) {
  const rows = rawRows.filter(
    (e) =>
      !e.revoked &&
      (e.isHelper
        ? ['checkin', 'attendees'].includes(root?.dataset.mode)
        : e.isOwner !== false && !e.hostLocked),
  );
  events = rows;
  if (hosting) {
    syncHostKpis(rows);
    const bar = rows.length
      ? `<div class="table-toolbar smart-bar host-events-bar" data-dirty="false">
          <div class="smart-search">${icon('search', 15)}<input type="search" data-table-filter aria-label="Search hosted events" placeholder="Search hosted events…"></div>
          <div class="seg-tabs host-status-pills" role="tablist" aria-label="Filter hosted events by status">
            ${[
              ['ALL', 'All'],
              ['APPROVED', 'Live / Approved'],
              ['PENDING_REVIEW', 'Pending'],
              ['CANCELLED', 'Cancelled'],
            ]
              .map(([k, lbl], i) => `<button type="button" role="tab" data-do="hostStatusFilter" data-id="${k}" aria-selected="${!i}">${lbl}</button>`)
              .join('')}
          </div>
          <span class="toolbar-meta" data-row-count>${rows.length} ${rows.length === 1 ? 'event' : 'events'}</span>
        </div>`
      : '';
    return (
      bar +
      table(
        ['Event', 'Starts (GMT+7)', 'Attendance', 'Status', 'Actions'],
        rows.map((e) => {
          const reg = Number(e.registrationCount) || 0;
          const cap = Number(e.maxCapacity) || 0;
          const pct = cap > 0 ? Math.min(100, Math.round((reg / cap) * 100)) : 0;
          const priceTag = Number(e.ticketPrice) > 0 ? `$${Number(e.ticketPrice).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : 'Free';
          const thumb = e.bannerUrl
            ? `<img class="host-row-thumb" src="${esc(e.bannerUrl)}" alt="" loading="lazy">`
            : `<span class="host-row-thumb host-row-thumb-fallback">${icon('calendar', 16)}</span>`;
          const titleEl = ['APPROVED', 'PUBLISHED'].includes(e.status)
            ? `<a class="event-title-link" href="#/events/${encodeURIComponent(e.id)}">${esc(e.title)}</a>`
            : `<strong>${esc(e.title)}</strong>`;
          return [
            `<div class="host-event-cell" data-host-status="${esc(e.status)}">${thumb}<div class="host-event-meta">${titleEl}<span class="host-event-sub"><span class="micro-pill">${esc(priceTag)}</span>${e.note ? `<span class="host-note-snip" title="${esc(e.note)}">${esc(e.note.length > 36 ? e.note.slice(0, 34) + '…' : e.note)}</span>` : ''}</span></div></div>`,
            `<span class="cell-nowrap">${date(e.startDate)}</span>`,
            `<div class="occ-cell"><div class="occ-head"><strong>${reg}</strong><span>/ ${cap || '—'} (${pct}%)</span></div><div class="occ-bar"><i style="width:${pct}%"></i></div></div>`,
            `<span class="status-badge" data-tone="${hostStatusTone(e.status)}">${esc(status(e.status))}</span>`,
            `<div class="cell-actions">${
              btn('Guests', 'jumpHostTool', 'attendees:' + e.id, 'outline tool-mini-btn') +
              (['APPROVED', 'PUBLISHED'].includes(e.status) ? btn('Check-in', 'jumpHostTool', 'checkin:' + e.id, 'outline tool-mini-btn') : '') +
              btn('Stats', 'jumpHostTool', 'hostReports:' + e.id, 'outline tool-mini-btn') +
              (e.status === 'CHANGES_REQUESTED' || e.canEdit ? btn('Revise', 'reviseEvent', e.id) : '') +
              (e.requests ? btn('Requests (' + e.requests + ')', 'viewRequests', e.id, 'outline tool-mini-btn host-req-btn') : '') +
              (e.attendanceClosed ? btn('Reviews', 'eventReviews', e.id) : '') +
              (canCancelEvent(e) ? btn('Cancel', 'cancelHosted', e.id, 'danger-outline tool-mini-btn') : '')
            }</div>`,
          ];
        }),
        empty(
          'No hosted events yet',
          'Publish your first event to track reviews, registrations and payouts.',
          'calendar-plus',
        ) + '<div class="center"><a class="new-event" href="#/member/create">Create event</a></div>',
      )
    );
  }
  const picker = $('[name=hostedEvent]');
  if (picker) {
    picker.innerHTML =
      '<option value="">Choose an event</option>' +
      rows
        .map((e) => `<option value="${esc(e.id)}">${esc(e.title)} · ${date(e.startDate)}</option>`)
        .join('');
    picker.disabled = !rows.length;
    const autoPick =
      rows.some((e) => String(e.id) === selectedId)
        ? selectedId
        : ['hostReports', 'attendees', 'checkin'].includes(root?.dataset.mode) && rows.length
          ? String(rows[0].id)
          : '';
    if (autoPick) {
      selectedId = autoPick;
      picker.value = autoPick;
      queueMicrotask(() => {
        if (picker.isConnected) changes.hostedEvent(picker);
      });
    }
  }
  return rows.length
    ? '<p>Select an event to continue.</p>'
    : empty(
        'No hosted events yet',
        'Create your first event to manage attendees, QR check-in and reports.',
        'calendar-plus',
      ) + '<div class="center"><a class="new-event" href="#/member/create">Create event</a></div>';
}
export function mountOperations() {
  pending?.abort();
  guests = [];
  events = [];
  if ($('#review-queue')) changes.eventStatus($('[name=eventStatus]'));
  const root = $('#guest-tools');
  const hosting = $('#hosted-list');
  if (!root && !hosting) return;
  const target = root || hosting;

  const cached = hostingCache;
  if (cached) {
    put(target, renderHosting(target, hosting, root, cached));
  } else {
    target.innerHTML = '<div class="cc-skel-card" role="status" aria-label="Loading"></div>';
  }
  const controller = (pending = new AbortController());
  request('hosting.list', {}, controller.signal)
    .then((rows) => {
      if (!Array.isArray(rows)) throw new Error();
      if (controller.signal.aborted || !target.isConnected) return;
      const changed = !cached || JSON.stringify(rows) !== JSON.stringify(cached);
      hostingCache = rows;
      if (changed) put(target, renderHosting(target, hosting, root, rows));
    })
    .catch(() => {
      if (!cached && !controller.signal.aborted && target.isConnected) {
        put(target, '<p role="alert">Unable to load records.</p>' + btn('Retry', 'retryRecords'));
        actions.retryRecords = () => {
          hostingCache = null;
          mountOperations();
        };
      }
    });
}
changes.hostedEvent = (picker) => {
  pending?.abort();
  const root = $('#guest-tools');
  selectedId = picker.value;
  const event = events.find((e) => String(e.id) === selectedId);
  const chips = $('#host-event-chips');
  if (chips) {
    chips.innerHTML = event
      ? `<span class="status-badge" data-tone="${hostStatusTone(event.status)}">${esc(status(event.status))}</span>
         <span class="micro-pill">${Number(event.registrationCount) || 0} / ${Number(event.maxCapacity) || '—'} booked</span>
         ${root.dataset.mode === 'hostReports' && event.startDate ? `<span class="micro-pill">${icon('calendar', 12)} ${date(event.startDate)}</span>` : ''}
         ${['APPROVED', 'PUBLISHED'].includes(event.status) ? `<a class="viz-jump-btn" href="#/events/${encodeURIComponent(event.id)}">Public page ${icon('arrow-up-right', 13)}</a>` : ''}`
      : '';
    paint();
  }
  if (!event) return put(root, '<p>Select an event to continue.</p>');
  if (root.dataset.mode === 'hostReports') {
    put(root, '');
    const reportPicker = $('[name=reportName]');
    if (reportPicker) reportPicker.dispatchEvent(new Event('change', { bubbles: true }));
    return;
  }
  if (root.dataset.mode === 'attendees') {
    read(root, 'hosting.guests', { eventId: event.id }, (rows) => {
      guests = event.isHelper
        ? rows.map(({ displayName, ticketLabel, status }) => ({ displayName, ticketLabel, status }))
        : rows;
      const admittedCount = guests.filter((g) => g.status === 'ADMITTED').length;
      const validCount = guests.filter((g) => ['VALID', 'CONFIRMED'].includes(g.status)).length;
      return `<div class="attendees-toolbar"><div class="smart-search">${icon('search', 15)}<input type="search" name="guestQuery" aria-label="Find a guest" placeholder="Search guest or ticket…"></div><div class="seg-tabs guest-status-pills" role="tablist" aria-label="Filter guests"><button type="button" role="tab" data-do="guestStatusFilter" data-id="ALL" aria-selected="true">All <span class="tab-count">${guests.length}</span></button><button type="button" role="tab" data-do="guestStatusFilter" data-id="VALID" aria-selected="false">Not checked in <span class="tab-count">${validCount}</span></button><button type="button" role="tab" data-do="guestStatusFilter" data-id="ADMITTED" aria-selected="false">Checked in <span class="tab-count">${admittedCount}</span></button></div>${event.isHelper ? '' : `<div class="row">${btn('Helpers', 'helperAccess', '', 'outline')}${event.attendanceClosed ? '' : (Date.now() >= Date.parse(event.endDate) && Date.now() < Date.parse(event.endDate) + 1800000 ? btn('Close attendance', 'closeAttendance', '', 'primary') : '') + btn('Undo', 'undoEntry', '', 'outline')}${btn('Export', 'rosterDownload', '', 'outline')}</div>`}</div><div id="guest-list">${guestList('')}</div>`;
    });
  } else {
    const allowed = admissionAllowed(event);
    const windowText =
      event.checkinStart && event.checkinEnd
        ? `${date(event.checkinStart)} – ${date(event.checkinEnd)} (GMT+7)`
        : 'Opens 1 hour before event start';
    const leftHtml = allowed
      ? `<div class="checkin-gate-pane">
          <h2>Live ticket scanner</h2>
          <p>Scan a guest’s QR code with your camera or enter their ticket code manually.</p>
          ${form(
            'checkIn',
            field(
              'Ticket code',
              'qrCode',
              '',
              'text',
              'required autocomplete="off" maxlength="512" placeholder="Paste or scan ticket code…"',
            ) +
              ('BarcodeDetector' in window && navigator.mediaDevices?.getUserMedia
                ? btn(icon('camera', 15) + ' Open camera', 'scanTicket', '', 'outline')
                : ''),
            'Check in guest',
          )}
        </div>`
      : `<div class="checkin-gate-pane checkin-closed-pane">
          <span class="checkin-state-icon">${icon('clock', 22)}</span>
          <h2>Doors not open yet</h2>
          <p>Admission opens automatically during your configured check-in window.</p>
          <div class="checkin-window-pill">${icon('calendar', 14)}<span>${esc(windowText)}</span></div>
          <div class="row" style="margin-top:12px;gap:8px">${btn(icon('users', 14) + ' View attendees', 'jumpHostTool', 'attendees:' + event.id, 'outline')}</div>
        </div>`;
    const rightHtml = `<aside class="checkin-telemetry-pane">
      <h2>Gate status</h2>
      <dl class="checkin-facts">
        <div><dt>Door status</dt><dd><span class="status-badge" data-tone="${allowed ? 'ok' : 'warn'}">${allowed ? 'Open for admission' : 'Closed'}</span></dd></div>
        <div><dt>Registered guests</dt><dd><strong>${Number(event.registrationCount) || 0}</strong> / ${Number(event.maxCapacity) || '—'}</dd></div>
        <div><dt>Window</dt><dd>${esc(windowText)}</dd></div>
      </dl>
      <ul class="checkin-rules">
        <li>${icon('shield-check', 14)}<span>Duplicate scans and self check-ins are blocked automatically.</span></li>
        <li>${icon('users', 14)}<span>Assigned event helpers can also scan tickets from their account.</span></li>
      </ul>
    </aside>`;
    put(root, `<div class="checkin-console-grid">${leftHtml}${rightHtml}</div>`);
    if (allowed) $('[name=qrCode]')?.focus();
  }
};
forms.checkIn = async (form) => {
  const button = $('button[type=submit]', form);
  const picker = $('[name=hostedEvent]');
  if (button.disabled) return;
  button.disabled = picker.disabled = true;
  const output = $('.feedback', form);
  try {
    const active = events.find((e) => String(e.id) === selectedId);
    output.classList.remove('success');
    if (!admissionAllowed(active)) {
      output.textContent = 'Admission is closed.';
      return;
    }
    if (active.ownTicketCode === form.elements.qrCode.value.trim()) {
      output.textContent = 'Self check-in is not allowed.';
      return;
    }
    const response = await request('tickets.checkIn', {
      eventId: selectedId,
      code: form.elements.qrCode.value.trim(),
    });
    const messages = {
      CHECKED_IN: 'Guest checked in.',
      REVOKED: 'Access revoked.',
      SELF_SCAN: 'Self check-in is not allowed.',
      POSTPONED: 'Postponed. Entry paused.',
      DUPLICATE: 'Already checked in.',
      OUTSIDE_WINDOW: 'Outside admission hours.',
      ALREADY_USED: 'Already checked in. Do not admit again.',
      INVALID: 'Invalid ticket.',
      WRONG_EVENT: 'This ticket belongs to another event.',
      CLOSED: 'Check-in is closed.',
    };
    if (!form.isConnected) return;
    if (response?.status === 'REVOKED') {
      active.revoked = true;
      guests = [];
      const choice = picker.selectedOptions[0];
      if (choice) choice.remove();
      selectedId = picker.value = '';
      put(
        $('#guest-tools'),
        empty('Access revoked', 'Your assignment has ended. Select a different event.', 'lock'),
      );
      return;
    }
    if (!Object.hasOwn(messages, response?.status)) throw new Error();
    output.textContent = messages[response.status];
    output.classList.toggle('success', response.status === 'CHECKED_IN');
    form.elements.qrCode.value = '';
  } catch {
    output.classList.remove('success');
    output.textContent = 'Check-in unconfirmed. Verify ticket status before admitting this guest.';
  } finally {
    button.disabled = false;
    picker.disabled = picker.options.length <= 1;
    if (form.isConnected) form.elements.qrCode.focus();
  }
};
actions.scanTicket = async () => {
  const input = $('[name=qrCode]');
  const d = modal(
    'Scan ticket',
    '<video muted playsinline autoplay></video><p>Point the camera at the ticket QR code.</p>',
  );
  let stream;
  const stop = () => stream?.getTracks().forEach((t) => t.stop());
  d.addEventListener('close', stop, { once: true });
  try {
    const detector = new BarcodeDetector({ formats: ['qr_code'] });
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    if (!d.open) return stop();
    const video = $('video', d);
    video.srcObject = stream;
    await video.play();
    while (d.open) {
      const [qr] = await detector.detect(video);
      if (qr?.rawValue && d.open && input.isConnected) {
        input.value = qr.rawValue;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        d.close();
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 180));
    }
  } catch {
    stop();
    if (d.open)
      $('.body', d).textContent = 'Camera unavailable. Close this window and enter the code manually.';
  }
};

let guests = [];
document.addEventListener('sessionchange', () => {
  pending?.abort();
  guests = [];
  events = [];
  hostingCache = null;
  moderationCache.clear();
  submissions = [];
  selectedId = '';
});

function guestTone(s) {
  if (['VALID', 'ADMITTED', 'CHECKED_IN', 'APPROVED'].includes(s)) return 'ok';
  if (['PENDING_APPROVAL', 'WAITLISTED'].includes(s)) return 'warn';
  if (['CANCELLED', 'REFUNDED', 'REJECTED', 'VOIDED'].includes(s)) return 'danger';
  return 'neutral';
}
function guestStatusLabel(s) {
  return String(s || '')
    .replaceAll('_', ' ')
    .toLowerCase()
    .replace(/^\w/, (c) => c.toUpperCase());
}
let guestStatusMode = 'ALL';
function guestList(query) {
  const needle = query.trim().toLowerCase();
  return table(
    ['Guest', 'Ticket', 'Status', ''],
    guests.flatMap((r, i) => {
      if (guestStatusMode === 'VALID' && !['VALID', 'CONFIRMED'].includes(r.status)) return [];
      if (guestStatusMode === 'ADMITTED' && !['ADMITTED', 'CHECKED_IN'].includes(r.status)) return [];
      if (![r.displayName, r.ticketLabel, r.status].join(' ').toLowerCase().includes(needle)) return [];
      return [
        [
          `<div class="guest-name-cell"><span class="guest-avatar">${esc((r.displayName || '?').slice(0, 1).toUpperCase())}</span><strong>${esc(r.displayName)}</strong></div>`,
          `<code class="voucher-code">#${esc(r.ticketLabel)}</code>`,
          `<span class="status-badge" data-tone="${guestTone(r.status)}">${esc(guestStatusLabel(r.status))}</span>`,
          !events.find((e) => String(e.id) === selectedId)?.isHelper &&
          r.status === 'PENDING_APPROVAL' &&
          r.id &&
          r.version != null
            ? btn('Review', 'guestDecision', i)
            : '',
        ],
      ];
    }),
    needle || guestStatusMode !== 'ALL' ? '<p>No matching guests.</p>' : '<p>No guests yet.</p>',
  );
}
actions.guestStatusFilter = (mode, b) => {
  guestStatusMode = mode || 'ALL';
  for (const el of b?.closest('.guest-status-pills')?.querySelectorAll('button') || []) {
    el.setAttribute('aria-selected', String(el.dataset.id === guestStatusMode));
  }
  const listEl = $('#guest-list');
  if (listEl) put(listEl, guestList($('[name=guestQuery]')?.value || ''));
};
actions.hostStatusFilter = (mode, b) => {
  const wrap = b?.closest('#hosted-list');
  if (!wrap) return;
  for (const el of b.closest('.host-status-pills')?.querySelectorAll('button') || []) {
    el.setAttribute('aria-selected', String(el.dataset.id === mode));
  }
  let shown = 0;
  for (const tr of wrap.querySelectorAll('tbody tr')) {
    const st = tr.querySelector('[data-host-status]')?.dataset.hostStatus || '';
    const match =
      mode === 'ALL' ||
      (mode === 'APPROVED' && ['APPROVED', 'PUBLISHED'].includes(st)) ||
      (mode === 'PENDING_REVIEW' && ['PENDING_REVIEW', 'CHANGES_REQUESTED'].includes(st)) ||
      (mode === 'CANCELLED' && ['CANCELLED', 'REJECTED', 'REMOVED', 'POSTPONED'].includes(st));
    tr.hidden = !match;
    if (match) shown++;
  }
  const meta = wrap.querySelector('[data-row-count]');
  if (meta) meta.textContent = `${shown} ${shown === 1 ? 'event' : 'events'}`;
};
document.addEventListener('input', (e) => {
  if (e.target.name === 'guestQuery') put($('#guest-list'), guestList(e.target.value));
});
actions.guestDecision = (i) => {
  if (!ownerEvent()) return;
  const row = guests[i],
    eventId = selectedId;
  const d = modal(
    'Review request',
    `<strong>${esc(row.displayName)}</strong><p>${esc(row.ticketLabel)}</p>
 <div class="modal-actions">${btn('Approve', 'approveGuest', '', 'primary')}${btn('Decline', 'declineGuest')}</div><p class="feedback" role="status"></p>`,
  );
  for (const decision of ['APPROVE', 'DECLINE']) {
    const button = $(decision === 'APPROVE' ? '[data-do=approveGuest]' : '[data-do=declineGuest]', d);
    button.onclick = async () => {
      d.querySelectorAll('.body button').forEach((el) => (el.disabled = true));
      button.dataset.busy = 'true';
      try {
        const result = await request('hosting.decideGuest', {
          eventId,
          registrationId: row.id,
          version: row.version,
          decision,
        });
        if (
          result?.id !== row.id ||
          !(decision === 'APPROVE'
            ? ['CONFIRMED', 'PENDING_PAYMENT'].includes(result.status)
            : result.status === 'DECLINED')
        )
          throw new Error();
        d.close();
        if ($('#guest-tools') && selectedId === eventId) changes.hostedEvent($('[name=hostedEvent]'));
      } catch {
        $('.feedback', d).textContent = 'Decision not confirmed. Refresh the guest list before retrying.';
      } finally {
        delete button.dataset.busy;
      }
    };
  }
};

const ownerEvent = () =>
  events.find((e) => String(e.id) === selectedId && e.isOwner !== false && !e.isHelper);
actions.rosterDownload = async (_, button) => {
  const event = ownerEvent();
  if (!event || button.disabled) return;
  button.disabled = true;
  try {
    const grant = await request('reports.authorizeExport', { eventId: event.id, view: 'roster' });
    if (!button.isConnected || event !== ownerEvent() || !grant?.auditId || grant.scope !== 'MINIMAL_ROSTER')
      throw Error();
  } catch {
    toast('Roster export unavailable. Verify event access.');
    return;
  } finally {
    button.disabled = false;
  }
  const csv = [['Name', 'Ticket', 'Status'], ...guests.map((r) => [r.displayName, r.ticketLabel, r.status])]
    .map((row) =>
      row
        .map(
          (v) =>
            '"' +
            String(v ?? '')
              .replace(/^[=+@-]/, "'$&")
              .replaceAll('"', '""') +
            '"',
        )
        .join(','),
    )
    .join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = 'attendance.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
for (const [key, name, fields] of [
  [
    'helperAccess',
    'Manage helpers',
    field('Member email', 'email', '', 'email') +
      '<label>Access<select name="permission"><option>Grant</option><option>Revoke</option></select></label>',
  ],
  ['closeAttendance', 'Close attendance', '<p>Confirm the attendance record for this event.</p>'],
  ['undoEntry', 'Undo admission', field('Ticket reference', 'ticketId') + area('Audit reason', 'reason')],
])
  actions[key] = () => {
    const event = ownerEvent();
    if (!event) return;
    if (key === 'undoEntry' && (event.attendanceClosed || event.status === 'COMPLETED'))
      return toast('Attendance is final.');
    const d = modal(name, form('hostOperation', fields, 'Confirm'));
    $('form', d).context = { event, key };
  };
forms.hostOperation = async (f) => {
  const { event, key } = f.context,
    b = $('[type=submit]', f);
  if (b.disabled || ownerEvent() !== event) return;
  b.disabled = true;
  b.dataset.busy = 'true';
  try {
    const r = await request('hosting.' + key, {
      eventId: event.id,
      version: event.version,
      ...Object.fromEntries(new FormData(f)),
    });
    if (!['UPDATED', 'CLOSED', 'REVOKED', 'GRANTED', 'UNDONE'].includes(r.status)) throw Error();
    f.closest('dialog').close();
    hostingCache = null;
    toast('Attendance record updated.');
    mountOperations();
  } catch {
    $('.feedback', f).textContent = 'Update not confirmed. Refresh to check access and attendance.';
  } finally {
    delete b.dataset.busy;
  }
};

function canCancelEvent(e) {
  return (
    e?.canCancel === true &&
    !e.isHelper &&
    e.isOwner !== false &&
    !e.firstValidEntry &&
    Date.parse(e.startDate) > Date.now() &&
    !['CANCELLED', 'CANCELED', 'COMPLETED'].includes(e.status)
  );
}
actions.cancelHosted = (id) => {
  const e = events.find((item) => String(item.id) === id);
  if (!canCancelEvent(e)) return toast('Cancellation is no longer available. Contact support.');
  const dialog = modal(
    'Cancel event?',
    form(
      'cancelHosted',
      `<strong>${esc(e.title)}</strong><p>Cancellation stops admission and starts the buyer refund process. It cannot be undone.</p>` +
        area('Reason', 'reason'),
      'Confirm cancellation',
    ),
  );
  $('form', dialog).eventRecord = e;
};
forms.cancelHosted = async (f) => {
  const e = f.eventRecord,
    b = $('[type=submit]', f);
  if (b.disabled) return;
  b.disabled = true;
  b.dataset.busy = 'true';
  try {
    if (!canCancelEvent(e)) throw Error();
    const r = await request('hosting.cancel', {
      eventId: e.id,
      version: e.version,
      reason: f.elements.reason.value.trim(),
    });
    if (r.id !== e.id || !['CANCELLED', 'CANCELED'].includes(r.status)) throw Error();
    f.closest('dialog').close();
    hostingCache = null;
    mountOperations();
    toast('Event cancellation confirmed.');
  } catch {
    $('.feedback', f).textContent = 'Cancellation not confirmed. Refresh the event status before retrying.';
  } finally {
    delete b.dataset.busy;
  }
};

actions.viewRequests = async (eventId) => {
  const d = modal(
    'Registration requests',
    '<section class="stack" aria-live="polite"><span class="cc-loading-inline">Loading requests…</span></section>',
  );
  const list = $('section', d);
  try {
    const rows = await request('hosting.requests', { eventId });
    list.innerHTML =
      rows
        .map(
          (r) =>
            `<article><strong>${esc(r.name)}</strong><p>${esc(r.status.replaceAll('_', ' '))}</p>${btn('Offer checkout', 'approveRequest', r.id)} ${btn('Decline', 'declineRequest', r.id)}</article>`,
        )
        .join('') || 'No pending requests.';
    for (const b of list.querySelectorAll('button'))
      b.onclick = async () => {
        b.disabled = true;
        try {
          await request('hosting.requests.decide', {
            eventId,
            id: b.dataset.id,
            approve: b.dataset.do === 'approveRequest',
          });
          b.closest('article').remove();
          if (!list.children.length) {
            d.close();
            actions.render();
          }
        } catch {
          b.disabled = false;
          toast('Check availability and try again.');
        }
      };
  } catch {
    list.textContent = 'Requests are unavailable or sales have closed.';
  }
};
