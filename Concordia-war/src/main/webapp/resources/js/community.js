import { mountRewards, mountAchievements } from './rewards.js';
import { accountControl, signedIn, roleHome, isStaff, roleLabel, authTab } from './auth.js';
import { loadTickets, cachedTicketsHtml } from './admission.js';

import { showDrafts } from './drafts.js';
import { monthCounts, calendarPicks, savedEvents } from './discover.js';
import { pageHeader, actions, btn, ib, icon, esc, $, $$, paint, empty } from './ui.js';
import { landing, mountLanding } from './landing.js';

import { disputes, mountRequests } from './tickets.js';
import { settings, notices, mountAccount } from './account.js';
import { profile, wallet, achievements, store } from './member.js';
import { creator, mountCreator, ops, attendees } from './host.js';
import { games } from './minigames.js';
export const pages = {
  discover: ['Explore', landing],
  tickets: ['My tickets', schedule],
  hostReports: ['Reports', ops],
  events: ['My events', schedule],
  favorites: ['Saved', savedEvents],
  checkin: ['QR check-in', ops],
  attendees: ['Attendees', attendees],
  create: ['Create event', creator],
  games: ['Rewards', games],
  store: ['Redeem', store],
  achievements: ['Achievements', achievements],
  settings: ['Settings', settings],
  notifications: ['Notifications', notices],
  profile: ['Profile', profile],
  wallet: ['My wallet', wallet],
  disputes: ['My cases', disputes],
};
const memberGroups = [
  { key: 'calendar', title: 'My calendar', pages: ['tickets'] },
  { key: 'events', title: 'My events', pages: ['events'] },
  { key: 'studio', title: 'Create Event', pages: ['create'] },
  { key: 'rewards', title: 'Rewards', pages: ['games'] },
  {
    key: 'account',
    title: 'My account',
    pages: [
      'profile',
      'favorites',
      'store',
      'achievements',
      'attendees',
      'checkin',
      'hostReports',
      'wallet',
      'notifications',
      'disputes',
      'settings',
    ],
  },
];
const topNavGroup = (page) => {
  if (page === 'tickets') return 'calendar';
  if (page === 'events') return 'events';
  if (page === 'create') return 'studio';
  if (page === 'games') return 'rewards';
  return '';
};
const isAccountPage = (page) =>
  [
    'profile',
    'favorites',
    'store',
    'achievements',
    'attendees',
    'checkin',
    'hostReports',
    'wallet',
    'notifications',
    'disputes',
    'settings',
  ].includes(page);
const pageIcons = {
  tickets: 'ticket',
  create: 'plus',
  hostReports: 'chart-column',
  events: 'calendar-plus',
  favorites: 'bookmark',
  games: 'gamepad-2',
  store: 'gift',
  achievements: 'medal',
  settings: 'settings',
  notifications: 'bell',
  profile: 'user-round',
  wallet: 'wallet',
  disputes: 'life-buoy',
  checkin: 'scan-line',
  attendees: 'users',
};
function link(page, text, active = false, cls = '') {
  return `<a href="#/member/${page}" class="${cls}" ${cls === 'saved-link' ? 'aria-label="Saved events"' : ''} ${page === 'create' ? 'aria-label="Create event"' : ''} ${active ? 'aria-current="page"' : ''}>${text}</a>`;
}
export function memberBar(page, guest = false) {
  const staff = isStaff();
  const activeGroup = topNavGroup(page);
  const memberNav = !guest && !staff;
  return `<a href="#/" class="brand"><span class="mark"></span>Concordia</a>
  <nav class="main-nav" aria-label="Main">
    <a href="#/member/discover" ${page === 'discover' ? 'aria-current="page"' : page === 'detail' ? 'aria-current="location"' : ''}>Discover</a>
    ${
      staff
        ? `<a href="#/${roleHome()}" class="staff-return-link">${icon('layout-dashboard', 16)}<span>Workspace</span></a>`
        : memberNav
          ? `<a href="#/member/tickets" data-nav="calendar" ${activeGroup === 'calendar' ? 'aria-current="page"' : ''}>My tickets</a>
             <a href="#/member/events" data-nav="events" ${activeGroup === 'events' ? 'aria-current="page"' : ''}>My events</a>
             <a href="#/member/create" data-nav="studio" ${activeGroup === 'studio' ? 'aria-current="page"' : ''}>Create Event</a>
             <a href="#/member/games" data-nav="rewards" ${activeGroup === 'rewards' ? 'aria-current="page"' : ''}>Rewards</a>`
          : btn('Create Event', 'creator', '', 'plain create-entry', page === 'create' ? 'aria-current="page"' : '')
    }
  </nav>
  <div class="tools">
    ${
      staff
        ? `<span class="staff-preview-pill" title="Read-only preview of public pages">${icon('eye', 14)}<span>${esc(roleLabel())} · Read-only</span></span>${accountControl('staff-signout')}`
        : guest
          ? `<div class="account-actions" data-active="${authTab()}" role="group" aria-label="Account">${btn('Sign in', 'auth', 'login', 'login-link')}${btn('Sign up', 'auth', 'register', 'register-link')}</div>`
          : `<details id="me" class="account-dropdown"><summary class="round account-avatar" aria-label="Profile and account" title="Profile &amp; account" ${isAccountPage(page) ? 'aria-current="page"' : ''}>${icon('user-round', 20)}</summary><div class="account-menu" role="menu">
        ${link('profile', icon('user-round', 14) + '<span>Profile</span>', page === 'profile')}
        ${link('favorites', icon('bookmark', 14) + '<span>Saved</span>', page === 'favorites')}
        ${link('store', icon('gift', 14) + '<span>Redeem</span>', page === 'store')}
        ${link('achievements', icon('medal', 14) + '<span>Achievements</span>', page === 'achievements')}
        <hr class="account-menu-sep">
        ${link('attendees', icon('users', 14) + '<span>Attendees</span>', page === 'attendees')}
        ${link('checkin', icon('scan-line', 14) + '<span>QR check-in</span>', page === 'checkin')}
        ${link('hostReports', icon('chart-column', 14) + '<span>Reports</span>', page === 'hostReports')}
        <hr class="account-menu-sep">
        ${link('wallet', icon('wallet', 14) + '<span>My wallet</span>', page === 'wallet')}
        ${link('notifications', icon('bell', 14) + '<span>Notifications</span>', page === 'notifications')}
        ${link('disputes', icon('life-buoy', 14) + '<span>My cases</span>', page === 'disputes')}
        ${link('settings', icon('settings', 14) + '<span>Settings</span>', page === 'settings')}
        <hr class="account-menu-sep">
        ${accountControl('plain')}
      </div></details>`
    }
  </div>`;
}
export function syncMemberBar(page, showGuide = false) {
  const bar = $('#bar');
  if (!bar) return;
  const discoverLink = $('nav.main-nav a[href="#/member/discover"]', bar);
  if (discoverLink) {
    if (page === 'discover') discoverLink.setAttribute('aria-current', 'page');
    else if (page === 'detail') discoverLink.setAttribute('aria-current', 'location');
    else discoverLink.removeAttribute('aria-current');
  }
  const activeGroup = topNavGroup(page);
  for (const navLink of $$('nav.main-nav a[data-nav]', bar)) {
    if (navLink.dataset.nav === activeGroup) navLink.setAttribute('aria-current', 'page');
    else navLink.removeAttribute('aria-current');
  }
  const createBtn = $('nav.main-nav button.create-entry', bar);
  if (createBtn) {
    if (page === 'create') createBtn.setAttribute('aria-current', 'page');
    else createBtn.removeAttribute('aria-current');
  }
  const profileWrap = $('#me', bar);
  const profileBtn = profileWrap?.matches('a') ? profileWrap : profileWrap?.querySelector('summary');
  if (profileBtn) {
    if (isAccountPage(page)) profileBtn.setAttribute('aria-current', 'page');
    else profileBtn.removeAttribute('aria-current');
  }
  if (profileWrap?.tagName === 'DETAILS') {
    const targetHash = '#/member/' + page;
    for (const a of $$('.account-menu a', profileWrap)) {
      if (a.getAttribute('href') === targetHash) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    }
  }
  const guide = $('.guide-entry', bar);
  if (guide) guide.hidden = !showGuide;
}
document.addEventListener('click', (e) => {
  if (e.target.closest('#bar nav a[href="#/member/discover"]') && $('#discover')) {
    e.preventDefault();
    actions.scroll('upcoming');
  }
  const menu = $('#me');
  if (menu?.tagName === 'DETAILS' && menu.open && (!menu.contains(e.target) || e.target.closest('a,button'))) {
    menu.open = false;
  }
});
document.addEventListener('keydown', (e) => {
  const menu = $('#me');
  if (e.key === 'Escape' && menu?.tagName === 'DETAILS') menu.open = false;
});
function groupFor(id) {
  return memberGroups.find((g) => g.pages.includes(id)) || memberGroups[0];
}
function navLinksHtml(group, activeId) {
  return group.pages.map((k) => link(k, icon(pageIcons[k]) + pages[k][0], activeId === k)).join('');
}
function memberSubnavHtml(group, activeId) {
  return `<div class="member-subnav page-heading" data-group="${group.key}">
    <nav aria-label="${group.title}">${navLinksHtml(group, activeId)}</nav>
  </div>`;
}
function memberHeaderCta(id) {
  if (id === 'disputes') return btn(icon('plus', 15) + ' New request', 'openDisputeModal', '', 'primary');
  if (id === 'wallet') return '<div id="wallet-header-actions" class="row"></div>';
  return '';
}
function memberBodyHtml(id) {
  return `${id === 'create' ? '' : pageHeader(pages[id][0], '', memberHeaderCta(id))}${pages[id][1](id)}`;
}
export function memberPage(id) {
  if (id === 'discover') return landing();
  if (!signedIn() && id !== 'tickets')
    return `<div class="sheet">${pageHeader(pages[id][0], 'Sign in to continue.')}<div>${btn('Sign in', 'auth', 'login', 'primary')}</div></div>`;

  return `<div class="member-page page-${id}">
    <div class="member-body stack">${memberBodyHtml(id)}</div>
  </div>`;
}
export function patchMemberPage(id) {
  const shell = $('#main > .member-page');
  if (!shell) return false;
  const subnav = shell.querySelector(':scope > .member-subnav');
  const body = shell.querySelector(':scope > .member-body');
  if (!body) return false;
  if (subnav) subnav.remove();

  shell.className = `member-page page-${id}`;
  body.classList.remove('cc-enter');
  body.innerHTML = memberBodyHtml(id);
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    void body.offsetWidth;
    body.classList.add('cc-enter');
  }
  return true;
}
const calendarDate = () =>
  new Date(new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }) + 'T00:00:00');
const today = calendarDate();
document.addEventListener('ticketperiod', ({ detail }) => {
  const dt = new Date(detail);
  if (Number.isFinite(+dt)) {
    const local = new Date(+dt + 7 * 3600000);
    month = new Date(local.getUTCFullYear(), local.getUTCMonth(), 1);
    day = null;
    if ($('.agenda')) redrawCalendar();
  }
});
let month = new Date(today.getFullYear(), today.getMonth(), 1),
  day = null;
function monthView() {
  const y = month.getFullYear(),
    m = month.getMonth(),
    len = new Date(y, m + 1, 0).getDate(),
    counts = monthCounts(y, m, len);
  return `<div class="between">${ib('chevron-left', 'Previous month', 'month', -1)}<strong>${month.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</strong>${ib('chevron-right', 'Next month', 'month', 1)}</div><div class="date-grid">${['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((n) => '<small>' + n + '</small>').join('')}${'<span></span>'.repeat((month.getDay() + 6) % 7)}${Array.from({ length: len }, (_, i) => btn('<span>' + (i + 1) + '</span>' + (counts[i] ? '<b>' + counts[i] + '</b>' : ''), 'day', i + 1, new Date(y, m, i + 1).toDateString() === today.toDateString() ? 'today' : '', `aria-label="${i + 1}, ${counts[i]} public events" aria-pressed="${day === i + 1}"`)).join('')}</div>`;
}
function schedule(id) {
  const hosting = id === 'events';
  const selected = day && new Date(month.getFullYear(), month.getMonth(), day);
  const date = selected && selected.toLocaleDateString('sv-SE');
  const canExplore = !hosting && date && date >= calendarDate().toLocaleDateString('sv-SE');
  const next = canExplore
    ? btn(
        'Find events on ' + selected.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        'findOnDate',
        date,
        'new-event',
      )
    : link(hosting ? 'create' : 'discover', hosting ? 'Create event' : 'Explore events', false, 'new-event');
  if (hosting)
    return `<div class="host-desk">
    <div class="host-top-grid">
      <section class="panel"><h2>Paid Host verification</h2><div id="host-verification" role="status"><div class="cc-skel-stack"><span class="cc-skel" style="width:68%;height:18px"></span><span class="cc-skel" style="width:142px;height:40px;border-radius:12px"></span></div></div></section>
      <section class="panel"><h2>Drafts on this device</h2><div class="draft-index"><p class="cc-muted">Checking local drafts…</p></div></section>
    </div>
    <section class="panel"><h2>Hosted events</h2><div id="hosted-list"><div class="cc-skel-card" aria-label="Loading hosted events"></div></div></section>
    </div>`;
  const period = date || month.getFullYear() + '-' + String(month.getMonth() + 1).padStart(2, '0');
  return `<div class="agenda agenda-workspace">
  <div class="plans panel"><div class="between"><h2 id="dateTitle">${day ? new Date(month.getFullYear(), month.getMonth(), day || 1).toLocaleDateString('en-US', { month: 'long', day: day ? 'numeric' : undefined, year: 'numeric' }) : 'Scheduled passes'}</h2></div>
  ${`<div id="my-tickets" role="status" data-date="${period}">${cachedTicketsHtml(period)}</div>`}
  ${calendarPicks(period)}</div>
  <section class="calendar panel">${monthView()}<div class="cal-foot"><small class="date-key"><b></b> Public event count</small>${btn('Today', 'today', '', 'plain cal-today')}</div></section>
  </div>`;
}
function redrawCalendar() {
  const id = location.hash.split('/').pop();
  const previous = document.activeElement;
  const controls = (root) => [...root.querySelectorAll('button[data-do]')];
  const focusIndex = controls($('.agenda')).indexOf(previous);
  const replacement = document.createElement('template');
  replacement.innerHTML = schedule(id);
  $('.agenda').replaceWith(replacement.content.querySelector('.agenda'));
  paint();
  loadTickets();
  if (focusIndex >= 0) {
    controls($('.agenda'))
      .find((b) => b.dataset.do === previous.dataset.do && b.dataset.id === previous.dataset.id)
      ?.focus({ preventScroll: true });
  }
}
actions.month = (i) => {
  day = null;
  month.setMonth(month.getMonth() + Number(i));
  redrawCalendar();
};
actions.today = () => {
  month = new Date(today.getFullYear(), today.getMonth(), 1);
  day = today.getDate();
  redrawCalendar();
};
actions.day = (i) => {
  day = day === +i ? null : +i;
  redrawCalendar();
};
export function mountMember(id) {
  if (id !== 'discover' && !signedIn()) return;
  mountAccount(id);
  loadTickets();
  if (id === 'store') mountRewards();
  if (id === 'achievements') mountAchievements();
  if (id === 'disputes' && $('#requests')) mountRequests();
  if (id === 'create' && $('[data-form=event]')) mountCreator();
  if (id === 'events' && $('.draft-index')) showDrafts($('.draft-index'));
  if (id === 'discover') mountLanding();
}
