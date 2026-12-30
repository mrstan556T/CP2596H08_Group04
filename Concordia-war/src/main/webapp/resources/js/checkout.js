import { request, resolveCheckoutPath } from './gateway.js';
import { actions, btn, esc, icon, $, paint, toast } from './ui.js';
import { signedIn, roleHome, isStaff, roleLabel } from './auth.js';
import { eventById, imageFor } from './discover.js';
import { catalogError } from './data.js';
let receipt;
const path = (id) => 'checkout/' + encodeURIComponent(id);
actions.registerEvent = (id) => {
  if (isStaff()) {
    toast('Read-only preview. Ticket registration is for member accounts only.');
    return;
  }
  return signedIn() ? actions.navigate(path(id)) : actions.auth('login', '@checkout:' + id);
};
export function checkoutPage(id, done) {
  if (done)
    return `<section class="sheet event-status">${icon('ticket', 32)}<h1>Registration status</h1>
      ${receipt?.eventId === id && signedIn() ? `<p>${esc(receipt.title)} · ${esc(receipt.status.replaceAll('_', ' '))}</p><p>Reference ${esc(receipt.id)}</p>` : '<p>Check your tickets for the latest status.</p>'}
      <a href="#/member/tickets" class="new-event">My tickets</a></section>`;
  return `<div class="sheet purchase"><a class="back-pill" href="#/events/${encodeURIComponent(id)}">${icon('arrow-left', 16)}<span>Event details</span></a><h1>Checkout</h1><div id="purchase" class="panel stack" aria-live="polite"><span class="cc-loading-inline">Checking availability…</span></div></div>`;
}
document.addEventListener('sessionchange', () => (receipt = undefined));
export async function startCheckout(id) {
  const root = $('#purchase'),
    event = eventById(id);
  if (!root) return;
  if (!signedIn()) {
    root.innerHTML = btn('Sign in to continue', 'auth', 'login', 'primary');
    return;
  }
  if (isStaff()) {
    root.innerHTML = `<div class="staff-readonly-note" role="note">${icon('eye', 16)}<span><strong>${esc(roleLabel())} · Read-only preview</strong> — Ticket checkout is restricted to member accounts.</span></div><div class="row"><a class="new-event" href="#/${roleHome()}">Back to Workspace</a></div>`;
    paint();
    return;
  }
  if (!event && catalogError) {
    root.innerHTML = 'Unable to load this event. ' + btn('Retry', 'retryCatalog', '', 'outline');
    return;
  }
  if (
    roleHome() !== 'member/discover' ||
    !event ||
    event.sourceUrl ||
    event.isOrganizer ||
    event.registrationOpen === false ||
    ['POSTPONED', 'CANCELLED', 'CANCELED', 'SOLD_OUT'].includes(event.status)
  ) {
    root.textContent = 'This event cannot be booked.';
    return;
  }
  let quote,
    step = 0,
    emails = [],
    draft,
    voucher = '',
    key = crypto.randomUUID(),
    newOrder = false,
    busy = false;
  const feedback = (msg) => {
    const out = $('.feedback', root);
    if (out) out.textContent = msg;
  };
  const next = async () => {
    if (busy) return;
    if (step === 0) {
      step++;
      return draw();
    }
    if (step === 1) {
      const list =
        $('textarea', root)
          ?.value.split(/[\n,]/)
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean) || [];
      if (
        list.length > (quote.maxHolders ?? 10) - 1 ||
        new Set(list).size !== list.length ||
        list.some(
          (s) =>
            !/^\S+@\S+\.\S+$/.test(s) ||
            [quote.buyerEmail, quote.hostEmail].some((x) => x?.toLowerCase() === s),
        )
      )
        return feedback('Use distinct member emails. Do not include yourself or the host.');
      if (list.length) {
        busy = true;
        root.querySelectorAll('button').forEach((b) => (b.disabled = true));
        const primaryBtn = $('.primary', root);
        if (primaryBtn) primaryBtn.dataset.busy = 'true';
        try {
          const result = await request('registration.invite', {
            eventId: id,
            quoteId: quote.id,
            emails: list,
            requestKey: key,
          });
          if (!root.isConnected) return;
          if (!result?.id || ['EXPIRED', 'DECLINED'].includes(result.status)) throw Error();
          draft = result.id;
          emails = list;
          await refresh();
          if (!accepted())
            return feedback(
              'Waiting for verified holders. Refresh after everyone accepts. No seats are held.',
            );
        } catch {
          root.querySelectorAll('button').forEach((b) => (b.disabled = false));
          if (primaryBtn) delete primaryBtn.dataset.busy;
          feedback('Invitations unavailable or declined. No payment was made.');
        } finally {
          ((newOrder = false), (busy = false));
        }
        return;
      }
      if (draft) return feedback('Refresh the invitation status before continuing.');
      step++;
      return draw();
    }
    if (Date.parse(quote.expiresAt) <= Date.now() || !accepted())
      return feedback('Your quote or consent has expired. Go back to the event and try again.');
    busy = true;
    root.querySelectorAll('button').forEach((b) => (b.disabled = true));
    const confirmBtn = $('.primary', root);
    if (confirmBtn) confirmBtn.dataset.busy = 'true';
    try {
      const r = await request('registration.confirm', {
        quoteId: quote.id,
        requestKey: key,
        ...(draft ? { draftId: draft } : {}),
      });
      if (!root.isConnected) return;
      if (!r?.id) throw Error();
      if (
        quote.mode === 'REGISTER' &&
        quote.totalUsdCents > 0 &&
        r.status === 'PENDING_PAYMENT' &&
        r.checkoutPath
      ) {
        location.assign(resolveCheckoutPath(r.checkoutPath));
        return;
      }
      if (
        r.status !==
        { REGISTER: 'CONFIRMED', WAITLIST: 'WAITLISTED', REQUEST: 'PENDING_APPROVAL' }[quote.mode]
      )
        throw Error();
      receipt = { eventId: id, title: event.title, id: r.id, status: r.status };
      document.dispatchEvent(new CustomEvent('ticketperiod', { detail: quote.startDate }));
      actions.navigate('receipt/' + encodeURIComponent(id));
    } catch (error) {
      busy = false;
      root.querySelectorAll('button').forEach((b) => (b.disabled = false));
      if (confirmBtn) delete confirmBtn.dataset.busy;
      const msg = error?.reason || error?.message || 'Registration not confirmed. Check My tickets before retrying.';
      const out = $('.feedback', root);
      if (out) {
        out.innerHTML = /wallet|balance/i.test(msg)
          ? `${esc(msg)} <a href="#/member/wallet" style="margin-left:6px;font-weight:600">Top up wallet →</a>`
          : esc(msg);
      }
    }
  };
  function accepted() {
    if (!draft) return true;
    if (quote.invitationExpiresAt && Date.parse(quote.invitationExpiresAt) <= Date.now()) return false;
    const holders = quote.invitees || [];
    return (
      quote.draftId === draft &&
      holders.length === emails.length &&
      emails.every((email) =>
        holders.some(
          (h) => h.email?.toLowerCase() === email && h.verified === true && h.status === 'ACCEPTED',
        ),
      ) &&
      quote.consentCurrent === true
    );
  }
  async function refresh() {
    root.innerHTML = '<span class="cc-loading-inline">Checking availability…</span>';
    try {
      const q = await request('registration.quote', {
        newOrder,
        eventId: id,
        ...(voucher ? { voucherId: voucher } : {}),
        ...(draft ? { draftId: draft } : {}),
      });
      if (!root.isConnected) return;
      if (q.status === 'SIGN_IN_REQUIRED') {
        actions.auth('login', '@checkout:' + id);
        root.textContent = 'Sign in to continue.';
        return;
      }
      if (
        [
          'WAITLISTED',
          'PENDING_APPROVAL',
          'SOLD_OUT',
          'ALREADY_REGISTERED',
          'EXPIRED',
          'DECLINED',
          'POSTPONED',
        ].includes(q.status)
      ) {
        root.textContent = q.status.replaceAll('_', ' ');
        return;
      }
      const cents = q.totalUsdCents;
      if (
        !q.id ||
        !Number.isFinite(Date.parse(q.startDate)) ||
        q.registrationOpen === false ||
        q.invitationExpired ||
        String(q.eventId) !== id ||
        !Number.isSafeInteger(cents) ||
        cents < 0 ||
        !(Date.parse(q.expiresAt) > Date.now()) ||
        !['REGISTER', 'WAITLIST', 'REQUEST'].includes(q.mode) ||
        q.isOrganizer ||
        (voucher && String(q.voucherId) !== voucher)
      )
        throw Error();
      if (!draft && q.draftId) {
        draft = q.draftId;
        emails = q.invitees.map((item) => item.email);
      }
      quote = q;
      if (draft) step = accepted() ? 2 : 1;
      draw();
    } catch {
      root.innerHTML = 'Unable to verify availability. ' + btn('Retry', 'retryQuote');
      $('[data-do=retryQuote]', root).onclick = refresh;
    }
  }
  function draw() {
    const amount = 'Simulated USD ' + (quote.totalUsdCents / 100).toFixed(2);
    const panes = [
      `<h2>Ticket options</h2><p>${esc(quote.mode.replaceAll('_', ' '))} · Named tickets only</p>${quote.vouchers?.length ? `<label>Ticket voucher<select name="ticketVoucher"><option value="">None</option>${quote.vouchers.map((v) => `<option value="${esc(v.id)}" ${String(v.id) === voucher ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></label>` : ''}`,
      `<h2>Attendees</h2><p>You are the first holder. Tickets cannot be transferred.</p>${quote.mode === 'REGISTER' && quote.maxHolders !== 1 ? `<label>Invite verified members (optional)<textarea rows="3" placeholder="One email per line" ${draft ? 'readonly' : ''}>${esc(emails.join('\n'))}</textarea></label><p>Up to ${esc(quote.maxHolders ?? 10)} holders including you. Invitations expire after 24 hours or at sale close, whichever comes first. No seats are held.</p>` : ''}`,
      `<h2>Review your order</h2><p>${emails.length + 1} named holder(s) · You ${esc(emails.join(', '))}</p><p>${esc(quote.terms || event.terms || 'Review the organizer’s policies before confirming.')}</p>`,
    ];
    const start = new Date(quote.startDate).toLocaleString('en-US', {
      timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'medium', timeStyle: 'short',
    });
    root.innerHTML = `<div class="purchase-event">${imageFor(event)}
      <div><strong>${esc(event.title)}</strong><p>${esc(start)} · GMT+7</p></div></div>
 <ol class="progress" aria-label="Checkout steps">${['Tickets', 'Attendees', 'Review'].map((v, i) =>
    `<li ${i === step ? 'aria-current="step"' : ''}>${v}</li>`).join('')}</ol>
 <div class="step-pane stack">${panes[step]}</div>
 <strong>${voucher ? 'Applied voucher · ' : ''}${quote.mode === 'REGISTER' ? 'Total · ' + amount : 'No payment or seat reservation yet'}</strong>
 <div class="row">${draft ? btn('Start a separate order', 'restartOrder', '', 'outline') : ''}${step && !draft ? btn('Back', 'stepBack', '', 'outline') : ''}${btn(step === 2 ? 'Confirm' : draft ? 'Refresh invitations' : 'Continue', step === 2 ? 'confirmRegistration' : 'continueStep', '', 'primary')}<a href="#/member/tickets">My tickets</a></div><p class="feedback" role="status"></p>`;
    $('.primary', root).onclick = () => (draft && step === 1 ? refresh() : next());
    const restart = $('[data-do=restartOrder]', root);
    if (restart)
      restart.onclick = () => {
        newOrder = true;
        draft = undefined;
        emails = [];
        key = crypto.randomUUID();
        step = 0;
        refresh();
      };
    const picker = $('select', root);
    if (picker)
      picker.onchange = () => {
        voucher = picker.value;
        refresh();
      };
    const back = $('[data-do=stepBack]', root);
    if (back)
      back.onclick = () => {
        step--;
        draw();
      };
    paint();
  }
  await refresh();
}
