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
const ACH_NICKS = {
  FREE_BRONZE: 'First Spark',
  FREE_SILVER: 'City Regular',
  FREE_GOLD: 'Community Pillar',
  FREE_DIAMOND: 'Concordia Luminary',
  PAID_BRONZE: 'First Pass',
  PAID_SILVER: 'Front Row',
  PAID_GOLD: 'Golden Patron',
  PAID_DIAMOND: 'Grand Concordia Relic',
};

function achMedalSvg(branch, tier) {
  const key = `${branch.toUpperCase()}_${tier.toUpperCase()}`;
  const u = 'am_' + key.toLowerCase();
  let body = '';
  if (key === 'FREE_BRONZE') {
    body = `<defs>
      <linearGradient id="${u}_cu" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#FFE6C8"/><stop offset="36%" stop-color="#E59555"/><stop offset="76%" stop-color="#B05B22"/><stop offset="100%" stop-color="#6E320D"/></linearGradient>
      <linearGradient id="${u}_in" x1="0" y1="1" x2="1" y2="0"><stop offset="0%" stop-color="#7B3A12"/><stop offset="100%" stop-color="#F7BA82"/></linearGradient>
      <radialGradient id="${u}_az" cx="38%" cy="30%" r="72%"><stop offset="0%" stop-color="#58BFFF"/><stop offset="56%" stop-color="#1D6DE3"/><stop offset="100%" stop-color="#0B2994"/></radialGradient>
      <linearGradient id="${u}_st" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#FFFDF5"/><stop offset="50%" stop-color="#FFCA8A"/><stop offset="100%" stop-color="#C96F28"/></linearGradient>
    </defs>
    <polygon points="33,10 63,10 86,33 86,63 63,86 33,86 10,63 10,33" fill="url(#${u}_cu)" stroke="#FFF2E0" stroke-width="1.6" stroke-linejoin="round"/>
    <polygon points="35.5,16 60.5,16 80,35.5 80,60.5 60.5,80 35.5,80 16,60.5 16,35.5" fill="url(#${u}_in)"/>
    <circle cx="48" cy="48" r="26" fill="url(#${u}_az)" stroke="#F9CBA0" stroke-width="2.2"/>
    <g stroke="#B8E7FF" stroke-width="1.8" stroke-linecap="round" opacity="0.82"><line x1="48" y1="25" x2="48" y2="29"/><line x1="48" y1="67" x2="48" y2="71"/><line x1="25" y1="48" x2="29" y2="48"/><line x1="67" y1="48" x2="71" y2="48"/></g>
    <path d="M48 27 L53.5 42.5 L69 48 L53.5 53.5 L48 69 L42.5 53.5 L27 48 L42.5 42.5 Z" fill="url(#${u}_st)" stroke="#FFFFFF" stroke-width="1"/>
    <circle cx="48" cy="48" r="4.2" fill="#FFFFFF"/>
    <ellipse cx="42" cy="34" rx="16" ry="7" fill="rgba(255,255,255,0.28)" transform="rotate(-18 42 34)"/>`;
  } else if (key === 'FREE_SILVER') {
    body = `<defs>
      <linearGradient id="${u}_ag" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#FFFFFF"/><stop offset="40%" stop-color="#D7E3F4"/><stop offset="76%" stop-color="#8FA3C4"/><stop offset="100%" stop-color="#536585"/></linearGradient>
      <linearGradient id="${u}_wg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#FFFFFF"/><stop offset="55%" stop-color="#C9D8EE"/><stop offset="100%" stop-color="#6F83A8"/></linearGradient>
      <radialGradient id="${u}_sk" cx="38%" cy="28%" r="74%"><stop offset="0%" stop-color="#C9F2FF"/><stop offset="48%" stop-color="#35A2FA"/><stop offset="100%" stop-color="#1148CE"/></radialGradient>
    </defs>
    <path d="M24 38 C12 34 6 38 4 44 C10 46 15 47 21 47 C12 49 8 53 7 58 C14 59 19 58 24 56 C16 60 13 64 13 68 C21 67 27 63 32 58 Z" fill="url(#${u}_wg)" stroke="#FFFFFF" stroke-width="1.1" stroke-linejoin="round"/>
    <path d="M72 38 C84 34 90 38 92 44 C86 46 81 47 75 47 C84 49 88 53 89 58 C82 59 77 58 72 56 C80 60 83 64 83 68 C75 67 69 63 64 58 Z" fill="url(#${u}_wg)" stroke="#FFFFFF" stroke-width="1.1" stroke-linejoin="round"/>
    <circle cx="48" cy="48" r="29" fill="url(#${u}_ag)" stroke="#FFFFFF" stroke-width="1.8"/>
    <circle cx="48" cy="48" r="24" fill="none" stroke="rgba(83,101,133,0.45)" stroke-width="1.5" stroke-dasharray="3 2.5"/>
    <circle cx="48" cy="48" r="20.5" fill="url(#${u}_sk)" stroke="#EBF6FF" stroke-width="1.8"/>
    <path d="M32 53 Q40 44 48 51 T64 49 L64 62 Q48 70 32 62 Z" fill="rgba(11,43,181,0.34)"/>
    <path d="M48 33 L50.8 40.2 L58 43 L50.8 45.8 L48 53 L45.2 45.8 L38 43 L45.2 40.2 Z" fill="#FFFFFF"/>
    <circle cx="37" cy="36" r="2" fill="#E3F8FF"/><circle cx="59" cy="36" r="2" fill="#E3F8FF"/>
    <ellipse cx="43" cy="36" rx="13" ry="5.5" fill="rgba(255,255,255,0.34)" transform="rotate(-16 43 36)"/>`;
  } else if (key === 'FREE_GOLD') {
    body = `<defs>
      <linearGradient id="${u}_au" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#FFFBE0"/><stop offset="35%" stop-color="#FFD056"/><stop offset="72%" stop-color="#E59819"/><stop offset="100%" stop-color="#9A5404"/></linearGradient>
      <radialGradient id="${u}_sp" cx="38%" cy="30%" r="72%"><stop offset="0%" stop-color="#70D0FF"/><stop offset="48%" stop-color="#1D6DE3"/><stop offset="100%" stop-color="#092199"/></radialGradient>
    </defs>
    <path d="M35 20 L39 9 L48 16 L57 9 L61 20 Z" fill="url(#${u}_au)" stroke="#FFFDF0" stroke-width="1.2" stroke-linejoin="round"/>
    <g fill="url(#${u}_au)" stroke="#9A5404" stroke-width="0.6">
      <ellipse cx="16" cy="40" rx="7" ry="4" transform="rotate(-48 16 40)"/><ellipse cx="14" cy="52" rx="7" ry="4" transform="rotate(-24 14 52)"/>
      <ellipse cx="19" cy="64" rx="7" ry="4" transform="rotate(8 19 64)"/><ellipse cx="29" cy="74" rx="7" ry="4" transform="rotate(34 29 74)"/>
      <ellipse cx="80" cy="40" rx="7" ry="4" transform="rotate(48 80 40)"/><ellipse cx="82" cy="52" rx="7" ry="4" transform="rotate(24 82 52)"/>
      <ellipse cx="77" cy="64" rx="7" ry="4" transform="rotate(-8 77 64)"/><ellipse cx="67" cy="74" rx="7" ry="4" transform="rotate(-34 67 74)"/>
    </g>
    <path d="M40 76 L48 84 L56 76 L51 89 L48 85 L45 89 Z" fill="url(#${u}_au)"/>
    <circle cx="48" cy="49" r="28" fill="url(#${u}_au)" stroke="#FFFBE0" stroke-width="1.8"/>
    <polygon points="48,25 65,32 72,49 65,66 48,73 31,66 24,49 31,32" fill="url(#${u}_sp)" stroke="#FFE596" stroke-width="1.8"/>
    <polygon points="48,32 52.4,42.2 63.4,43.2 55.1,50.5 57.6,61.2 48,55.5 38.4,61.2 40.9,50.5 32.6,43.2 43.6,42.2" fill="url(#${u}_au)" stroke="#FFFFFF" stroke-width="1"/>
    <ellipse cx="43" cy="37" rx="14" ry="5.5" fill="rgba(255,255,255,0.32)" transform="rotate(-18 43 37)"/>`;
  } else if (key === 'FREE_DIAMOND') {
    body = `<defs>
      <linearGradient id="${u}_pt" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#FFFFFF"/><stop offset="48%" stop-color="#BBE6FF"/><stop offset="100%" stop-color="#2E7FF0"/></linearGradient>
      <linearGradient id="${u}_f1" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#FFFFFF"/><stop offset="100%" stop-color="#9BE3FF"/></linearGradient>
      <linearGradient id="${u}_f2" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#6CD0FF"/><stop offset="100%" stop-color="#1D6DE3"/></linearGradient>
      <linearGradient id="${u}_f3" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#1E6AF0"/><stop offset="100%" stop-color="#092199"/></linearGradient>
    </defs>
    <circle cx="48" cy="48" r="38" fill="none" stroke="url(#${u}_pt)" stroke-width="3.2" opacity="0.92"/>
    <ellipse cx="48" cy="48" rx="41" ry="17" fill="none" stroke="rgba(164,230,255,0.78)" stroke-width="2" transform="rotate(-28 48 48)"/>
    <polygon points="30,26 66,26 80,44 48,80 16,44" fill="url(#${u}_f2)" stroke="#FFFFFF" stroke-width="1.6" stroke-linejoin="round"/>
    <polygon points="35,26 61,26 65,42 31,42" fill="url(#${u}_f1)"/>
    <polygon points="30,26 35,26 31,42 16,44" fill="#B5ECFF" opacity="0.9"/>
    <polygon points="61,26 66,26 80,44 65,42" fill="#2A8AF7" opacity="0.88"/>
    <polygon points="16,44 31,42 48,80" fill="#185AE0" opacity="0.92"/>
    <polygon points="31,42 65,42 48,80" fill="url(#${u}_f2)"/>
    <polygon points="65,42 80,44 48,80" fill="url(#${u}_f3)"/>
    <path d="M22 16 L24 21 L29 23 L24 25 L22 30 L20 25 L15 23 L20 21 Z" fill="#FFFFFF"/>
    <path d="M77 62 L78.5 66 L82.5 67.5 L78.5 69 L77 73 L75.5 69 L71.5 67.5 L75.5 66 Z" fill="#D4F4FF"/>`;
  } else if (key === 'PAID_BRONZE') {
    body = `<defs>
      <linearGradient id="${u}_rb" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#FFE5D4"/><stop offset="38%" stop-color="#E88456"/><stop offset="76%" stop-color="#B8441E"/><stop offset="100%" stop-color="#6E200B"/></linearGradient>
      <linearGradient id="${u}_vm" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#FFA966"/><stop offset="48%" stop-color="#FF4C1F"/><stop offset="100%" stop-color="#B8220A"/></linearGradient>
    </defs>
    <circle cx="48" cy="48" r="37" fill="url(#${u}_rb)" stroke="#FFF0E5" stroke-width="1.8"/>
    <circle cx="48" cy="48" r="31" fill="none" stroke="rgba(255,232,214,0.52)" stroke-width="1.6" stroke-dasharray="4 3"/>
    <g transform="rotate(-14 48 48)">
      <path d="M18 34 H78 V43 A5 5 0 0 0 78 53 V62 H18 V53 A5 5 0 0 0 18 43 Z" fill="url(#${u}_vm)" stroke="#FFE8D6" stroke-width="1.8" stroke-linejoin="round"/>
      <line x1="60" y1="36" x2="60" y2="60" stroke="rgba(255,244,232,0.68)" stroke-width="1.6" stroke-dasharray="3 3"/>
      <polygon points="39,39 41.5,45 48,45.6 43,49.8 44.6,56 39,52.6 33.4,56 35,49.8 30,45.6 36.5,45" fill="#FFF7E2"/>
      <ellipse cx="42" cy="40" rx="18" ry="4.5" fill="rgba(255,255,255,0.28)"/>
    </g>`;
  } else if (key === 'PAID_SILVER') {
    body = `<defs>
      <linearGradient id="${u}_pt" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#FFFFFF"/><stop offset="42%" stop-color="#D9E2F2"/><stop offset="78%" stop-color="#8B9AB8"/><stop offset="100%" stop-color="#4D5C7A"/></linearGradient>
      <linearGradient id="${u}_sa" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#FFB16E"/><stop offset="48%" stop-color="#FF4C1F"/><stop offset="100%" stop-color="#B81F09"/></linearGradient>
      <clipPath id="${u}_cl"><path d="M48 11 L78 21 V48 C78 66 64 78 48 86 C32 78 18 66 18 48 V21 Z"/></clipPath>
    </defs>
    <path d="M48 8 L82 19 V48 C82 68 66 82 48 90 C30 82 14 68 14 48 V19 Z" fill="url(#${u}_pt)" stroke="#FFFFFF" stroke-width="1.8" stroke-linejoin="round"/>
    <g clip-path="url(#${u}_cl)">
      <rect x="14" y="8" width="68" height="82" fill="#E8EFFB"/>
      <polygon points="8,54 74,8 90,34 22,82" fill="url(#${u}_sa)"/>
      <polygon points="48,11 78,21 78,86 48,86" fill="rgba(15,32,84,0.07)"/>
      <ellipse cx="38" cy="26" rx="18" ry="7" fill="rgba(255,255,255,0.40)" transform="rotate(-24 38 26)"/>
    </g>
    <path d="M48 11 L78 21 V48 C78 66 64 78 48 86 C32 78 18 66 18 48 V21 Z" fill="none" stroke="#FFFFFF" stroke-width="1.6"/>
    <path d="M36 46 L48 35 L60 46" fill="none" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M39 56 L48 48 L57 56" fill="none" stroke="#FFFFFF" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="48" cy="21" r="3" fill="#FF6B2B" stroke="#FFFFFF" stroke-width="1.2"/>`;
  } else if (key === 'PAID_GOLD') {
    body = `<defs>
      <linearGradient id="${u}_au" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#FFFBE0"/><stop offset="36%" stop-color="#FFD056"/><stop offset="72%" stop-color="#E59516"/><stop offset="100%" stop-color="#965004"/></linearGradient>
      <radialGradient id="${u}_rb" cx="38%" cy="30%" r="72%"><stop offset="0%" stop-color="#FFD0A0"/><stop offset="45%" stop-color="#FF451A"/><stop offset="100%" stop-color="#9E1605"/></radialGradient>
    </defs>
    <circle cx="48" cy="54" r="32" fill="url(#${u}_au)" stroke="#FFFBE0" stroke-width="1.8"/>
    <circle cx="48" cy="54" r="24.5" fill="url(#${u}_rb)" stroke="#FFE494" stroke-width="2.2"/>
    <path d="M22 41 L19 19 L34 31 L48 13 L62 31 L77 19 L74 41 Z" fill="url(#${u}_au)" stroke="#FFFDF0" stroke-width="1.5" stroke-linejoin="round"/>
    <rect x="22" y="38" width="52" height="7" rx="3.5" fill="url(#${u}_au)" stroke="#B06208" stroke-width="0.8"/>
    <circle cx="19" cy="18" r="3.2" fill="#FFFBE0"/><circle cx="48" cy="12" r="3.8" fill="#FFFBE0"/><circle cx="77" cy="18" r="3.2" fill="#FFFBE0"/>
    <polygon points="48,47 60,57 48,73 36,57" fill="#FF7338" stroke="#FFF4D8" stroke-width="1.3"/>
    <polygon points="48,47 54,57 48,73 42,57" fill="#FFD2A0" opacity="0.65"/>
    <ellipse cx="42" cy="53" rx="10" ry="4" fill="rgba(255,255,255,0.32)" transform="rotate(-22 42 53)"/>`;
  } else {
    body = `<defs>
      <linearGradient id="${u}_fr" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#FFFBE0"/><stop offset="46%" stop-color="#FFCA4B"/><stop offset="100%" stop-color="#B06008"/></linearGradient>
      <linearGradient id="${u}_lc" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#C9F3FF"/><stop offset="48%" stop-color="#2B9CF5"/><stop offset="100%" stop-color="#0B2BB5"/></linearGradient>
      <linearGradient id="${u}_rc" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#FFE0B5"/><stop offset="48%" stop-color="#FF5522"/><stop offset="100%" stop-color="#B51D08"/></linearGradient>
    </defs>
    <polygon points="48,4 56,28 80,16 68,40 92,48 68,56 80,80 56,68 48,92 40,68 16,80 28,56 4,48 28,40 16,16 40,28" fill="url(#${u}_fr)" stroke="#FFFDF2" stroke-width="1.4" stroke-linejoin="round"/>
    <circle cx="48" cy="48" r="29" fill="#0D1F66" stroke="#FFE9A3" stroke-width="2.2"/>
    <polygon points="48,16 25,48 48,80" fill="url(#${u}_lc)" stroke="#FFFFFF" stroke-width="1.4" stroke-linejoin="round"/>
    <polygon points="48,16 71,48 48,80" fill="url(#${u}_rc)" stroke="#FFFFFF" stroke-width="1.4" stroke-linejoin="round"/>
    <polygon points="48,26 35,48 48,70" fill="#B5ECFF" opacity="0.55"/>
    <polygon points="48,26 61,48 48,70" fill="#FFCA8C" opacity="0.52"/>
    <line x1="48" y1="16" x2="48" y2="80" stroke="#FFFFFF" stroke-width="1.6"/>
    <line x1="25" y1="48" x2="71" y2="48" stroke="rgba(255,255,255,0.72)" stroke-width="1.2"/>
    <path d="M48 40 L50.5 45.5 L56 48 L50.5 50.5 L48 56 L45.5 50.5 L40 48 L45.5 45.5 Z" fill="#FFFFFF"/>`;
  }
  return `<svg class="ach-medal-svg" viewBox="0 0 96 96" width="66" height="66" aria-hidden="true">${body}</svg>`;
}

function achRankTrophySvg() {
  return `<svg class="ach-rank-svg" viewBox="0 0 88 88" width="64" height="64" aria-hidden="true">
    <defs>
      <linearGradient id="ach_rt_au" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#FFFBE0"/><stop offset="42%" stop-color="#FFCA4B"/><stop offset="100%" stop-color="#B06008"/></linearGradient>
      <linearGradient id="ach_rt_fl" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#FFA966"/><stop offset="52%" stop-color="#FF4C1F"/><stop offset="100%" stop-color="#B52009"/></linearGradient>
    </defs>
    <rect x="6" y="6" width="76" height="76" rx="22" fill="rgba(255,255,255,0.16)" stroke="rgba(255,255,255,0.42)" stroke-width="1.6"/>
    <path d="M27 25 H20 C17 25 16 33 21 38 C24 41 28 41 30 40" fill="none" stroke="url(#ach_rt_au)" stroke-width="4" stroke-linecap="round"/>
    <path d="M61 25 H68 C71 25 72 33 67 38 C64 41 60 41 58 40" fill="none" stroke="url(#ach_rt_au)" stroke-width="4" stroke-linecap="round"/>
    <path d="M27 20 H61 V36 C61 46 53 53 44 53 C35 53 27 46 27 36 Z" fill="url(#ach_rt_au)" stroke="#FFFDF0" stroke-width="1.4"/>
    <polygon points="44,26 46.6,32.2 53.2,32.8 48.2,37.2 49.7,43.6 44,40.2 38.3,43.6 39.8,37.2 34.8,32.8 41.4,32.2" fill="url(#ach_rt_fl)"/>
    <rect x="40" y="52" width="8" height="10" fill="url(#ach_rt_au)"/>
    <rect x="30" y="61" width="28" height="7" rx="3.5" fill="url(#ach_rt_au)" stroke="#FFFDF0" stroke-width="1"/>
  </svg>`;
}

function achievementTrack(branch) {
  const bKey = branch.toUpperCase();
  const tone = branch.toLowerCase();
  const cards = tiers.map((tier, i) => {
    const nick = ACH_NICKS[`${bKey}_${tier.toUpperCase()}`] || '';
    return `
    <div class="milestone ach-card is-${tone}" data-branch="${bKey}" data-tier="${i + 1}" data-unlocked="false">
      <div class="ach-pedestal" data-tier="${tier.toLowerCase()}">${achMedalSvg(branch, tier)}</div>
      <div class="ach-card-body">
        <div class="ach-card-top">
          <div class="ach-card-meta">
            <div class="ach-name-line"><b>${tier}</b>${nick ? `<span class="ach-nick">· ${nick}</span>` : ''}</div>
            <small class="ach-reward-line" hidden></small>
          </div>
          <span class="ach-progress-text">Checking…</span>
        </div>
        <progress value="0" max="1" aria-label="${branch} ${tier}"></progress>
      </div>
    </div>`;
  });
  return `<section class="panel ach-track-panel is-${tone}">
    <div class="ach-track-head">
      <div><h2>${branch} events</h2><p>${branch === 'Free' ? 'Verified check-ins at free events' : 'Verified check-ins at paid ticketed events'}</p></div>
      <span class="ach-track-chip is-${tone}" data-track-count="${bKey}">0 / 4 unlocked</span>
    </div>
    <div class="ach-list">${cards.join('')}</div>
    <p class="ach-none" hidden></p>
  </section>`;
}

export const achievements = () =>
  `<section class="panel ach-strip" id="ach-hero">
    <span class="ach-hero-arc-o" aria-hidden="true"></span>
    <span class="ach-hero-arc-b" aria-hidden="true"></span>
    <div class="ach-strip-main">
      <span class="ach-trophy" aria-hidden="true">${achRankTrophySvg()}</span>
      <h2 id="ach-rank-title">Attendance milestones</h2>
      <p id="ach-rank-sub">Attend verified events to unlock milestone coins and daily mini-game bonuses.</p>
    </div>
    <div class="ach-strip-metrics">
      <div class="ach-kpi-box"><small>Unlocked</small><strong id="ach-unlocked-count">—</strong></div>
      <div class="ach-kpi-box is-gold"><small>Daily bonus</small><strong id="ach-daily-bonus">—</strong></div>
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
      `<div data-tab-panel="member-store" data-tab-index="1" hidden><section class="panel store-sub-panel vouchers-panel"><div class="store-panel-head"><div class="store-panel-title"><h2>My vouchers</h2><span class="store-count-chip" id="voucher-count-chip">0</span></div></div><div class="table-toolbar smart-bar voucher-toolbar" id="voucher-filter" data-dirty="false"><div class="smart-search">${icon('search', 15)}<input type="search" data-voucher-search aria-label="Search vouchers" placeholder="Search code or offer"></div><div class="quick-filter-pills" role="tablist" aria-label="Filter vouchers by status">${['All', 'Unused', 'On hold', 'Used', 'Expired']
        .map(
          (t, i) =>
            `<button type="button" role="tab" data-do="syncSelectPill" data-target="voucherStatus" data-id="${i}" aria-selected="${i === 0}">${t}</button>`,
        )
        .join('')}</div><select name="voucherStatus" class="sr-select" aria-label="Voucher status">${['All statuses', 'Unused', 'On hold', 'Used', 'Expired'].map((t, i) => `<option value="${i}">${t}</option>`).join('')}</select></div><div id="voucher-list"></div></section></div>` +
      `<div data-tab-panel="member-store" data-tab-index="2" hidden>${ledger(true)}</div>`
    : `<div class="join-rewards"><p>Sign in to see available rewards and your vouchers.</p>${btn('Sign in', 'auth', 'login', 'primary')}</div>`;
