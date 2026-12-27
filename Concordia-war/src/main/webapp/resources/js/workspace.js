import { categoryAdmin } from './category-admin.js';
import { icon, pageHeader } from './ui.js';
import * as admin from './admin.js';
import { gameStudio } from './minigames.js';
import { dashboard } from './charts.js';
export const routes = {
  moderator: {
    stats: ['Overview', 'layout-dashboard', () => dashboard(false)],
    'event-queue': ['Event review', 'calendar-check', admin.queue],
    cases: ['Disputes', 'scale', admin.cases],
    attendance: ['Attendance review', 'clipboard-check', admin.attendance],
    categories: ['Event categories', 'tags', categoryAdmin],
    inventory: ['Offers', 'tickets', admin.inventory],
    milestones: ['Milestones', 'medal', admin.milestones],
    games: ['Game studio', 'dices', gameStudio],
  },
  admin: {
    overview: ['Overview', 'layout-dashboard', () => dashboard(true)],
    accounts: ['Accounts', 'users', admin.accounts],
    settlements: ['Settlements', 'landmark', admin.settle],
    referrals: ['Referred cases', 'inbox', admin.referrals],
    refunds: ['Refund queue', 'receipt', admin.refunds],
    policies: ['Policies', 'sliders-horizontal', admin.policies],
    audit: ['Audit log', 'history', admin.audit],
  },
};
const labels = {
  moderator: 'Moderator',
  admin: 'Management',
};
import { actions, btn, ib, $, $$ } from './ui.js';

const sections = {
  moderator: [
    ['Moderation', ['stats', 'event-queue', 'cases', 'attendance']],
    ['Catalog & Rewards', ['categories', 'inventory', 'milestones', 'games']],
  ],
  admin: [
    ['Platform', ['overview', 'accounts', 'settlements']],
    ['Claims', ['referrals', 'refunds']],
    ['Configuration', ['policies', 'audit']],
  ],
};
function headerCta(section, page) {
  if (section === 'moderator' && page === 'categories') return btn(icon('plus', 16) + ' Add category', 'editCategory', '', 'primary');
  if (section === 'moderator' && page === 'inventory') return btn(icon('plus', 16) + ' Create offer', 'template', '', 'primary');
  if (section === 'admin' && page === 'accounts') return btn(icon('user-plus', 16) + ' Invite moderator', 'addMod', '', 'primary');
  if (section === 'admin' && page === 'refunds') return btn(icon('wallet', 16) + ' Fund reserve', 'fundReserve', '', 'primary');
  return '';
}
const descriptions = {
  'event-queue': 'Review submissions and send feedback to organizers.',
  categories: 'Manage the filters people use to discover events.',
  attendance: 'Verify referred attendance evidence only. Management handles settlement.',
  cases: 'Verify evidence and refer financial claims to Management.',
  referrals: 'Review evidence, resolve financial claims and decide appeals.',
  refunds: 'Reconcile per-ticket entitlements and funding before posting a credit.',
  milestones: 'Set the attendance goals for each reward tier.',
  inventory: 'Manage vouchers and the coins needed to redeem them.',
  games: 'Set prize odds or prepare a new quiz or crossword.',
  stats: 'Compare scheduled events and review moderation activity.',
  overview: 'Explore the event mix by date and category.',
  accounts: 'Find members and manage staff access.',
  policies: 'Configure platform fees, payouts and reward limits.',
  settlements: 'Review organizer payouts and their status.',
  audit: 'Trace changes to accounts and platform settings.',
};
export function workspace(section, page) {
  const pages = routes[section];
  const [title, , render] = pages[page];
  const links = sections[section]
    .map(
      ([heading, ids]) =>
        `<section><h2>${heading}</h2>${ids
          .map((id) => {
            const [text, symbol] = pages[id];
            return `<a href="#/${section}/${id}" title="${text}" aria-label="${text}" ${id === page ? 'aria-current="page" class="current"' : ''}>${icon(symbol, 19)}<span>${text}</span></a>`;
          })
          .join('')}</section>`,
    )
    .join('');
  return `<div class="workspace" data-section="${section}">
    <aside id="staff-nav">
      <div class="rail-brand"><a href="#/" aria-label="Concordia home"><span class="mark"></span><strong>Concordia</strong></a>${ib('panel-left-close', 'Toggle sidebar', 'rail')}${ib('x', 'Close navigation', 'menu', '', 'mobile')}</div>
      <nav aria-label="${labels[section]}">${links}</nav>
      <div class="rail-footer"><a class="exit-rail" href="#/" aria-label="Explore public site" title="Explore public site">${icon('compass', 17)}<span>Explore public site</span>${icon('arrow-up-right', 14)}</a></div>
    </aside>
    <section class="content stack">${pageHeader(title, descriptions[page], headerCta(section, page))}${render()}</section></div>`;
}
export function patchWorkspace(section, page) {
  const shell = $(`#main > .workspace[data-section="${section}"]`);
  if (!shell) return false;
  const content = shell.querySelector(':scope > .content');
  const rail = shell.querySelector('#staff-nav');
  if (!content || !rail) return false;
  const pages = routes[section];
  if (!pages || !Object.hasOwn(pages, page)) return false;
  const [title, , render] = pages[page];
  const target = `#/${section}/${page}`;
  for (const a of $$('nav a', rail)) {
    const active = a.getAttribute('href') === target;
    a.classList.toggle('current', active);
    if (active) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  content.classList.remove('cc-enter');
  content.innerHTML = `${pageHeader(title, descriptions[page], headerCta(section, page))}${render()}`;
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    void content.offsetWidth;
    content.classList.add('cc-enter');
  }
  return true;
}
actions.rail = () => {
  document.body.classList.toggle('rail-folded');
};
