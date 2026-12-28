import {
  $,
  changes,
  $$,
  actions,
  btn,
  esc,
  form,
  field,
  panel,
  empty,
  toggle,
  icon,
  paint,
  segTabs,
} from './ui.js';
import { tiers } from './data.js';
import { signedIn } from './auth.js';
import { peekProfile } from './home-sections.js';
import { ledger } from './tickets.js';
import { settingsSections } from './account.js';

function profileIdentityContent(p) {
  const name = p?.fullName || p?.username || 'Member';
  const handle = p?.username ? '@' + p.username : '';
  const status = String(p?.accountStatus || 'ACTIVE').toUpperCase();
  const hostState = p?.paidHostVerified ? 'VERIFIED' : p?.paidHostStatus || 'NOT_SUBMITTED';
  const hostLabel = {
    VERIFIED: 'Verified host',
    PENDING: 'Pending',
    REJECTED: 'Rejected',
    REVOKED: 'Revoked',
    NOT_SUBMITTED: 'Standard',
  }[hostState] || hostState.replaceAll('_', ' ');
  const hostTone =
    hostState === 'VERIFIED' ? 'ok' : hostState === 'PENDING' ? 'info' : ['REVOKED', 'REJECTED'].includes(hostState) ? 'danger' : 'neutral';
  const avatar = p?.avatarUrl
    ? `<img src="${esc(p.avatarUrl)}" alt="${esc(name)}">`
    : icon('user-round', 32);
  return `<div class="profile-id-center">
    <div class="profile-id-avatar">${avatar}</div>
    <strong>${esc(name)}</strong>
    ${handle ? `<span class="profile-id-handle">${esc(handle)}</span>` : ''}
    <div class="profile-id-badges">
      <span class="status-badge" data-tone="${status === 'ACTIVE' ? 'ok' : 'warn'}">${esc(status.replaceAll('_', ' '))}</span>
      <span class="status-badge" data-tone="${hostTone}">${esc(hostLabel)}</span>
    </div>
  </div>`;
}

function profileSummaryContent(p) {
  if (!p) {
    return `<div class="cc-skel-stack"><span class="cc-skel" style="width:70%;height:16px"></span><span class="cc-skel" style="width:50%;height:16px"></span></div>`;
  }
  const emailText = p.email || 'Not set';
  return `<dl class="profile-info-list">
    <div><dt>Email</dt><dd title="${esc(emailText)}">${esc(emailText)}</dd></div>
    <div><dt>Phone</dt><dd>${esc(p.phone || 'Not set')}</dd></div>
  </dl>`;
}

export function syncProfileSummary(data) {
  const idBox = $('#profile-identity');
  if (idBox) idBox.innerHTML = profileIdentityContent(data);
  const box = $('#profile-overview');
  if (box) box.innerHTML = profileSummaryContent(data);
  paint();
}

export const profile = () => {
  const cached = peekProfile();
  return `<div class="profile-shell">
    <aside class="panel profile-sidebar">
      <div id="profile-identity">${profileIdentityContent(cached)}</div>
      <div id="profile-overview">${profileSummaryContent(cached)}</div>
      <div class="profile-foot">${btn(icon('log-out', 15) + ' Sign out', 'signOut', '', 'danger-outline')}</div>
    </aside>
    <div class="profile-grid">
      <section class="panel profile-section">
        <div class="profile-pane-head">
          <h2>Public profile</h2>
          <p>Update how your name, username, and photo appear across Concordia.</p>
        </div>
        ${form(
          'profile',
          `<div class="profile-avatar-row">
            <label class="portrait"><span>${icon('user-round', 22)}<img data-preview="avatarFile" hidden alt="Profile photo"></span><span class="photo-btn">${icon('upload', 14)} Change photo</span><input type="file" name="avatarFile" accept="image/jpeg,image/png,image/webp"></label>
            <small class="profile-photo-hint">JPG, PNG or WebP. Portrait photos crop from the top.</small>
          </div>` +
            `<div class="profile-fields-row">${field('Display name', 'fullName', '', 'text', 'maxlength="60" autocomplete="name"')}${field('Username', 'username', '', 'text', 'required maxlength="50" autocomplete="username"')}</div>`,
          'Save changes',
        )}
      </section>
      ${settingsSections()}
    </div>
  </div>`;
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
actions.filterTier = (tierIdx) => {
  const val = Number(tierIdx);
  for (const b of $$('[data-do=filterTier]')) {
    const active = Number(b.dataset.id) === val;
    b.setAttribute('aria-selected', String(active));
    b.setAttribute('aria-pressed', String(active));
  }
  for (const row of $$('.milestone')) row.hidden = val !== 0 && Number(row.dataset.tier) !== val;
};
export const achievements = () =>
  `<div class="grid">${['Free', 'Paid'].map((branch) => panel(branch + ' events', tiers.map((t, i) => `<div class="between milestone" data-branch="${branch.toUpperCase()}" data-tier="${i + 1}"><b>${t}</b><span>Checking…</span><progress value="0" max="1" aria-label="${branch} ${t}"></progress><small hidden></small></div>`).join(''))).join('')}</div><div id="achievements-status" aria-live="polite"></div>`;
export const store = () =>
  signedIn()
    ? segTabs('member-store', ['Available offers', 'My vouchers', 'Coin history']) +
      `<div data-tab-panel="member-store" data-tab-index="0"><div id="reward-stock" role="status"><div class="cc-skel-card" aria-label="Loading offers"></div></div></div>` +
      `<div data-tab-panel="member-store" data-tab-index="1" hidden><section class="panel"><div class="table-toolbar smart-bar" id="voucher-filter" data-dirty="false"><select name="voucherStatus" aria-label="Voucher status">${['All statuses', 'Unused', 'On hold', 'Used', 'Expired'].map((t, i) => `<option value="${i}">${t}</option>`).join('')}</select>${btn(icon('x', 14) + ' Clear', 'clearToolbar', '', 'plain toolbar-reset')}</div><div id="voucher-list"></div></section></div>` +
      `<div data-tab-panel="member-store" data-tab-index="2" hidden>${ledger(true)}</div>`
    : `<div class="join-rewards"><p>Sign in to see available rewards and your vouchers.</p>${btn('Sign in', 'auth', 'login', 'primary')}</div>`;
