import { mountRewards, mountAchievements } from './rewards.js';
import { accountControl, signedIn, roleHome, isStaff, roleLabel, authTab } from './auth.js';
import { loadTickets, cachedTicketsHtml } from './admission.js';
import { peekProfile } from './home-sections.js';

import { showDrafts, syncDraftCount } from './drafts.js';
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
  drafts: ['Drafts', draftsPage],
  favorites: ['Saved', savedEvents],
  checkin: ['QR check-in', ops],
  attendees: ['Attendees', attendees],
  create: ['Create event', creator],
  games: ['Rewards', games],
  store: ['Redeem', store],
  achievements: ['Achievements', achievements],
  settings: ['Profile', profile],
  notifications: ['Notifications', notices],
  profile: ['Profile', profile],
  wallet: ['My wallet', wallet],
  disputes: ['My cases', disputes],
};
const memberGroups = [
  { key: 'calendar', title: 'My calendar', pages: ['tickets'] },
  { key: 'events', title: 'My events', pages: ['events', 'drafts', 'attendees', 'checkin', 'hostReports'] },
  { key: 'studio', title: 'Create Event', pages: ['create'] },
  { key: 'rewards', title: 'Rewards', pages: ['games', 'store', 'achievements'] },
  {
    key: 'account',
    title: 'My account',
    pages: ['profile', 'wallet', 'favorites', 'notifications', 'disputes', 'settings'],
  },
];
const topNavGroup = (page) => {
  if (page === 'home') return 'home';
  if (page === 'tickets') return 'calendar';
  if (['events', 'drafts', 'attendees', 'checkin', 'hostReports'].includes(page)) return 'events';
  if (page === 'create') return 'studio';
  if (['games', 'store', 'achievements'].includes(page)) return 'rewards';
  return '';
};
const isAccountPage = (page) =>
  ['profile', 'favorites', 'wallet', 'notifications', 'disputes', 'settings'].includes(page);
const pageIcons = {
  tickets: 'ticket',
  create: 'plus',
  hostReports: 'chart-column',
  events: 'calendar-plus',
  drafts: 'file-pen',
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
  const memberNav = !guest && !staff;
  return `<a href="#/" class="brand"><span class="mark"></span>Concordia</a>
  <nav class="main-nav" aria-label="Main">
    <a href="#/member/discover" ${page === 'discover' ? 'aria-current="page"' : page === 'detail' ? 'aria-current="location"' : ''}>${icon('compass', 19)}Discover</a>
    ${
      staff
        ? `<a href="#/${roleHome()}" class="staff-return-link">${icon('layout-dashboard', 16)}<span>Workspace</span></a>`
        : memberNav
          ? `<a href="#/member/tickets" data-nav="calendar" aria-label="My tickets">${icon('ticket', 19)}<span><span class="nav-extra">My </span>tickets</span></a>
             <a href="#/member/events" data-nav="events" aria-label="My events">${icon('calendar-days', 19)}<span><span class="nav-extra">My </span>events</span></a>
             <a href="#/member/create" data-nav="studio" aria-label="Create event">${icon('circle-plus', 19)}<span>Create<span class="nav-extra"> event</span></span></a>
             <a href="#/member/games" data-nav="rewards">${icon('gift', 19)}Rewards</a>`
          : btn('Create event', 'creator', '', 'plain create-entry')
    }
  </nav>
  <div class="tools">
    ${
      staff
        ? `<span class="staff-preview-pill" title="Read-only preview of public pages">${icon('eye', 14)}<span>${esc(roleLabel())} · Read-only</span></span>${accountControl('staff-signout')}`
        : guest
          ? `<div class="account-actions" data-active="${authTab()}" role="group" aria-label="Account">${btn('Sign in', 'auth', 'login', 'login-link')}${btn('Sign up', 'auth', 'register', 'register-link')}</div>`
          : `<details id="me" class="account-dropdown"><summary class="round account-avatar" aria-label="Profile and account" title="Profile &amp; account" ${isAccountPage(page) ? 'aria-current="page"' : ''}>${peekProfile()?.avatarUrl ? `<img src="${esc(peekProfile().avatarUrl)}" alt="">` : icon('user-round', 20)}</summary><div class="account-menu" role="menu">
        <div class="account-menu-head" id="menu-user-head"><strong>${esc(peekProfile()?.fullName || peekProfile()?.username || 'Member')}</strong><small>${peekProfile()?.username ? '@' + esc(peekProfile().username) : 'Concordia'}</small></div>
        <hr class="account-menu-sep">
        ${link('profile', icon('user-round', 14) + '<span>Profile</span>', page === 'profile')}
        ${link('wallet', icon('wallet', 14) + '<span>My wallet</span>', page === 'wallet')}
        ${link('favorites', icon('bookmark', 14) + '<span>Saved</span>', page === 'favorites')}
        ${link('notifications', icon('bell', 14) + '<span>Notifications</span>', page === 'notifications')}
        ${link('disputes', icon('life-buoy', 14) + '<span>My cases</span>', page === 'disputes')}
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
function sectionSwitcherHtml(group, activeId) {
  const labels = {
    events: 'Events',
    drafts: 'Drafts',
    attendees: 'Attendees',
    checkin: 'QR check-in',
    hostReports: 'Reports',
    games: 'Mini-games',
    store: 'Redeem',
    achievements: 'Achievements',
  };
  const compact = { attendees: 'Guests', checkin: 'Check-in' };
  return `<nav class="seg-tabs section-switcher" aria-label="${group.title}">${group.pages
    .map((k) => {
      const label = labels[k] || pages[k][0];
      const name = compact[k]
        ? `<span class="nav-extra">${label}</span><span class="nav-short">${compact[k]}</span>`
        : `<span>${label}</span>`;
      return `<a href="#/member/${k}" ${compact[k] ? `aria-label="${label}"` : ''} ${activeId === k ? 'aria-current="page"' : ''}>${name}</a>`;
    })
    .join('')}</nav>`;
}
function memberHeaderCta(id) {
  const g = groupFor(id);
  if (['events', 'rewards'].includes(g.key) && g.pages.length > 1) return sectionSwitcherHtml(g, id);
  if (id === 'disputes') return btn('New request', 'openDisputeModal', '', 'primary');
  if (id === 'favorites') return btn('Export calendar', 'exportSaved', '', 'outline');
  return '';
}
function memberBodyHtml(id) {
  return `${id === 'create' ? '' : pageHeader(pages[id][0], '', memberHeaderCta(id))}<div class="member-view stack">${pages[id][1](id)}</div>`;
}
export function memberPage(id) {
  if (id === 'discover') return landing();
  if (!signedIn() && id !== 'tickets')
    return `<div class="sheet">${pageHeader(pages[id][0], 'Sign in to continue.')}<div>${btn('Sign in', 'auth', 'login', 'primary')}</div></div>`;

  return `<div class="member-page page-${id}">
    <div class="member-body stack" data-group="${groupFor(id).key}">${memberBodyHtml(id)}</div>
  </div>`;
}
export function patchMemberPage(id) {
  const shell = $('#main > .member-page');
  if (!shell) return false;
  const subnav = shell.querySelector(':scope > .member-subnav');
  const body = shell.querySelector(':scope > .member-body');
  if (!body) return false;
  if (subnav) subnav.remove();

  const nextGroup = groupFor(id).key;
  const sameGroup =
    id !== 'create' &&
    ['events', 'rewards'].includes(nextGroup) &&
    body.dataset.group === nextGroup &&
    body.querySelector(':scope > .desk-title .section-switcher') &&
    body.querySelector(':scope > .member-view');

  shell.className = `member-page page-${id}`;
  if (sameGroup) {
    const h1 = body.querySelector(':scope > .desk-title h1');
    if (h1) h1.textContent = pages[id][0];
    const switcher = body.querySelector(':scope > .desk-title .section-switcher');
    for (const a of $$(':scope > a', switcher)) {
      if (a.getAttribute('href') === '#/member/' + id) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    }
    const view = body.querySelector(':scope > .member-view');
    view.innerHTML = pages[id][1](id);
    return true;
  }

  body.dataset.group = nextGroup;
  body.innerHTML = memberBodyHtml(id);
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
  day = null,
  ticketScope = 'UPCOMING';
function monthView() {
  const y = month.getFullYear(),
    m = month.getMonth(),
    len = new Date(y, m + 1, 0).getDate(),
    counts = monthCounts(y, m, len);
  return `<div class="between">${ib('chevron-left', 'Previous month', 'month', -1)}<strong>${month.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</strong>${ib('chevron-right', 'Next month', 'month', 1)}</div><div class="date-grid">${['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((n) => '<small>' + n + '</small>').join('')}${'<span></span>'.repeat((month.getDay() + 6) % 7)}${Array.from({ length: len }, (_, i) => btn('<span>' + (i + 1) + '</span>' + (counts[i] ? '<b>' + counts[i] + '</b>' : ''), 'day', i + 1, new Date(y, m, i + 1).toDateString() === today.toDateString() ? 'today' : '', `aria-label="${i + 1}, ${counts[i]} public events" aria-pressed="${day === i + 1}"`)).join('')}</div>`;
}
function draftsPage() {
  return `<div class="host-desk">
    <section class="panel host-drafts-panel">
      <div class="panel-head-row">
        <div>
          <h2>Saved drafts</h2>
          <p class="cc-muted" style="margin:4px 0 0">Stored locally in this browser. Save multiple event drafts and resume any time.</p>
        </div>
        ${btn('New draft', 'loadDraft', 'new', 'primary')}
      </div>
      <div class="draft-index"><p class="cc-muted">Checking local drafts…</p></div>
    </section>
  </div>`;
}
function schedule(id) {
  const hosting = id === 'events';
  const selected = day && new Date(month.getFullYear(), month.getMonth(), day);
  const date = selected && selected.toLocaleDateString('sv-SE');
  if (hosting)
    return `<div class="host-desk">
    <div class="host-command-bar panel">
      <div class="host-command-left">
        <span class="host-command-label">Paid Host</span>
        <div id="host-verification" role="status"><span class="cc-skel" style="width:160px;height:24px;border-radius:99px"></span></div>
      </div>
      <div class="host-command-right">
        <a class="host-create-cta" href="#/member/create">New event</a>
      </div>
    </div>
    <section class="panel host-events-panel"><div class="panel-head-row"><h2>Hosted events</h2></div><div id="hosted-list"><div class="cc-skel-card" aria-label="Loading hosted events"></div></div></section>
    </div>`;
  const period =
    ticketScope === 'UPCOMING' && !day
      ? 'UPCOMING'
      : date || month.getFullYear() + '-' + String(month.getMonth() + 1).padStart(2, '0');
  const monthLabel = month.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const titleLabel =
    period === 'UPCOMING'
      ? 'Upcoming passes'
      : day
        ? new Date(month.getFullYear(), month.getMonth(), day || 1).toLocaleDateString('en-US', {
            month: 'long',
            day: 'numeric',
            year: 'numeric',
          })
        : 'Monthly passes';
  const monthStepper =
    period !== 'UPCOMING'
      ? `<div class="ticket-month-nav" role="group" aria-label="Choose month">
          ${ib('chevron-left', 'Previous month', 'month', -1, 'month-step')}
          <span class="ticket-month-label">${esc(monthLabel)}</span>
          ${ib('chevron-right', 'Next month', 'month', 1, 'month-step')}
          ${btn('Today', 'today', '', 'outline month-today')}
        </div>`
      : '';
  return `<div class="agenda tickets-workspace">
    <div class="tickets-toolbar">
      <div class="tickets-toolbar-left">
        <h2 id="dateTitle">${esc(titleLabel)}</h2>
        ${monthStepper}
      </div>
      <div class="tickets-toolbar-right">
        <div class="smart-search ticket-quick-search">${icon('search', 14)}<input type="search" name="ticketSearch" aria-label="Filter passes" placeholder="Filter passes"></div>
        <div class="seg-tabs ticket-scope-tabs" role="tablist" aria-label="Ticket period">
          ${btn('Upcoming', 'ticketScope', 'UPCOMING', '', `role="tab" aria-selected="${period === 'UPCOMING'}"`)}
          ${btn('By month', 'ticketScope', 'MONTH', '', `role="tab" aria-selected="${period !== 'UPCOMING'}"`)}
        </div>
      </div>
    </div>
    <div id="my-tickets" role="status" data-date="${period}">${cachedTicketsHtml(period)}</div>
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
actions.ticketScope = (mode) => {
  ticketScope = mode === 'UPCOMING' ? 'UPCOMING' : 'MONTH';
  if (ticketScope === 'UPCOMING') day = null;
  redrawCalendar();
};
actions.month = (i) => {
  day = null;
  ticketScope = 'MONTH';
  month.setMonth(month.getMonth() + Number(i));
  redrawCalendar();
};
actions.today = () => {
  month = new Date(today.getFullYear(), today.getMonth(), 1);
  day = today.getDate();
  ticketScope = 'MONTH';
  redrawCalendar();
};
actions.day = (i) => {
  day = day === +i ? null : +i;
  ticketScope = day ? 'MONTH' : 'UPCOMING';
  redrawCalendar();
};
function compactHostActions(root) {
  if (!root?.isConnected) return;
  for (const box of $$('tbody .cell-actions', root)) {
    if (box.dataset.compacted === '1') continue;
    const buttons = [...box.querySelectorAll(':scope > button')];
    if (buttons.length <= 3) {
      box.dataset.compacted = '1';
      continue;
    }
    box.dataset.compacted = '1';
    // Keep up to 2 direct actions visible (prioritize Requests if present, plus Guests & Check-in)
    const reqBtn = buttons.find((b) => b.dataset.do === 'viewRequests');
    const guestsBtn = buttons.find((b) => b.dataset.id?.startsWith('attendees:'));
    const checkinBtn = buttons.find((b) => b.dataset.id?.startsWith('checkin:'));
    const visible = [];
    if (guestsBtn) visible.push(guestsBtn);
    if (reqBtn) visible.push(reqBtn);
    else if (checkinBtn) visible.push(checkinBtn);
    const overflow = buttons.filter((b) => !visible.includes(b));
    if (!overflow.length) continue;
    const details = document.createElement('details');
    details.className = 'row-actions-menu';
    details.innerHTML = `<summary class="outline tool-mini-btn" aria-label="More event actions">More ${icon('chevron-down', 13)}</summary><div class="row-actions-pop" role="menu"></div>`;
    const pop = $('.row-actions-pop', details);
    for (const b of overflow) {
      b.classList.add('row-menu-item');
      pop.append(b);
    }
    box.append(details);
    paint();
  }
}
document.addEventListener('click', (e) => {
  for (const m of $$('.row-actions-menu[open]')) {
    if (!m.contains(e.target) || e.target.closest('.row-actions-pop button')) m.open = false;
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') $$('.row-actions-menu[open]').forEach((m) => (m.open = false));
});
let hostObserver = null;
function watchHostedTable() {
  hostObserver?.disconnect();
  const list = $('#hosted-list');
  if (!list) return;
  compactHostActions(list);
  hostObserver = new MutationObserver(() => compactHostActions(list));
  hostObserver.observe(list, { childList: true, subtree: true });
}
export function mountMember(id) {
  if (id !== 'discover' && !signedIn()) return;
  mountAccount(id);
  loadTickets();
  if (id === 'store') mountRewards();
  if (id === 'achievements') mountAchievements();
  if (id === 'disputes' && $('#requests')) mountRequests();
  if (id === 'create' && $('[data-form=event]')) mountCreator();
  if (id === 'events') {
    watchHostedTable();
  }
  if (id === 'drafts') {
    if ($('.draft-index')) showDrafts($('.draft-index'));
  }
  if (['events', 'drafts', 'attendees', 'checkin', 'hostReports'].includes(id)) {
    syncDraftCount();
  }
  if (id === 'discover') mountLanding();
}
