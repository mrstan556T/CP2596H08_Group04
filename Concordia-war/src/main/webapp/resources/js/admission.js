import { changeRefund } from './rules.js';
import { request, resolveCheckoutPath } from './gateway.js';
import { reviewForm } from './tickets.js';
import { exportTicketIcs } from './discover.js';
import { isStaff, roleLabel } from './auth.js';
import { $, actions, esc, btn, icon, modal, empty, paint, toast } from './ui.js';
import { catalog } from './data.js';
import { qr } from './qr.js';
import { countdownText, ticketStubKind, mountTicketList } from './ticket-view.js';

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
document.addEventListener('sessionchange', () => current?.abort());

function canPresentTicket(r) {
  return r.isHolder === true && ['VALID', 'CONFIRMED'].includes(r.status) &&
    !['POSTPONED', 'CANCELLED', 'CANCELED'].includes(r.eventStatus) &&
    typeof r.code === 'string' && /^[a-zA-Z0-9_-]{1,17}$/.test(r.code);
}

// The list only receives display data. QR and order information stay in the detail handler.
function ticketSummary(r) {
  const forGuest = r.isBuyer === true && r.isHolder === false;
  const hasQr = r.hasQr === true && r.isHolder === true;
  const [action, actionIcon] = hasQr ? ['Show QR code', 'qr-code']
    : canResumePayment(r) ? ['Continue payment', 'arrow-right']
      : canReviewTicket(r) ? ['Write a review', 'star']
        : [forGuest ? 'View order' : 'View ticket', 'ticket'];
  return {
    title: r.title, startDate: r.startDate, endDate: r.endDate, venue: r.venue, eventId: r.eventId,
    status: r.status, upcoming: r.upcoming,
    hasQr, forGuest, number: /^\d+$/.test(r.id) ? String(r.id) : '',
    statusLabel: Object.hasOwn(labels, r.status) ? labels[r.status] : 'Status unavailable',
    action, actionIcon,
  };
}

function canReviewTicket(r) {
  return Boolean(r.isHolder === true && r.id &&
    (['CHECKED_IN', 'ADMITTED'].includes(r.status) || r.verifiedAttendance) &&
    !r.reviewId && r.canReview === true && Date.parse(r.endDate) <= Date.now());
}
function canResumePayment(r) {
  return r.isBuyer === true && r.status === 'PENDING_PAYMENT' && r.id && r.canResume === true;
}

// Summary pages contain no admission codes. Recheck access when a specific ticket is opened.
async function getTicketSummaries(root, signal) {
  const rows = [];
  let beforeId;
  do {
    const page = await request('tickets.list', { view: 'summary', period: 'ALL', beforeId }, signal);
    if (!root.isConnected || signal.aborted) return [];
    if (!Array.isArray(page?.items)) throw new Error();
    rows.push(...page.items.map(ticketSummary));
    const next = page.nextBeforeId;
    if (next != null && (!Number.isSafeInteger(next) || next <= 0 || (beforeId && next >= beforeId))) throw new Error();
    beforeId = next;
    if (beforeId) $('#tickets-summary-bar').textContent = `Loading tickets… ${rows.length} loaded`;
  } while (beforeId);
  return rows;
}

export async function loadTickets() {
  current?.abort();
  const root = $('#my-tickets');
  if (!root) return;
  current = new AbortController();
  const { signal } = current;
  root.setAttribute('aria-busy', 'true');
  const summary = $('#tickets-summary-bar');
  summary.textContent = 'Loading tickets…';
  root.innerHTML = '<div class="cc-skel-card" aria-hidden="true"></div>';
  let opening = false;
  async function present(ticketId, button) {
    if (opening || !ticketId) return;
    opening = true;
    button?.setAttribute('aria-busy', 'true');
    try {
      const result = await request('tickets.list', { period: 'ALL', ticketId }, signal);
      if (signal.aborted || !root.isConnected || (button && !button.isConnected)) return;
      if (result?.length !== 1 || String(result[0].id) !== String(ticketId)) throw new Error();
      openTicket(result[0]);
    } catch {
      if (signal.aborted || !root.isConnected) return;
      toast('Ticket unavailable. Refresh your tickets and try again.');
      if (!button) history.replaceState(null, '', '#/member/tickets');
    } finally {
      button?.removeAttribute('aria-busy');
      opening = false;
    }
  }
  try {
    const rows = await getTicketSummaries(root, signal);
    if (!root.isConnected || signal.aborted) return;
    mountTicketList(root, rows, (index) => {
      if (rows[index]) exportTicketIcs(rows[index]);
    }, signal);
    root.addEventListener('click', (event) => {
      const button = event.target.closest('[data-ticket]');
      if (button) present(rows[button.dataset.ticket]?.number, button);
    }, { signal });
    const match = location.hash.match(/^#\/member\/tickets\/(\d+)$/);
    if (match && !$('dialog[open]')) present(match[1]);
  } catch {
    if (signal.aborted || !root.isConnected) return;
    root.setAttribute('aria-busy', 'false');
    summary.textContent = 'Tickets unavailable';
    root.innerHTML = `<div class="ticket-empty" role="alert">
      ${icon('wifi-off', 32)}<h2>Could not load tickets</h2>
      <p>Check your connection and try again.</p>${btn('Retry', 'reloadTickets')}
    </div>`;
    paint();
  }
}
actions.reloadTickets = () => loadTickets();

function ticketDetailsHtml(r) {
  const holder = r.isHolder === true,
    buyer = r.isBuyer === true;
  const admitted =
    holder &&
    ['CONFIRMED', 'CHECKED_IN', 'VALID', 'ADMITTED'].includes(r.status) &&
    !['POSTPONED', 'CANCELLED', 'CANCELED'].includes(r.eventStatus);
  const kind = ticketStubKind(r.status);
  const statusLabel = Object.hasOwn(labels, r.status) ? labels[r.status] : 'Status unavailable';
  const cd = kind === 'valid' || kind === 'pending' ? countdownText(r.startDate) : '';
  const canCancelBtn =
    buyer && r.id && r.canCancel === true && ['WAITLISTED', 'PENDING_APPROVAL', 'CONFIRMED', 'VALID'].includes(r.status);
  const canWriteReview = canReviewTicket(r);
  const canClaimOffer = r.status === 'OFFERED' && r.offerId && r.eventId && Date.parse(r.expiresAt) > Date.now();
  const expiredOffer = r.status === 'OFFERED' && Date.parse(r.expiresAt) <= Date.now();
  const canResumePay = canResumePayment(r);
  const supportText =
    buyer && (r.newStart ? changeRefund(r) : r.canRefund && !r.openClaim) ? 'Request refund' : 'Get support';
  const historyItems = Array.isArray(r.history) ? r.history : [];
  const factItems = [
    buyer && r.receiptId ? `<div><small>Receipt</small><strong>${esc(r.receiptId)}</strong></div>` : '',
    r.previousStartDate ? `<div><small>Previous date</small><strong>${esc(date(r.previousStartDate))}</strong></div>` : '',
    historyItems.length
      ? `<div><small>Latest update</small><strong>${esc(historyItems[historyItems.length - 1].status)} · ${esc(date(historyItems[historyItems.length - 1].at))}</strong></div>`
      : '',
  ].filter(Boolean);

  const cover = catalog.find((e) => e.id === String(r.eventId) && e.isPublic !== false)?.bannerUrl;
  return `<div class="tk-pass-sheet" data-kind="${kind}">
    <button type="button" class="tk-pass-close" data-do="close" aria-label="Close">${icon('x', 18)}</button>
    <div class="tk-pass-main">
      <section class="tk-pass-art">
        ${cover ? `<img class="tk-pass-photo" src="${esc(cover)}" alt="">` : ''}
        <div class="tk-pass-brand"><img src="resources/assets/cc.svg" width="27" height="19" alt="">Concordia</div>
        <div class="tk-pass-info">
          <div class="tk-pass-status"><strong>${esc(statusLabel)}</strong>${cd ? `<span>${esc(cd)}</span>` : ''}</div>
          <h2>${esc(r.title)}</h2>
          <p>${icon('calendar-days', 16)}<span>${esc(date(r.startDate))} · GMT+7</span></p>
          ${admitted && r.venue ? `<p>${icon('map-pin', 16)}<span>${esc(r.venue)}</span></p>` : ''}
        </div>
      </section>
      ${canPresentTicket(r) ? `<section class="tk-scan">
        <button type="button" class="tk-zoom" aria-pressed="false" aria-label="Enlarge QR code">
          <span class="ticket-qr" aria-hidden="true">${qr(r.code)}</span>
          <span class="tk-zoom-label">${icon('maximize-2', 14)}<span>Enlarge QR code</span></span>
        </button>
        <div class="tk-code-row">
          <button type="button" data-tk-reveal aria-pressed="false">${icon('eye', 15)}<span>Show code</span></button>
          <button type="button" data-tk-copy>${icon('copy', 15)}<span>Copy</span></button>
        </div>
      </section>` : ''}
    </div>
    <div class="tk-pass-actions">
      ${r.eventStatus === 'POSTPONED' ? '<p class="tk-notice-pill">Postponed · Admission paused</p>' : ''}
      ${canClaimOffer ? `<div class="tk-cta-block"><p>Claim by ${esc(date(r.expiresAt))} (GMT+7)</p>${btn('Review offer', 'claimOffer', '', 'primary tk-btn-az')}</div>` : ''}
      ${expiredOffer ? '<p class="tk-notice-pill">This offer has expired.</p>' : ''}
      ${canResumePay ? `<div class="tk-cta-block">${btn('Continue to payment', 'resumePayment', '', 'primary tk-btn-vm')}</div>` : ''}
      ${canWriteReview ? `<div class="tk-cta-block">${btn('Write a review', 'ticketReview', '', 'primary tk-btn-az')}</div>` : ''}
      ${r.eventStatus === 'COMPLETED' ? `<div class="tk-cta-block">${btn('Reviews', 'eventReviews', r.eventId, 'outline')}</div>` : ''}
      ${factItems.length ? `<div class="tk-facts-grid">${factItems.join('')}</div>` : ''}
      ${
        historyItems.length > 1
          ? `<details class="tk-history-box"><summary>Status history (${historyItems.length})</summary><ul>${historyItems
              .map((x) => `<li><strong>${esc(x.status)}</strong><span>${esc(date(x.at))}</span></li>`)
              .join('')}</ul></details>`
          : ''
      }
      <div class="tk-pass-foot">
        <button type="button" data-tk-modal-ics>${icon('calendar-plus', 16)}<span>Add to calendar</span></button>
        <a href="#/member/disputes">${icon('circle-help', 16)}${supportText}</a>
        ${canCancelBtn ? btn(cancelLabel(r.status), 'cancelTicket', '', 'tk-cancel-btn') : ''}
      </div>
    </div>
  </div>`;
}

function openTicket(r) {
  const ticketPath = '#/member/tickets/' + encodeURIComponent(r.id);
  if (location.hash !== ticketPath) history.pushState(null, '', ticketPath);
  const detail = ticketDialog(r);
  detail.addEventListener('close', () => {
    if (location.hash === ticketPath) history.replaceState(null, '', '#/member/tickets');
  });
}

export function ticketDialog(r) {
  const detail = modal(r.isBuyer ? 'Order details' : 'Ticket details', ticketDetailsHtml(r), 'ticket-pass-dialog');
  const photo = $('.tk-pass-photo', detail);
  if (photo) {
    photo.onerror = () => photo.remove();
    if (photo.complete && !photo.naturalWidth) photo.remove();
  }
  const zoom = $('.tk-zoom', detail);
  if (zoom) {
    const toggleZoom = () => {
      const enlarged = detail.classList.toggle('is-enlarged');
      const label = enlarged ? 'Back to ticket' : 'Enlarge QR code';
      zoom.setAttribute('aria-pressed', String(enlarged));
      zoom.setAttribute('aria-label', label);
      $('.tk-zoom-label span', zoom).textContent = label;
      detail.scrollTop = 0;
    };
    zoom.onclick = toggleZoom;
    detail.addEventListener('cancel', (event) => {
      if (!detail.classList.contains('is-enlarged')) return;
      event.preventDefault();
      toggleZoom();
      zoom.focus();
    });
    const reveal = $('[data-tk-reveal]', detail);
    reveal.onclick = () => {
      const visible = reveal.getAttribute('aria-pressed') !== 'true';
      reveal.setAttribute('aria-pressed', String(visible));
      $('span', reveal).textContent = visible ? r.code : 'Show code';
    };
    const copy = $('[data-tk-copy]', detail);
    copy.onclick = async () => {
      try {
        await navigator.clipboard.writeText(r.code);
        $('span', copy).textContent = 'Copied';
        setTimeout(() => { $('span', copy).textContent = 'Copy'; }, 1800);
      } catch {
        if (reveal.getAttribute('aria-pressed') === 'false') reveal.click();
        toast('Select the code to copy.');
      }
    };
  }
  $('[data-tk-modal-ics]', detail).onclick = () => exportTicketIcs(ticketSummary(r));
  const review = $('[data-do=ticketReview]', detail);
  if (review)
    review.onclick = () => {
      const d = modal('Review event', reviewForm(), 'v6-form-dialog');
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
  return detail;
}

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
    `<div class="v6-form-banner is-warn">
      <strong>${esc(row.title)}</strong>
      <p>${esc(row.cancelTerms || 'You will lose your place. This action cannot be undone.')}</p>
    </div>
    <div class="v6-modal-actions">
      ${btn('Go back', 'close', '', 'outline v6-btn-out')}
      ${btn(label, 'confirmCancel', '', 'v6-btn-danger-fill')}
    </div>
    <p class="feedback" role="alert"></p>`,
    'v6-form-dialog is-danger',
  );
  const button = $('[data-do=confirmCancel]', d);
  button.onclick = async () => {
    if (button.disabled) return;
    button.disabled = true;
    button.dataset.busy = 'true';
    try {
      const result = await request('tickets.cancel', { ticketId: row.id, version: row.version });
      if (result?.id !== row.id || result.status !== 'CANCELED') throw new Error();
      d.close();
      parent.close();
      loadTickets();
      toast('Registration canceled.');
    } catch {
      $('.feedback', d).textContent = 'Cancellation not confirmed. Refresh your tickets before retrying.';
      button.disabled = false;
      loadTickets();
    } finally {
      delete button.dataset.busy;
    }
  };
}

actions.openTicketMonth = (iso) => {
  document.dispatchEvent(new CustomEvent('ticketperiod', { detail: iso }));
  actions.navigate('member/tickets');
};
