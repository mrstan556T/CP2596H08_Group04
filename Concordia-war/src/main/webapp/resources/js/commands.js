import { signedIn, roleHome } from './auth.js';
import { eventCommands } from './discover.js';
import { esc, actions, $, $$, icon, btn, modal, paint, close, topDialog } from './ui.js';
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
  return [
    ...(location.hash === '#/member/create' && signedIn()
      ? [
          {
            name: 'Export event poster',
            terms: 'image png download',
            icon: 'image-down',
            go: () => actions.posterStudio(),
          },
        ]
      : []),
    ...(!workplace ? eventCommands() : []),
    ...Object.entries(group)
      .filter(([key]) => workplace || signedIn() || ['discover', 'create'].includes(key))

      .map(([key, [name, symbol]]) => ({
        name:
          !workplace && ['events', 'attendees', 'checkin', 'hostReports'].includes(key)
            ? 'Host Studio · ' + name
            : name,
        icon: workplace ? symbol : shortcuts[key]?.[0] || 'circle',
        terms: workplace ? '' : shortcuts[key]?.[1] || '',
        go: () => actions.navigate((workplace ? section : 'member') + '/' + key),
      })),
    ...(signedIn()
      ? [
          {
            name: 'Chat with Concordia',
            icon: 'message-circle',
            terms: 'ai chatbot local guide',
            go: () => actions.chat(),
          },
        ]
      : []),
    signedIn()
      ? { name: 'Sign out', icon: 'log-out', go: () => actions.signOut() }
      : { name: 'Sign in', icon: 'log-in', go: () => actions.auth('login') },
    { name: 'Home', icon: 'house', go: () => actions.home() },
  ];
}
export function mountShortcut() {
  const tools = $('#bar .tools');
  if (!tools) return;
  const item = btn(
    icon('search', 18) + '<span>Quick search</span><kbd>Ctrl K</kbd>',
    'commands',
    '',
    'command-open',
    'aria-label="Quick search (Ctrl or Command K)" title="Quick search"',
  );
  tools.insertAdjacentHTML('afterbegin', item);
  if (/Mac|iPhone|iPad/.test(navigator.platform)) $('.command-open kbd').textContent = '⌘ K';
}
actions.commands = () => {
  if (topDialog()) return;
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
    const parts = clean(input.value.trim()).split(/\s+/);
    visible = options.filter((o) => parts.every((x) => clean(o.name + ' ' + (o.terms || '')).includes(x)));
    position = 0;
    list.innerHTML =
      visible
        .map((o, i) =>
          btn(
            icon(o.icon) +
              '<span>' +
              esc(o.name) +
              (o.subtitle ? '<small>' + esc(o.subtitle) + '</small>' : '') +
              '</span>' +
              icon('corner-down-left', 15),
            'execute',
            i,
            '',
            `id="choice-${i}" role="option" tabindex="-1"`,
          ),
        )
        .join('') || '<p>No matching results.</p>';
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
    if (topDialog()?.matches('.launcher')) close();
    else actions.commands();
  }
});
