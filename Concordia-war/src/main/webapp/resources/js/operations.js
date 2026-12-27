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
      put(root, '<p role="alert">Unable to load records.</p>' + btn('Retry', 'retryRecords'));
      actions.retryRecords = () => read(root, operation, data, render);
    }
  }
}
export const queue = () =>
  panel(
    '',
    `<div class="queue-tabs" role="group" aria-label="Review status">${Object.entries(states)
      .map(([k, v], i) => btn(v, 'queueStatus', k, '', `aria-pressed="${!i}"`))
      .join('')}</div><label hidden>Review status<select name="eventStatus">${Object.entries(states)
      .map(([k, v]) => `<option value="${k}">${v}</option>`)
      .join('')}</select></label>
    <div id="review-queue" aria-live="polite"></div>`,
  );
actions.queueStatus = (id) => {
  const select = $('[name=eventStatus]');
  select.value = id;
  changes.eventStatus(select);
};
changes.eventStatus = (field) => {
  document
    .querySelectorAll('[data-do=queueStatus]')
    .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.id === field.value)));
  const root = $('#review-queue');
  if (!root) return;
  const key = field.value;
  const renderQueue = (rows) => {
    submissions = rows.filter((e) => e.status === key && e.assigned !== false);
    return table(
      ['Event', 'Organizer', 'Submitted (GMT+7)', ''],
      submissions.map((e, i) => [
        esc(e.title),
        esc(e.organizer),
        date(e.submittedAt),
        btn('Review', 'inspectSubmission', i) +
          (e.attendanceClosed ? btn('Reviews', 'eventReviews', e.id) : ''),
      ]),
      empty('No events in this view', 'Try another review status.', 'calendar-check'),
    );
  };
  pending?.abort();
  const controller = (pending = new AbortController());
  const cached = moderationCache.get(key);
  if (cached) {
    put(root, renderQueue(cached));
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
      if (changed) put(root, renderQueue(rows));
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
  const html = `${e.approved ? '<h3>Approved version</h3><p>' + esc(e.approved.title) + ' · ' + date(e.approved.startDate) + '</p><p>' + esc(e.approved.description) + '</p><h3>Proposed changes</h3>' : ''}
 ${e.scheduleChange || (e.approved?.startDate && e.approved.startDate !== e.startDate) ? '<p>Sales paused. Publication requires saved buyer and holder notices. A delayed email does not delay refund eligibility.</p>' : ''}
 <p>${esc(e.evidenceSummary)}</p>${(e.history || []).map((item) => '<p>' + esc(item.status) + ' · ' + esc(item.reason) + '</p>').join('')}<h2>${esc(e.title)}</h2><p>${esc(e.organizer)} · ${status(e.status)}</p>
    <p>${date(e.startDate)} – ${date(e.endDate)} (GMT+7)</p>
    <p>${esc(e.category)} · ${esc(e.maxCapacity)} guests · ${esc(e.ticketPrice)} ${esc(e.currency || 'USD')}</p>
    <p class="private-location">${e.hideVenue ? 'Private venue' : esc(e.venue)}</p>
    <p>${esc(e.description)}</p>${e.note ? '<p>' + esc(e.note) + '</p>' : ''}`;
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
  panel(
    '',
    `<label>Hosted event<select name="hostedEvent" disabled><option value="">Select event</option></select></label>
  <div id="guest-tools" data-mode="${id}" role="region" aria-label="Event tools"><div class="cc-skel-card" aria-label="Loading event tools"></div></div>`,
  ) +
  (id === 'hostReports'
    ? reports(['Free and paid tickets', 'Occupancy', 'Registrations, check-ins and no-shows'])
    : '');
function renderHosting(target, hosting, root, rawRows) {
  const rows = rawRows.filter(
    (e) =>
      !e.revoked &&
      (e.isHelper
        ? ['checkin', 'attendees'].includes(root?.dataset.mode)
        : e.isOwner !== false && !e.hostLocked),
  );
  events = rows;
  if (hosting)
    return table(
      ['Event', 'Starts (GMT+7)', 'Review status', 'Notes', ''],
      rows.map((e) => [
        esc(e.title),
        date(e.startDate),
        status(e.status),
        esc(e.note || '—'),
        (e.status === 'CHANGES_REQUESTED' || e.canEdit ? btn('Revise', 'reviseEvent', e.id) : '') +
          (e.requests ? btn('Requests (' + e.requests + ')', 'viewRequests', e.id) : '') +
          (e.attendanceClosed ? btn('Reviews', 'eventReviews', e.id) : '') +
          (canCancelEvent(e) ? btn('Cancel event', 'cancelHosted', e.id) : ''),
      ]),
      empty(
        'No hosted events yet',
        'Publish your first event to track reviews, registrations and payouts.',
        'calendar-plus',
      ) + '<div class="center"><a class="new-event" href="#/member/create">Create event</a></div>',
    );
  const picker = $('[name=hostedEvent]');
  if (picker) {
    picker.innerHTML =
      '<option value="">Choose an event</option>' +
      rows
        .map((e) => `<option value="${esc(e.id)}">${esc(e.title)} · ${date(e.startDate)}</option>`)
        .join('');
    picker.disabled = !rows.length;
    if (rows.some((e) => String(e.id) === selectedId)) {
      picker.value = selectedId;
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
  if (!event) return put(root, '<p>Select an event to continue.</p>');
  if (root.dataset.mode === 'hostReports') {
    put(root, '<p>Sales and attendance for this event only.</p>');
    const reportPicker = $('[name=reportName]');
    if (reportPicker) reportPicker.dispatchEvent(new Event('change', { bubbles: true }));
    return;
  }
  if (root.dataset.mode === 'attendees') {
    read(root, 'hosting.guests', { eventId: event.id }, (rows) => {
      guests = event.isHelper
        ? rows.map(({ displayName, ticketLabel, status }) => ({ displayName, ticketLabel, status }))
        : rows;

      return `${event.isHelper ? '' : `<div class="row">${btn('Manage helpers', 'helperAccess')}${event.attendanceClosed ? '' : (Date.now() >= Date.parse(event.endDate) && Date.now() < Date.parse(event.endDate) + 1800000 ? btn('Close attendance', 'closeAttendance') : '') + btn('Undo admission', 'undoEntry')}${btn('Export roster', 'rosterDownload')}</div><p>Unclosed attendance is referred for verification 30 minutes after the end. Financial authority stays with Management.</p>`}<label>Find a guest<input type="search" name="guestQuery" placeholder="Name or ticket"></label><div id="guest-list">${guestList('')}</div>`;
    });
  } else if (!admissionAllowed(event)) {
    put(root, empty('Check-in closed', 'Your event must be approved and open for check-in.', 'clock'));
  } else {
    put(
      root,
      form(
        'checkIn',
        field(
          'Scan or enter a ticket code',
          'qrCode',
          '',
          'text',
          'required autocomplete="off" maxlength="512"',
        ) +
          ('BarcodeDetector' in window && navigator.mediaDevices?.getUserMedia
            ? btn(icon('camera') + ' Open camera', 'scanTicket')
            : ''),
        'Check in guest',
      ),
    );
    $('[name=qrCode]').focus();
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

function guestList(query) {
  const needle = query.trim().toLowerCase();
  return table(
    ['Guest', 'Ticket', 'Status', ''],
    guests.flatMap((r, i) => {
      if (![r.displayName, r.ticketLabel, r.status].join(' ').toLowerCase().includes(needle)) return [];
      return [
        [
          esc(r.displayName),
          esc(r.ticketLabel),
          esc(r.status).replaceAll('_', ' '),
          !events.find((e) => String(e.id) === selectedId)?.isHelper &&
          r.status === 'PENDING_APPROVAL' &&
          r.id &&
          r.version != null
            ? btn('Review', 'guestDecision', i)
            : '',
        ],
      ];
    }),
    needle ? '<p>No matching guests.</p>' : '<p>No guests yet.</p>',
  );
}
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
