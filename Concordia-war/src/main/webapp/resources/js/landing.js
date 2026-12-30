import { $, $$, actions, btn, empty, esc, icon } from './ui.js';
import { isStaff } from './auth.js';
import { catalogError } from './data.js';
import { cityEdition, lineup, discovery, mountDiscovery } from './discover.js';

const local = (options) => new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Ho_Chi_Minh', ...options });
const day = local({ month: 'short', day: 'numeric' }),
  date = local({ weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }),
  time = local({ hour: 'numeric', minute: '2-digit' });
const foot = () => $('#home-footer').innerHTML;
const cover = (e) => e.bannerUrl ? `src="${esc(e.bannerUrl)}"` : 'hidden';
function brandHero() {
  const hero = $('#home-hero').content.firstElementChild.cloneNode(true);
  if (isStaff()) {
    hero.removeAttribute('aria-roledescription');
    $$('.showcase-controls, [hidden], img:not(.is-current), [data-do="creator"]', hero).forEach((el) => el.remove());
  }
  return hero.outerHTML;
}
function mountShowcase() {
  const hero = $('#hero-top');
  const steps = $$('.showcase-steps button', hero);
  if (!steps.length) return;
  const photos = $$('.showcase-art img', hero);
  const groups = ['.showcase-context span', 'h1 span', '.showcase-actions'].map((s) => $$(s, hero));
  let current = 0;
  function show(index) {
    const next = (index + steps.length) % steps.length;
    if (next === current) return;
    if (groups[2][current].contains(document.activeElement)) steps[next].focus({ preventScroll: true });
    for (const group of groups) {
      group[current].hidden = true;
      group[next].hidden = false;
    }
    steps[current].removeAttribute('aria-current');
    steps[next].setAttribute('aria-current', 'true');
    photos[current].classList.remove('is-current');
    photos[next].classList.add('is-current');
    current = next;
  }
  steps.forEach((el, index) => (el.onclick = () => show(index)));
  const [prev, next] = $$('.showcase-arrows button', hero);
  prev.onclick = () => show(current - 1);
  next.onclick = () => show(current + 1);
  hero.onkeydown = (event) => {
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    show(current + (event.key === 'ArrowRight' ? 1 : -1));
    if (steps.includes(event.target)) steps[current].focus({ preventScroll: true });
  };
  let start;
  hero.onpointerdown = (event) => {
    if (event.pointerType === 'mouse' || !event.isPrimary || event.target.closest('button, a')) return;
    start = event;
    hero.setPointerCapture(event.pointerId);
  };
  hero.onpointercancel = () => (start = null);
  hero.onpointerup = (event) => {
    if (start?.pointerId !== event.pointerId) return;
    const dx = event.clientX - start.clientX;
    const dy = event.clientY - start.clientY;
    start = null;
    if (Math.abs(dx) > Math.max(44, Math.abs(dy) * 1.4)) show(current + (dx < 0 ? 1 : -1));
  };
}
const locationOf = (e) =>
  e.online || e.format === 'ONLINE'
    ? 'Online'
    : e.hideVenue
      ? 'Private location'
      : e.venue || 'Location to be announced';
const eventLink = (e) => '#/events/' + encodeURIComponent(e.id);
function spotlight(lead, items, heading) {
  const when = (e) => date.format(e.start) + (e.dateOnly ? '' : ' · ' + time.format(e.start) + ' GMT+7');
  const more = btn('All events ' + icon('chevron-right', 16), 'cityCategory', '', 'home-link');
  return `<section id="highlights" class="home-picks" aria-label="Event highlights">
    <div class="home-feature">
      <div class="home-heading"><h2>Featured event</h2>${items.length ? '' : more}</div>
      <article>
        <a href="${eventLink(lead)}" class="feature-cover">
          <img ${cover(lead)} alt="" decoding="async">
          <span>${esc(lead.category || 'Event')}</span>
          <div class="feature-description">
            <time datetime="${esc(lead.startDate)}">${when(lead)}</time>
            <h3>${esc(lead.title)}</h3>
            <p>${esc(locationOf(lead))}</p>
          </div>
        </a>
        ${btn(icon('calendar-plus', 18), 'calendarFile', lead.index, 'feature-save', 'aria-label="Add featured event to calendar" title="Add to calendar"')}
      </article>
    </div>
    ${items.length ? `<div class="home-upcoming">
      <div class="home-heading"><h2>${heading}</h2>${more}</div>
      <div class="home-agenda">${items.map((e) => `<a href="${eventLink(e)}">
        <div class="agenda-cover"><img ${cover(e)} alt="" decoding="async"></div>
        <div>
          <time datetime="${esc(e.startDate)}">${day.format(e.start)}${e.dateOnly ? '' : ' · ' + time.format(e.start)}</time>
          <h3>${esc(e.title)}</h3>
          <p>${esc(locationOf(e))}</p>
        </div>${icon('chevron-right', 18)}
      </a>`).join('')}</div>
    </div>` : ''}
  </section>`;
}
export function home() {
  const { lead, items, heading } = lineup();
  const unavailable = catalogError
    ? empty('Unable to load events', 'Check your connection and try again.', 'cloud-off') + btn('Retry', 'retryCatalog', '', 'outline')
    : empty('No upcoming events yet', 'New dates will appear here as hosts publish events.', 'calendar-days');
  return (
    brandHero() +
    (lead ? spotlight(lead, items, heading) : `<section id="highlights" class="home-empty" role="status">${unavailable}</section>`) +
    edition(lead ? [lead, ...items] : []) +
    foot()
  );
}
function edition(picks) {
  const { events, topics } = cityEdition(picks);
  const categories = topics.map(({ id, name, count, event }) =>
    btn(
      `<img ${cover(event)} alt="" loading="lazy">
       <span>${count} ${count === 1 ? 'event' : 'events'}</span>
       <strong>${esc(name)} ${icon('arrow-up-right', 20)}</strong>`,
      'cityCategory', id, 'category-cover',
    ),
  );
  return `<div class="home-edition" id="city">
    ${topics.length ? `<section>
      <div class="home-heading"><h2>Browse by category</h2></div>
      <div class="home-categories">${categories.join('')}</div>
    </section>` : ''}
    ${events.length ? `<section>
      <div class="home-heading"><h2>More dates to explore</h2>
        ${events.length > 1 ? btn(icon('shuffle', 16) + ' Pick for me', 'cityShuffle', '', 'home-link') : ''}
      </div>
      <div class="home-program">
        <div class="program-art">${events.map((e, i) => `<img alt="" loading="lazy" ${cover(e)} class="${i ? '' : 'selected'}">`).join('')}</div>
        <div class="program-list">${events.map((e, i) =>
          `<a href="${eventLink(e)}" class="${i ? '' : 'selected'}">
            <time datetime="${esc(e.startDate)}">${day.format(e.start)}</time>
            <span><strong>${esc(e.title)}</strong><small>${esc(e.place)}</small></span>
            ${icon('chevron-right', 17)}
          </a>`,
        ).join('')}</div>
      </div>
    </section>` : ''}
    ${isStaff() ? '' : `<div class="home-invitations">
      <section id="member-perks">
        <h2>Member rewards</h2>
        <p>Earn coins at eligible events and in daily mini-games. Exchange them for ticket and host vouchers.</p>
        <div><a href="#/member/games">Play mini-games</a><a href="#/member/store">Browse rewards</a></div>
      </section>
      <section class="home-host">
        <h2>Bring your crowd together</h2>
        <p>Publish your event, manage named tickets and check guests in by QR code.</p>
        <div>${btn('Create an event', 'creator')}</div>
      </section>
    </div>`}
  </div>`;
}
actions.cityShuffle = () => {
  const rows = $$('.program-list a');
  if (rows.length) rows[Math.floor(Math.random() * rows.length)].click();
};
function mountEdition() {
  const rows = $$('.program-list a');
  const photos = $$('.program-art img');
  rows.forEach((row, i) => {
    row.onpointerenter = row.onfocus = () => {
      if (row.classList.contains('selected')) return;
      rows.forEach((el, j) => {
        el.classList.toggle('selected', i === j);
        photos[j].classList.toggle('selected', i === j);
      });
    };
  });
}
// Some touch browsers delay :active until tap recognition.
function showTouchPress(event) {
  if (event.pointerType !== 'touch' || !event.isPrimary || document.body.dataset.page !== 'home') return;
  const target = event.target.closest('#main button:enabled, #main a[href]');
  if (!target) return;
  target.classList.add('touch-pressed');
  const end = () => {
    target.classList.remove('touch-pressed');
    target.removeEventListener('lostpointercapture', end);
    window.removeEventListener('pointerup', end);
    window.removeEventListener('pointercancel', end);
    window.removeEventListener('blur', end);
  };
  target.addEventListener('lostpointercapture', end);
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
  window.addEventListener('blur', end);
}
document.addEventListener('pointerdown', showTouchPress, { passive: true });

export function mountHome() {
  mountShowcase();
  mountEdition();
}
export function landing() {
  return `<div class="city-guide">${discovery()}</div>`;
}
export function mountLanding() {
  mountDiscovery();
}
actions.scroll = (id) => {
  const behavior = matchMedia('(prefers-reduced-motion:reduce)').matches ? 'instant' : 'smooth';
  if (id === 'hero-top') {
    window.scrollTo({ top: 0, behavior });
    return;
  }
  const el = document.getElementById(id);
  if (!el) return;
  el.tabIndex = -1;
  el.focus({ preventScroll: true });
  el.scrollIntoView({ behavior });
};
