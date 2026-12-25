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
import { wire, actions, btn, ib, $, $$, assignIds, empty } from './ui.js';
import { mountShortcut } from './commands.js';
import { rememberDraft } from './host.js';
import { apply } from './appearance.js';

import { details, mountDetails } from './discover.js';
import { home as front, mountHome } from './landing.js';
import { workspace, routes } from './workspace.js';
import { memberPage, memberBar, mountMember, pages as memberPages } from './community.js';
import './ai-assistant.js';
import { accountControl, signedIn, roleHome } from './auth.js';

let lastPage,
  discoverY = 0;
history.scrollRestoration = 'manual';
let sound = false,
  audio;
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
  $$('dialog[open]').forEach((d) => d.close());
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
    (home ? 'Events in Can Tho' : detail ? 'Event details' : valid ? pages[id][0] : 'Page not found') +
    ' · Concordia';
  $('#bar').innerHTML =
    member || home || detail
      ? memberBar(home ? 'home' : id, !signedIn(), sound)
      : ib('menu', 'Open navigation', 'menu', '', 'mobile') +
        `<span class="staff-name">${section === 'admin' ? 'Management' : 'Moderator'} workspace</span>
        <div class="tools">${ib('audio-lines', 'Sound', 'sound', '', sound ? 'active' : 'plain')}${accountControl()}</div>`;
  document.body.dataset.session = signedIn() ? roleHome().split('/')[0] : 'guest';
  document.body.dataset.zone = home ? 'public' : member ? 'member' : section;
  document.body.dataset.page = home ? 'home' : id;
  if ($('#orb')) $('#orb').hidden = !signedIn();
  toggleMenu(false);
  mountShortcut();
  if (!home && signedIn()) {
    const tools = $('#bar .tools');
    tools?.insertAdjacentHTML(
      'afterbegin',
      ib('message-circle', 'Chat with Concordia', 'chat', '', 'guide-entry'),
    );
  }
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
  actions.creator = () => (signedIn() ? actions.navigate('member/create') : actions.auth('login', '@create'));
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
  assignIds();
  document.dispatchEvent(new Event('pagerendered'));
  lastPage = document.body.dataset.page;
  window.scrollTo({ top: lastPage === 'discover' ? discoverY : 0, behavior: 'instant' });
  const tab = $('.page-heading nav [aria-current],aside .current');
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

actions.sound = (_, b) => {
  sound = !sound;
  b.classList.toggle('active', sound);
  b.setAttribute('aria-pressed', String(sound));
};
wire();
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
document.addEventListener('click', (e) => {
  if (!sound || !e.target.closest('button') || !window.AudioContext) return;
  audio ??= new AudioContext();
  const tone = audio.createOscillator(),
    gain = audio.createGain();
  tone.frequency.value = 660;
  gain.gain.setValueAtTime(0.045, audio.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.2);
  tone.connect(gain).connect(audio.destination);
  tone.start();
  tone.stop(audio.currentTime + 0.21);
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
await refreshCatalog();
try {
  await restoreSession();
} catch {
  render();
}
window.addEventListener('hashchange', render);
