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
    $$('[data-do="creator"]', hero).forEach((el) => el.remove());
  }
  return hero.outerHTML;
}
let heroScrollCleanup = null;
function mountDesignerHero(hero, getSlide) {
  const canvas = hero.querySelector('.showcase-canvas');
  if (!canvas) return () => {};
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let w = 0, h = 0, raf = 0, alive = true, visible = true;
  let mx = 0.5, my = 0.45, smx = 0.5, smy = 0.45, hasPointer = false, pStrength = 0;
  const ripples = [];

  // 3 understated designer studio palettes (Cool Silver-Sapphire, Pure Platinum, Warm Champagne)
  const palettes = [
    { line: [226, 236, 255], glow: [130, 172, 255], star: [242, 247, 255] },
    { line: [236, 240, 248], glow: [200, 212, 232], star: [250, 252, 255] },
    { line: [246, 224, 184], glow: [224, 170, 88], star: [255, 240, 206] },
  ];
  const curLine = [...palettes[0].line];
  const curGlow = [...palettes[0].glow];
  const curStar = [...palettes[0].star];

  // Layered 3D depth luminous motes + soft optical bokeh
  const motes = Array.from({ length: 64 }, (_, i) => {
    const z = 0.28 + ((i * 37) % 72) / 100;
    const bokeh = i < 10;
    return {
      x: ((i * 71 + 9) % 100) / 100,
      y: ((i * 43 + 13) % 100) / 100,
      vx: (((i * 29) % 100) - 50) * 0.0000042 * z,
      vy: -(0.00005 + (i % 7) * 0.000018) * z,
      z,
      r: bokeh ? 18 + (i % 4) * 10 : 0.85 + z * 1.65,
      phase: i * 0.83,
      bokeh,
      pushX: 0,
      pushY: 0,
    };
  });

  const resize = () => {
    const r = hero.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    w = Math.max(1, Math.round(r.width));
    h = Math.max(1, Math.round(r.height));
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  const lerp3 = (a, b, f) => {
    a[0] += (b[0] - a[0]) * f;
    a[1] += (b[1] - a[1]) * f;
    a[2] += (b[2] - a[2]) * f;
  };

  const draw = (t) => {
    if (!alive) return;
    if (!visible) { raf = 0; return; }

    smx += (mx - smx) * 0.085;
    smy += (my - smy) * 0.085;
    pStrength += ((hasPointer ? 1 : 0) - pStrength) * 0.07;

    const pal = palettes[getSlide() % palettes.length];
    lerp3(curLine, pal.line, 0.045);
    lerp3(curGlow, pal.glow, 0.045);
    lerp3(curStar, pal.star, 0.045);

    // Sync CSS optical spotlight & grid reveal mask smoothly
    hero.style.setProperty('--mx', `${(smx * 100).toFixed(2)}%`);
    hero.style.setProperty('--my', `${(smy * 100).toFixed(2)}%`);
    hero.style.setProperty('--lit', pStrength.toFixed(3));

    ctx.clearRect(0, 0, w, h);
    const px = smx * w, py = smy * h;
    const timeSec = t * 0.00048;

    // 1. Volumetric ambient studio light pool (subtle top-center + cursor beam)
    const topLight = ctx.createRadialGradient(w * 0.5, -h * 0.1, 0, w * 0.5, h * 0.2, w * 0.62);
    topLight.addColorStop(0, `rgba(${curGlow[0] | 0},${curGlow[1] | 0},${curGlow[2] | 0},0.13)`);
    topLight.addColorStop(0.5, `rgba(${curGlow[0] | 0},${curGlow[1] | 0},${curGlow[2] | 0},0.03)`);
    topLight.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = topLight;
    ctx.fillRect(0, 0, w, h);

    if (pStrength > 0.01) {
      const beam = ctx.createRadialGradient(px, py, 0, px, py, 290);
      beam.addColorStop(0, `rgba(${curStar[0] | 0},${curStar[1] | 0},${curStar[2] | 0},${(0.11 * pStrength).toFixed(3)})`);
      beam.addColorStop(0.45, `rgba(${curGlow[0] | 0},${curGlow[1] | 0},${curGlow[2] | 0},${(0.055 * pStrength).toFixed(3)})`);
      beam.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = beam;
      ctx.fillRect(0, 0, w, h);
    }

    // 2. Sculpted Liquid Silk Light Ribbons (reacting physically to cursor + click ripples)
    const lines = 11;
    const baseY = h * 0.58;
    const stepX = Math.max(18, Math.round(w / 56));
    for (let i = 0; i < lines; i++) {
      const k = i / (lines - 1);
      const bell = Math.sin(k * Math.PI);
      const op = 0.045 + bell * 0.19;
      const amp = (24 + k * 42) * (h / 540);
      const freq = 0.0024 + k * 0.00042;
      const speed = timeSec * (0.85 + k * 0.32) + k * 0.65;
      const yOff = (k - 0.5) * h * 0.34;

      ctx.beginPath();
      for (let x = -stepX; x <= w + stepX; x += stepX) {
        const nx = x / w;
        const env = Math.sin(nx * Math.PI);
        let y = baseY + yOff
          + Math.sin(x * freq + speed) * amp * (0.38 + env * 0.65)
          + Math.cos(x * freq * 0.54 - speed * 0.72) * (amp * 0.34);

        if (pStrength > 0.01) {
          const dx = x - px, dy = y - py;
          const dist = Math.hypot(dx, dy);
          if (dist < 250) {
            const inf = Math.cos((dist / 250) * (Math.PI * 0.5));
            y += (py - y) * inf * inf * 0.34 * pStrength;
          }
        }
        for (const rp of ripples) {
          const dx = x - rp.x * w;
          const band = Math.abs(Math.abs(dx) - rp.r);
          if (band < 75) {
            y += Math.sin((1 - band / 75) * Math.PI) * 20 * rp.life * (i % 2 ? 1 : -1);
          }
        }
        if (x === -stepX) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = `rgba(${curLine[0] | 0},${curLine[1] | 0},${curLine[2] | 0},${op.toFixed(3)})`;
      ctx.lineWidth = i === 5 ? 1.5 : 0.9;
      ctx.stroke();
    }

    // 3. 3D Parallax Optical Motes, Soft Bokeh & Cursor Filaments
    const pts = [];
    for (const m of motes) {
      if (!reduced) {
        m.x = (m.x + m.vx + m.pushX + 1) % 1;
        m.y = m.y + m.vy + m.pushY;
        m.pushX *= 0.93;
        m.pushY *= 0.93;
        if (m.y < -0.08) m.y = 1.08;
        if (m.y > 1.08) m.y = -0.08;
      }
      // Subtle 3D parallax opposite cursor
      let sx = m.x * w + (0.5 - smx) * 28 * m.z;
      let sy = m.y * h + (0.5 - smy) * 18 * m.z;
      if (pStrength > 0.01 && !m.bokeh) {
        const dx = px - sx, dy = py - sy;
        const dist = Math.hypot(dx, dy);
        if (dist < 200 && dist > 1) {
          const pull = (1 - dist / 200) * 16 * m.z * pStrength;
          sx += (dx / dist) * pull;
          sy += (dy / dist) * pull;
        }
      }
      const tw = 0.55 + 0.45 * Math.sin(t * 0.0019 + m.phase);
      if (m.bokeh) {
        const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, m.r);
        g.addColorStop(0, `rgba(${curGlow[0] | 0},${curGlow[1] | 0},${curGlow[2] | 0},${(0.16 * tw).toFixed(3)})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(sx, sy, m.r, 0, Math.PI * 2);
        ctx.fill();
      } else {
        pts.push({ x: sx, y: sy, r: m.r, z: m.z, tw });
      }
    }

    // Fine luminous filaments weaving near cursor
    if (pStrength > 0.02) {
      ctx.lineWidth = 0.8;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const dp = Math.hypot(a.x - px, a.y - py);
        if (dp < 185) {
          const op = (1 - dp / 185) * 0.3 * pStrength;
          ctx.strokeStyle = `rgba(${curStar[0] | 0},${curStar[1] | 0},${curStar[2] | 0},${op.toFixed(3)})`;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(px, py);
          ctx.stroke();
        }
      }
    }

    for (const p of pts) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${curStar[0] | 0},${curStar[1] | 0},${curStar[2] | 0},${(p.tw * 0.78).toFixed(3)})`;
      ctx.fill();
    }

    // 4. Concentric Optical Click Shockwaves
    for (let i = ripples.length - 1; i >= 0; i--) {
      const rp = ripples[i];
      rp.r += 8;
      rp.life *= 0.94;
      if (rp.life < 0.02) { ripples.splice(i, 1); continue; }
      ctx.beginPath();
      ctx.arc(rp.x * w, rp.y * h, rp.r, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(${curStar[0] | 0},${curStar[1] | 0},${curStar[2] | 0},${(rp.life * 0.34).toFixed(3)})`;
      ctx.lineWidth = 1.3;
      ctx.stroke();
    }

    if (!reduced) raf = requestAnimationFrame(draw);
  };

  // Magnetic subtle pull on Hero CTA buttons
  const magBtns = $$('.showcase-actions > :is(button, a)', hero);
  const onBtnMove = (e) => {
    if (reduced || e.pointerType !== 'mouse') return;
    const b = e.currentTarget;
    const r = b.getBoundingClientRect();
    const dx = ((e.clientX - r.left) / r.width - 0.5) * 10;
    const dy = ((e.clientY - r.top) / r.height - 0.5) * 6;
    b.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
  };
  const onBtnLeave = (e) => { e.currentTarget.style.transform = ''; };
  magBtns.forEach((b) => {
    b.addEventListener('pointermove', onBtnMove, { passive: true });
    b.addEventListener('pointerleave', onBtnLeave, { passive: true });
  });

  const onMove = (e) => {
    if (e.pointerType !== 'mouse') return;
    const r = hero.getBoundingClientRect();
    if (!r.width || !r.height) return;
    mx = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    my = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
    hasPointer = true;
  };
  const onLeave = () => { hasPointer = false; };
  const onClick = (e) => {
    if (reduced || e.target.closest('button, a')) return;
    const r = hero.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const rx = (e.clientX - r.left) / r.width;
    const ry = (e.clientY - r.top) / r.height;
    ripples.push({ x: rx, y: ry, r: 10, life: 1 });
    for (const m of motes) {
      const dx = m.x - rx, dy = m.y - ry;
      const d = Math.hypot(dx, dy);
      if (d < 0.34 && d > 0.001) {
        m.pushX += (dx / d) * 0.011;
        m.pushY += (dy / d) * 0.011;
      }
    }
  };
  const io = new IntersectionObserver((entries) => {
    visible = entries[0]?.isIntersecting ?? true;
    if (visible && !reduced && !raf && alive) raf = requestAnimationFrame(draw);
  });
  io.observe(hero);
  window.addEventListener('resize', resize, { passive: true });
  hero.addEventListener('pointermove', onMove, { passive: true });
  hero.addEventListener('pointerleave', onLeave, { passive: true });
  hero.addEventListener('click', onClick);
  resize();
  if (reduced) draw(1800);
  else raf = requestAnimationFrame(draw);
  return () => {
    alive = false;
    io.disconnect();
    window.removeEventListener('resize', resize);
    hero.removeEventListener('pointermove', onMove);
    hero.removeEventListener('pointerleave', onLeave);
    hero.removeEventListener('click', onClick);
    magBtns.forEach((b) => {
      b.removeEventListener('pointermove', onBtnMove);
      b.removeEventListener('pointerleave', onBtnLeave);
    });
    if (raf) cancelAnimationFrame(raf);
  };
}
function mountShowcase() {
  if (heroScrollCleanup) { heroScrollCleanup(); heroScrollCleanup = null; }
  const hero = $('#hero-top');
  if (!hero) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const stopDesigner = mountDesignerHero(hero, () => 0);
  let stopScroll = () => {};
  if (!reduced) {
    let scrollRaf = 0;
    const updateScroll = () => {
      scrollRaf = 0;
      if (!document.body.contains(hero)) return;
      const h = hero.offsetHeight || 540;
      const p = Math.max(0, Math.min(1, window.scrollY / (h * 0.95)));
      hero.style.setProperty('--hero-offset', `${(p * 30).toFixed(1)}px`);
      hero.style.setProperty('--hero-story-y', `${(-p * 18).toFixed(1)}px`);
      hero.style.setProperty('--hero-story-o', (1 - p * 0.6).toFixed(3));
    };
    const onScroll = () => { if (!scrollRaf) scrollRaf = requestAnimationFrame(updateScroll); };
    window.addEventListener('scroll', onScroll, { passive: true });
    updateScroll();
    stopScroll = () => {
      window.removeEventListener('scroll', onScroll);
      if (scrollRaf) cancelAnimationFrame(scrollRaf);
    };
  }
  heroScrollCleanup = () => { stopDesigner(); stopScroll(); };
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
