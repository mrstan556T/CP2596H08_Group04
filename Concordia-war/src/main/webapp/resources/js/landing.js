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

// Reveal each photograph with a spotlight, a diagonal wipe or staggered scan lines.
function revealPoster(image, direction, opening = false) {
  const scene = image.dataset.scene;
  const forward = direction > 0;
  let clipPath;
  if (scene === 'concert') {
    clipPath = [`circle(${opening ? 28 : 0}% at 54% 58%)`, 'circle(85% at 54% 58%)'];
  } else if (scene === 'relay') {
    const edge = (x) => forward
      ? `polygon(0 0, ${x + 18}% 0, ${x}% 100%, 0 100%)`
      : `polygon(${x}% 0, 100% 0, 100% 100%, ${x - 18}% 100%)`;
    clipPath = forward ? [edge(-18), edge(100)] : [edge(118), edge(0)];
  } else {
    const offsets = [24, 8, 32, 0, 20, 4, 28, 12];
    const edge = (x) => {
      const start = forward ? 0 : 100;
      const points = offsets.map((delay, i) => {
        const end = forward ? x - delay : 100 - x + delay;
        return `${end}% ${i * 12.5}%, ${end}% ${(i + 1) * 12.5}%`;
      });
      return `polygon(${start}% 0, ${points.join(', ')}, ${start}% 100%)`;
    };
    clipPath = [edge(0), edge(132)];
  }
  return image.parentElement.animate(
    { clipPath, transform: [scene === 'concert' ? 'scale(1.14)' : 'scale(1.055)', 'scale(1)'] },
    { duration: scene === 'relay' ? 860 : 1040, easing: 'cubic-bezier(.56,.05,.23,1)' },
  );
}

// Finish the drag from the release point, keeping the outgoing photo on top.
function settlePoster(image, offset, advance) {
  const end = advance ? Math.sign(offset) * 100 : 0;
  return image.parentElement.animate(
    { transform: [`translateX(${offset}px)`, `translateX(${end}%)`], zIndex: [2, 2] },
    { duration: advance ? 300 : 190, easing: 'cubic-bezier(.2,.8,.25,1)' },
  );
}

function mountShowcase() {
  const hero = $('#hero-top');
  const art = $('.showcase-art', hero);
  const images = $$('img', art);
  const heading = $('h1', hero);
  const words = $$('span', heading);
  const controls = $('.showcase-steps', hero);
  const steps = $$('button', controls);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let lights, requestedLights = false;
  let active = 0;
  let lastTap;
  let reveal = reduced.matches ? null : revealPoster(images[0], 1, true);

  function syncLights() {
    const idle = reduced.matches || hero.matches('.is-paused, .is-hidden, .is-offscreen, .is-holding');
    if (lights) lights.setScene(idle ? null : images[active]);
    else if (!idle && !requestedLights) {
      requestedLights = true;
      import('./showcase-lights.js').then(({ showcaseLights }) => {
        if (!hero.isConnected) return;
        lights = showcaseLights();
        syncLights();
      }, () => console.warn('Hero lighting unavailable. Showing event photos.'));
    }
  }

  function pause(paused) {
    hero.classList.toggle('is-paused', paused);
    syncLights();
    heading.setAttribute('aria-live', paused || reduced.matches ? 'polite' : 'off');
    if (reduced.matches) controls.removeAttribute('aria-description');
    else controls.setAttribute('aria-description', paused
      ? 'Slideshow paused. Select the current slide to resume.'
      : 'Double-click or double-tap to pause. Use Enter or Space to toggle playback.');
  }

  function show(index, dragX = 0) {
    const next = (index + images.length) % images.length;
    if (next === active) return;
    const outgoing = images[active];
    const direction = index < active ? -1 : 1;
    reveal?.cancel();
    hero.classList.toggle('is-sliding', dragX !== 0);
    images.forEach((image, i) => {
      image.classList.toggle('is-previous', i === active);
      image.classList.toggle('is-current', i === next);
      words[i].hidden = i !== next;
      if (i === next) steps[i].setAttribute('aria-current', 'true');
      else steps[i].removeAttribute('aria-current');
    });
    active = next;
    syncLights();
    if (!reduced.matches) {
      reveal = dragX ? settlePoster(outgoing, dragX, true) : revealPoster(images[active], direction);
    }
  }

  // A second tap on the same control or area pauses. A single tap resumes.
  function tap(event, target) {
    if (reduced.matches) return;
    const twice = lastTap?.target === target && (event.detail === 2 ||
      (event.timeStamp - lastTap.time < 450 && Math.hypot(event.clientX - lastTap.x, event.clientY - lastTap.y) < 32));
    lastTap = twice ? null : { target, time: event.timeStamp, x: event.clientX, y: event.clientY };
    pause(twice);
  }

  // The progress bar is the clock, so returning to the hero resumes at the same point.
  controls.addEventListener('animationend', (event) => {
    if (event.animationName === 'showcase-progress' && event.target === steps[active]) show(active + 1);
  });
  steps.forEach((step, i) => {
    step.onclick = (event) => {
      if (reduced.matches) return show(i);
      if (event.detail === 0) {
        lastTap = null;
        if (i === active) pause(!hero.classList.contains('is-paused'));
        else show(i);
        return;
      }
      show(i);
      tap(event, step);
    };
  });
  hero.addEventListener('focusin', (event) => {
    if (event.target.matches(':focus-visible')) pause(true);
  });
  controls.addEventListener('keydown', (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const keys = { ArrowLeft: active - 1, ArrowRight: active + 1, Home: 0, End: steps.length - 1 };
    if (!Object.hasOwn(keys, event.key)) return;
    event.preventDefault();
    show(keys[event.key]);
    steps[active].focus({ preventScroll: true });
  });

  let drag;
  hero.addEventListener('pointerdown', (event) => {
    if (drag || !event.isPrimary || event.button !== 0 || event.target.closest('button, a')) return;
    hero.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, width: art.clientWidth, direction: 0, offset: 0 };
    hero.classList.add('is-holding');
    syncLights();
  });

  function followDrag(event) {
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.direction && Math.abs(dx) < Math.max(8, Math.abs(dy) * 1.3)) return;
    const direction = -Math.sign(dx);
    if (direction && direction !== drag.direction) {
      lastTap = null;
      drag.direction = direction;
      reveal?.cancel();
      const next = (active + direction + images.length) % images.length;
      images.forEach((image, i) => image.classList.toggle('is-previous', i === next));
    }
    drag.offset = dx;
    if (!reduced.matches) art.style.setProperty('--pull-x', `${dx}px`);
  }

  function endDrag(event) {
    if (!drag || (event.type !== 'blur' && drag.id !== event.pointerId)) return;
    const { id, x, y, width, direction, offset } = drag;
    const released = event.type === 'pointerup';
    // A canceled pointer or a blurred window may have no usable coordinates.
    const dx = released ? event.clientX - x : offset;
    const dy = released ? event.clientY - y : 0;
    drag = null;
    if (!released) {
      lastTap = null;
      if (hero.hasPointerCapture(id)) hero.releasePointerCapture(id);
    }
    hero.classList.remove('is-holding');
    syncLights();
    art.style.removeProperty('--pull-x');
    if (released && Math.abs(dx) >= Math.max(Math.min(width * .12, 54), Math.abs(dy) * 1.3)) {
      lastTap = null;
      show(active - Math.sign(dx), dx);
    } else if (direction && !reduced.matches) {
      reveal = settlePoster(images[active], dx, false);
    } else if (released && Math.hypot(dx, dy) < 8) {
      tap(event, hero);
    }
  }

  hero.addEventListener('pointerup', endDrag);
  hero.addEventListener('pointercancel', endDrag);
  hero.addEventListener('lostpointercapture', endDrag);
  window.addEventListener('blur', endDrag);
  hero.addEventListener('pointermove', (event) => {
    if (drag) {
      if (event.pointerId === drag.id) followDrag(event);
      return;
    }
    if (reduced.matches || hero.classList.contains('is-paused') || event.pointerType !== 'mouse') return;
    const rect = hero.getBoundingClientRect();
    art.style.setProperty('--pan-x', `${(.5 - (event.clientX - rect.left) / rect.width) * 1.8}%`);
    art.style.setProperty('--pan-y', `${(.5 - (event.clientY - rect.top) / rect.height) * 2.8}%`);
  });
  hero.addEventListener('pointerleave', () => {
    art.style.removeProperty('--pan-x');
    art.style.removeProperty('--pan-y');
  });

  const observer = new IntersectionObserver(([entry]) => {
    hero.classList.toggle('is-offscreen', !entry.isIntersecting);
    syncLights();
  });
  observer.observe(hero);
  const onVisibility = () => {
    hero.classList.toggle('is-hidden', document.hidden);
    syncLights();
  };
  onVisibility();
  const onMotion = () => {
    reveal?.cancel();
    pause(hero.classList.contains('is-paused'));
  };
  pause(false);
  document.addEventListener('visibilitychange', onVisibility);
  reduced.addEventListener('change', onMotion);
  document.addEventListener('pagerendered', function cleanup() {
    if (hero.isConnected) return;
    reveal?.cancel();
    lights?.setScene(null);
    observer.disconnect();
    window.removeEventListener('blur', endDrag);
    document.removeEventListener('visibilitychange', onVisibility);
    reduced.removeEventListener('change', onMotion);
    document.removeEventListener('pagerendered', cleanup);
  });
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
  const picks = lead ? [lead, ...items] : [];
  const unavailable = catalogError
    ? empty('Unable to load events', 'Check your connection and try again.', 'cloud-off') + btn('Retry', 'retryCatalog', '', 'outline')
    : empty('No upcoming events yet', 'New dates will appear here as hosts publish events.', 'calendar-days');
  return (
    $('#home-hero').innerHTML +
    (lead ? spotlight(lead, items, heading) : `<section id="highlights" class="home-empty" role="status">${unavailable}</section>`) +
    edition(picks) +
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
