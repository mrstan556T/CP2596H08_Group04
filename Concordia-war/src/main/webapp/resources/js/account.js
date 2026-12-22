import { request } from './gateway.js';
import { $, actions, forms, btn, form, esc, field, modal, panel, toggle, area, toast, empty } from './ui.js';
import { password, signedIn, localScope } from './auth.js';
import { usd } from './rules.js';
import { ledger } from './tickets.js';
export const notices = () => panel('Inbox', '<div id="inbox" class="stack" role="status">Loading…</div>');
const alerts = [
  ['Day before', 'day'],
  ['One hour before', 'hour'],
  ['10% of seats remaining', 'low'],
  ['Registration reopens', 'reopen'],
];
export const settings = () =>
  panel(
    'Optional reminders',
    form(
      'alerts',
      alerts.map(([label, key]) => toggle(label, key)).join('') +
        '<p>Schedule changes still reach buyers and holders. Only buyers receive payment updates. Reminders never reserve seats.</p>',
      'Save preferences',
    ),
  ) +
  (panel(
    'Change email or phone',
    form(
      'contact',
      password('Current password', 'currentPassword') +
        field('New email', 'email', '', 'email', '') +
        field('New phone', 'phone', '', 'tel', ''),
      'Verify change',
    ),
  ) +
    panel(
      'Change password',
      form(
        'password',
        password('Current password', 'currentPassword') +
          password('New password', 'newPassword') +
          password('Confirm new password', 'confirmPassword'),
        'Send verification code',
      ),
    ) +
    panel(
      'Close account',
      '<p>Active tickets, hosted events, unpaid balances and unresolved cases must be resolved before closure.</p>' +
        btn('Check eligibility', 'closure'),
    ));
export const walletPage = () =>
  panel(
    'Simulated USD',
    '<div class="stack" id="balances" role="status">Checking balances…</div><p>Spend top-ups first. Only settled, unspent earnings can be withdrawn. Pending payouts are not paid.</p>',
  ) + ledger();
async function loadBalances() {
  const box = $('#balances');
  if (!box) return;

  try {
    const w = await request('wallet.summary', {});
    if (!box.isConnected) return;
    box.innerHTML =
      [
        ['Available', w.availableCents],
        ['Held in escrow', w.escrowCents],
        ['Pending payouts', w.pendingCents],
      ]
        .map(([k, v]) => `<div class="between">${k}<strong>${usd(v)}</strong></div>`)
        .join('') +
      `<p>Available includes ${usd(w.topUpCents)} in top-ups and ${usd(w.settledCents)} in settled earnings.</p>` +
      '<div class="row">' +
      (w.depositEligible ? btn('Top up', 'fund') : '') +
      (w.settledCents > 0 && w.withdrawalEligible === true ? btn('Withdraw earnings', 'cashOut') : '') +
      '</div>' +
      esc(w.holdReason);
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
  } catch {
    box.innerHTML = 'Balances unavailable. ' + btn('Retry', 'balances');
  }
}
actions.balances = loadBalances;
function bind(name, handler) {
  forms[name] = async (f) => {
    const b = $('[type=submit]', f);
    if (b.disabled) return;
    b.disabled = true;
    try {
      await handler(f, Object.fromEntries(new FormData(f)));
    } catch {
      $('.feedback', f).textContent = 'Not confirmed. Check the latest status before trying again.';
    } finally {
      b.disabled = false;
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
  actions.render();
  toast(r.status === 'POSTED' ? 'Top-up posted.' : 'Pending reconciliation. Do not retry.');
});
bind('contact', async (f, data) => {
  if (!data.email && !data.phone) {
    $('.feedback', f).textContent = 'Enter a new email or phone number.';
    return;
  }
  otp(await request('profile.contactChallenge', data), 'profile.contactConfirm');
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
  toast('Preferences saved.');
});
export async function mountAccount(id) {
  if (id === 'events' && $('#host-verification')) loadHostStatus();
  if (id === 'wallet') return loadBalances();
  if (id === 'settings') {
    const f = $('[data-form=alerts]');
    if (!f) return;
    try {
      const r = await request('notifications.preferences', {});
      for (const [, key] of alerts) f.elements[key].checked = !!r[key];
    } catch {
      $('.feedback', f).textContent = 'Preferences unavailable.';
    }
  }
  const out = $('#inbox');
  if (!out) return;
  try {
    const rows = await request('notifications.list', {});
    out.innerHTML =
      rows
        .filter((n) => n.type !== 'PAYMENT' || n.isBuyer === true)
        .map(
          (n, i) =>
            `<article class="stack"><strong>${esc(n.title)}</strong><p>${esc(n.message)}</p>${n.eventId ? '<a href="#/events/' + encodeURIComponent(n.eventId) + '">Event details</a>' : ''}${n.invitationId && n.status === 'PENDING' ? btn('Accept invitation', 'invitation', n.invitationId) + btn('Decline', 'declineInvite', n.invitationId) : ''}</article>`,
        )
        .join('') || empty('No notifications yet', 'Your event updates will appear here.');
  } catch {
    out.textContent = 'Inbox unavailable.';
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
    b.closest('article').textContent = r.status + ' · No seats reserved.';
  } catch {
    toast('Invitation not confirmed. Check its status.');
    b.disabled = false;
  }
};

async function loadHostStatus() {
  const el = $('#host-verification');
  if (!el) return;
  try {
    const p = await request('profile.get', {});
    if (!el.isConnected) return;
    const state = p.paidHostVerified ? 'VERIFIED' : p.paidHostStatus || 'NOT_SUBMITTED';
    el.innerHTML =
      `<p>${esc(state.replaceAll('_', ' '))} · ${esc(p.paidHostReason || (p.paidHostVerified ? 'You may submit paid events for review.' : 'Verification is required for paid events.'))}</p>` +
      (['NOT_SUBMITTED', 'REJECTED', 'REVOKED'].includes(state)
        ? btn(state === 'NOT_SUBMITTED' ? 'Submit evidence' : 'Resubmit evidence', 'hostProof')
        : '');
  } catch {
    el.innerHTML = 'Verification unavailable. ' + btn('Retry', 'hostStatus');
  }
}
actions.hostStatus = loadHostStatus;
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
  loadHostStatus();
});
