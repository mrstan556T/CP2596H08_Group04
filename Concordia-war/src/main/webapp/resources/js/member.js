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
import { toast } from './ui.js';

function profileIdentityContent(p) {
  const name = p?.fullName || p?.username || 'Member';
  const handle = p?.username ? '@' + p.username : '';
  const status = String(p?.accountStatus || 'ACTIVE').toUpperCase();
  const statusLabel = status.replaceAll('_', ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
  const hostState = p?.paidHostVerified ? 'VERIFIED' : p?.paidHostStatus || 'NOT_SUBMITTED';
  const hostLabel = {
    VERIFIED: 'Verified host',
    PENDING: 'Pending review',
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
      <span class="status-badge" data-tone="${status === 'ACTIVE' ? 'ok' : 'warn'}">${esc(statusLabel)}</span>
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
    <div><dt>Email</dt><dd class="profile-email-row"><span class="profile-email-val" title="${esc(emailText)}">${esc(emailText)}</span>${p.email ? `<button type="button" class="cell-expand-btn" data-do="copyEmail" data-id="${esc(emailText)}" title="Copy email">Copy</button><button type="button" class="cell-expand-btn" data-do="inspectText" data-title="Account email" data-full="${esc(emailText)}">View</button>` : ''}</dd></div>
    <div><dt>Phone</dt><dd>${esc(p.phone || 'Not set')}</dd></div>
  </dl>`;
}
actions.copyEmail = async (val) => {
  try {
    await navigator.clipboard.writeText(val);
    toast('Email copied to clipboard.');
  } catch {
    toast('Could not copy email.');
  }
};

export function syncProfileSummary(data) {
  const idBox = $('#profile-identity');
  if (idBox) idBox.innerHTML = profileIdentityContent(data);
  const box = $('#profile-overview');
  if (box) box.innerHTML = profileSummaryContent(data);
  const phoneDisplay = $('#current-phone-value');
  if (phoneDisplay) phoneDisplay.textContent = data?.phone || 'Not set';
  paint();
}

export const profile = () => {
  const cached = peekProfile();
  return `<div class="profile-shell">
    <aside class="profile-rail">
      <div class="panel profile-sidebar">
        <div id="profile-identity">${profileIdentityContent(cached)}</div>
        <div id="profile-overview">${profileSummaryContent(cached)}</div>
        <nav class="profile-nav" aria-label="Account sections">
          <button type="button" data-do="profileNav" data-id="sec-public" aria-current="true">${icon('user-round', 16)}Public profile</button>
          <button type="button" data-do="profileNav" data-id="sec-reminders">${icon('bell', 16)}Event reminders</button>
          <button type="button" data-do="profileNav" data-id="sec-phone">${icon('smartphone', 16)}Phone number</button>
          <button type="button" data-do="profileNav" data-id="sec-password">${icon('key-round', 16)}Change password</button>
          <button type="button" data-do="profileNav" data-id="sec-danger">${icon('user-round-x', 16)}Close account</button>
        </nav>
        <div class="profile-foot">${btn('Sign out', 'signOut', '', 'danger-outline')}</div>
      </div>
    </aside>
    <div class="profile-main">
      <section class="panel profile-section" id="sec-public">
        <div class="profile-pane-head">
          <h2>Public profile</h2>
          <p>How your name, username, and photo appear across Concordia.</p>
        </div>
        ${form(
          'profile',
          `<div class="profile-avatar-row">
            <label class="portrait"><span>${icon('user-round', 22)}<img data-preview="avatarFile" hidden alt="Profile photo"></span><span class="photo-btn">Change photo</span><input type="file" name="avatarFile" accept="image/jpeg,image/png,image/webp"></label>
            <small class="profile-photo-hint">JPG, PNG or WebP up to 10 MB</small>
          </div>` +
            `<div class="profile-fields-row">${field('Display name', 'fullName', '', 'text', 'maxlength="60" autocomplete="name"')}${field('Username', 'username', '', 'text', 'required maxlength="50" autocomplete="username"')}</div>`,
          'Save changes',
        )}
      </section>
      ${settingsSections()}
    </div>
  </div>`;
};
actions.profileNav = (targetId, button) => {
  const el = document.getElementById(targetId);
  if (!el) return;
  for (const b of $$('.profile-nav button')) {
    if (b === button) b.setAttribute('aria-current', 'true');
    else b.removeAttribute('aria-current');
  }
  el.scrollIntoView({
    behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    block: 'start',
  });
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
function achievementTrack(branch) {
  const cards = tiers.map((tier, i) => `
    <div class="milestone ach-card" data-branch="${branch.toUpperCase()}" data-tier="${i + 1}">
      <div class="ach-card-top">
        <span class="ach-medal" data-tier="${tier.toLowerCase()}" aria-hidden="true">${icon('award', 23)}</span>
        <div class="ach-card-meta"><b>${tier}</b><small hidden></small></div>
        <span class="ach-progress-text">Checking…</span>
      </div>
      <progress value="0" max="1" aria-label="${branch} ${tier}"></progress>
    </div>`);
  return `<section class="panel ach-track-panel">
    <div class="ach-track-head">
      <h2>${branch} events</h2><p>${branch === 'Free' ? 'Verified check-ins at free events' : 'Verified check-ins at paid ticketed events'}</p>
    </div>
    <div class="ach-list">${cards.join('')}</div>
    <p class="ach-none" hidden></p>
  </section>`;
}

export const achievements = () =>
  `<section class="panel ach-strip" id="ach-hero">
    <div class="ach-strip-main">
      <span class="ach-trophy" aria-hidden="true">${icon('trophy', 30)}</span>
      <h2 id="ach-rank-title">Attendance milestones</h2>
      <p id="ach-rank-sub">Attend verified events to unlock milestone coins and daily mini-game bonuses.</p>
    </div>
    <div class="ach-strip-metrics">
      <div><small>Unlocked</small><strong id="ach-unlocked-count">—</strong></div>
      <div><small>Daily bonus</small><strong id="ach-daily-bonus">—</strong></div>
    </div>
  </section>
  <div class="ach-filter-bar">
    <div class="seg-tabs" role="tablist" aria-label="Filter milestones">
      <button type="button" role="tab" data-do="achFilter" data-id="all" aria-selected="true">All</button>
      <button type="button" role="tab" data-do="achFilter" data-id="unlocked" aria-selected="false">Unlocked</button>
      <button type="button" role="tab" data-do="achFilter" data-id="progress" aria-selected="false">In progress</button>
    </div>
  </div>
  <div id="achievements-status" aria-live="polite"></div>
  <div class="grid ach-tracks">${['Free', 'Paid'].map(achievementTrack).join('')}</div>`;
actions.achFilter = (mode) => {
  for (const b of $$('[data-do=achFilter]')) b.setAttribute('aria-selected', String(b.dataset.id === mode));
  for (const row of $$('.page-achievements .milestone')) {
    const u = row.dataset.unlocked === 'true';
    row.hidden = (mode === 'unlocked' && !u) || (mode === 'progress' && u);
  }
  for (const panel of $$('.page-achievements .ach-track-panel')) {
    const message = $('.ach-none', panel);
    message.hidden = !!$('.milestone:not([hidden])', panel);
    message.textContent = mode === 'unlocked' ? 'No milestones unlocked yet.' : 'No milestones in progress.';
  }
};
export const store = () =>
  signedIn()
    ? segTabs('member-store', ['Available offers', 'My vouchers', 'Coin history']) +
      `<div data-tab-panel="member-store" data-tab-index="0"><div id="reward-stock" role="status"><div class="cc-skel-card" aria-label="Loading offers"></div></div></div>` +
      `<div data-tab-panel="member-store" data-tab-index="1" hidden><section class="panel"><div class="table-toolbar smart-bar" id="voucher-filter" data-dirty="false"><select name="voucherStatus" aria-label="Voucher status">${['All statuses', 'Unused', 'On hold', 'Used', 'Expired'].map((t, i) => `<option value="${i}">${t}</option>`).join('')}</select>${btn('Clear', 'clearToolbar', '', 'plain toolbar-reset')}</div><div id="voucher-list"></div></section></div>` +
      `<div data-tab-panel="member-store" data-tab-index="2" hidden>${ledger(true)}</div>`
    : `<div class="join-rewards"><p>Sign in to see available rewards and your vouchers.</p>${btn('Sign in', 'auth', 'login', 'primary')}</div>`;
