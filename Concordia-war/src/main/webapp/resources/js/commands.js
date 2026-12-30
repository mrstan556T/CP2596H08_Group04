import { signedIn, roleHome } from './auth.js';
import { eventCommands } from './discover.js';
import { esc, actions, $, $$, icon, btn, modal, paint, close, topModal } from './ui.js';
import { pages } from './community.js';
import { routes } from './workspace.js';

const shortcuts = {
  discover: ['compass', 'find events topics'],
  create: ['plus', 'organize AI write cover photo'],
  tickets: ['calendar-days', 'tickets attendance QR schedule'],
  events: ['calendar-check', 'my events host schedule'],
  favorites: ['heart', 'favorites saved'],
  attendees: ['users', 'guests host'],
  checkin: ['scan-line', 'scan code host'],
  games: ['dices', 'coins rewards games wheel daily check-in'],
  store: ['gift', 'vouchers offers coins gifts'],
  achievements: ['medal', 'badges achievements'],
  wallet: ['wallet', 'withdraw deposit transactions money'],
  settings: ['settings', 'account security alerts'],
  notifications: ['bell', 'notices'],
  profile: ['user', 'profile settings change password'],
  disputes: ['life-buoy', 'support disputes report'],
};
const clean = (s) => s.toLocaleLowerCase('en').normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd');
let position = 0,
  visible = [];
function getCommands() {
  const section = signedIn() ? roleHome().split('/')[0] : location.hash.split('/')[1];
  const workplace = Object.hasOwn(routes, section);
  const group = workplace ? routes[section] : pages;
  const quickActions = !workplace && signedIn()
    ? [
        {
          group: 'Quick actions',
          name: 'Create new event',
          terms: 'host publish organize studio ai banner',
          icon: 'plus-circle',
          subtitle: 'Event studio',
          go: () => actions.navigate('member/create'),
        },
        {
          group: 'Quick actions',
          name: 'Top up wallet',
          terms: 'deposit add funds usd balance',
          icon: 'wallet',
          subtitle: 'Simulated USD',
          go: () => actions.navigate('member/wallet'),
        },
        {
          group: 'Quick actions',
          name: 'Daily check-in & mini-games',
          terms: 'coins streak rewards wheel',
          icon: 'coins',
          subtitle: 'Earn coins',
          go: () => actions.navigate('member/games'),
        },
        {
          group: 'Quick actions',
          name: 'Open QR check-in',
          terms: 'scan gate door tickets host',
          icon: 'scan-line',
          subtitle: 'Host tools',
          go: () => actions.navigate('member/checkin'),
        },
        {
          group: 'Quick actions',
          name: 'New support request',
          terms: 'help dispute refund report case',
          icon: 'life-buoy',
          subtitle: 'Support',
          go: () => {
            actions.navigate('member/disputes');
            setTimeout(() => actions.openDisputeModal?.(), 200);
          },
        },
      ]
    : [];
  const evList = !workplace
    ? eventCommands().map((e) => ({ ...e, group: 'Upcoming events' }))
    : [];
  const navPages = Object.entries(group)
    .filter(([key]) => (workplace || signedIn() || ['discover', 'create'].includes(key)) && key !== 'settings')
    .map(([key, [name, symbol]]) => ({
      group: workplace ? 'Workspace' : 'Pages',
      name:
        !workplace && ['events', 'attendees', 'checkin', 'hostReports'].includes(key)
          ? 'Host Studio · ' + name
          : name,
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
        ? { name: 'Sign out', icon: 'log-out', go: () => actions.signOut() }
        : { name: 'Sign in', icon: 'log-in', go: () => actions.auth('login') }),
    },
    { group: 'Pages', name: 'Home', icon: 'house', go: () => actions.home() },
  ];
}
export function mountShortcut() {
  const tools = $('#bar .tools');
  if (!tools) return;
  const item = btn(
    icon('search', 15) + '<span class="cmd-label">Search events, pages…</span><kbd>Ctrl K</kbd>',
    'commands',
    '',
    'command-open',
    'aria-label="Quick search (Ctrl or Command K)" title="Quick search (Ctrl+K)"',
  );
  tools.insertAdjacentHTML('afterbegin', item);
  if (/Mac|iPhone|iPad/.test(navigator.platform)) $('.command-open kbd').textContent = '⌘K';
}
actions.commands = () => {
  if (topModal()) return;
  const options = getCommands();
  const placeholder = Object.hasOwn(routes, document.body.dataset.zone)
    ? 'Search workspace'
    : 'Search events and pages';
  const d = modal(
    'Quick search',
    `<label class="command-field">${icon('search', 22)}<input aria-label="Quick search" placeholder="${placeholder}" autocomplete="off" role="combobox" aria-expanded="true" aria-controls="matches"></label><div id="matches" role="listbox"></div><small>↑ ↓ Select &nbsp; · &nbsp; Enter Open &nbsp; · &nbsp; Esc Close</small>`,
    'launcher',
  );
  const input = $('input', d),
    list = $('#matches', d);
  function highlight() {
    const items = $$('button', list);
    items.forEach((el, i) => el.setAttribute('aria-selected', String(i === position)));
    if (items[position]) {
      input.setAttribute('aria-activedescendant', items[position].id);
      items[position].scrollIntoView({ block: 'nearest', behavior: 'instant' });
    } else input.removeAttribute('aria-activedescendant');
  }
  input.oninput = () => {
    const q = input.value.trim();
    const parts = clean(q).split(/\s+/).filter(Boolean);
    visible = parts.length
      ? options.filter((o) => parts.every((x) => clean(o.name + ' ' + (o.terms || '') + ' ' + (o.group || '')).includes(x)))
      : options.slice(0, 14);
    position = 0;
    if (!visible.length) {
      list.innerHTML = '<p class="cmd-empty">No matching events or pages.</p>';
    } else {
      let lastGroup = '';
      list.innerHTML = visible
        .map((o, i) => {
          const head = o.group && o.group !== lastGroup ? `<div class="cmd-group">${esc(o.group)}</div>` : '';
          lastGroup = o.group || '';
          return (
            head +
            btn(
              icon(o.icon, 16) +
                '<span>' +
                esc(o.name) +
                (o.subtitle ? '<small>' + esc(o.subtitle) + '</small>' : '') +
                '</span>' +
                icon('corner-down-left', 14),
              'execute',
              i,
              '',
              `id="choice-${i}" role="option" tabindex="-1"`,
            )
          );
        })
        .join('');
    }
    paint();
    highlight();
  };
  input.onkeydown = (e) => {
    if (e.isComposing || !visible.length) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      actions.execute(position);
    }
    if (['ArrowUp', 'ArrowDown'].includes(e.key)) {
      e.preventDefault();
      position = (position + (e.key === 'ArrowUp' ? -1 : 1) + visible.length) % visible.length;
      highlight();
    }
  };
  input.oninput();
  input.focus();
};
actions.execute = (i) => {
  close();
  visible[i].go();
};
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    if (topModal()?.matches('.launcher')) close();
    else actions.commands();
  }
});
