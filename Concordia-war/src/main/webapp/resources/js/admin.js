import { request } from './gateway.js';
import { usd } from './rules.js';
import { records, mountRecords } from './records.js';
import {
  actions,
  forms,
  $,
  esc,
  changes,
  modal,
  form,
  btn,
  field,
  area,
  select,
  panel,
  table,
  toggle,
  empty,
  icon,
} from './ui.js';
import { tierDefaults, tiers } from './data.js';
import { identity } from './auth.js';
import { dates } from './charts.js';
const num = (label, key, min = 0, max = '') =>
  field(label, key, '', 'number', `required min="${min}" ${max ? 'step="0.01" max="' + max + '"' : ''}`);
export { queue } from './operations.js';
export const cases = () =>
  panel(
    '',
    select('Request type', 'disputeType', [
      'All',
      'Paid ticket refund',
      'Report an attendee',
      'Report an event',
    ]) +
      records(
        'cases',
        table(
          ['Request', 'Evidence', 'Escrow', 'Status'],
          [],
          empty('No open disputes', 'Refund requests and reports appear here for review.', 'scale'),
        ),
      ),
  );
export const decision = (event) =>
  form(
    event ? 'moderate' : 'resolve',
    select(
      'Decision',
      'decision',
      event
        ? ['Approve', 'Request changes', 'Reject', 'Remove event']
        : ['Verify evidence', 'Refer to Management'],
    ) + area('Reason', event ? 'moderationNote' : 'resolutionNote'),
    'Confirm',
  );
export const milestones = () =>
  panel('Milestone versions', records('milestones', '<p>Connect to review and publish saved drafts.</p>')) +
  `<div class="grid">${['Free', 'Paid'].map((branch, b) => panel(branch, tiers.map((t, i) => btn(`<span>${icon('medal')}${t}</span><small>${tierDefaults[i].visits} visits · ${tierDefaults[i].coins} coins</small>${icon('chevron-right', 16)}`, 'milestone', b + '-' + i, 'tier-edit')).join(''))).join('')}</div>`;
actions.milestone = (id) => {
  const [b, i] = id.split('-');
  modal(
    (+b ? 'Paid' : 'Free') + ' · ' + tiers[i],
    form(
      'achievement',
      `<input type="hidden" name="branch" value="${b}"><input type="hidden" name="tier" value="${i}">` +
        field('Code', 'code') +
        field('Achievement name', 'name') +
        area('Description', 'description', '', '') +
        field('Verified visits', 'criteriaThreshold', tierDefaults[i].visits, 'number', 'required min="1"') +
        field('Coin reward', 'rewardCoins', tierDefaults[i].coins, 'number', 'required min="0"') +
        field('Badge URL', 'badgeIconUrl', '', 'url', '') +
        '<p>Save a draft, then review and publish. Published terms are locked.</p>',
      'Save draft',
    ),
  );
};
export const inventory = () =>
  btn('Create offer', 'template', '', 'primary') +
  panel(
    '',
    records(
      'offers',
      table(
        ['Name', 'Type', 'Coin price', 'In stock', 'Status'],
        [],
        empty('No offers yet', 'Create a voucher that members can redeem with coins.', 'ticket'),
      ),
    ),
  );
actions.template = () =>
  modal(
    'Create offer',
    form(
      'voucher',
      field('Offer name', 'name') +
        field('Code template', 'code') +
        select('Voucher type', 'voucherType', ['Ticket discount', 'Organizer fee discount']) +
        field('Discount (simulated USD)', 'discountValue', '', 'number', 'required min="0.01" step="0.01"') +
        field(
          'Minimum order (simulated USD)',
          'minOrderValue',
          '',
          'number',
          'required min="0" step="0.01"',
        ) +
        num('Coin price', 'coinCost', 1) +
        num('Quantity', 'stockQuantity', 1) +
        num('Redemptions per member', 'perUserLimit', 1) +
        field('Expiration date', 'expiryDate', '', 'date') +
        field('Campaign budget (USD)', 'budget', '', 'number', 'required min="0.01" step="0.01"') +
        '<p>Save a draft, then review and publish. Published terms are locked.</p>',
      'Save draft',
    ),
  );
changes.voucherType = (b) => {
  const input = b.form.elements.discountValue;
  input.parentNode.firstChild.textContent = +b.value
    ? 'Discount (percentage points)'
    : 'Discount (simulated USD)';
  input.max = +b.value ? '100' : '';
  input.step = input.min = '0.01';
};
const policyNumber = (title, name, max, step = 1) =>
  field(title, name, '', 'number', `required min="0" step="${step}" ${max != null ? `max="${max}"` : ''}`);
export const policies = () =>
  panel(
    'New policy version',
    form(
      'policies',
      `<div class="policy-layout">
 <fieldset class="policy-group"><legend>Fees & protection</legend>
 ${policyNumber('Platform fee (%)', 'defaultCommission', 100, 0.01)}
 ${policyNumber('Minimum fee after host relief (%)', 'minCommissionFloor', 100, 0.01)}
 ${policyNumber('Hold after verified completion (hours)', 'escrowHoldHours')}
 </fieldset>
 <fieldset class="policy-group"><legend>Voluntary refunds</legend>
 ${policyNumber('48 hours or more before start (%)', 'refundEarlyPct', 100, 0.01)}
 ${policyNumber('24 to under 48 hours (%)', 'refundStandardPct', 100, 0.01)}
 ${policyNumber('Under 24 hours (%)', 'refundLatePct', 100, 0.01)}
 <small>Unavailable after admission or once the event starts.</small></fieldset>
 <fieldset class="policy-group"><legend>Member rewards</legend>
 ${policyNumber('Daily check-in coins', 'dailyCheckinCoins')}
 ${policyNumber('Base coins per game', 'maxMiniGameRewardPerPlay', 10)}
 <div class="tier-limits">${tiers.map((t, i) => policyNumber(t + ' bonus', 'tier' + t + 'BonusCoins')).join('')}</div>
 <small>Only the highest daily bonus applies.</small></fieldset></div>
 ${field('Effective from (Vietnam time)', 'effectiveAt', '', 'datetime-local')}
 ${area('Reason for change', 'reason')}
 <p>New terms apply to future commitments. Existing bookings and submitted fees stay locked.</p>`,
      'Save policy version',
    ),
  ) +
  panel('Version history', records('policyHistory', '<p>Connect to view previously approved policies.</p>'));
const switcher = (labels) =>
  `<div class="queue-tabs" role="group" aria-label="View">${labels.map((label, i) => btn(label, 'staffView', i, '', `aria-pressed="${!i}"`)).join('')}</div>`;
actions.staffView = (id) => {
  document
    .querySelectorAll('[data-do=staffView]')
    .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.id === id)));
  document.querySelectorAll('.staff-view').forEach((v, i) => (v.hidden = i !== Number(id)));
};
export const accounts = () =>
  '<div class="between staff-views">' +
  switcher(['Moderators', 'Members']) +
  btn('Invite moderator', 'addMod', '', 'primary') +
  '</div>' +
  ['Moderator', 'Member']
    .map(
      (role, i) =>
        `<section class="staff-view" ${i ? 'hidden' : ''}>` +
        panel(
          role,
          records(
            i ? 'members' : 'moderators',
            table(
              ['Full name', 'Email', 'Status', 'Escalation reason'],
              [],
              empty(
                'No ' + role.toLowerCase() + ' accounts yet.',
                role === 'Moderator'
                  ? 'Create a moderator account to add a reviewer.'
                  : 'Member accounts appear here after registration.',
                'users',
              ),
            ),
          ),
        ) +
        '</section>',
    )
    .join('');
actions.addMod = () => modal('Invite moderator', form('moderator', identity(), 'Send invitation'));
export const settle = () =>
  switcher(['Escrow', 'Withdrawals']) +
  '<section class="staff-view">' +
  panel(
    'Escrow reconciliation',
    records(
      'escrow',
      table(['Event', 'Release date', 'Refund disputes', 'Amount paid', 'Organizer payout', 'Net fees'], []),
    ),
  ) +
  '</section><section class="staff-view" hidden>' +
  panel(
    'Withdrawal requests',
    records(
      'withdrawals',
      table(['Organizer', 'Simulated destination', 'Amount', 'Status', 'Reference'], []),
    ),
  ) +
  '</section>';
export const audit = () =>
  panel(
    '',
    dates() +
      field('Search activity', 'actionType', '', 'search', '') +
      records(
        'audit',
        table(
          ['Time', 'Performed by', 'Activity', 'Details'],
          [],
          empty(
            'No activity recorded',
            'Administrative actions appear here in chronological order.',
            'history',
          ),
        ),
      ),
  );

export const refunds = () =>
  panel(
    'Refund reserve',
    `<p>Fund pending refunds from available platform funds. This does not release escrow or pay a claim.</p>${btn('Fund reserve', 'fundReserve', '', 'primary', '')}${''}`,
  ) +
  panel(
    'Ticket reconciliation',
    records(
      'refunds',
      '<p>Connect to load entitlement, posted and pending amounts, reserve funding and holds.</p>',
    ),
  );
export const referrals = () =>
  panel('Claims and appeals', records('referrals', '<p>Connect to load referred cases and appeals.</p>'));

export const attendance = () =>
  panel(
    'Assigned attendance referrals',
    records(
      'attendance',
      empty(
        'No referrals connected',
        'After 30 minutes, unclosed events go to the assigned Moderator for attendance verification.',
        'clipboard-check',
      ),
    ),
  );

actions.fundReserve = () => {
  if (document.body.dataset.zone !== 'admin') return;
  modal(
    'Fund refund reserve',
    form(
      'reserveQuote',
      field('Amount (simulated USD)', 'amount', '', 'number', 'required min="0.01" step="0.01"') +
        area('Reason', 'reason', '', 'required maxlength="1000"'),
      'Review transfer',
    ),
  );
};
forms.reserveQuote = async (f) => {
  const button = $('button[type=submit]', f),
    out = $('.feedback', f);
  if (button.disabled || document.body.dataset.zone !== 'admin') return;
  const amountCents = Math.round(Number(f.elements.amount.value) * 100);
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) return;
  const reason = f.elements.reason.value.trim();
  button.disabled = true;
  button.dataset.busy = 'true';
  try {
    const q = await request('reserve.quote', { amountCents, reason });
    if (!f.closest('dialog[open]')) return;
    if (q?.status === 'INSUFFICIENT_FUNDS') {
      out.textContent = 'Insufficient platform funds.';
      return;
    }
    if (
      !q?.quoteId ||
      q.amountCents !== amountCents ||
      !Number.isSafeInteger(q.availableCents) ||
      q.availableCents < amountCents
    )
      throw Error();
    const key = crypto.randomUUID();
    f.innerHTML = `<p>Move <strong>${usd(amountCents)}</strong> from platform funds into the refund reserve?</p><p>Remaining platform funds: ${usd(q.availableCents - amountCents)}</p><p>${esc(reason)}</p>${btn('Confirm transfer', 'confirmReserve', '', 'primary')}<p class="feedback" role="status"></p>`;
    const confirm = $('button', f);
    f.onsubmit = (e) => {
      e.preventDefault();
      e.stopPropagation();
    };
    confirm.onclick = async () => {
      if (confirm.disabled) return;
      confirm.disabled = true;
      confirm.dataset.busy = 'true';
      const message = $('.feedback', f);
      try {
        const result = await request('reserve.fund', { quoteId: q.quoteId, requestKey: key });
        if (result?.status !== 'POSTED' || !result.auditId) throw Error();
        message.textContent =
          'Reserve funded. Audit reference ' + result.auditId + '. Review pending claims separately.';
        confirm.remove();
        document.dispatchEvent(new Event('recordschange'));
        if (f.isConnected) mountRecords();
      } catch {
        message.textContent = 'Transfer not confirmed. Check the audit log before starting another transfer.';
      } finally {
        delete confirm.dataset.busy;
      }
    };
  } catch {
    out.textContent = 'Unable to verify available funds. Nothing was transferred.';
  } finally {
    button.disabled = false;
    delete button.dataset.busy;
  }
};
