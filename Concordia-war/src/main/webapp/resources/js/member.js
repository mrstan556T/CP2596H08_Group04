import {
  $,
  changes,
  $$,
  actions,
  btn,
  esc,
  modal,
  select,
  area,
  form,
  field,
  panel,
  table,
  empty,
  toggle,
  icon,
  paint,
} from './ui.js';
import { tiers } from './data.js';
import { signedIn, phone, password } from './auth.js';
import { peekProfile } from './home-sections.js';
import { ledger } from './tickets.js';
import { kpis } from './charts.js';

function profileSummaryContent(p) {
  if (!p) {
    return `<div class="profile-summary-skel cc-skel-stack"><span class="cc-skel" style="width:45%;height:24px"></span><span class="cc-skel" style="width:70%;height:18px"></span><span class="cc-skel" style="width:55%;height:18px"></span></div>`;
  }
  const status = String(p.accountStatus || 'ACTIVE').toUpperCase();
  const hostState = p.paidHostVerified ? 'VERIFIED' : p.paidHostStatus || 'NOT_SUBMITTED';
  const hostLabel = {
    VERIFIED: 'Paid host verified',
    PENDING: 'Host review pending',
    REJECTED: 'Host verification rejected',
    REVOKED: 'Host verification revoked',
    NOT_SUBMITTED: 'Standard member',
  }[hostState] || hostState.replaceAll('_', ' ');
  return `<div class="profile-head">
    <div class="profile-identity">
      <strong>${esc(p.fullName || p.username || 'Member')}</strong>
      <span>@${esc(p.username || '—')}</span>
    </div>
    <div class="profile-badges">
      <span class="status-pill" data-tone="${status === 'ACTIVE' ? 'ok' : 'warn'}">${esc(status.replaceAll('_', ' '))}</span>
      <span class="status-pill" data-tone="${hostState === 'VERIFIED' ? 'ok' : hostState === 'PENDING' ? 'info' : 'neutral'}">${esc(hostLabel)}</span>
    </div>
  </div>
  <dl class="profile-facts">
    <div><dt>Email</dt><dd>${esc(p.email || 'Not set')}</dd></div>
    <div><dt>Phone</dt><dd>${esc(p.phone || 'Not added')}</dd></div>
  </dl>`;
}

export function syncProfileSummary(data) {
  const box = $('#profile-overview');
  if (!box) return;
  box.innerHTML = profileSummaryContent(data);
  paint();
}

export const profile = () => {
  const cached = peekProfile();
  return (
    panel(
      'Account overview',
      `<div id="profile-overview" class="profile-overview">${profileSummaryContent(cached)}</div>
      <div class="profile-session-bar">
        ${btn(icon('log-out', 17) + ' Sign out', 'signOut', '', 'danger-outline')}
      </div>`,
      'profile-card',
    ) +
    panel(
      'Personal details',
      form(
        'profile',
        `<label class="portrait"><span>${icon('user-round', 34)}<img data-preview="avatarFile" hidden alt="Profile photo"></span>Choose profile photo<input type="file" name="avatarFile" accept="image/jpeg,image/png,image/webp"></label>` +
          field('Display name', 'fullName', '', 'text', 'maxlength="60"') +
          field('Username', 'username', '', 'text', 'required maxlength="50"'),
        'Save changes',
      ),
    )
  );
};
export const favorites = () =>
  panel(
    'Collections',
    field('Find a collection', 'collectionTag', '', 'search', '') +
      empty('No favorites yet', 'Save events in collections and set a reminder for each one.', 'heart'),
  );
export const favoriteOptions = () =>
  form(
    'favorite',
    field('Collection', 'collectionTag', '', 'text', '') +
      toggle('Remind me before the event', 'notifyBeforeStart') +
      toggle('Notify me when spots are running out', 'notifyLowSeats'),
    'Save',
  );
export { walletPage as wallet } from './account.js';
changes.tier = (field) => {
  for (const row of $$('.milestone')) row.hidden = +field.value !== 0 && row.dataset.tier !== field.value;
};
export const achievements = () =>
  select('Tier', 'tier', ['All', ...tiers]) +
  `<div class="grid">${['Free', 'Paid'].map((branch) => panel(branch + ' events', tiers.map((t, i) => `<div class="between milestone" data-branch="${branch.toUpperCase()}" data-tier="${i + 1}"><b>${t}</b><span>Checking…</span><progress value="0" max="1" aria-label="${branch} ${t}"></progress><small hidden></small></div>`).join(''))).join('')}</div><div id="achievements-status" aria-live="polite"></div>`;
export const store = () =>
  signedIn()
    ? `<div id="reward-stock" role="status"><div class="cc-skel-card" aria-label="Loading offers"></div></div>
 <details><summary>My vouchers</summary><div id="voucher-filter">${select('Status', 'voucherStatus', ['All', 'Unused', 'On hold', 'Used', 'Expired'])}</div><div id="voucher-list"></div></details><details><summary>Coin history</summary>${ledger(true)}</details>`
    : `<div class="join-rewards"><p>Sign in to see available rewards and your vouchers.</p>${btn('Sign in', 'auth', 'login', 'primary')}</div>`;
