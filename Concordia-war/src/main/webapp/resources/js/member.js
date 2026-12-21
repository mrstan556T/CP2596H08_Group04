import {
  changes,
  $$,
  actions,
  btn,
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
} from './ui.js';
import { tiers } from './data.js';
import { signedIn, phone, password } from './auth.js';
import { ledger } from './tickets.js';
import { kpis } from './charts.js';
export const profile = () =>
  panel(
    'Personal details',
    form(
      'profile',
      `<label class="portrait"><span>${icon('user-round', 34)}<img data-preview="avatarFile" hidden alt="Profile photo"></span>Choose profile photo<input type="file" name="avatarFile" accept="image/jpeg,image/png,image/webp"></label>` +
        field('Display name', 'fullName', '', 'text', 'maxlength="60"') +
        field('Username', 'username', '', 'text', 'required maxlength="50"'),
      'Save changes',
    ),
  ) +
  panel(
    'Your plans',
    '<a href="#/member/favorites">Saved events →</a><a href="#/member/tickets">My tickets →</a><a href="#/member/settings">Account settings →</a>',
  );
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
  `<div class="grid">${['Free', 'Paid'].map((branch) => panel(branch + ' events', tiers.map((t, i) => `<div class="between milestone" data-branch="${branch.toUpperCase()}" data-tier="${i + 1}"><b>${t}</b><span>No progress data</span><progress value="0" max="1" aria-label="${branch} ${t}"></progress><small hidden></small></div>`).join(''))).join('')}</div>`;
export const store = () =>
  signedIn()
    ? `<div id="reward-stock" role="status">Loading offers…</div>
 <details><summary>My vouchers</summary><div id="voucher-filter">${select('Status', 'voucherStatus', ['All', 'Unused', 'On hold', 'Used', 'Expired'])}</div><div id="voucher-list"></div></details><details><summary>Coin history</summary>${ledger(true)}</details>`
    : `<div class="join-rewards"><p>Sign in to see available rewards and your vouchers.</p>${btn('Sign in', 'auth', 'login', 'primary')}</div>`;
