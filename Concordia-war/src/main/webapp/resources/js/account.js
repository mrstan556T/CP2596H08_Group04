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
  const canWithdraw = w.withdrawalEligible === true && w.availableCents > 0;
  slot.innerHTML =
    (w.depositEligible ? btn('Top up', 'fund', '', 'primary') : '') +
    (w.withdrawalEligible === true
      ? btn(
          'Withdraw',
          'cashOut',
          '',
          'outline',
          canWithdraw ? '' : 'disabled title="Add funds or earn balance before withdrawing"',
        )
      : '');
  wireBalanceButtons(slot, w);
}

function renderBalancesMarkup(w) {
  return (
    `<div class="wallet-summary-grid">
      <section class="panel wallet-primary-card">
        <div class="wallet-card-head">
          <h2>Available balance</h2>
          <span class="status-badge" data-tone="neutral">Simulated USD</span>
        </div>
        <strong class="wallet-amount">${usd(w.availableCents)}</strong>
        <div class="wallet-breakdown">
          <span>Top-ups <b>${usd(w.topUpCents)}</b></span>
          <span class="dot-sep">·</span>
          <span>Settled <b>${usd(w.settledCents)}</b></span>
        </div>
        <div id="wallet-header-actions" class="wallet-actions-row"></div>
      </section>
      <section class="panel wallet-metric-card">
        <div class="wallet-metric-head">
          <h2>Escrow</h2>
          <span class="status-badge" data-tone="${w.escrowCents > 0 ? 'warn' : 'neutral'}">${w.escrowCents > 0 ? 'Active hold' : 'Clear'}</span>
        </div>
        <strong class="wallet-metric-val">${usd(w.escrowCents)}</strong>
        <p>Held until 24h after verified completion.</p>
      </section>
      <section class="panel wallet-metric-card">
        <div class="wallet-metric-head">
          <h2>Pending payouts</h2>
          <span class="status-badge" data-tone="${w.pendingCents > 0 ? 'neutral' : 'ok'}">${w.pendingCents > 0 ? 'In queue' : 'Up to date'}</span>
        </div>
        <strong class="wallet-metric-val">${usd(w.pendingCents)}</strong>
        <p>Withdrawals awaiting reconciliation.</p>
      </section>
    </div>` +
    (w.holdReason ? `<p class="wallet-policy-note">${esc(w.holdReason)}</p>` : '')
  );
}

function noticeTarget(n) {
  const txt = `${n.title || ''} ${n.message || ''}`.toLowerCase();
  if (/support case|appeal|dispute|ruled|refund/.test(txt)) return ['View case', '#/member/disputes', 'life-buoy'];
  if (/registration request/.test(txt)) return ['Review request', '#/member/events', 'calendar-plus'];
  if (/attendee|guest/.test(txt)) return ['Attendees', '#/member/attendees', 'users'];
  if (/ticket|qr pass|confirmed/.test(txt)) return ['Ticket', '#/member/tickets', 'ticket'];
  if (/wallet|payout|withdraw/.test(txt)) return ['My wallet', '#/member/wallet', 'wallet'];
  if (n.eventId) return ['View', '#/events/' + encodeURIComponent(n.eventId), 'calendar'];
  return null;
}

const noticeTimeFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Ho_Chi_Minh',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

function noticeCategory(n) {
  const txt = `${n.title || ''} ${n.message || ''}`.toLowerCase();
  if (/support case|appeal|dispute|ruled|refund/.test(txt)) return 'support';
  if (/registration request|attendee|guest|host|escrow|payout/.test(txt)) return 'hosting';
  return 'tickets';
}

let inboxFilter = 'all';
let inboxQuery = '';
const readKey = () => 'concordia.readNotices' + localScope();
function readSet() {
  try {
    return new Set(JSON.parse(localStorage.getItem(readKey()) || '[]'));
  } catch {
    return new Set();
  }
}
const noticeKey = (n, i) => String(n.id || `${n.createdAt || ''}|${n.title || ''}|${i}`);

function renderInboxMarkup(rows) {
  const visible = rows.filter((n) => n.type !== 'PAYMENT' || n.isBuyer === true);
  const seen = readSet();
  const counts = { all: visible.length, tickets: 0, hosting: 0, support: 0 };
  let unread = 0;
  visible.forEach((n, i) => {
    counts[noticeCategory(n)]++;
    if (!seen.has(noticeKey(n, i))) unread++;
  });
  const q = inboxQuery.trim().toLowerCase();
  const shown = visible
    .map((n, i) => ({ n, key: noticeKey(n, i) }))
    .filter(({ n }) => inboxFilter === 'all' || noticeCategory(n) === inboxFilter)
    .filter(({ n }) => !q || `${n.title || ''} ${n.message || ''}`.toLowerCase().includes(q));
  const tabs = `<div class="inbox-bar inbox-bar-smart">
    <div class="seg-tabs inbox-tabs" role="tablist" aria-label="Filter notifications">
      ${[
        ['all', 'All'],
        ['tickets', 'Tickets'],
        ['hosting', 'Hosting'],
        ['support', 'Support'],
      ]
        .map(
          ([k, lbl]) =>
            `<button type="button" role="tab" data-do="inboxFilter" data-id="${k}" aria-selected="${inboxFilter === k}">${lbl} <span class="tab-count">${counts[k]}</span></button>`,
        )
        .join('')}
    </div>
    <div class="inbox-bar-tools">
      <div class="smart-search inbox-search">${icon('search', 14)}<input type="search" name="inboxSearch" aria-label="Search notifications" placeholder="Search updates" value="${esc(inboxQuery)}"></div>
      ${visible.length ? btn(unread ? `Mark all read (${unread})` : 'All read', 'markAllRead', '', 'outline', unread ? '' : 'disabled') : ''}
    </div>
  </div>`;
  if (!shown.length)
    return (
      tabs +
      empty(
        visible.length ? 'No matching notifications' : 'No notifications yet',
        visible.length ? 'Try another search term or switch to All.' : 'Your event updates and invitations will appear here.',
        'bell',
      )
    );
  return (
    tabs +
    `<div class="inbox-feed">${shown
      .map(({ n, key }) => {
        const target = noticeTarget(n);
        const isUnread = !seen.has(key);
        const category = noticeCategory(n);
        const symbol = { support: 'life-buoy', hosting: 'calendar-days', tickets: 'ticket' }[category];
        const when =
          n.createdAt && Number.isFinite(Date.parse(n.createdAt))
            ? `<time class="inbox-time" datetime="${esc(n.createdAt)}">${esc(noticeTimeFmt.format(new Date(n.createdAt)))} · GMT+7</time>`
            : '';
        return `<article class="inbox-row${isUnread ? ' is-unread' : ''}" data-notice-key="${esc(key)}">
          <span class="inbox-symbol" data-category="${category}">${icon(symbol, 20)}</span>
          <div class="inbox-body">
            <div class="inbox-head-line">
              ${isUnread ? '<span class="inbox-unread-dot" aria-label="Unread"></span>' : ''}
              <strong>${esc(n.title)}</strong>
              ${when}
            </div>
            <p>${esc(n.message)}</p>
          </div>
          <div class="inbox-actions">${target ? `<a class="btn-outline-link" href="${target[1]}">${target[0]}</a>` : ''}${n.invitationId && n.status === 'PENDING' ? btn('Accept', 'invitation', n.invitationId, 'primary') + btn('Decline', 'declineInvite', n.invitationId, 'outline') : ''}</div>
        </article>`;
      })
      .join('')}</div>`
  );
}
actions.inboxFilter = (cat) => {
  inboxFilter = cat || 'all';
  const out = $('#inbox');
  if (out && inboxCache) {
    out.innerHTML = renderInboxMarkup(inboxCache);
    paint();
  }
};
actions.markAllRead = () => {
  if (!inboxCache) return;
  const visible = inboxCache.filter((n) => n.type !== 'PAYMENT' || n.isBuyer === true);
  const next = visible.map((n, i) => noticeKey(n, i));
  try {
    localStorage.setItem(readKey(), JSON.stringify(next));
  } catch {}
  const out = $('#inbox');
  if (out) {
    out.innerHTML = renderInboxMarkup(inboxCache);
    paint();
  }
  toast('All notifications marked as read.');
};
document.addEventListener('input', (e) => {
  if (e.target.name !== 'inboxSearch') return;
  inboxQuery = e.target.value;
  const out = $('#inbox');
  if (out && inboxCache) {
    out.innerHTML = renderInboxMarkup(inboxCache);
    paint();
    const inp = $('[name=inboxSearch]', out);
    if (inp) {
      inp.focus();
      inp.setSelectionRange(inboxQuery.length, inboxQuery.length);
    }
  }
});

export const notices = () =>
  `<section class="panel"><div id="inbox" class="stack" role="status">${inboxCache ? renderInboxMarkup(inboxCache) : '<div class="cc-skel-card" aria-label="Loading notifications"></div>'}</div></section>`;
const alerts = [
  ['Day before', 'day'],
  ['One hour before', 'hour'],
  ['10% of seats remaining', 'low'],
  ['Registration reopens', 'reopen'],
];
export const settingsSections = () =>
  `<section class="panel profile-section" id="sec-reminders">
      <div class="profile-pane-head">
        <h2>Event reminders</h2>
        <p>Choose when to be notified about upcoming events.</p>
      </div>
      ${form(
        'alerts',
        `<div class="profile-toggles-list">${alerts.map(([label, key]) => toggle(label, key)).join('')}</div>` +
          '<p class="profile-pane-note">Essential ticket and payment alerts stay on.</p>',
        'Save preferences',
      )}
    </section>
    <section class="panel profile-section" id="sec-phone">
      <div class="profile-pane-head">
        <h2>Phone number</h2>
        <p>Current: <strong id="current-phone-value">${esc(peekProfile()?.phone || 'Not set')}</strong> · Password required to update.</p>
      </div>
      ${form(
        'contact',
        '<input type="text" name="usernameHint" autocomplete="username" hidden aria-hidden="true" tabindex="-1">' +
          `<div class="profile-fields-row">` +
          password('Current password', 'currentPassword', 'autocomplete="current-password"') +
          field('New phone', 'phone', '', 'tel', 'required autocomplete="tel" placeholder="+84 912 345 678" pattern="[+0-9 ]{8,20}" title="8 to 20 digits (optional + and spaces)"') +
          `</div>`,
        'Update phone',
      )}
    </section>
    <section class="panel profile-section profile-password-section" id="sec-password">
      <div class="profile-pane-head">
        <h2>Change password</h2>
        <p>Confirmed via a 6-digit email verification code.</p>
      </div>
      ${form(
        'password',
        '<input type="text" name="usernameHint" autocomplete="username" hidden aria-hidden="true" tabindex="-1">' +
          password('Current password', 'currentPassword', 'autocomplete="current-password"') +
          `<div class="profile-fields-row">` +
          password('New password', 'newPassword', 'autocomplete="new-password"') +
          password('Confirm new password', 'confirmPassword', 'autocomplete="new-password"') +
          `</div>
          <div class="pw-rules" id="pw-strength-meter" data-level="0" aria-label="Password requirements">
            <span data-rule="len">8+ characters</span>
            <span data-rule="upper">Uppercase</span>
            <span data-rule="lower">Lowercase</span>
            <span data-rule="num">Number</span>
          </div>`,
        'Send code',
      )}
    </section>
    <section class="panel danger-zone-box" id="sec-danger">
      <div class="profile-pane-head">
        <h2>Close account</h2>
        <p>Resolve active tickets, hosted events, wallet balances, and open cases first.</p>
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
        if (b.disabled) return;
        const out = b.dataset.do === 'cashOut';
        const d = modal(
          out ? 'Withdraw funds (Simulated)' : 'Top up simulated USD',
          (out
            ? `<p class="profile-pane-note" style="margin:0 0 12px">Available to withdraw: <strong>${usd(w.availableCents)}</strong>. We will send a 6-digit email code to confirm.</p>`
            : `<div class="modal-quick-presets" role="group" aria-label="Quick amounts">${[10, 25, 50, 100].map((v) => `<button type="button" class="quick-amt-pill" data-fill-amt="${v}">+$${v}</button>`).join('')}</div>`) +
            form(
              'funds',
              field(
                'Amount (USD)',
                'amount',
                '',
                'number',
                `required min="0.01" step="0.01" ${out ? 'max="' + w.availableCents / 100 + '"' : ''}`,
              ) +
                (out
                  ? field(
                      'Simulated destination',
                      'destination',
                      '',
                      'text',
                      'required maxlength="64" placeholder="e.g. Demo Bank 1234" pattern="[A-Za-z0-9 _\\-]{1,64}"',
                    )
                  : ''),
              out ? 'Send verification code' : 'Confirm top-up',
            ),
        );
        const f = $('form', d);
        f.dataset.mode = out ? 'withdraw' : 'deposit';
        d.querySelectorAll('[data-fill-amt]').forEach((chip) => {
          chip.onclick = () => {
            f.elements.amount.value = chip.dataset.fillAmt;
            f.elements.amount.focus();
          };
        });
      }),
  );
}

async function loadBalances(force = false) {
  const box = $('#balances');
  if (!box) return;
  const cached = !force && walletCache;
  if (cached) {
    if (!box.querySelector('.wallet-summary-grid')) box.innerHTML = renderBalancesMarkup(cached);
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
    } catch (err) {
      $('.feedback', f).textContent =
        err?.reason || err?.message || 'Not confirmed. Check the latest status before trying again.';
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
actions.closure = async (_, button) => {
  if (button?.disabled) return;
  const orig = button?.textContent;
  if (button) {
    button.disabled = true;
    button.dataset.busy = 'true';
    button.textContent = 'Checking…';
  }
  try {
    const r = await request('profile.closureCheck', {});
    if (!r.eligible) {
      const reasons = Array.isArray(r.reasons) && r.reasons.length
        ? r.reasons
        : [r.reason || 'Resolve all outstanding obligations first.'];
      const links = [];
      const joined = reasons.join(' ').toLowerCase();
      if (/wallet|escrow|payout|refund/.test(joined)) links.push('<a class="outline" href="#/member/wallet">Open My wallet</a>');
      if (/ticket/.test(joined)) links.push('<a class="outline" href="#/member/tickets">Open My tickets</a>');
      if (/hosted event/.test(joined)) links.push('<a class="outline" href="#/member/events">Open My events</a>');
      if (/case|dispute|appeal/.test(joined)) links.push('<a class="outline" href="#/member/disputes">Open My cases</a>');
      return modal(
        'Cannot close account yet',
        `<p style="margin:0 0 10px">Resolve the following before closing your account:</p>
         <ul class="closure-reasons">${reasons.map((item) => `<li>${esc(item)}</li>`).join('')}</ul>
         ${links.length ? `<div class="row" style="margin-top:14px;gap:8px;flex-wrap:wrap">${links.join('')}</div>` : ''}`,
      );
    }
    const d = modal(
      'Close account?',
      `<p style="margin:0 0 12px">Your account is eligible to close. This action is permanent and requires a 6-digit email verification code.</p>` +
        btn('Send verification code', 'verifyClosure', '', 'danger-outline'),
    );
    $('button[data-do=verifyClosure]', d).onclick = async (ev) => {
      const b = ev.currentTarget;
      if (b.disabled) return;
      b.disabled = true;
      b.textContent = 'Sending code…';
      try {
        otp(await request('profile.closureChallenge', {}), 'profile.close');
        d.close();
      } catch (err) {
        toast(err?.reason || 'Verification unavailable.');
        b.disabled = false;
        b.textContent = 'Send verification code';
      }
    };
  } catch {
    toast('Could not verify outstanding obligations.');
  } finally {
    if (button) {
      button.disabled = false;
      delete button.dataset.busy;
      button.textContent = orig;
    }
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
  const stateLabel =
    { VERIFIED: 'Verified', PENDING: 'Pending review', REJECTED: 'Rejected', REVOKED: 'Revoked', NOT_SUBMITTED: 'Not submitted' }[
      state
    ] || state.replaceAll('_', ' ');
  const tone = state === 'VERIFIED' ? 'ok' : state === 'PENDING' ? 'info' : ['REJECTED', 'REVOKED'].includes(state) ? 'warn' : 'neutral';
  const detail =
    p.paidHostReason ||
    (p.paidHostVerified
      ? 'You may submit paid events for review.'
      : 'Verification is required before publishing paid events.');
  el.innerHTML =
    `<div class="host-status-row"><span class="status-badge" data-tone="${tone}">${esc(stateLabel)}</span><p>${esc(detail)}</p></div>` +
    (['NOT_SUBMITTED', 'REJECTED', 'REVOKED'].includes(state)
      ? btn(state === 'NOT_SUBMITTED' ? 'Submit evidence' : 'Resubmit evidence', 'hostProof', '', 'outline tool-mini-btn')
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
actions.hostProof = () => {
  const d = modal(
    'Paid Host verification',
    form(
      'hostProof',
      area(
        'Verification reference (no payment details)',
        'evidence',
        '',
        'required maxlength="500" placeholder="e.g. HOST-PROOF-2027-001"',
      ) +
        '<p class="v6-form-hint">Use a simulated reference only. Do not submit real identity or banking documents.</p>',
      'Send for review',
    ),
    'v6-form-dialog',
  );
  $('textarea', d)?.focus();
  return d;
};
bind('hostProof', async (f, data) => {
  const r = await request('hosting.verifyPaid', data);
  if (r.status !== 'PENDING') throw Error();
  f.closest('dialog').close();
  document.dispatchEvent(new Event('profilechange'));
  loadHostStatus(true);
});
document.addEventListener('input', (e) => {
  if (e.target.name !== 'newPassword' || !e.target.closest('[data-form=password]')) return;
  const meter = $('#pw-strength-meter');
  if (!meter) return;
  const v = e.target.value || '';
  const checks = {
    len: v.length >= 8 && v.length <= 128,
    upper: /[A-Z]/.test(v),
    lower: /[a-z]/.test(v),
    num: /[0-9]/.test(v),
  };
  let score = 0;
  for (const [k, ok] of Object.entries(checks)) {
    if (ok) score++;
    const pill = meter.querySelector(`[data-rule="${k}"]`);
    if (pill) pill.dataset.ok = String(ok);
  }
  meter.dataset.level = String(v.length ? score : 0);
});
