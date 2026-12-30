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
  segTabs,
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
    `<div class="table-toolbar smart-bar" data-dirty="false">
      <div class="smart-search">${icon('search', 15)}<input type="search" data-table-filter aria-label="Search disputes" placeholder="Search event, type, or status…"></div>
      <select name="disputeType" data-local-filter="disputeType" aria-label="Request type">${['All', 'Paid ticket refund', 'Report an attendee', 'Report an event', 'Service report'].map((t, i) => `<option value="${i}">${t}</option>`).join('')}</select>
      ${btn(icon('x', 14) + ' Clear', 'clearToolbar', '', 'plain toolbar-reset')}
      <span class="toolbar-meta" data-row-count></span>
    </div>` +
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
const paidTierDefaults = [
  { visits: 1, coins: 30 },
  { visits: 5, coins: 75 },
  { visits: 10, coins: 150 },
  { visits: 20, coins: 300 },
];
const visitText = (n) => `${n} ${n === 1 ? 'visit' : 'visits'}`;
export const milestones = () =>
  segTabs('mod-milestones', ['Published & drafts', 'Configure tiers']) +
  `<div data-tab-panel="mod-milestones" data-tab-index="0">` +
  panel('', records('milestones', '<p>Connect to review and publish saved drafts.</p>')) +
  `</div><div data-tab-panel="mod-milestones" data-tab-index="1" hidden>` +
  `<div class="grid">${['Free', 'Paid'].map((branch, b) => panel(branch + ' track', tiers.map((t, i) => {
    const def = b ? paidTierDefaults[i] : tierDefaults[i];
    return btn(`<span>${icon('medal')}${t}</span><small data-tier-meta="${b}-${i}">${visitText(def.visits)} · ${def.coins} coins</small>${icon('chevron-right', 16)}`, 'milestone', b + '-' + i, 'tier-edit');
  }).join(''))).join('')}</div>` +
  `</div>`;
actions.milestone = (id) => {
  const [b, i] = id.split('-');
  const def = +b ? paidTierDefaults[i] : tierDefaults[i];
  const branchKey = +b ? 'PAID' : 'FREE';
  const tierName = tiers[i].toUpperCase();
  const codeDefault = `${branchKey}_${tierName}`;
  modal(
    (+b ? 'Paid' : 'Free') + ' · ' + tiers[i],
    form(
      'achievement',
      `<input type="hidden" name="branch" value="${b}"><input type="hidden" name="tier" value="${i}">` +
        `<div class="form-grid-2">${field('Code', 'code', codeDefault)}${field('Achievement name', 'name', `${+b ? 'Paid' : 'Free'} ${tiers[i]}`)}</div>` +
        area('Description', 'description', '', 'placeholder="Optional milestone description"') +
        `<div class="form-grid-2">${field('Verified visits', 'criteriaThreshold', def.visits, 'number', 'required min="1"')}${field('Coin reward', 'rewardCoins', def.coins, 'number', 'required min="0"')}</div>` +
        field('Badge URL', 'badgeIconUrl', '', 'url', 'placeholder="https://…"') +
        '<p>Save a draft, then review and publish. Published terms are locked.</p>',
      'Save draft',
    ),
  );
};
export const inventory = () =>
  panel(
    '',
    `<div class="table-toolbar smart-bar" data-dirty="false">
      <div class="smart-search">${icon('search', 15)}<input type="search" data-table-filter aria-label="Search offers" placeholder="Search offer name or status…"></div>
      ${btn(icon('x', 14) + ' Clear', 'clearToolbar', '', 'plain toolbar-reset')}
      <span class="toolbar-meta" data-row-count></span>
    </div>` +
      records(
        'offers',
        table(
          ['Name', 'Type', 'Coin price', 'In stock', 'Status'],
          [],
          empty('No offers yet', 'Create a voucher that members can redeem with coins.', 'ticket'),
        ),
      ),
  );
actions.template = () => {
  const todayVn = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
  return modal(
    'Create offer',
    form(
      'voucher',
      `<div class="form-grid-2">${field('Offer name', 'name', '', 'text', 'required placeholder="e.g. $5 Event Pass"')}${field('Code template', 'code', '', 'text', 'required placeholder="e.g. CC-VIP-01"')}</div>` +
        `<div class="form-grid-2">${select('Voucher type', 'voucherType', ['Ticket discount', 'Organizer fee discount'])}${field('Discount (USD)', 'discountValue', '', 'number', 'required min="0.01" step="0.01"')}</div>` +
        `<div class="form-grid-2">${field('Minimum order (USD)', 'minOrderValue', '', 'number', 'required min="0" step="0.01"')}${num('Coin price', 'coinCost', 1)}</div>` +
        `<div class="form-grid-2">${num('Quantity', 'stockQuantity', 1)}${num('Limit per member', 'perUserLimit', 1)}</div>` +
        `<div class="form-grid-2">${field('Redeem from', 'validFrom', todayVn, 'date', `required min="${todayVn}"`)}${field('Redeem until', 'expiryDate', '', 'date', `required min="${todayVn}"`)}</div>` +
        `<div class="form-grid-2">${select('Usage expiry', 'usageMode', ['Fixed date', 'Days after redemption'])}<div data-usage-input>${field('Use until', 'usageExpiryDate', '', 'date', `required min="${todayVn}"`)}</div></div>` +
        `${field('Campaign budget (USD)', 'budget', '', 'number', 'required min="0.01" step="0.01"')}` +
        '<p>Save a draft, then review and publish. Published terms are locked.</p>',
      'Save draft',
    ),
  );
};
changes.usageMode = (b) => {
  const slot = $('[data-usage-input]', b.form);
  if (!slot) return;
  const todayVn = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
  const minUse = b.form.elements.expiryDate?.value || todayVn;
  slot.innerHTML = +b.value
    ? field('Valid for (days after redemption)', 'usageValidDays', '14', 'number', 'required min="1" max="365"')
    : field('Use until', 'usageExpiryDate', '', 'date', `required min="${minUse}"`);
};
changes.voucherType = (b) => {
  const input = b.form.elements.discountValue;
  input.parentNode.firstChild.textContent = +b.value
    ? 'Discount (percentage points)'
    : 'Discount (USD)';
  input.max = +b.value ? '100' : '';
  input.step = input.min = '0.01';
};
const policyNumber = (title, name, max, step = 1) =>
  field(title, name, '', 'number', `required min="0" step="${step}" ${max != null ? `max="${max}"` : ''}`);
export const policies = () =>
  segTabs('admin-policies', ['Policy Editor', 'Version History']) +
  `<div data-tab-panel="admin-policies" data-tab-index="0">` +
  panel(
    'New policy version',
    form(
      'policies',
      `<div class="policy-layout">
 <fieldset class="policy-group"><legend>Fees &amp; protection</legend>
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
 <div class="policy-meta-row">
   ${field('Effective from (Vietnam time)', 'effectiveAt', '', 'datetime-local')}
   ${area('Reason for change', 'reason')}
 </div>
 <p>New terms apply to future commitments. Existing bookings and submitted fees stay locked.</p>`,
      'Save policy version',
    ),
  ) +
  `</div><div data-tab-panel="admin-policies" data-tab-index="1" hidden>` +
  panel('Version history', records('policyHistory', '<p>Connect to view previously approved policies.</p>')) +
  `</div>`;
export const accounts = () =>
  segTabs('admin-accounts', ['Moderators', 'Members']) +
  ['Moderators', 'Members']
    .map(
      (role, i) =>
        `<section data-tab-panel="admin-accounts" data-tab-index="${i}"${i ? ' hidden' : ''}>` +
        panel(
          '',
          `<div class="table-toolbar smart-bar" data-dirty="false">
            <div class="smart-search">${icon('search', 15)}<input type="search" data-table-filter aria-label="Search ${role.toLowerCase()}" placeholder="Search ${role.toLowerCase()} by name, email, or status…"></div>
            ${btn(icon('x', 14) + ' Clear', 'clearToolbar', '', 'plain toolbar-reset')}
            <span class="toolbar-meta" data-row-count></span>
          </div>` +
            records(
              i ? 'members' : 'moderators',
              table(
                ['Full name', 'Email', 'Status', 'Escalation reason'],
                [],
                empty(
                  'No ' + role.toLowerCase() + ' yet.',
                  i
                    ? 'Member accounts appear here after registration.'
                    : 'Create a moderator account to add a reviewer.',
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
  `<div class="info-banner">${icon('shield-check', 16)}<span>Escrow clears 24 hours after verified completion. Batch release supports up to 50 tickets per confirmation.</span></div>` +
  segTabs('admin-settle', ['Escrow Release', 'Withdrawal Requests']) +
  '<section data-tab-panel="admin-settle" data-tab-index="0">' +
  panel(
    'Escrow reconciliation',
    records(
      'escrow',
      table(['Event', 'Release date', 'Refund disputes', 'Amount paid', 'Organizer payout', 'Net fees'], []),
    ),
  ) +
  '</section><section data-tab-panel="admin-settle" data-tab-index="1" hidden>' +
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
    `<div class="table-toolbar audit-toolbar">${dates()}${field('Search activity', 'actionType', '', 'search', 'placeholder="Filter by action…"')}${btn('Reset', 'clearToolbar', '', 'plain toolbar-reset')}</div>` +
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
  `<div class="info-banner">${icon('info', 16)}<span>Fund pending refunds from available platform funds without releasing escrow or settling a claim.</span></div>` +
  panel(
    'Ticket reconciliation',
    records(
      'refunds',
      '<p>Connect to load entitlement, posted and pending amounts, reserve funding and holds.</p>',
    ),
  );
export const referrals = () =>
  panel(
    '',
    `<div class="table-toolbar smart-bar" data-dirty="false">
      <div class="smart-search">${icon('search', 15)}<input type="search" data-table-filter aria-label="Search referred cases" placeholder="Search event, case type, or status…"></div>
      ${btn(icon('x', 14) + ' Clear', 'clearToolbar', '', 'plain toolbar-reset')}
      <span class="toolbar-meta" data-row-count></span>
    </div>` + records('referrals', '<p>Connect to load referred cases and appeals.</p>'),
  );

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
      field('Amount (USD)', 'amount', '', 'number', 'required min="0.01" step="0.01"') +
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
