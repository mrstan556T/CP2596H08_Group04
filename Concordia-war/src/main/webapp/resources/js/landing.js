import { $, $$, actions, forms, btn, esc, icon } from './ui.js';
import { roleHome, isStaff } from './auth.js';
import { cityEdition, lineup, discovery, mountDiscovery, searchCatalog } from './discover.js';

const local = (options) => new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Ho_Chi_Minh', ...options });
const day = local({ month: 'short', day: 'numeric' }),
  date = local({ weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }),
  time = local({ hour: 'numeric', minute: '2-digit' });
const foot = () => $('#home-footer').innerHTML;
const cover = (e) => e.bannerUrl ? `src="${esc(e.bannerUrl)}"` : 'hidden';
function brandHero(hasEvents) {
  const staff = isStaff();
  const hero = $('#home-hero').content.firstElementChild.cloneNode(true);
  const capsule = `<form class="hero-capsule" data-form="heroSearch" autocomplete="off">
    <input type="search" name="q" placeholder="Search events in Can Tho…" aria-label="Search events in Can Tho"/>
    <button type="submit" class="hero-capsule-btn">${icon('compass', 17)}<span>Explore</span></button>
  </form>`;
  $('.cc-start', hero).outerHTML = `<div class="cc-start">${capsule}</div>`;
  const quick = $('.hero-quick-links', hero);
  if (quick) {
    quick.innerHTML = staff
      ? `<a class="hero-circle-btn" href="#/${roleHome()}" aria-label="Open workspace" title="Workspace">${icon('layout-dashboard', 17)}</a>
         <a class="hero-circle-btn" href="#/member/discover" aria-label="Discover events" title="Discover">${icon('compass', 17)}</a>`
      : `<a class="hero-circle-btn" href="#/member/discover" aria-label="Discover events" title="Discover events">${icon('compass', 17)}</a>
         <a class="hero-circle-btn" href="#/member/games" aria-label="Rewards &amp; mini-games" title="Rewards">${icon('gift', 17)}</a>
         ${btn(icon('plus', 17), 'creator', '', 'hero-circle-btn', 'aria-label="Create an event" title="Create an event"')}`;
  }
  return hero.outerHTML;
}
forms.heroSearch = (f) => {
  const q = String(f.elements.q?.value || '').trim();
  if (q) searchCatalog(q);
  else actions.scroll('highlights');
};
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
 <span>${esc(locationOf(lead))}</span></div>
 </a>
 ${btn(icon('calendar-plus', 17), 'calendarFile', lead.index, 'poster-save', 'aria-label="Add featured event to calendar" title="Add to calendar"')}
 </article>
 </div>
 ${
   items.length
     ? `<div class="spot-side"><div class="spot-side-head"><h2>${heading}</h2>${btn('All events ' + icon('arrow-up-right', 15), 'cityCategory', '', 'plain detail-link city-all')}</div>
 <div class="spot-list">${items
   .map(
     (e) => `<a href="${eventLink(e)}">
 <img ${cover(e)} alt="" decoding="async">
 <div><time datetime="${esc(e.startDate)}">${day.format(e.start)}${e.dateOnly ? '' : ' · ' + time.format(e.start)}</time>
 <h3>${esc(e.title)}</h3><span>${esc(locationOf(e))}</span></div>${icon('arrow-up-right', 16)}</a>`,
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
 <div class="districts">${topics.map(({ id, name, count, event }) => btn(`<img ${cover(event)} alt=""><span>${count} ${count === 1 ? 'event' : 'events'}</span><strong>${esc(name)} ${icon('arrow-up-right', 18)}</strong>`, 'cityCategory', id, 'district-photo')).join('')}</div></section>`
     : ''
 }
 ${
   events.length
     ? `<section class="night-list">
 <div class="city-head"><h2>More dates to explore</h2>${events.length > 1 ? btn('Pick for me', 'cityShuffle', '', 'city-random') : ''}</div>
 <div class="night-program">
 <div class="night-frame">${events.map((e, i) => `<img alt="" decoding="async" ${cover(e)} class="${i ? '' : 'selected'}" data-photo="${esc(e.photo)}">`).join('')}</div>
 <div class="night-rows">${events
   .map(
     (e, i) => `<a href="#/events/${encodeURIComponent(e.id)}" class="${i ? '' : 'selected'}">
 <img alt="" decoding="async" ${cover(e)}><time datetime="${esc(e.startDate)}">${day.format(e.start)}</time><span><strong>${esc(e.title)}</strong><small>${esc(e.place)}</small></span>${icon('arrow-up-right', 16)}</a>`,
   )
   .join('')}</div></div></section>`
     : ''
 }
 ${
   staff
     ? ''
     : `<section class="city-perks" id="member-perks">
 <div class="pass-art" aria-hidden="true"><div class="city-pass"><div><b>Concordia</b><span class="pass-tier-tag">Rewards</span></div><strong>Member<br>rewards</strong><span></span></div></div>
 <div class="perks-copy"><h2>Make every check-in count</h2><p>Earn coins at eligible events and daily mini-games, then redeem them for ticket and host vouchers.</p>
 <div class="reward-actions"><a class="city-pill" href="#/member/games">Play mini-games</a><a class="redeem-link" href="#/member/store">Browse rewards</a></div></div>
 </section>
 <section class="city-host"><div class="city-host-copy"><h2>Bring your crowd together</h2><p>Publish your event, manage named tickets and check guests in by QR code.</p></div>
 ${btn('Create an event', 'creator', '', 'host-start')}</section>`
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
