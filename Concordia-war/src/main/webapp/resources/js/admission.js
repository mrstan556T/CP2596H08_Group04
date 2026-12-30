import { changeRefund } from './rules.js';
import { request, resolveCheckoutPath } from './gateway.js';
import { reviewForm } from './tickets.js';
import { exportTicketIcs } from './discover.js';
import { isStaff, roleLabel } from './auth.js';
import { $, actions, esc, btn, icon, modal, empty, paint, toast } from './ui.js';
import { qr } from './qr.js';

const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const date = (iso) =>
  new Date(iso).toLocaleString('en-US', {
    timeZone: 'Asia/Ho_Chi_Minh',
    dateStyle: 'medium',
    timeStyle: 'short',
  });
const labels = {
  VALID: 'Valid',
  ADMITTED: 'Admitted',
  VOID: 'Void',
  INVITED: 'Invited',
  ACCEPTED: 'Accepted',
  OFFERED: 'Spot available',
  DECLINED: 'Declined',
  NO_SHOW: 'No-show',
  WAITLISTED: 'On the waitlist',
  PENDING_PAYMENT: 'Payment pending',
  PENDING_APPROVAL: 'Awaiting approval',
  CONFIRMED: 'Confirmed',
  CHECKED_IN: 'Checked in',
  CANCELED: 'Canceled',
  REFUNDED: 'Refunded',
};
export function registration(event) {
  if (event.sourceUrl) return '';
  if (isStaff())
    return `<div class="staff-readonly-note" role="note">${icon('eye', 16)}<span><strong>${esc(roleLabel())} · Read-only preview</strong> — Event registration is available to member accounts only.</span></div>`;
  if (event.isOrganizer) return '<a class="btn-outline-link" href="#/member/events">Manage your event</a>';
  if (['WAITLISTED', 'PENDING_APPROVAL', 'DECLINED'].includes(event.requestStatus))
    return '<p>' + event.requestStatus.replaceAll('_', ' ') + '</p>';
  if (
    event.registered ||
    (event.registrationStatus && !['CANCELED', 'DECLINED', 'REFUNDED'].includes(event.registrationStatus))
  )
    return btn('View my registration', 'openTicketMonth', event.startDate);
  if (event.registrationOpen === false) return '<p>Registration closed</p>';
  const full = event.remainingSeats != null && Number(event.remainingSeats) <= 0;
  if (full && !event.waitlistEnabled) return '<p>Sold out</p>';

  return btn(
    event.requestStatus === 'OFFERED'
      ? 'Complete registration'
      : full
        ? 'Review waitlist request'
        : event.requiresApproval
          ? 'Request to join'
          : 'Review registration',
    'registerEvent',
    event.id,
    'primary',
  );
}

async function getQuote(eventId, trigger, offerId, voucherId, previous) {
  if (trigger.disabled) return;
  trigger.disabled = true;
  try {
    const quote = await request('registration.quote', {
      eventId,
      ...(offerId ? { offerId } : {}),
      ...(voucherId ? { voucherId } : {}),
    });
    if (!trigger.isConnected || trigger.closest('dialog:not([open])')) return;
    if (quote?.status === 'SIGN_IN_REQUIRED') return actions.auth('login', eventId);
    if (quote?.status === 'ALREADY_REGISTERED') return toast('Already registered. Check My calendar.');
    if (quote?.status === 'SOLD_OUT') return toast('No places left.');
    if (
      !quote?.id ||
      String(quote.eventId) !== eventId ||
      !Number.isFinite(Date.parse(quote.startDate)) ||
      !Number.isSafeInteger(quote.totalUsdCents) ||
      quote.totalUsdCents < 0 ||
      !['REGISTER', 'WAITLIST', 'REQUEST'].includes(quote.mode) ||
      !(Date.parse(quote.expiresAt) > Date.now())
    )
      throw new Error();
    if (voucherId && String(quote.voucherId) !== voucherId) throw new Error();
    const vouchers = quote.mode === 'REGISTER' && Array.isArray(quote.vouchers) ? quote.vouchers : [];
    if (previous) previous.close();
    const wait = quote.mode === 'WAITLIST';
    const action = wait
      ? 'Join waitlist'
      : quote.mode === 'REQUEST'
        ? 'Request approval'
        : quote.totalUsdCents
          ? 'Continue to payment'
          : 'Confirm registration';
    const d = modal(
      'Review registration',
      `<h2>${esc(quote.title)}</h2><p>${date(quote.startDate)} (GMT+7)</p>
      <small>Offer valid until ${date(quote.expiresAt)} (GMT+7)</small>
      ${vouchers.length || voucherId ? `<label>Ticket voucher<select name="ticketVoucher"><option value="">None</option>${vouchers.map((v) => `<option value="${esc(v.id)}" ${String(v.id) === voucherId ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></label>` : ''}
      ${voucherId ? `<p>Applied voucher · ${esc(quote.voucherName || voucherId)}</p>` : ''}
      <p>1 ticket · ${money.format(quote.totalUsdCents / 100)}</p>
      <p>${wait ? 'Joining the waitlist does not reserve a ticket or take payment.' : quote.mode === 'REQUEST' ? 'Your host must approve your request before a ticket can be issued.' : esc(quote.terms)}</p>
      ${btn(action, 'confirmRegistration', '', 'primary')}<p class="feedback" role="status"></p>`,
    );
    const button = $('[data-do=confirmRegistration]', d);
    const picker = $('[name=ticketVoucher]', d);
    if (picker)
      picker.onchange = async () => {
        button.disabled = true;
        await getQuote(eventId, picker, offerId, picker.value, d);
        if (d.open) {
          picker.value = voucherId || '';
          $('.feedback', d).textContent =
            'Price could not be updated. Close this window and review your ticket again.';
        }
      };
    button.onclick = async () => {
      if (button.disabled) return;
      button.disabled = true;
      if (picker) picker.disabled = true;
      const output = $('.feedback', d);
      if (Date.parse(quote.expiresAt) <= Date.now()) {
        output.textContent = 'Offer expired. Close and review registration again.';
        return;
      }
      try {
        const result = await request('registration.confirm', {
          quoteId: quote.id,
          requestKey: crypto.randomUUID(),
        });
        const allowed = {
          REGISTER: 'CONFIRMED',
          WAITLIST: 'WAITLISTED',
          REQUEST: 'PENDING_APPROVAL',
        };
        if (!result?.id || result.status !== allowed[quote.mode]) throw new Error();
        if (!d.open) return;
        if (result.status === 'PENDING_PAYMENT') {
          location.assign(resolveCheckoutPath(result.checkoutPath));
          return;
        }
        document.dispatchEvent(new CustomEvent('ticketperiod', { detail: quote.startDate }));
        $('.body', d).innerHTML =
          `<h3>${labels[result.status]}</h3><a class="new-event" href="#/member/tickets">My calendar</a>`;
      } catch (error) {
        button.disabled = false;
        if (picker) picker.disabled = false;
        const msg = error?.reason || error?.message || 'Registration not confirmed. Check My calendar before retrying.';
        output.innerHTML = /wallet|balance/i.test(msg)
          ? `${esc(msg)} <a href="#/member/wallet" style="margin-left:6px;font-weight:600">Top up wallet →</a>`
          : esc(msg);
      }
    };
  } catch {
    toast('Could not verify availability. Please try again.');
  } finally {
    trigger.disabled = false;
  }
}
let current;
const ticketCache = new Map();
document.addEventListener('sessionchange', () => ticketCache.clear());
document.addEventListener('ticketperiod', () => ticketCache.clear());

const localIsoDate = (iso) => new Date(Date.parse(iso) + 7 * 3600000).toISOString().slice(0, 10);

function cachedRowsFor(period) {
  if (ticketCache.has(period)) return ticketCache.get(period);
  if (period?.length === 10 && ticketCache.has(period.slice(0, 7))) {
    const monthRows = ticketCache.get(period.slice(0, 7));
    return monthRows.filter((r) => r.startDate && localIsoDate(r.startDate) === period);
  }
  return null;
}

function ticketBadgeTone(st) {
  if (['VALID', 'ADMITTED', 'CONFIRMED', 'CHECKED_IN', 'ACCEPTED'].includes(st)) return 'ok';
  if (['PENDING_PAYMENT', 'PENDING_APPROVAL', 'WAITLISTED', 'INVITED'].includes(st)) return 'warn';
  if (['CANCELED', 'VOID', 'DECLINED', 'NO_SHOW', 'REFUNDED'].includes(st)) return 'danger';
  return 'info';
}

const monthShortFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Ho_Chi_Minh', month: 'short' });
const dayNumFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Ho_Chi_Minh', day: 'numeric' });
const weekdayShortFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Ho_Chi_Minh', weekday: 'short' });
const timeOnlyFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Ho_Chi_Minh', hour: 'numeric', minute: '2-digit' });
const fullDateFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Ho_Chi_Minh', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });

function countdownText(iso) {
  const diff = Date.parse(iso) - Date.now();
  if (!Number.isFinite(diff)) return '';
  if (diff <= 0) return 'Live or started';
  const hrs = Math.round(diff / 3600000);
  if (hrs < 1) return 'Starting soon';
  if (hrs < 24) return `In ${hrs} ${hrs === 1 ? 'hour' : 'hours'}`;
  const days = Math.ceil(diff / 86400000);
  if (days === 1) return 'Tomorrow';
  return `In ${days} days`;
}

let lastLoadedRows = [];

function ticketsMarkup(rows) {
  lastLoadedRows = Array.isArray(rows) ? rows : [];
  if (!rows.length) {
    return (
      empty('No passes for this view', 'Switch periods or explore upcoming live events.', 'ticket') +
      '<div class="center" style="margin-top:14px"><a class="new-event" href="#/member/discover">Explore events</a></div>'
    );
  }
  return `<div class="pass-stack">${rows
    .map((r, i) => {
      const dt = new Date(r.startDate);
      const tone = ticketBadgeTone(r.status);
      const valid = ['VALID', 'CONFIRMED'].includes(r.status);
      const statusText = Object.hasOwn(labels, r.status) ? labels[r.status] : 'Status unavailable';
      const primaryLabel = valid ? 'QR Pass' : r.canReview ? 'Review' : 'Details';
      const cd = countdownText(r.startDate);
      return `<article class="pass-card" data-tone="${tone}" data-search="${esc((r.title + ' ' + (r.venue || '')).toLowerCase())}">
        <div class="pass-stub" aria-hidden="true">
          <span class="pass-mon">${esc(monthShortFmt.format(dt))}</span>
          <strong class="pass-day">${esc(dayNumFmt.format(dt))}</strong>
          <span class="pass-wk">${esc(weekdayShortFmt.format(dt))}</span>
        </div>
        <div class="pass-main">
          <div class="pass-title-row">
            <strong class="ticket-title">${esc(r.title)}</strong>
            <span class="status-badge" data-tone="${tone}">${esc(statusText)}</span>
            ${cd ? `<span class="pass-countdown">${esc(cd)}</span>` : ''}
          </div>
          <p class="pass-meta">
            <span>${esc(fullDateFmt.format(dt))} · GMT+7</span>
            ${r.venue ? `<span class="dot-sep">·</span><span class="pass-venue">${esc(r.venue)}</span>` : ''}
          </p>
        </div>
        <div class="pass-actions">
          <button type="button" class="${valid ? 'primary' : 'outline'} ticket-link" data-ticket="${i}">${valid ? icon('qr-code', 14) + ' ' : ''}${primaryLabel}</button>
          ${r.eventId ? `<a class="btn-outline-link" href="#/events/${encodeURIComponent(r.eventId)}">Event</a>` : ''}
          <button type="button" class="outline pass-ics-btn" data-do="ticketIcs" data-id="${i}" aria-label="Add to calendar" title="Add to calendar">${icon('calendar-plus', 15)}</button>
        </div>
      </article>`;
    })
    .join('')}</div><div class="ticket-no-matches" hidden>${empty('No matching passes', 'Try a different event name or venue.', 'search')}</div>`;
}

function filterPasses() {
  const root = $('#my-tickets');
  const message = root?.querySelector('.ticket-no-matches');
  if (!message) return;
  const query = $('[name="ticketSearch"]')?.value.trim().toLowerCase() || '';
  let matches = 0;
  for (const card of root.querySelectorAll('.pass-card')) {
    card.hidden = !card.dataset.search.includes(query);
    if (!card.hidden) matches++;
  }
  message.hidden = matches > 0;
}
document.addEventListener('input', (e) => {
  if (e.target.name === 'ticketSearch') filterPasses();
});

actions.ticketIcs = (idx) => {
  const row = lastLoadedRows[Number(idx)];
  if (row) exportTicketIcs(row);
};

export function cachedTicketsHtml(period) {
  const rows = cachedRowsFor(period);
  return rows ? ticketsMarkup(rows, period) : '<div class="cc-skel-card" aria-label="Loading tickets"></div>';
}

export async function loadTickets(force = false) {
  current?.abort();
  const root = $('#my-tickets');
  if (!root) return;
  const controller = (current = new AbortController());
  const period = root.dataset.date;
  if (force) ticketCache.delete(period);
  try {
    let rows = force ? null : cachedRowsFor(period);
    if (!rows) {
      rows = await request('tickets.list', { period, timeZone: 'Asia/Ho_Chi_Minh' }, controller.signal);
      if (!root.isConnected || controller.signal.aborted) return;
      if (!Array.isArray(rows)) throw new Error();
      ticketCache.set(period, rows);
      root.innerHTML = ticketsMarkup(rows, period);
      paint();
    } else if (!root.querySelector('.ticket-link, .empty')) {
      root.innerHTML = ticketsMarkup(rows, period);
      paint();
    }
    if (!root.isConnected || controller.signal.aborted) return;
    filterPasses();
    root.onclick = (e) => {
      const button = e.target.closest('[data-ticket]');
      if (!button) return;
      const r = rows[button.dataset.ticket];
      const ticketPath = r.id ? '#/member/tickets/' + encodeURIComponent(r.id) : null;
      if (ticketPath && location.hash !== ticketPath) history.pushState(null, '', ticketPath);
      const holder = r.isHolder === true,
        buyer = r.isBuyer === true;
      const admitted =
        holder &&
        ['CONFIRMED', 'CHECKED_IN', 'VALID', 'ADMITTED'].includes(r.status) &&
        !['POSTPONED', 'CANCELLED', 'CANCELED'].includes(r.eventStatus);
      const code =
        admitted &&
        ['VALID', 'CONFIRMED'].includes(r.status) &&
        typeof r.code === 'string' &&
        /^[a-zA-Z0-9_-]{1,17}$/.test(r.code)
          ? qr(r.code)
          : '';
      const ticketTone = ['VALID', 'CONFIRMED', 'CHECKED_IN', 'ADMITTED', 'ACCEPTED'].includes(r.status)
        ? 'ok'
        : ['CANCELED', 'VOID', 'DECLINED', 'NO_SHOW'].includes(r.status)
          ? 'warn'
          : 'info';
      const detail = modal(
        buyer ? 'Order details' : 'Ticket details',
        `<h2>${esc(r.title)}</h2><span class="status-pill" data-tone="${ticketTone}">${Object.hasOwn(labels, r.status) ? labels[r.status] : 'Status unavailable'}</span>
        <p>${date(r.startDate)} (GMT+7)</p>${admitted ? '<p>' + esc(r.venue) + '</p>' : ''}
        ${code ? '<div class="ticket-qr">' + code + '</div>' : ''}${admitted && ['VALID', 'CONFIRMED'].includes(r.status) && r.code ? '<p class="ticket-code">Ticket code · <code>' + esc(r.code) + '</code></p>' : ''}
        ${r.status === 'OFFERED' && r.offerId && r.eventId && Date.parse(r.expiresAt) > Date.now() ? `<p>Claim by ${date(r.expiresAt)} (GMT+7)</p>${btn('Review offer', 'claimOffer', '', 'primary')}` : ''}
        ${r.status === 'OFFERED' && Date.parse(r.expiresAt) <= Date.now() ? '<p>This offer has expired.</p>' : ''}
        ${buyer && r.id && r.canCancel === true && ['WAITLISTED', 'PENDING_APPROVAL', 'CONFIRMED', 'VALID'].includes(r.status) ? btn(cancelLabel(r.status), 'cancelTicket') : ''}
        ${r.eventStatus === 'COMPLETED' ? btn('Reviews', 'eventReviews', r.eventId) : ''}
        ${holder && r.id && (['CHECKED_IN', 'ADMITTED'].includes(r.status) || r.verifiedAttendance) && !r.reviewId && r.canReview === true && Date.parse(r.endDate) <= Date.now() ? btn('Write a review', 'ticketReview') : ''}
        ${buyer && r.status === 'PENDING_PAYMENT' && r.id && r.canResume === true ? btn('Continue to payment', 'resumePayment', '', 'primary') : ''}
        ${r.eventStatus === 'POSTPONED' ? '<p>Postponed · Admission paused</p>' : ''}
 ${buyer && r.receiptId ? '<p>Receipt ' + esc(r.receiptId) + '</p>' : ''}
 ${r.previousStartDate ? '<p>Previous date · ' + date(r.previousStartDate) + '</p>' : ''}
 ${(r.history || []).map((x) => '<p>' + esc(x.status) + ' · ' + date(x.at) + '</p>').join('')}
 <a href="#/member/disputes">${buyer && (r.newStart ? changeRefund(r) : r.canRefund && !r.openClaim) ? 'Request refund' : 'Get support'}</a>`,
      );
      detail.addEventListener('close', () => {
        if (location.hash === ticketPath) history.replaceState(null, '', '#/member/tickets');
      });
      const review = $('[data-do=ticketReview]', detail);
      if (review)
        review.onclick = () => {
          const d = modal('Review event', reviewForm());
          const ticket = document.createElement('input');
          ticket.type = 'hidden';
          ticket.name = 'ticketId';
          ticket.value = r.id;
          $('form', d).append(ticket);
        };
      const resume = $('[data-do=resumePayment]', detail);
      if (resume)
        resume.onclick = async () => {
          resume.disabled = true;
          try {
            const result = await request('tickets.resumePayment', { ticketId: r.id, version: r.version });
            if (!detail.open) return;
            if (result.id !== r.id || result.status !== 'PENDING_PAYMENT') throw new Error();
            location.assign(resolveCheckoutPath(result.checkoutPath));
          } catch {
            toast('Payment unavailable. Check the latest ticket status.');
            loadTickets();
          }
        };
      const cancel = $('[data-do=cancelTicket]', detail);
      if (cancel) cancel.onclick = () => confirmCancel(r, detail);
      const claim = $('[data-do=claimOffer]', detail);
      if (claim) claim.onclick = () => getQuote(String(r.eventId), claim, r.offerId);
    };
    paint();
    const route = location.hash.split('/')[3];
    if (route && location.hash.startsWith('#/member/tickets/') && !$('dialog[open]')) {
      const index = rows.findIndex((r) => r.id && encodeURIComponent(r.id) === route);
      if (index >= 0) $('[data-ticket="' + index + '"]', root).click();
    }
  } catch {
    if (controller.signal.aborted) return;
    root.innerHTML = '<p>Could not load tickets.</p>' + btn('Retry', 'reloadTickets');
  }
}
actions.reloadTickets = () => loadTickets(true);

const cancelLabel = (status) =>
  status === 'WAITLISTED'
    ? 'Leave waitlist'
    : status === 'PENDING_APPROVAL'
      ? 'Withdraw request'
      : 'Cancel ticket';
function confirmCancel(row, parent) {
  const label = cancelLabel(row.status);
  const d = modal(
    label + '?',
    `<strong>${esc(row.title)}</strong><p>${esc(row.cancelTerms || 'You will lose your place. This action cannot be undone.')}</p><div class="modal-actions">${btn(label, 'confirmCancel', '', 'primary')}${btn('Go back', 'close')}</div><p class="feedback" role="alert"></p>`,
  );
  const button = $('[data-do=confirmCancel]', d);
  button.onclick = async () => {
    if (button.disabled) return;
    button.disabled = true;
    try {
      const result = await request('tickets.cancel', { ticketId: row.id, version: row.version });
      if (result?.id !== row.id || result.status !== 'CANCELED') throw new Error();
      ticketCache.clear();
      d.close();
      parent.close();
      loadTickets(true);
      toast('Registration canceled.');
    } catch {
      $('.feedback', d).textContent = 'Cancellation not confirmed. Refresh your tickets before retrying.';
      loadTickets();
    }
  };
}

actions.openTicketMonth = (iso) => {
  document.dispatchEvent(new CustomEvent('ticketperiod', { detail: iso }));
  actions.navigate('member/tickets');
};
