import { $, $$, actions, btn, esc, icon } from './ui.js';
import { roleHome, isStaff } from './auth.js';
import { cityEdition, lineup, discovery, mountDiscovery } from './discover.js';

const local = (options) => new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Ho_Chi_Minh', ...options });
const day = local({ month: 'short', day: 'numeric' }),
  date = local({ weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }),
  time = local({ hour: 'numeric', minute: '2-digit' });
const foot = () => $('#home-footer').innerHTML;
const cover = (e) => e.bannerUrl ? `src="${esc(e.bannerUrl)}"` : 'hidden';
function brandHero(hasEvents) {
  const staff = isStaff();
  const hero = $('#home-hero').content.firstElementChild.cloneNode(true);
  const explore = hasEvents
    ? btn('Explore events ' + icon('arrow-down', 18), 'scroll', 'highlights', 'cc-primary')
    : `<a class="cc-primary" href="#/member/discover">Explore events ${icon('arrow-right', 18)}</a>`;
  const secondary = staff
    ? `<a class="cc-secondary" href="#/${roleHome()}">Back to Workspace ${icon('arrow-up-right', 18)}</a>`
    : btn('Rewards ' + icon('arrow-down', 18), 'scroll', 'member-perks', 'cc-secondary');
  $('.cc-start', hero).innerHTML = explore + secondary;
  return hero.outerHTML;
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
  return `<section id="highlights" class="spotlight" aria-label="Event highlights">
 <div class="spot-grid">
 <div class="spot-lead">
 <h2>Featured event</h2>
 <article>
 <a href="${eventLink(lead)}" class="playbill">
 <img ${cover(lead)} alt="" decoding="async">
 <span class="spot-tag">${esc(lead.category || 'Event')}</span>
 <div class="spot-copy">
 <time datetime="${esc(lead.startDate)}">${when(lead)}</time>
 <h3>${esc(lead.title)}</h3>
 <span>${icon('map-pin', 17)}${esc(locationOf(lead))}</span></div>
 </a>
 ${btn(icon('calendar-plus', 21) + '<span aria-hidden="true">Add to calendar</span>', 'calendarFile', lead.index, 'poster-save', 'aria-label="Add featured event to calendar"')}
 </article>
 </div>
 ${
   items.length
     ? `<div class="spot-side"><div><h2>${heading}</h2>${btn('All events ' + icon('arrow-up-right', 18), 'cityCategory', '', 'plain detail-link city-all')}</div>
 <div class="spot-list">${items
   .map(
     (e) => `<a href="${eventLink(e)}">
 <img ${cover(e)} alt="" decoding="async">
 <div><time datetime="${esc(e.startDate)}">${day.format(e.start)}${e.dateOnly ? '' : ' · ' + time.format(e.start)}</time>
 <h3>${esc(e.title)}</h3><span>${esc(locationOf(e))}</span></div>${icon('arrow-up-right', 21)}</a>`,
   )
   .join('')}</div></div>`
     : ''
 }
 </div></section>`;
}
export function home() {
  const { lead, items, heading } = lineup();
  return (
    brandHero(!!lead) +
    (lead ? spotlight(lead, items, heading) : '') +
    edition(lead ? [lead, ...items] : []) +
    foot()
  );
}
function edition(picks) {
  const { events, topics } = cityEdition(picks);
  const staff = roleHome() && !roleHome().startsWith('member/');
  return `<div class="edition" id="city">

 ${
   topics.length
     ? `<section class="district">
 <div class="city-head"><h2>Browse by category</h2></div>
 <div class="districts">${topics.map(({ id, name, count, event, symbol }) => btn(`<img ${cover(event)} alt=""><span>${icon(symbol, 23)} ${count} ${count === 1 ? 'event' : 'events'}</span><strong>${esc(name)} ${icon('arrow-up-right', 32)}</strong>`, 'cityCategory', id, 'district-photo')).join('')}</div></section>`
     : ''
 }
 ${
   events.length
     ? `<section class="night-list">
 <div class="city-head"><h2>More dates to explore</h2>${events.length > 1 ? btn(icon('shuffle', 20) + 'Pick for me', 'cityShuffle', '', 'city-random') : ''}</div>
 <div class="night-program">
 <div class="night-frame">${events.map((e, i) => `<img alt="" decoding="async" ${cover(e)} class="${i ? '' : 'selected'}" data-photo="${esc(e.photo)}">`).join('')}</div>
 <div class="night-rows">${events
   .map(
     (e, i) => `<a href="#/events/${encodeURIComponent(e.id)}" class="${i ? '' : 'selected'}">
 <img alt="" decoding="async" ${cover(e)}><time datetime="${esc(e.startDate)}">${day.format(e.start)}</time><span><strong>${esc(e.title)}</strong><small>${esc(e.place)}</small></span>${icon('arrow-up-right', 24)}</a>`,
   )
   .join('')}</div></div></section>`
     : ''
 }
 ${
   staff
     ? ''
     : `<section class="city-perks" id="member-perks">
 <div class="pass-art" aria-hidden="true"><div class="city-pass"><img decoding="async" src="resources/assets/39.jpg" alt=""><div><b>Concordia</b>${icon('ticket', 32)}</div><strong>Member<br>rewards</strong><span></span></div></div>
 <div><h2>Make every<br>check-in count.</h2><p>Earn coins at eligible events and play daily mini-games. Trade your coins for vouchers and gifts.</p>
 <div class="reward-actions"><a class="city-pill" href="#/member/games">Play mini-games ${icon('arrow-up-right', 18)}</a><a class="redeem-link" href="#/member/store">Browse rewards ${icon('arrow-up-right', 18)}</a></div></div>
 </section>
 <section class="city-host"><h2>Bring your crowd<br>together.</h2><p>Publish your event, manage tickets and check guests in by QR code.</p>
 ${btn('Create an event ' + icon('arrow-right', 18), 'creator', '', 'host-start')}</section>`
 }
 </div>`;
}
actions.cityShuffle = () => {
  const rows = $$('.night-rows a');
  if (rows.length) rows[Math.floor(Math.random() * rows.length)].click();
};
function mountEdition() {
  const rows = $$('.night-rows a'),
    photos = $$('.night-frame img');
  rows.forEach((row, i) => {
    row.onpointermove = row.onfocus = () => {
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
  mountEdition();
  setTimeout(() => {
    $$('#main img[src]').forEach((im) => im.decode?.().catch(() => {}));
    const hostBg = new Image();
    hostBg.src = 'resources/assets/2.jpg';
    hostBg.decode?.().catch(() => {});
  }, 120);
  const intro = $('.cc-intro');
  if (intro && !matchMedia('(prefers-reduced-motion:reduce)').matches) {
    import('./monogram.js')
      .then(({ mountMonogram }) => {
        if (intro.isConnected) mountMonogram(intro);
      })
      .catch(() => {
        /* The static render stays visible. */
      });
  }
}
export function landing() {
  return `<div class="city-guide">${discovery()}</div>`;
}
export function mountLanding() {
  mountDiscovery();
}
actions.scroll = (id) => {
  const el = document.getElementById(id);
  if (!el) return;
  el.tabIndex = -1;
  el.focus({ preventScroll: true });
  if (!['highlights', 'member-perks'].includes(id)) return el.scrollIntoView();
  el.scrollIntoView({
    behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'instant' : 'smooth',
  });
};
