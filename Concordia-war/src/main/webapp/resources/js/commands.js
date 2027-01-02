import { signedIn, roleHome, isStaff } from './auth.js';
import { catalogError, retryCatalog } from './data.js';
import { eventCommands } from './discover.js';
import { esc, actions, $, $$, icon, btn, modal, paint, close, topModal } from './ui.js';
import { pages } from './community.js';
import { routes } from './workspace.js';

// Each member destination has one entry, including alternate names for common tasks.
const shortcuts = {
  discover: ['compass', 'explore find events topics kham pha su kien'],
  create: ['circle-plus', 'create new event publish host organize studio ai banner cover photo write tao su kien'],
  tickets: ['ticket', 'tickets attendance QR schedule calendar lich', ['ve', 've cua toi']],
  events: ['calendar-check', 'my events host studio schedule su kien cua toi'],
  drafts: ['file-pen', 'drafts unfinished ban nhap'],
  favorites: ['bookmark', 'favorites bookmarks saved events yeu thich', ['da luu']],
  attendees: ['users', 'guests host studio nguoi tham du'],
  checkin: ['scan-line', 'open QR check in scan code gate door host studio', ['diem danh']],
  hostReports: ['chart-column', 'host studio reports analytics bao cao'],
  games: ['gamepad-2', 'coins rewards daily check in mini games wheel streak thuong tro choi'],
  store: ['gift', 'store vouchers offers coins gifts doi qua'],
  achievements: ['medal', 'badges achievements thanh tich'],
  wallet: ['wallet', 'top up wallet withdraw deposit add funds usd balance transactions money', ['vi', 'vi cua toi', 'nap tien', 'rut tien']],
  notifications: ['bell', 'notices alerts', ['thong bao']],
  profile: ['user-round', 'account settings security profile change password mat khau', ['tai khoan', 'ho so']],
  disputes: ['life-buoy', 'support disputes report cases ho tro khieu nai'],
};
const clean = (s) => s.toLocaleLowerCase('en').normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd');
const normalize = (s) => clean(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const memberSearch = () => document.body.classList.contains('community') && !isStaff();
let recent = [];
document.addEventListener('sessionchange', () => {
  recent = [];
  $('dialog.member-search[open]')?.close();
});

function getCommands() {
  const section = signedIn() ? roleHome().split('/')[0] : location.hash.split('/')[1];
  const workplace = Object.hasOwn(routes, section);
  const group = workplace ? routes[section] : pages;
  const quickActions = !workplace && signedIn()
    ? [{
        group: 'Quick actions',
        name: 'New support request',
        terms: 'help dispute refund report case ho tro hoan tien',
        icon: 'life-buoy',
        go: () => {
          if (document.body.dataset.page === 'disputes') return actions.openDisputeModal();
          document.addEventListener('pagerendered', () => {
            if (document.body.dataset.page === 'disputes' && !topModal()) actions.openDisputeModal();
          }, { once: true });
          actions.navigate('member/disputes');
        },
      }]
    : [];
  const evList = !workplace
    ? eventCommands().map((e) => ({ ...e, group: 'Upcoming events', event: true }))
    : [];
  const navPages = Object.entries(group)
    .filter(([key]) => (workplace || signedIn() || ['discover', 'create'].includes(key)) && key !== 'settings')
    .map(([key, [name, symbol]]) => ({
      key,
      group: workplace ? 'Workspace' : 'Pages',
      name: !workplace && key === 'discover' ? 'Discover' : name,
      icon: workplace ? symbol : shortcuts[key]?.[0] || 'circle',
      terms: workplace ? '' : shortcuts[key]?.[1] || '',
      go: () => actions.navigate((workplace ? section : 'member') + '/' + key),
    }));
  return [
    ...(location.hash === '#/member/create' && signedIn()
      ? [
          {
            group: 'Quick actions',
            name: 'Export event poster',
            terms: 'image png download',
            icon: 'image-down',
            go: () => actions.posterStudio(),
          },
        ]
      : []),
    ...quickActions,
    ...evList,
    ...navPages,
    ...(signedIn()
      ? [
          {
            group: 'Quick actions',
            name: 'Chat with Concordia',
            icon: 'message-circle',
            terms: 'ai chatbot local guide',
            go: () => actions.chat(),
          },
        ]
      : []),
    {
      group: 'Account',
      ...(signedIn()
        ? { name: 'Sign out', icon: 'log-out', exactOnly: true, go: () => actions.signOut() }
        : { name: 'Sign in', icon: 'log-in', terms: workplace ? '' : 'login dang nhap', go: () => actions.auth('login') }),
    },
    { key: 'home', group: 'Pages', name: 'Home', icon: 'house', terms: workplace ? '' : 'trang chu', go: () => actions.home() },
  ];
}
export function mountShortcut() {
  const tools = $('#bar .tools');
  if (!tools) return;
  const member = memberSearch();
  const shortcut = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K';
  const item = btn(
    icon('search', member ? 17 : 15) +
      `<span class="cmd-label">${member ? 'Search' : 'Search events, pages…'}</span><kbd>${shortcut}</kbd>`,
    'commands',
    '',
    member ? 'command-open member-search-open' : 'command-open',
    member
      ? `aria-label="Quick search" aria-haspopup="dialog" aria-keyshortcuts="Control+k Meta+k" title="Quick search (${shortcut})"`
      : 'aria-label="Quick search (Ctrl or Command K)" title="Quick search (Ctrl+K)"',
  );
  tools.insertAdjacentHTML('afterbegin', item);
}
const eventAliases = [
  ['coffee', 'ca phe', 'cafe'],
  ['music', 'am nhac', 'concert', 'ca nhac'],
  ['technology', 'cong nghe', 'tech'],
  ['running', 'chay bo'],
  ['esports', 'gaming', 'the thao dien tu'],
  ['ho chi minh', 'sai gon', 'saigon', 'tphcm', 'hcmc'],
];
function memberOptions() {
  return getCommands().map((item) => {
    const title = normalize(item.name);
    const words = ' ' + normalize([item.name, item.terms].join(' ')) + ' ';
    const aliases = item.event
      ? eventAliases.filter((group) => group.some((word) => words.includes(' ' + word + ' '))).flat()
      : shortcuts[item.key]?.[2] || [];
    return { ...item, title, aliases, keywords: words + aliases.join(' ') + ' ' };
  });
}

function relevance(item, query, parts) {
  // Never sign a member out from a partial or unrelated query followed by Enter.
  if (item.exactOnly) return ['sign out', 'log out', 'logout', 'dang xuat'].includes(query) ? 6 : 0;
  if (item.title === query || (!item.event && item.aliases.includes(query))) return 6;
  if (item.title.startsWith(query)) return 5;
  if (item.title.includes(' ' + query)) return 4;
  const matches = (text) => parts.every((part) =>
    part.length > 2 ? text.includes(part) : (' ' + text).includes(' ' + part));
  if (matches(item.title)) return 3;
  if (!matches(item.keywords)) return 0;
  return item.keywords.includes(' ' + query + ' ') ? 2 : 1;
}

function memberResults(options, scope, text) {
  const query = normalize(text);
  const parts = query.split(' ');
  const found = options
    .filter((o) => scope === 'all' || (scope === 'events') === !!o.event)
    .map((o) => ({ ...o, score: !text ? 1 : query ? relevance(o, query, parts) : 0 }))
    .filter((o) => o.score > 0)
    .sort((a, b) => b.score - a.score);
  const groups = [];
  const add = (group, rows) => {
    if (rows.length) groups.push(rows.map((o) => ({ ...o, group })));
  };
  if (scope === 'all' && !text) {
    const byKey = (key) => found.find((o) => o.key === key);
    const previous = recent.map(byKey).filter(Boolean);
    const suggestions = found.filter((o) => !previous.includes(o));
    const links = signedIn()
      ? ['tickets', 'favorites', 'wallet', 'games', 'create', 'profile', 'notifications']
      : ['discover', 'create', 'home'];
    const quick = links.map(byKey).filter((o) => o && suggestions.includes(o) && o.key !== document.body.dataset.page);
    if (!signedIn()) quick.push(...found.filter((o) => o.group === 'Account'));
    add('Recent', previous);
    add('Upcoming events', suggestions.filter((o) => o.event).slice(0, 3 - previous.length));
    add('Quick links', quick.slice(0, 3));
  } else {
    add('Events', found.filter((o) => o.event));
    add('Shortcuts', found.filter((o) => !o.event));
    groups.sort((a, b) => b[0].score - a[0].score);
  }
  return groups.flat();
}

function memberField() {
  return `<div class="search-line">
    ${icon('search', 22)}
    <input type="text" role="combobox" aria-label="Quick search" aria-controls="matches"
           aria-expanded="true" aria-autocomplete="list" placeholder="Search events or pages"
           autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go">
    <button class="search-clear" type="button" aria-label="Clear search" hidden>${icon('x', 14)}</button>
  </div>
  <div class="search-filters" role="group" aria-label="Filter results">
    <button type="button" data-scope="all" aria-pressed="true">All</button>
    <button type="button" data-scope="events" aria-pressed="false">Events</button>
    <button type="button" data-scope="shortcuts" aria-pressed="false">Shortcuts</button>
  </div>
  <div class="search-alert" role="status" hidden>Events could not be loaded. <button type="button">Retry</button></div>
  <div class="search-alert search-no-events" role="status" hidden>No upcoming events yet.</div>
  <div class="recent-heading" hidden>Recent<button type="button" class="forget-recent" aria-label="Clear recent">Clear</button></div>
  <div id="matches" role="listbox" aria-label="Search results"></div>
  <small class="search-count" role="status"></small>`;
}

function memberRow(o) {
  const place = o.place?.split(',')[0].trim();
  const date = o.date?.replace(/, (\d+:\d+)/, ' at $1');
  const details = o.event
    ? `<small title="${esc(o.place)}"><span>${esc(date)}</span><span class="search-place">${esc(place.length > 3 ? place : o.place)}</span></small>` : '';
  const price = o.cost ? `<span class="search-cost">${esc(o.cost)}</span>` : '';
  return `<span class="search-art${o.event ? ' event-thumb' : ''}">${icon(o.icon, 18)}${o.image || ''}</span>
    <span class="search-copy"><strong${o.event ? ` title="${esc(o.name)}"` : ''}>${esc(o.name)}</strong>${details}${price}</span>`;
}

actions.commands = () => {
  if (topModal()) return;
  const member = memberSearch();
  let options = member ? memberOptions() : getCommands();
  let position = 0, visible = [], scope = 'all';
  const placeholder = Object.hasOwn(routes, document.body.dataset.zone)
    ? 'Search workspace'
    : 'Search events and pages';
  const d = modal(
    'Quick search',
    member ? memberField() :
      `<label class="command-field">${icon('search', 22)}<input aria-label="Quick search" placeholder="${placeholder}" autocomplete="off" role="combobox" aria-expanded="true" aria-controls="matches"></label><div id="matches" role="listbox"></div><small>↑ ↓ Select &nbsp; · &nbsp; Enter Open &nbsp; · &nbsp; Esc Close</small>`,
    member ? 'launcher member-search' : 'launcher',
  );
  const input = $('input', d);
  const list = $('#matches', d);
  const dismiss = $('.modalbar [data-do="close"]', d);
  function highlight(scroll = true) {
    const items = $$('[role=option]', list);
    items.forEach((el, i) => el.setAttribute('aria-selected', String(i === position)));
    if (items[position]) {
      input.setAttribute('aria-activedescendant', items[position].id);
      if (scroll) items[position].scrollIntoView({ block: 'nearest', behavior: 'instant' });
    } else input.removeAttribute('aria-activedescendant');
  }

  function render() {
    const q = input.value.trim();
    if (member) {
      visible = memberResults(options, scope, q);
      list.classList.toggle('browsing', !!q || scope !== 'all');
      dismiss.setAttribute('aria-label', input.value ? 'Cancel search' : 'Close');
      $('.search-clear', d).hidden = !input.value;
      $('.recent-heading', d).hidden = visible[0]?.group !== 'Recent';
      $('.search-count', d).textContent = q || scope !== 'all'
        ? visible.length + (visible.length === 1 ? ' result' : ' results') : '';
      $('.search-alert', d).hidden = !catalogError || scope === 'shortcuts';
      $('.search-no-events', d).hidden = catalogError || !!q || scope !== 'all' || options.some((o) => o.event);
    } else {
      const parts = clean(q).split(/\s+/).filter(Boolean);
      visible = parts.length
        ? options.filter((o) => parts.every((x) => clean(o.name + ' ' + (o.terms || '') + ' ' + (o.group || '')).includes(x)))
        : options.slice(0, 14);
    }
    position = member && !q ? -1 : 0;
    if (!visible.length) {
      list.innerHTML = !member ? '<p class="cmd-empty">No matching events or pages.</p>' :
        catalogError && scope !== 'shortcuts' ? '' :
          `<div class="search-empty" role="presentation">${icon('search-x', 26)}
            <strong>${q ? 'No matches found' : 'No upcoming events yet'}</strong>
            <small>${!q ? 'Check back for new events.' : scope === 'all'
              ? 'Try another event, venue or page.' : 'Try a different keyword or search All.'}</small></div>`;
    } else {
      let lastGroup = '';
      const quickStart = visible.findIndex((o) => o.group === 'Quick links');
      const mixed = q && visible[0].group !== visible.at(-1).group;
      const rows = visible.map((o, i) => {
        const showHeading = !member || mixed || (o.group === 'Upcoming events' && visible[0].group === 'Recent');
        const head = showHeading && o.group && o.group !== lastGroup
          ? `<div class="cmd-group" role="presentation">${esc(o.group)}</div>` : '';
        lastGroup = o.group;
        const row = member ? memberRow(o) :
          icon(o.icon, 16) + '<span>' + esc(o.name) +
          (o.subtitle ? '<small>' + esc(o.subtitle) + '</small>' : '') + '</span>' + icon('corner-down-left', 14);
        return head + `<button type="button" id="choice-${i}" data-choice="${i}" role="option" tabindex="-1">${row}</button>`;
      });
      if (quickStart >= 0) {
        const links = rows.splice(quickStart);
        rows.push(`<div class="quick-links" role="group" aria-label="Quick links">${links.join('')}</div>`);
      }
      list.innerHTML = rows.join('');
    }
    list.scrollTop = 0;
    paint();
    highlight(false);
  }

  function execute(index) {
    const item = visible[index];
    if (!item || !d.open) return;
    if (member && item.key && (signedIn() || item.key !== 'create')) {
      recent = [item.key, ...recent.filter((key) => key !== item.key)].slice(0, 3);
    }
    d.close();
    item.go();
  }
  list.onclick = (event) => {
    const option = event.target.closest('[data-choice]');
    if (option) execute(Number(option.dataset.choice));
  };
  if (member) {
    $('.modalbar h2', d).replaceWith($('.search-line', d));
    dismiss.insertAdjacentHTML('beforeend', '<span>Cancel</span>');
    const viewport = window.visualViewport;
    if (viewport) {
      const fitKeyboard = () => d.style.setProperty('--search-viewport', viewport.height + 'px');
      fitKeyboard();
      viewport.addEventListener('resize', fitKeyboard);
      d.addEventListener('close', () => viewport.removeEventListener('resize', fitKeyboard), { once: true });
    }
    $('.search-alert button', d).onclick = async (e) => {
      const retry = e.currentTarget;
      retry.disabled = true;
      retry.textContent = 'Retrying…';
      await retryCatalog();
      if (!d.open) return;
      retry.textContent = 'Retry';
      retry.disabled = false;
      options = memberOptions();
      render();
      input.focus();
    };
    list.addEventListener('error', (e) => {
      if (e.target.matches('img')) e.target.remove();
    }, true);
    list.onpointermove = (e) => {
      const option = e.target.closest('[data-choice]');
      if (e.pointerType !== 'mouse' || !option || position === Number(option.dataset.choice)) return;
      position = Number(option.dataset.choice);
      highlight(false);
    };
    $('.search-clear', d).onclick = () => {
      input.value = '';
      render();
      input.focus();
    };
    $('.forget-recent', d).onclick = () => {
      recent = [];
      render();
      input.focus();
    };
    const tabs = $$('[data-scope]', d);
    tabs.forEach((tab, index) => {
      tab.onclick = () => {
        scope = tab.dataset.scope;
        tab.parentElement.style.setProperty('--selection', index);
        input.placeholder = { all: 'Search events or pages', events: 'Search events or places', shortcuts: 'Search shortcuts' }[scope];
        tabs.forEach((el) => el.setAttribute('aria-pressed', String(el === tab)));
        render();
        input.focus();
      };
    });
  }
  input.oninput = render;
  input.onkeydown = (e) => {
    if (e.isComposing || !visible.length) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      execute(position);
    }
    const horizontal = member && !input.value && ['ArrowLeft', 'ArrowRight'].includes(e.key) &&
      $('.quick-links [aria-selected="true"]', list);
    if (horizontal || ['ArrowUp', 'ArrowDown'].includes(e.key)) {
      e.preventDefault();
      const step = e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 1;
      if (horizontal) {
        const count = $$('.quick-links [role="option"]', list).length;
        const start = visible.length - count;
        position = start + (position - start + step + count) % count;
      } else {
        position = position < 0 ? (step > 0 ? 0 : visible.length - 1) :
          (position + step + visible.length) % visible.length;
      }
      highlight();
    }
  };
  render();
  input.focus();
};
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    if (e.repeat || e.isComposing || !$('#bar .command-open')) return;
    if (topModal()?.matches('.launcher')) close();
    else actions.commands();
  }
});
