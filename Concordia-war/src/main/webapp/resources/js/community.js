import { mountRewards, mountAchievements } from './rewards.js';
import { accountControl, signedIn, roleHome } from './auth.js';
import { loadTickets } from './admission.js';

import { showDrafts } from './drafts.js';
import { monthCounts, calendarPicks, savedEvents } from './discover.js';
import { pageHeader, actions, btn, ib, icon, $, paint, empty } from './ui.js';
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
  games: ['Earn coins', games],
  store: ['Redeem', store],
  achievements: ['Achievements', achievements],
  settings: ['Settings', settings],
  notifications: ['Notifications', notices],
  profile: ['Profile', profile],
  wallet: ['My wallet', wallet],
  disputes: ['My cases', disputes],
};
const calendar = ['tickets', 'favorites'],
  studio = ['events', 'create', 'attendees', 'checkin', 'hostReports'],
  rewards = ['games', 'store', 'achievements'],
  account = ['profile', 'settings', 'notifications', 'wallet', 'disputes'];
function link(page, text, active = false, cls = '') {
  return `<a href="#/member/${page}" class="${cls}" ${cls === 'saved-link' ? 'aria-label="Saved events"' : ''} ${page === 'create' ? 'aria-label="Create event"' : ''} ${active ? 'aria-current="page"' : ''}>${text}</a>`;
}
export function memberBar(page, guest = false, sound = false) {
  const staff = roleHome() && !roleHome().startsWith('member/');
  return `<a href="#/" class="brand"><span class="mark"></span>Concordia</a>
  <nav class="main-nav" aria-label="Main">
    <a href="#/member/discover" ${page === 'discover' ? 'aria-current="page"' : page === 'detail' ? 'aria-current="location"' : ''}>Discover</a>
    ${staff ? `<a href="#/${roleHome()}">Workspace</a>` : btn('Create Event', 'creator', '', 'plain create-entry', page === 'create' ? 'aria-current="page"' : '')}
  </nav>
  <div class="tools">
    ${
      staff
        ? accountControl()
        : guest
          ? `<div class="account-actions" role="group" aria-label="Account">${btn('Sign in', 'auth', 'login', 'login-link')}${btn('Sign up', 'auth', 'register', 'register-link')}</div>`
          : `<details id="me"><summary aria-label="Account menu">${icon('user-round', 20)}</summary><div>
      ${''}
      ${link('notifications', icon('bell') + ' Notifications')}${link('settings', icon('settings') + ' Settings')}${link('tickets', icon('calendar-days') + ' My tickets')}${link('events', icon('calendar-plus') + ' Host Studio')}${link('favorites', icon('bookmark') + ' Saved')}${link('games', icon('gift') + ' Rewards')}${link('profile', icon('user') + ' Profile')}${link('wallet', icon('wallet') + ' Wallet')}${link('disputes', icon('life-buoy') + ' My cases')}
      ${btn(icon('audio-lines') + ' Interface sounds', 'sound', '', sound ? 'active' : '')}
      ${accountControl('plain')}</div></details>`
    }
  </div>`;
}
document.addEventListener('click', (e) => {
  if (e.target.closest('#bar nav a[href="#/member/discover"]') && $('#discover')) {
    e.preventDefault();
    actions.scroll('upcoming');
  }
  const menu = $('#me');
  if (menu && (!menu.contains(e.target) || e.target.closest('a,button'))) menu.open = false;
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && $('#me')) $('#me').open = false;
});
const descriptions = {
  tickets: 'Choose a date to see your tickets and events in Can Tho.',
  hostReports: 'Review sales and attendance for your own events.',
  events: 'Manage drafts and track events you organize.',
  favorites: 'Return to events you saved to your account.',
  games: 'Check in daily and play mini-games to earn rewards.',
  store: 'Exchange coins for ticket and hosting discounts.',
  achievements: 'Track attendance milestones for free and paid events.',
  settings: 'Manage account security and optional alerts.',
  notifications: 'Event updates, invitations and account activity.',
  profile: 'Choose how your name appears on Concordia.',
  wallet: 'Review balances and recent transactions.',
  disputes: 'Get help with a registration or follow up on a request.',
  checkin: 'Scan tickets and confirm attendance at the door.',
  attendees: 'Review registrations and manage your guest list.',
};
export function memberPage(id) {
  if (id === 'discover') return landing();
  if (!signedIn() && id !== 'tickets')
    return `<div class="sheet">${pageHeader(pages[id][0], 'Sign in to continue.')}<div>${btn('Sign in', 'auth', 'login', 'primary')}</div></div>`;

  const group = [calendar, rewards, account, studio].find((g) => g.includes(id));
  const title =
    group === calendar
      ? 'My calendar'
      : group === rewards
        ? 'Rewards'
        : group === account
          ? 'My account'
          : 'Host Studio';
  const icons = {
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
  const controls =
    group === studio && id !== 'events'
      ? link('events', icon('arrow-left') + ' Back to hosting', false, 'back-hosting')
      : '';
  const content = pages[id][1](id);
  return `<div class="member-page page-${id}">
    <header class="page-heading"><strong>${title}</strong><nav aria-label="${title}">${group

      .map((k) => link(k, icon(icons[k]) + pages[k][0], id === k))
      .join('')}</nav></header>
    <div class="member-body stack">${id === 'create' ? '' : pageHeader(pages[id][0], descriptions[id], controls)}${content}</div>
  </div>`;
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
    ${`<section class="panel"><h3>Paid Host verification</h3><div id="host-verification" role="status">Checking verification…</div></section>`}
    <section class="panel"><h3>Drafts on this device</h3><div class="draft-index"></div></section>
    ${'<section class="panel"><h3>Hosted events</h3><div id="hosted-list"></div></section>'}
    </div>`;
  const period = date || month.getFullYear() + '-' + String(month.getMonth() + 1).padStart(2, '0');
  return `<div class="agenda"><section class="calendar">${monthView()}<small class="date-key"><b></b> Public event count</small></section>
  <div class="plans"><div class="between"><h2 id="dateTitle">${day ? new Date(month.getFullYear(), month.getMonth(), day || 1).toLocaleDateString('en-US', { month: 'long', day: day ? 'numeric' : undefined, year: 'numeric' }) : 'My tickets'}</h2>${btn('Today', 'today')}</div>
  ${`<div id="my-tickets" role="status" data-date="${period}">Loading tickets…</div>`}
  ${calendarPicks(period)}</div></div>`;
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
