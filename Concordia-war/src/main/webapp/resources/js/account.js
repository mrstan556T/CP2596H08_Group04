import { request } from './gateway.js';
import { getCachedProfile, peekProfile } from './home-sections.js';
import { $, actions, forms, btn, form, esc, field, modal, panel, toggle, area, toast, empty, paint, segTabs, icon } from './ui.js';
import { password, signedIn, localScope } from './auth.js';
import { usd } from './rules.js';
import { ledger } from './tickets.js';

let walletCache = null;
let inboxCache = null;
let prefsCache = null;

document.addEventListener('sessionchange', () => {
  walletCache = null;
  inboxCache = null;
  prefsCache = null;
});
document.addEventListener('ledgerchange', () => {
  walletCache = null;
});

function syncWalletHeader(w) {
  const slot = $('#wallet-header-actions');
  if (!slot) return;
  slot.innerHTML =
    (w.depositEligible ? btn(icon('plus', 15) + ' Top up', 'fund', '', 'primary') : '') +
    (w.settledCents > 0 && w.withdrawalEligible === true ? btn(icon('arrow-up-right', 15) + ' Withdraw', 'cashOut', '', 'outline') : '');
  paint();
  wireBalanceButtons(slot, w);
}

function renderBalancesMarkup(w) {
  return (
    `<div class="wallet-kpis">
      <div class="wallet-kpi highlight">
        <small>Available</small>
        <strong>${usd(w.availableCents)}</strong>
        <span>Top-ups ${usd(w.topUpCents)} · Settled ${usd(w.settledCents)}</span>
      </div>
      <div class="wallet-kpi">
        <small>Escrow</small>
        <strong>${usd(w.escrowCents)}</strong>
      </div>
      <div class="wallet-kpi">
        <small>Pending payouts</small>
        <strong>${usd(w.pendingCents)}</strong>
      </div>
    </div>` +
    (w.holdReason ? `<p class="wallet-policy-note">${esc(w.holdReason)}</p>` : '')
  );
}

function noticeTarget(n) {
  const txt = `${n.title || ''} ${n.message || ''}`.toLowerCase();
  if (/support case|appeal|dispute|ruled|refund/.test(txt)) return ['View case', '#/member/disputes', 'life-buoy'];
  if (/registration request|attendee|guest/.test(txt)) return ['Attendees', '#/member/attendees', 'users'];
  if (/ticket|qr pass|confirmed/.test(txt)) return ['Ticket', '#/member/tickets', 'ticket'];
  if (n.eventId) return ['View', '#/events/' + encodeURIComponent(n.eventId), 'calendar'];
  return null;
}

function renderInboxMarkup(rows) {
  const visible = rows.filter((n) => n.type !== 'PAYMENT' || n.isBuyer === true);
  if (!visible.length)
    return empty('No notifications yet', 'Your event updates and invitations will appear here.', 'bell');
  return `<div class="inbox-feed">${visible
    .map((n) => {
      const target = noticeTarget(n);
      const sym = n.invitationId ? 'user-plus' : target?.[2] || 'bell';
      return `<article class="inbox-row">
        <span class="inbox-icon" data-kind="${n.invitationId ? 'invite' : 'notice'}">${icon(sym, 16)}</span>
        <div class="inbox-body"><strong>${esc(n.title)}</strong><p>${esc(n.message)}</p></div>
        <div class="inbox-actions">${target ? `<a class="viz-jump-btn" href="${target[1]}">${target[0]} ${icon('arrow-right', 14)}</a>` : ''}${n.invitationId && n.status === 'PENDING' ? btn('Accept', 'invitation', n.invitationId, 'primary') + btn('Decline', 'declineInvite', n.invitationId, 'outline') : ''}</div>
      </article>`;
    })
    .join('')}</div>`;
}

export const notices = () =>
  `<section class="panel"><div id="inbox" class="stack" role="status">${inboxCache ? renderInboxMarkup(inboxCache) : '<div class="cc-skel-card" aria-label="Loading notifications"></div>'}</div></section>`;
const alerts = [
  ['Day before', 'day'],
  ['One hour before', 'hour'],
  ['10% of seats remaining', 'low'],
  ['Registration reopens', 'reopen'],
];
export const settingsSections = () =>
  `<div class="profile-two-col">
    <section class="panel profile-section">
      <div class="profile-pane-head">
        <h2>Event reminders</h2>
        <p>Choose when to be notified about upcoming events.</p>
      </div>
      ${form(
        'alerts',
        alerts.map(([label, key]) => toggle(label, key)).join('') +
          '<p class="profile-pane-note">Essential ticket and payment alerts always stay on.</p>',
        'Save preferences',
      )}
    </section>
    <section class="panel profile-section">
      <div class="profile-pane-head">
        <h2>Phone number</h2>
        <p>Confirm your current password to update your phone number.</p>
      </div>
      ${form(
        'contact',
        '<input type="text" name="usernameHint" autocomplete="username" hidden aria-hidden="true" tabindex="-1">' +
          password('Current password', 'currentPassword', 'autocomplete="current-password"') +
          field('New phone', 'phone', '', 'tel', 'required autocomplete="tel"'),
        'Update phone',
      )}
    </section>
  </div>
  <section class="panel profile-section profile-password-section">
    <div class="profile-pane-head">
      <h2>Change password</h2>
      <p>A verification code is sent before applying your new password.</p>
    </div>
    ${form(
      'password',
      '<input type="text" name="usernameHint" autocomplete="username" hidden aria-hidden="true" tabindex="-1">' +
        `<div class="profile-password-row">` +
        password('Current password', 'currentPassword', 'autocomplete="current-password"') +
        password('New password', 'newPassword', 'autocomplete="new-password"') +
        password('Confirm new password', 'confirmPassword', 'autocomplete="new-password"') +
        `</div>`,
      'Send code',
    )}
  </section>
  <section class="panel danger-zone-box">
    <div class="profile-pane-head">
      <h2>Close account</h2>
      <p>Resolve active tickets, hosted events, balances and open cases before closing your account.</p>
    </div>
    ${btn('Check eligibility', 'closure', '', 'danger-outline')}
  </section>`;
export const settings = () =>
  segTabs('member-settings', ['Reminders', 'Phone', 'Password', 'Close account']) +
  `<div data-tab-panel="member-settings" data-tab-index="0">` +
  `<section class="panel">${form(
    'alerts',
    alerts.map(([label, key]) => toggle(label, key)).join('') +
      '<p>Essential ticket and payment alerts always stay on.</p>',
    'Save',
  )}</section>` +
  `</div><div data-tab-panel="member-settings" data-tab-index="1" hidden>` +
  `<section class="panel settings-card">${form(
    'contact',
    '<input type="text" name="usernameHint" autocomplete="username" hidden aria-hidden="true" tabindex="-1">' +
      password('Current password', 'currentPassword', 'autocomplete="current-password"') +
      field('New phone', 'phone', '', 'tel', 'required autocomplete="tel"'),
    'Update phone',
  )}</section>` +
  `</div><div data-tab-panel="member-settings" data-tab-index="2" hidden>` +
  `<section class="panel settings-card">${form(
    'password',
    '<input type="text" name="usernameHint" autocomplete="username" hidden aria-hidden="true" tabindex="-1">' +
      password('Current password', 'currentPassword', 'autocomplete="current-password"') +
      password('New password', 'newPassword', 'autocomplete="new-password"') +
      password('Confirm new password', 'confirmPassword', 'autocomplete="new-password"'),
    'Send code',
  )}</section>` +
  `</div><div data-tab-panel="member-settings" data-tab-index="3" hidden>` +
  `<section class="panel danger-zone settings-card"><p>Resolve active tickets, hosted events, balances and open cases before closing your account.</p>${btn('Check eligibility', 'closure', '', 'danger-outline')}</section>` +
  `</div>`;
export const walletPage = () =>
  `<div id="balances" class="wallet-overview" role="status">${
    walletCache
      ? renderBalancesMarkup(walletCache)
      : '<div class="wallet-kpis"><span class="cc-skel" style="height:112px;border-radius:16px"></span><span class="cc-skel" style="height:112px;border-radius:16px"></span><span class="cc-skel" style="height:112px;border-radius:16px"></span></div>'
  }</div>` + ledger();

function wireBalanceButtons(box, w) {
  box.querySelectorAll('button').forEach(
    (b) =>
      (b.onclick = () => {
        const out = b.dataset.do === 'cashOut';
        const d = modal(
          out ? 'Withdraw settled earnings' : 'Top up simulated USD',
          form(
            'funds',
            field(
              'Amount (USD)',
              'amount',
              '',
              'number',
              `required min="0.01" step="0.01" ${out ? 'max="' + w.settledCents / 100 + '"' : ''}`,
            ) + (out ? field('Simulated destination', 'destination') : ''),
            out ? 'Send verification code' : 'Confirm top-up',
          ),
        );
        $('form', d).dataset.mode = out ? 'withdraw' : 'deposit';
      }),
  );
}

async function loadBalances(force = false) {
  const box = $('#balances');
  if (!box) return;
  const cached = !force && walletCache;
  if (cached) {
    if (!box.querySelector('.wallet-kpis')) box.innerHTML = renderBalancesMarkup(cached);
    syncWalletHeader(cached);
  }
  try {
    const w = await request('wallet.summary', {});
    if (!box.isConnected) return;
    const changed = !cached || JSON.stringify(w) !== JSON.stringify(cached);
    walletCache = w;
    if (changed) {
      box.innerHTML = renderBalancesMarkup(w);
    }
    syncWalletHeader(w);
  } catch {
    if (!cached && box.isConnected)
      box.innerHTML = `<div class="cc-error-box"><span>Balances unavailable.</span>${btn('Retry', 'balances', '', 'outline')}</div>`;
  }
}
actions.balances = () => loadBalances(true);
function bind(name, handler) {
  forms[name] = async (f) => {
    const b = $('[type=submit]', f);
    if (b.disabled) return;
    b.disabled = true;
    b.dataset.busy = 'true';
    try {
      await handler(f, Object.fromEntries(new FormData(f)));
    } catch {
      $('.feedback', f).textContent = 'Not confirmed. Check the latest status before trying again.';
    } finally {
      b.disabled = false;
      delete b.dataset.busy;
    }
  };
}
function otp(result, operation) {
  if (!result?.challengeId || result.status !== 'OTP_REQUIRED') throw Error();
  const d = modal(
    'Verify request',
    form(
      'secureCode',
      field('Verification code', 'otp', '', 'text', 'required inputmode="numeric" pattern="[0-9]{6}"'),
      'Confirm',
    ),
  );
  $('form', d).challenge = { operation, id: result.challengeId };
}
bind('secureCode', async (f, data) => {
  const { operation, id } = f.challenge;
  const r = await request(operation, { challengeId: id, otp: data.otp });
  if (!['UPDATED', 'PROCESSING', 'PENDING', 'PAID', 'CLOSED'].includes(r.status)) throw Error();
  if (r.status === 'CLOSED' || operation === 'profile.contactConfirm') return actions.signOut();
  walletCache = null;
  document.dispatchEvent(new Event('ledgerchange'));
  actions.render();
  toast(
    r.status === 'PAID'
      ? 'Payout confirmed.'
      : r.status === 'UPDATED'
        ? 'Verified change saved.'
        : 'Payout pending reconciliation. Do not retry.',
  );
});
bind('funds', async (f, data) => {
  const out = f.dataset.mode === 'withdraw';
  const r = await request(out ? 'wallet.withdrawChallenge' : 'wallet.deposit', {
    amountCents: Math.round(Number(data.amount) * 100),
    destination: data.destination,
    requestKey: (f.dataset.key ??= crypto.randomUUID()),
  });
  if (out) {
    otp(r, 'wallet.withdraw');
    f.closest('dialog').close();
    return;
  }
  if (!['POSTED', 'PROCESSING', 'PENDING'].includes(r.status)) throw Error();
  walletCache = null;
  document.dispatchEvent(new Event('ledgerchange'));
  actions.render();
  toast(r.status === 'POSTED' ? 'Top-up posted.' : 'Pending reconciliation. Do not retry.');
});
bind('contact', async (f, data) => {
  if (!data.phone?.trim()) {
    $('.feedback', f).textContent = 'Enter a new phone number.';
    return;
  }
  otp(await request('profile.contactChallenge', { currentPassword: data.currentPassword, phone: data.phone.trim() }), 'profile.contactConfirm');
});
actions.closure = async () => {
  try {
    const r = await request('profile.closureCheck', {});
    if (!r.eligible)
      return modal('Closure blocked', esc(r.reason || 'Resolve all outstanding obligations first.'));
    const d = modal('Close account?', btn('Request verification', 'verifyClosure'));
    $('button[data-do=verifyClosure]', d).onclick = async () => {
      try {
        otp(await request('profile.closureChallenge', {}), 'profile.close');
      } catch {
        toast('Verification unavailable.');
      }
    };
  } catch {
    toast('Could not verify outstanding obligations.');
  }
};
const alertKey = () => 'concordia.alerts' + localScope();
bind('alerts', async (f) => {
  const data = Object.fromEntries(alerts.map(([, key]) => [key, f.elements[key].checked]));
  if ((await request('notifications.preferences.save', data))?.status !== 'SAVED') throw Error();
  prefsCache = { ...data };
  toast('Preferences saved.');
});
export async function mountAccount(id) {
  if (id === 'events' && $('#host-verification')) loadHostStatus();
  if (id === 'wallet') return loadBalances();
  if (id === 'settings' || id === 'profile') {
    const f = $('[data-form=alerts]');
    if (f) {
      if (prefsCache) {
        for (const [, key] of alerts) f.elements[key].checked = !!prefsCache[key];
      }
      try {
        const r = await request('notifications.preferences', {});
        prefsCache = r;
        if (!f.isConnected) return;
        for (const [, key] of alerts) f.elements[key].checked = !!r[key];
      } catch {
        if (!prefsCache && f.isConnected) $('.feedback', f).textContent = 'Preferences unavailable.';
      }
    }
  }
  const out = $('#inbox');
  if (!out) return;
  const cached = inboxCache;
  try {
    const rows = await request('notifications.list', {});
    if (!out.isConnected) return;
    const changed = !cached || JSON.stringify(rows) !== JSON.stringify(cached);
    inboxCache = rows;
    if (changed) {
      out.innerHTML = renderInboxMarkup(rows);
      paint();
    }
  } catch {
    if (!cached && out.isConnected) out.textContent = 'Inbox unavailable.';
  }
}
actions.invitation = actions.declineInvite = async (id, b) => {
  b.disabled = true;
  try {
    const r = await request('registration.respond', {
      invitationId: id,
      accept: b.dataset.do === 'invitation',
    });
    if (!['ACCEPTED', 'DECLINED'].includes(r.status)) throw Error();
    inboxCache = null;
    b.closest('article').textContent = r.status + ' · No seats reserved.';
  } catch {
    toast('Invitation not confirmed. Check its status.');
    b.disabled = false;
  }
};

function renderHostStatus(el, p) {
  if (!el?.isConnected || !p) return;
  const state = p.paidHostVerified ? 'VERIFIED' : p.paidHostStatus || 'NOT_SUBMITTED';
  const tone = state === 'VERIFIED' ? 'ok' : state === 'PENDING' ? 'info' : ['REJECTED', 'REVOKED'].includes(state) ? 'warn' : 'neutral';
  const detail =
    p.paidHostReason ||
    (p.paidHostVerified
      ? 'You may submit paid events for review.'
      : 'Verification is required before publishing paid events.');
  el.innerHTML =
    `<div class="host-status-row"><span class="status-pill" data-tone="${tone}">${esc(state.replaceAll('_', ' '))}</span><p>${esc(detail)}</p></div>` +
    (['NOT_SUBMITTED', 'REJECTED', 'REVOKED'].includes(state)
      ? btn(state === 'NOT_SUBMITTED' ? 'Submit evidence' : 'Resubmit evidence', 'hostProof')
      : '');
}

async function loadHostStatus(force = false) {
  const el = $('#host-verification');
  if (!el) return;
  const cached = !force && peekProfile();
  if (cached) renderHostStatus(el, cached);
  try {
    const p = await getCachedProfile(force);
    if (!el.isConnected) return;
    if (!cached || JSON.stringify(p) !== JSON.stringify(cached)) renderHostStatus(el, p);
  } catch {
    if (!cached && el.isConnected) el.innerHTML = 'Verification unavailable. ' + btn('Retry', 'hostStatus');
  }
}
actions.hostStatus = () => loadHostStatus(true);
actions.hostProof = () =>
  modal(
    'Paid Host verification',
    form(
      'hostProof',
      area('Verification reference (no payment details)', 'evidence') +
        '<p>Use a simulated reference only. Do not submit real identity or banking documents.</p>',
      'Send for review',
    ),
  );
bind('hostProof', async (f, data) => {
  const r = await request('hosting.verifyPaid', data);
  if (r.status !== 'PENDING') throw Error();
  f.closest('dialog').close();
  document.dispatchEvent(new Event('profilechange'));
  loadHostStatus(true);
});
