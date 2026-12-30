import { checkoutPage, startCheckout } from './checkout.js';
import { request } from './gateway.js';
import { loadCatalog, setCapabilities } from './data.js';
import { replaceTypes } from './categories.js';
import { replaceFavorites } from './collection.js';
import { restoreSession } from './auth.js';
import { loadBalance } from './home-sections.js';
import { mountRecords } from './records.js';
import { hydrateForms } from './workflows.js';
import { mountOperations } from './operations.js';
import './interaction.js';
import { wire, actions, btn, ib, esc, $, $$, assignIds, empty } from './ui.js';
import { mountShortcut } from './commands.js';
import { rememberDraft } from './host.js';
import { apply } from './appearance.js';
import { initMotion, animateView } from './motion.js';

import { details, mountDetails } from './discover.js';
import { home as front, mountHome } from './landing.js';
import { workspace, patchWorkspace, routes } from './workspace.js';
import { memberPage, memberBar, syncMemberBar, patchMemberPage, mountMember, pages as memberPages } from './community.js';
import './ai-assistant.js';
import { accountControl, signedIn, roleHome, isStaff } from './auth.js';

let lastPage,
  lastBarKey = null,
  discoverY = 0;
history.scrollRestoration = 'manual';
function requiresMember(path) {
  const [section, page] = path.split('/');
  return section === 'member' && page !== 'discover' && Object.hasOwn(memberPages, page);
}
function promptMember(path) {
  if (signedIn() || !requiresMember(path)) return false;
  actions.auth('login', '@member:' + path);
  return true;
}
document.addEventListener(
  'click',
  (event) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.ctrlKey ||
      event.shiftKey ||
      event.metaKey ||
      event.altKey
    )
      return;
    const link = event.target.closest('a[href^="#/member/"]');
    if (link && promptMember(link.hash.slice(2))) event.preventDefault();
  },
  true,
);
function render(event) {
  if (event?.type !== 'sessionchange') rememberDraft();
  $$('dialog[open]:not(.talk-panel)').forEach((d) => d.close());
  let [section, page] = location.hash.slice(1).replace(/^\//, '').split('/');
  if (lastPage === 'discover') discoverY = scrollY;
  const purchase = ['checkout', 'receipt'].includes(section);
  const detail = section === 'events' || purchase;
  let key = '';
  try {
    key = decodeURIComponent(page || '');
  } catch {}
  if (section === 'discover') {
    section = 'member';
    page = 'discover';
  }
  const entry = section === 'login' || section === 'register' ? section : null;
  if (entry) {
    section = '';
    history.replaceState(null, '', '#/');
  }
  if (section === 'host' && page === 'events' && location.hash.endsWith('/new')) {
    section = 'member';
    page = 'create';
  }
  if (section === 'host' && page === 'edit') {
    section = 'member';
    page = 'create';
  }
  if (section === 'host') {
    const old = {
      events: 'events',
      attendees: 'attendees',
      checkin: 'checkin',
      wallet: 'wallet',
      store: 'store',
      profile: 'profile',
    };
    page = Object.hasOwn(old, page) ? old[page] : 'events';
    section = 'member';
    history.replaceState(null, '', '#/member/' + page);
  }
  if (signedIn() && Object.hasOwn(routes, section) && roleHome().split('/')[0] !== section) {
    [section, page] = roleHome().split('/');
    history.replaceState(null, '', '#/' + roleHome());
  }
  if (signedIn() && section === 'member' && page !== 'discover' && !roleHome().startsWith('member/')) {
    [section, page] = roleHome().split('/');
    history.replaceState(null, '', '#/' + roleHome());
  }
  if (section === 'admin' && ['games', 'milestones', 'inventory'].includes(page)) {
    page = 'policies';
    history.replaceState(null, '', '#/admin/policies');
  }
  const intent =
    !signedIn() && section === 'member' && requiresMember('member/' + page)
      ? location.hash.startsWith('#/host/edit/')
        ? location.hash.slice(2)
        : location.hash.startsWith('#/member/')
          ? location.hash.slice(2)
          : 'member/' + page
      : null;
  if (intent) {
    section = '';
    page = '';
    history.replaceState(null, '', '#/');
  }
  const member = section === 'member';
  document.body.classList.toggle('staff', Object.hasOwn(routes, section));
  document.body.classList.toggle('community', member || detail || !section || section === 'main');
  const home = !section || section === 'main';
  const pages = member ? memberPages : Object.hasOwn(routes, section) ? routes[section] : null;
  const id = detail ? (purchase ? section : 'detail') : page || (pages && Object.keys(pages)[0]);
  const denyStaff = Object.hasOwn(routes, section) && !signedIn();
  const valid = pages && Object.hasOwn(pages, id);
  document.title =
    (home ? 'Live Events & Experiences' : detail ? 'Event details' : valid ? pages[id][0] : 'Page not found') +
    ' · Concordia';
  const barKind = member || home || detail ? 'community' : 'staff:' + section;
  const barKey = barKind + '|' + (signedIn() ? roleHome().split('/')[0] : 'guest');
  if (barKey !== lastBarKey || !$('#bar').children.length) {
    $('#bar').innerHTML =
      member || home || detail
        ? memberBar(home ? 'home' : id, !signedIn())
        : ib('menu', 'Open navigation', 'menu', '', 'mobile') +
          `<div class="staff-bar-title"><span class="staff-role-pill" data-role="${section}">${section === 'admin' ? 'Platform Management' : 'Moderator'}</span><span class="staff-crumb-sep">/</span><span class="staff-crumb"></span></div>
          <div class="tools">${accountControl('staff-signout')}</div>`;
    mountShortcut();
    if (signedIn()) {
      const tools = $('#bar .tools');
      tools?.insertAdjacentHTML(
        'afterbegin',
        ib('message-circle', 'Chat with Concordia', 'chat', '', 'guide-entry'),
      );
    }
    lastBarKey = barKey;
  }
  const crumb = $('#bar .staff-crumb');
  if (crumb) crumb.textContent = valid ? pages[id][0] : '';
  document.body.dataset.session = signedIn() ? roleHome().split('/')[0] : 'guest';
  document.body.dataset.zone = home ? 'public' : member ? 'member' : section;
  document.body.dataset.page = home ? 'home' : id;
  if ($('#orb')) $('#orb').hidden = !signedIn();
  toggleMenu(false);
  syncMemberBar(home ? 'home' : id, signedIn());

  const canPatchMember = member && valid && id !== 'discover' && signedIn();
  const canPatchStaff = !member && !home && !detail && valid && !denyStaff && Object.hasOwn(routes, section);
  const patched =
    (canPatchMember && patchMemberPage(id)) || (canPatchStaff && patchWorkspace(section, id));
  if (!patched) {
    $('#main').innerHTML = home
      ? front()
      : purchase
        ? checkoutPage(key, section === 'receipt')
        : detail
          ? details(key)
          : valid
            ? member
              ? memberPage(id)
              : denyStaff
                ? `<div class="sheet"><h1>Staff sign-in required</h1>${btn('Sign in', 'auth', 'login', 'primary')}</div>`
                : workspace(section, id)
            : empty('Page not found', 'Select Concordia to return home.');
  }
  actions.creator = () =>
    isStaff()
      ? actions.navigate(roleHome())
      : signedIn()
        ? actions.navigate('member/create')
        : actions.auth('login', '@create');
  if (member && valid) {
    mountMember(id);
  }
  if (home) {
    mountHome();
  }
  if ((member || home) && signedIn() && roleHome().startsWith('member/')) loadBalance();
  if (detail && !purchase) mountDetails(key);
  if (section === 'checkout') startCheckout(key);
  mountOperations();
  mountRecords();
  hydrateForms();
  if (denyStaff && valid) actions.auth('login');
  else if (intent) actions.auth('login', '@member:' + intent);
  else if (entry && !signedIn()) actions.auth(entry);

  apply();
  assignIds(patched ? $('.member-body, .workspace .content') || $('#main') : document);
  document.dispatchEvent(new Event('pagerendered'));
  const changedPage = lastPage !== document.body.dataset.page;
  lastPage = document.body.dataset.page;
  const targetY = lastPage === 'discover' ? discoverY : 0;
  if (window.scrollY !== targetY) window.scrollTo({ top: targetY, behavior: 'instant' });
  animateView($('#main'), changedPage);
  const tab = $('.section-switcher [aria-current], .page-heading nav [aria-current],aside .current');
  if (tab) {
    const nav = tab.parentElement;
    if (nav.scrollWidth > nav.clientWidth)
      nav.scrollLeft = tab.offsetLeft - (nav.clientWidth - tab.offsetWidth) / 2;
  }
}
actions.render = render;
actions.navigate = (path) => {
  if (!promptMember(path)) location.hash = '/' + path;
};
actions.home = () => {
  if (!location.hash || location.hash === '#/') window.scrollTo(0, 0);
  else actions.navigate('');
};

let firstSession = true;
document.addEventListener('sessionchange', async (e) => {
  lastBarKey = null;
  if (!firstSession) {
    replaceFavorites([]);
    await refreshCatalog();
  }
  firstSession = false;
  render(e);
});
function toggleMenu(open) {
  $('#bar [data-do=menu]')?.setAttribute('aria-controls', 'staff-nav');
  const hadFocus = $('#staff-nav')?.contains(document.activeElement);
  document.body.classList.toggle('menu-open', open);
  document.querySelectorAll('#bar,.workspace .content,#orb,.skip').forEach((node) => (node.inert = open));
  if (open) $('#staff-nav [data-do=menu]')?.focus({ preventScroll: true });
  else if (hadFocus) $('#bar [data-do=menu]')?.focus({ preventScroll: true });
  $('#bar [data-do=menu]')?.setAttribute('aria-expanded', String(open));
}
matchMedia('(max-width:800px)').addEventListener('change', () => toggleMenu(false));
actions.menu = () => toggleMenu(!document.body.classList.contains('menu-open'));
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && document.body.classList.contains('menu-open')) {
    toggleMenu(false);
    $('#bar [data-do=menu]')?.focus();
  }
});
document.addEventListener('pointerdown', (e) => {
  if (document.body.classList.contains('menu-open') && !e.target.closest('aside,[data-do=menu]'))
    toggleMenu(false);
});

wire();
initMotion();
$('.skip').addEventListener('click', (e) => {
  e.preventDefault();
  $('#main').focus();
});
document.addEventListener('click', (e) => {
  if (
    document.body.classList.contains('menu-open') &&
    !e.target.closest('[data-do=menu]') &&
    (!e.target.closest('aside') || e.target.closest('aside nav a'))
  )
    toggleMenu(false);
});
$('#orb').title = 'Chat with Concordia';
$('#orb').dataset.art = 'chat';
$('#orb').innerHTML = '<span data-emblem></span>';

async function refreshCatalog() {
  await loadCatalog(async (current) => {
    const data = await request('catalog.list');
    if (!current()) return;
    setCapabilities(data.extended);
    replaceTypes(data.categories);
    replaceFavorites(data.favorites);
    return data.events;
  });
}
document.addEventListener('catalogdirty', refreshCatalog);
document.addEventListener(
  'expiredsession',
  () => {
    if (signedIn()) location.reload();
  },
  { once: true },
);
// Start the largest image while the live catalog and account are being resolved.
if (['', '#/', '#/main'].includes(location.hash)) {
  $('#main').innerHTML = '<div class="home-opening" role="status">Loading events…</div>';
  const cover = $('#home-hero')?.content.querySelector('.showcase-art .is-current');
  if (cover) {
    const preload = document.createElement('link');
    preload.rel = 'preload';
    preload.as = 'image';
    preload.fetchPriority = 'high';
    preload.href = cover.getAttribute('src');
    document.head.append(preload);
  }
}
await refreshCatalog();
try {
  await restoreSession();
} catch {
  render();
}
window.addEventListener('hashchange', render);
