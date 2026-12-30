/* CONCORDIA — Signature Apple / Google Interactive Motion System (Anime.js v5 + Lottie SVG) */

let started = false;
let isScrolled = null;
let viewObserver = null;
let profileSpy = null;
let homeRevealObs = null;
let heroCleanup = null;
let observeRaf = 0;
let scrollRaf = 0;

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const A = () => (typeof window !== 'undefined' ? window.anime : null);
const L = () => (typeof window !== 'undefined' ? window.lottie : null);
const isCommunity = () => document.body.classList.contains('community');
const isCreatePage = () => document.body.dataset.page === 'create';

/* 1. Sticky Navbar State, Top Scroll Progress Hairline & Home Hero Scroll Parallax */
function ensureScrollBar() {
  const bar = document.getElementById('bar');
  if (!bar) return null;
  let line = bar.querySelector('#cc-scroll-bar');
  if (!line) {
    line = document.createElement('span');
    line.id = 'cc-scroll-bar';
    line.setAttribute('aria-hidden', 'true');
    bar.appendChild(line);
  }
  return line;
}

function syncScrollEffects() {
  const y = window.scrollY || 0;
  const next = y > 10;
  if (next !== isScrolled) {
    isScrolled = next;
    document.body.classList.toggle('scrolled', next);
  }
  const line = ensureScrollBar();
  if (line) {
    const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const ratio = Math.max(0, Math.min(1, y / max));
    line.style.transform = `scaleX(${ratio.toFixed(4)})`;
  }
  if (!reduced() && document.body.dataset.page === 'home') {
    const art = document.querySelector('.cc-intro .cc-art');
    const copy = document.querySelector('.cc-intro .cc-intro-copy');
    if (art && y < 920) {
      const shift = Math.min(84, y * 0.13);
      art.dataset.scrollTransform = `translate3d(0, ${shift.toFixed(1)}px, 0)`;
      if (!art.dataset.pointerActive) art.style.transform = art.dataset.scrollTransform;
    }
    if (copy && y < 920) {
      copy.style.transform = `translate3d(0, ${(y * 0.06).toFixed(1)}px, 0)`;
    }
    const dots = [...document.querySelectorAll('.hero-dots button[data-id]')];
    if (dots.length) {
      let activeId = 'hero-top';
      for (const id of ['highlights', 'city', 'member-perks']) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= window.innerHeight * 0.45) activeId = id;
      }
      for (const d of dots) {
        if (d.dataset.id === activeId) d.setAttribute('aria-current', 'true');
        else d.removeAttribute('aria-current');
      }
    }
  }
}

function onScroll() {
  if (scrollRaf) return;
  scrollRaf = requestAnimationFrame(() => {
    scrollRaf = 0;
    syncScrollEffects();
  });
}

/* Bodymovin 5.7.4 Lottie Vector JSON — Spinning Brass-Gold Coin */
const LOTTIE_GOLD_COIN = {
  v: '5.7.4', fr: 60, ip: 0, op: 60, w: 64, h: 64, nm: 'ConcordiaGoldCoin', ddd: 0, assets: [],
  layers: [{
    ddd: 0, ind: 1, ty: 4, nm: 'Coin', sr: 1, ao: 0, bm: 0, ip: 0, op: 60, st: 0,
    ks: {
      o: { a: 0, k: 100 }, r: { a: 0, k: 0 }, p: { a: 0, k: [32, 32, 0] }, a: { a: 0, k: [0, 0, 0] },
      s: {
        a: 1,
        k: [
          { t: 0, s: [100, 100, 100], e: [22, 100, 100], i: { x: [0.42, 0.42, 0.42], y: [1, 1, 1] }, o: { x: [0.58, 0.58, 0.58], y: [0, 0, 0] } },
          { t: 22, s: [22, 100, 100], e: [100, 100, 100], i: { x: [0.42, 0.42, 0.42], y: [1, 1, 1] }, o: { x: [0.58, 0.58, 0.58], y: [0, 0, 0] } },
          { t: 44, s: [100, 100, 100] },
        ],
      },
    },
    shapes: [
      {
        ty: 'gr', nm: 'Star', bm: 0, hd: false,
        it: [
          { ty: 'sr', sy: 1, d: 1, pt: { a: 0, k: 4 }, p: { a: 0, k: [0, 0] }, r: { a: 0, k: 0 }, ir: { a: 0, k: 5 }, is: { a: 0, k: 0 }, or: { a: 0, k: 12 }, os: { a: 0, k: 0 }, nm: 'Star1', hd: false },
          { ty: 'fl', c: { a: 0, k: [1, 0.984, 0.922, 1] }, o: { a: 0, k: 100 }, r: 1, bm: 0, nm: 'F2', hd: false },
          { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 }, sk: { a: 0, k: 0 }, sa: { a: 0, k: 0 }, nm: 'T2' },
        ],
      },
      {
        ty: 'gr', nm: 'Outer', bm: 0, hd: false,
        it: [
          { ty: 'el', d: 1, p: { a: 0, k: [0, 0] }, s: { a: 0, k: [44, 44] }, nm: 'E1', hd: false },
          { ty: 'st', c: { a: 0, k: [0.706, 0.325, 0.035, 1] }, o: { a: 0, k: 100 }, w: { a: 0, k: 4 }, lc: 2, lj: 2, bm: 0, nm: 'S1', hd: false },
          { ty: 'fl', c: { a: 0, k: [0.961, 0.62, 0.043, 1] }, o: { a: 0, k: 100 }, r: 1, bm: 0, nm: 'F1', hd: false },
          { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 }, sk: { a: 0, k: 0 }, sa: { a: 0, k: 0 }, nm: 'T1' },
        ],
      },
    ],
  }],
};

/* Bodymovin 5.7.4 Lottie Vector JSON — Stroke-Draw Success Checkmark */
const LOTTIE_CHECK = {
  v: '5.7.4', fr: 60, ip: 0, op: 45, w: 64, h: 64, nm: 'ConcordiaCheck', ddd: 0, assets: [],
  layers: [
    {
      ddd: 0, ind: 1, ty: 4, nm: 'Tick', sr: 1, ao: 0, bm: 0, ip: 0, op: 45, st: 0,
      ks: { o: { a: 0, k: 100 }, r: { a: 0, k: 0 }, p: { a: 0, k: [32, 32, 0] }, a: { a: 0, k: [0, 0, 0] }, s: { a: 0, k: [100, 100, 100] } },
      shapes: [{
        ty: 'gr', nm: 'Mark', bm: 0, hd: false,
        it: [
          { ty: 'sh', d: 1, ks: { a: 0, k: { c: false, v: [[-10, 1], [-2, 9], [12, -8]], i: [[0, 0], [0, 0], [0, 0]], o: [[0, 0], [0, 0], [0, 0]] } }, nm: 'P1', hd: false },
          { ty: 'tm', s: { a: 0, k: 0 }, e: { a: 1, k: [{ t: 10, s: [0], e: [100], i: { x: [0.22], y: [1] }, o: { x: [0.36], y: [0] } }, { t: 32, s: [100] }] }, o: { a: 0, k: 0 }, m: 1, nm: 'TM1', hd: false },
          { ty: 'st', c: { a: 0, k: [0.075, 0.451, 0.2, 1] }, o: { a: 0, k: 100 }, w: { a: 0, k: 4.5 }, lc: 2, lj: 2, bm: 0, nm: 'TS1', hd: false },
          { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 }, sk: { a: 0, k: 0 }, sa: { a: 0, k: 0 }, nm: 'TT1' },
        ],
      }],
    },
    {
      ddd: 0, ind: 2, ty: 4, nm: 'Ring', sr: 1, ao: 0, bm: 0, ip: 0, op: 45, st: 0,
      ks: {
        o: { a: 0, k: 100 }, r: { a: 0, k: 0 }, p: { a: 0, k: [32, 32, 0] }, a: { a: 0, k: [0, 0, 0] },
        s: { a: 1, k: [{ t: 0, s: [60, 60, 100], e: [100, 100, 100], i: { x: [0.22, 0.22, 0.22], y: [1, 1, 1] }, o: { x: [0.36, 0.36, 0.36], y: [0, 0, 0] } }, { t: 20, s: [100, 100, 100] }] },
      },
      shapes: [{
        ty: 'gr', nm: 'Circle', bm: 0, hd: false,
        it: [
          { ty: 'el', d: 1, p: { a: 0, k: [0, 0] }, s: { a: 0, k: [48, 48] }, nm: 'C1', hd: false },
          { ty: 'st', c: { a: 0, k: [0.075, 0.451, 0.2, 1] }, o: { a: 0, k: 100 }, w: { a: 0, k: 3.5 }, lc: 2, lj: 2, bm: 0, nm: 'CS1', hd: false },
          { ty: 'fl', c: { a: 0, k: [0.902, 0.957, 0.918, 1] }, o: { a: 0, k: 100 }, r: 1, bm: 0, nm: 'CF1', hd: false },
          { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 }, sk: { a: 0, k: 0 }, sa: { a: 0, k: 0 }, nm: 'CT1' },
        ],
      }],
    },
  ],
};

/* 2. Lottie Gold Coin (Responsive on Mount, Hover & Click) */
function mountLottieCoins(root) {
  const lottie = L();
  if (!lottie || reduced()) return;
  root.querySelectorAll('.coin-moment-badge, .store-coin-icon').forEach((el) => {
    if (el.dataset.lottieMounted === '1') return;
    el.dataset.lottieMounted = '1';
    el.innerHTML = '';
    const anim = lottie.loadAnimation({
      container: el,
      renderer: 'svg',
      loop: false,
      autoplay: true,
      animationData: structuredClone(LOTTIE_GOLD_COIN),
    });
    const host = el.closest('.panel, .store-wallet-bar') || el;
    host.addEventListener('pointerenter', () => {
      if (el.isConnected) anim.goToAndPlay(0, true);
    });
    el.addEventListener('click', () => {
      if (!el.isConnected) return;
      anim.goToAndPlay(0, true);
      const anime = A();
      if (anime?.animate && anime.createSpring) {
        anime.animate(el, {
          scale: [1, 1.18, 1],
          duration: 320,
          ease: anime.createSpring({ stiffness: 420, damping: 20 }),
          onComplete: () => { el.style.transform = ''; },
        });
      }
    });
  });
}

export function mountLottieSuccess(el) {
  const lottie = L();
  if (!el || !lottie) return;
  el.innerHTML = '';
  lottie.loadAnimation({
    container: el,
    renderer: 'svg',
    loop: false,
    autoplay: !reduced(),
    animationData: structuredClone(LOTTIE_CHECK),
  });
}

/* 3. Spring-Gliding Pill Capsules (Top Nav & All Segmented Controls) */
function syncGlider(container, activeSelector, gliderClass, instant = false) {
  if (!container || !container.isConnected) return;
  let glider = container.querySelector(`:scope > .${gliderClass}`);
  const active = container.querySelector(activeSelector);
  if (!active || active.offsetWidth === 0) {
    if (glider) glider.style.opacity = '0';
    return;
  }
  const hadGlider = !!glider;
  if (!glider) {
    glider = document.createElement('span');
    glider.className = gliderClass;
    glider.setAttribute('aria-hidden', 'true');
    container.append(glider);
    container.classList.add('has-glider');
  }
  const x = active.offsetLeft;
  const y = active.offsetTop;
  const w = active.offsetWidth;
  const h = active.offsetHeight;
  const anime = A();
  if (instant || !hadGlider || reduced() || !anime?.animate || !anime.createSpring) {
    glider.style.opacity = '1';
    glider.style.width = `${w}px`;
    glider.style.height = `${h}px`;
    glider.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    return;
  }
  glider.style.opacity = '1';
  anime.animate(glider, {
    translateX: x,
    translateY: y,
    width: w,
    height: h,
    ease: anime.createSpring({ stiffness: 400, damping: 28, mass: 0.76 }),
  });
}

function syncAllGliders(root = document, instant = false) {
  if (!isCommunity()) return;
  const nav = document.querySelector('#bar nav.main-nav');
  if (nav) {
    syncGlider(nav, ':scope > a[aria-current], :scope > button[aria-current]', 'cc-nav-glide', instant);
  }
  if (isCreatePage()) return;
  root.querySelectorAll('.seg-tabs, .browse-tabs').forEach((bar) => {
    syncGlider(
      bar,
      ':scope > a[aria-current="page"], :scope > button[aria-selected="true"], :scope > button[aria-pressed="true"]',
      'cc-seg-glide',
      instant,
    );
  });
}

/* 4. Contained Tactile Ripple & Elastic Press Feedback */
function spawnRippleAndPress(e) {
  if (reduced() || e.button !== 0 || !isCommunity() || isCreatePage()) return;
  const btn = e.target.closest(
    'button.primary, button.outline, a.outline, a.new-event, button.new-event, a.host-create-cta, .discover-hero-actions button, .city-pill, .redeem-link, .host-start, .cc-primary, .cc-secondary',
  );
  if (!btn || btn.disabled) return;
  const r = btn.getBoundingClientRect();
  const cs = getComputedStyle(btn);
  if (r.width && r.height && cs.position !== 'static' && cs.overflow === 'hidden') {
    const size = Math.max(r.width, r.height) * 1.45;
    const wave = document.createElement('span');
    wave.className = 'cc-ripple';
    wave.style.width = wave.style.height = `${size}px`;
    wave.style.left = `${e.clientX - r.left - size / 2}px`;
    wave.style.top = `${e.clientY - r.top - size / 2}px`;
    btn.appendChild(wave);
    wave.addEventListener('animationend', () => wave.remove(), { once: true });
    setTimeout(() => wave.remove(), 480);
  }
  const anime = A();
  if (anime?.animate && anime.createSpring) {
    anime.animate(btn, {
      scale: [0.96, 1],
      ease: anime.createSpring({ stiffness: 520, damping: 26, mass: 0.7 }),
      onComplete: () => { btn.style.transform = ''; },
    });
  }
}

/* 7. Bookmark Spring Pop, Tab Glider Sync & Crossword Letter Pop */
function handleActionFeedback(e) {
  if (!isCommunity() || isCreatePage()) return;
  const anime = A();
  const pin = e.target.closest('.pin-event');
  if (pin && !reduced()) {
    if (anime?.animate && anime.createSpring) {
      anime.animate(pin, {
        scale: [1, 1.22, 1],
        duration: 300,
        ease: anime.createSpring({ stiffness: 460, damping: 20 }),
        onComplete: () => { pin.style.transform = ''; },
      });
    } else {
      pin.classList.remove('cc-pop');
      void pin.offsetWidth;
      pin.classList.add('cc-pop');
    }
  }
  if (e.target.closest('.seg-tabs button, .seg-tabs a, .browse-tabs button')) {
    requestAnimationFrame(() => syncAllGliders(document, false));
  }
}

function handleGameInputFeedback(e) {
  if (reduced()) return;
  const anime = A();
  if (!anime?.animate) return;
  if (e.target.matches('dialog.game-dialog .word-board input') && e.target.value) {
    anime.animate(e.target, {
      scale: [0.86, 1.12, 1],
      duration: 240,
      ease: 'outBack',
      onComplete: () => { e.target.style.transform = ''; },
    });
  }
}

/* 8. Smooth Inner Artwork Hover Physics for 3 Mini-Game Cards (Zero Stiff Card Tilt) */
function bindArcadeHover(card) {
  if (card.dataset.arcadeBound === '1' || reduced()) return;
  card.dataset.arcadeBound = '1';
  card.addEventListener('pointerenter', (e) => {
    if (e.pointerType !== 'mouse' || card.disabled) return;
    triggerArcadeHover(card, true);
  });
  card.addEventListener('pointerleave', () => {
    triggerArcadeHover(card, false);
  });
}

function triggerArcadeHover(card, entering) {
  const anime = A();
  if (!anime?.animate || !anime.createSpring) return;
  const spring = anime.createSpring({ stiffness: 320, damping: 21, mass: 0.85 });

  const needle = card.querySelector('.wheel-needle');
  const rotor = card.querySelector('.wheel-rotor');
  if (needle) {
    anime.animate(needle, { rotate: entering ? [-20, 8, -4, 0] : 0, duration: 500, ease: spring });
  }
  if (rotor) {
    anime.animate(rotor, { rotate: entering ? '+=135deg' : '+=0deg', duration: 820, ease: 'outExpo' });
  }

  const back = card.querySelector('.trivia-card.t-back');
  const mid = card.querySelector('.trivia-card.t-mid');
  const front = card.querySelector('.trivia-card.t-front');
  if (back && mid && front) {
    anime.animate(back, { translateX: entering ? -32 : -15, translateY: entering ? -3 : 4, rotate: entering ? -20 : -9, ease: spring });
    anime.animate(mid, { translateX: entering ? 30 : 14, translateY: entering ? -3 : 4, rotate: entering ? 19 : 8, ease: spring });
    anime.animate(front, { translateY: entering ? -6 : 0, ease: spring });
  }

  const tiles = card.querySelectorAll('.arc-stage-grid .tile-cell');
  if (tiles.length) {
    anime.animate(tiles, {
      translateY: entering ? -5 : 0,
      delay: anime.stagger(32, { from: 'center' }),
      ease: spring,
    });
  }
}

/* 9. Animated Odometer / Tabular Counter Roll-Up (Mutation-Safe Lock) */
function animateNumbers(root) {
  const anime = A();
  if (!anime?.animate || reduced()) return;
  const nodes = root.querySelectorAll('.wallet-amount, .wallet-metric-val, [data-game-balance], .viz-kpi strong');
  nodes.forEach((el) => {
    if (el.dataset.counting === '1') return;
    const raw = (el.textContent || '').trim();
    if (!raw || raw === '—' || el.dataset.countedVal === raw) return;
    if (/[a-zA-Z/]/.test(raw.replace(/USD/g, ''))) return;
    const isUsd = raw.startsWith('$');
    const isPct = raw.endsWith('%');
    const target = Number(raw.replace(/[^0-9.-]/g, ''));
    if (!Number.isFinite(target) || target === 0) {
      el.dataset.countedVal = raw;
      return;
    }
    el.dataset.counting = '1';
    el.dataset.countedVal = raw;
    const state = { v: 0 };
    anime.animate(state, {
      v: target,
      duration: 540,
      ease: 'outExpo',
      onUpdate: () => {
        if (!el.isConnected) return;
        if (isUsd) {
          el.textContent = '$' + state.v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        } else if (isPct) {
          el.textContent = (Number.isInteger(target) ? Math.round(state.v) : state.v.toFixed(1)) + '%';
        } else {
          el.textContent = Math.round(state.v).toLocaleString('en-US');
        }
      },
      onComplete: () => {
        if (el.isConnected) el.textContent = raw;
        delete el.dataset.counting;
      },
    });
  });
}

/* 10. Clean Progress Bar Reveal */
function animateBars(root) {
  const anime = A();
  if (!anime?.animate || reduced()) return;
  const fills = [...root.querySelectorAll('.occ-bar > i')].filter((el) => el.dataset.barDone !== '1');
  fills.forEach((el) => {
    el.dataset.barDone = '1';
    const w = el.style.width;
    if (!w || w === '0%') return;
    anime.animate(el, {
      scaleX: [0, 1],
      duration: 540,
      ease: 'outExpo',
      onComplete: () => { el.style.transform = ''; },
    });
  });
}

/* 11. Deep Obsidian 3D Interactive Home Stage (Depth Motes, Dual Rings, 3D Parallax & Scroll Choreography) */
function mountHome3DStage(root) {
  heroCleanup?.();
  heroCleanup = null;
  const intro = root.querySelector('.cc-intro');
  if (!intro || reduced()) return;

  const art = intro.querySelector('.cc-art');
  const copy = intro.querySelector('.cc-intro-copy');
  if (art && !art.querySelector('.cc-ring-outer')) {
    const outer = document.createElement('div');
    outer.className = 'cc-ring-outer';
    outer.setAttribute('aria-hidden', 'true');
    art.prepend(outer);
  }

  let canvas = intro.querySelector('.cc-depth-field');
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.className = 'cc-depth-field';
    canvas.setAttribute('aria-hidden', 'true');
    intro.prepend(canvas);
  }
  const ctx = canvas.getContext('2d');
  let w = 0;
  let h = 0;
  const resize = () => {
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    w = intro.clientWidth || window.innerWidth;
    h = intro.clientHeight || 600;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();

  const rain = Array.from({ length: 34 }, () => ({
    x: Math.random(),
    y: Math.random(),
    len: 32 + Math.random() * 54,
    speed: 0.0022 + Math.random() * 0.0024,
    alpha: 0.05 + Math.random() * 0.08,
  }));
  const sparks = Array.from({ length: 28 }, (_, i) => ({
    x: 0.45 + Math.random() * 0.52,
    y: Math.random(),
    z: 0.35 + (i % 4) * 0.2,
    r: 1.1 + (i % 3) * 0.8,
    vy: -0.00022 - Math.random() * 0.00032,
    vx: (Math.random() - 0.5) * 0.00014,
    phase: Math.random() * Math.PI * 2,
    warm: i % 3 !== 0,
  }));

  let tx = 0;
  let ty = 0;
  let cx = 0;
  let cy = 0;
  let visible = true;
  let raf = 0;

  const onMove = (e) => {
    if (e.pointerType !== 'mouse') return;
    const rect = intro.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    tx = (nx - 0.5) * 2;
    ty = (ny - 0.5) * 2;
    intro.style.setProperty('--hx', `${(nx * 100).toFixed(1)}%`);
    intro.style.setProperty('--hy', `${(ny * 100).toFixed(1)}%`);
    if (art) art.dataset.pointerActive = '1';
  };
  const onLeave = () => {
    tx = 0;
    ty = 0;
    if (art) delete art.dataset.pointerActive;
  };
  intro.addEventListener('pointermove', onMove, { passive: true });
  intro.addEventListener('pointerleave', onLeave, { passive: true });
  window.addEventListener('resize', resize, { passive: true });

  const visObs = new IntersectionObserver(([entry]) => {
    visible = !!entry?.isIntersecting;
    if (visible && !raf) raf = requestAnimationFrame(tick);
  });
  visObs.observe(intro);

  function tick(now) {
    raf = 0;
    if (!intro.isConnected || !visible || document.hidden) return;
    cx += (tx - cx) * 0.07;
    cy += (ty - cy) * 0.07;

    if (art) {
      const px = (cx * 12).toFixed(1);
      const py = (cy * 8).toFixed(1);
      const scrollShift = Math.min(84, (window.scrollY || 0) * 0.13);
      art.style.transform = `translate3d(${px}px, ${(scrollShift + Number(py)).toFixed(1)}px, 0)`;
    }

    if (ctx && w && h) {
      ctx.clearRect(0, 0, w, h);
      ctx.lineWidth = 1;
      for (const drop of rain) {
        drop.x = (drop.x - drop.speed * 0.34 + 1) % 1;
        drop.y = (drop.y + drop.speed) % 1;
        const x1 = drop.x * w;
        const y1 = drop.y * h;
        ctx.strokeStyle = `rgba(176, 224, 240, ${drop.alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x1 - drop.len * 0.34, y1 + drop.len);
        ctx.stroke();
      }
      const t = now * 0.0014;
      for (const s of sparks) {
        s.x = (s.x + s.vx + Math.sin(t + s.phase) * 0.00012 + 1) % 1;
        s.y = (s.y + s.vy + 1) % 1;
        const sx = s.x * w + cx * 22 * s.z;
        const sy = s.y * h + cy * 16 * s.z;
        const alpha = (0.24 + 0.42 * s.z) * (0.55 + 0.45 * Math.sin(t * 1.4 + s.phase));
        ctx.beginPath();
        ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
        ctx.fillStyle = s.warm
          ? `rgba(255, 196, 134, ${alpha.toFixed(3)})`
          : `rgba(128, 206, 255, ${alpha.toFixed(3)})`;
        ctx.fill();
      }
    }
    raf = requestAnimationFrame(tick);
  }
  raf = requestAnimationFrame(tick);

  heroCleanup = () => {
    if (raf) cancelAnimationFrame(raf);
    visObs.disconnect();
    intro.removeEventListener('pointermove', onMove);
    intro.removeEventListener('pointerleave', onLeave);
    window.removeEventListener('resize', resize);
  };
}

function animateHomeExperience(root) {
  mountHome3DStage(root);
  const anime = A();
  if (!anime?.animate || !anime.stagger || reduced()) return;

  const copy = root.querySelector('.cc-intro-copy');
  if (copy && copy.dataset.heroDone !== '1') {
    copy.dataset.heroDone = '1';
    const parts = [...copy.querySelectorAll('h1, p, .cc-start, .hero-quick-links')];
    if (parts.length) {
      anime.animate(parts, {
        opacity: [0, 1],
        translateY: [20, 0],
        duration: 600,
        delay: anime.stagger(80, { start: 35 }),
        ease: 'outExpo',
        onComplete: () => parts.forEach((el) => { el.style.opacity = ''; el.style.transform = ''; }),
      });
    }
  }

  homeRevealObs?.disconnect();
  if (typeof IntersectionObserver === 'undefined') return;
  const sections = [...root.querySelectorAll('#highlights .spot-lead, #highlights .spot-side, .edition > section')];
  if (!sections.length) return;
  homeRevealObs = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const target = entry.target;
        homeRevealObs.unobserve(target);
        if (target.dataset.revealed === '1') continue;
        target.dataset.revealed = '1';
        const items = target.matches('.district')
          ? [...target.querySelectorAll('.district-photo')]
          : target.matches('.spot-side')
            ? [...target.querySelectorAll('.spot-list a')]
            : [target];
        if (!items.length) continue;
        anime.animate(items, {
          opacity: [0.05, 1],
          translateY: [26, 0],
          scale: [0.975, 1],
          duration: 580,
          delay: anime.stagger(65),
          ease: 'outExpo',
          onComplete: () => items.forEach((el) => { el.style.opacity = ''; el.style.transform = ''; }),
        });
      }
    },
    { rootMargin: '0px 0px -8% 0px', threshold: 0.08 },
  );
  sections.forEach((s) => homeRevealObs.observe(s));
}

function bindProfileScrollSpy(root) {
  profileSpy?.disconnect();
  if (typeof IntersectionObserver === 'undefined') return;
  const navBtns = [...root.querySelectorAll('.profile-nav button[data-id]')];
  if (!navBtns.length) return;
  const sections = navBtns.map((b) => document.getElementById(b.dataset.id)).filter(Boolean);
  profileSpy = new IntersectionObserver(
    (entries) => {
      const visible = entries.find((e) => e.isIntersecting);
      if (!visible) return;
      for (const b of navBtns) {
        if (b.dataset.id === visible.target.id) b.setAttribute('aria-current', 'true');
        else b.removeAttribute('aria-current');
      }
    },
    { rootMargin: '-18% 0px -65% 0px', threshold: 0.05 },
  );
  sections.forEach((s) => profileSpy.observe(s));
}

/* 12. Celebration Burst (Earned Game Win / Daily Check-In / Voucher Claim) */
export function celebrate(originEl) {
  if (reduced()) return;
  const canvas = document.createElement('canvas');
  canvas.className = 'cc-confetti-canvas';
  canvas.width = window.innerWidth * devicePixelRatio;
  canvas.height = window.innerHeight * devicePixelRatio;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(devicePixelRatio, devicePixelRatio);
  document.body.appendChild(canvas);

  const rect = originEl?.getBoundingClientRect?.();
  const ox = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
  const oy = rect ? rect.top + rect.height / 2 : window.innerHeight * 0.36;
  const colors = ['#0b57d0', '#f59e0b', '#137333', '#60a5fa', '#ff673b'];

  const parts = Array.from({ length: 52 }, (_, i) => {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.15;
    const speed = 4.8 + Math.random() * 8.4;
    return {
      x: ox, y: oy,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 2.6,
      w: 5 + Math.random() * 4,
      h: 3 + Math.random() * 3,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.28,
      color: colors[i % colors.length],
      alpha: 1,
      circle: i % 3 === 0,
    };
  });

  const t0 = performance.now();
  function frame(now) {
    const elapsed = now - t0;
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    let alive = 0;
    for (const p of parts) {
      p.vy += 0.24;
      p.vx *= 0.988;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vrot;
      if (elapsed > 820) p.alpha = Math.max(0, 1 - (elapsed - 820) / 600);
      if (p.alpha <= 0.02 || p.y > window.innerHeight + 30) continue;
      alive++;
      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      if (p.circle) {
        ctx.beginPath();
        ctx.arc(0, 0, p.w * 0.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      }
      ctx.restore();
    }
    if (alive > 0 && elapsed < 1550) requestAnimationFrame(frame);
    else canvas.remove();
  }
  requestAnimationFrame(frame);
}

/* 13. Orchestrated Route Entrance Stagger */
function staggerCards(root) {
  if (isCreatePage() || reduced()) return;
  const anime = A();
  const targets = [
    ...root.querySelectorAll(
      '.event-grid:not(.as-list) > .event-tile, .offer-board > .coupon-card, .arc-shelf > button, .pass-stack > .pass-card, .wallet-summary-grid > .panel, .rewards-bento > .panel, .ach-tracks > .panel',
    ),
  ]
    .slice(0, 12)
    .filter((el) => el.dataset.staggered !== '1' && !el.hidden);
  if (!targets.length) return;
  targets.forEach((el) => (el.dataset.staggered = '1'));

  if (anime?.animate && anime.stagger) {
    anime.animate(targets, {
      opacity: [0.01, 1],
      translateY: [14, 0],
      scale: [0.985, 1],
      duration: 360,
      delay: anime.stagger(34),
      ease: 'outExpo',
      onComplete: () => targets.forEach((el) => { el.style.opacity = ''; el.style.transform = ''; }),
    });
  }
}

/* 13. Layout-Locked Pointer-Tracked Luminous Border Trace (0.0px Geometry Shift) */
function bindCardAura(card) {
  if (card.dataset.auraBound === '1' || reduced()) return;
  card.dataset.auraBound = '1';
  card.classList.add('cc-aura-card');
  if (!card.querySelector(':scope > .cc-aura-ring')) {
    const ring = document.createElement('span');
    ring.className = 'cc-aura-ring';
    ring.setAttribute('aria-hidden', 'true');
    card.appendChild(ring);
  }
  let raf = 0;
  card.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    const r = card.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      card.style.setProperty('--mx', `${x.toFixed(1)}px`);
      card.style.setProperty('--my', `${y.toFixed(1)}px`);
    });
  }, { passive: true });
}

function hydrateInteractiveNodes(root) {
  mountLottieCoins(root);
  staggerCards(root);
  animateNumbers(root);
  animateBars(root);
  syncAllGliders(root, false);
  root
    .querySelectorAll(
      '.event-tile:not(.saved-card-wrap .event-tile), .saved-card-wrap, #my-tickets .pass-card, .wallet-primary-card, .wallet-metric-card, .rewards-balance-card, .rewards-streak-card, .arc-shelf > button, .redeem-card.coupon-card, .spot-lead article, .spot-list a, .district-photo, .city-pass',
    )
    .forEach(bindCardAura);
  root.querySelectorAll('.arc-shelf > button').forEach(bindArcadeHover);
}

/* 14. Async DOM Observer */
function watchAsyncHydration() {
  const main = document.getElementById('main');
  if (main && !viewObserver) {
    viewObserver = new MutationObserver(() => {
      if (reduced() || !isCommunity() || isCreatePage()) return;
      if (observeRaf) return;
      observeRaf = requestAnimationFrame(() => {
        observeRaf = 0;
        if (!main.isConnected) return;
        hydrateInteractiveNodes(main);
      });
    });
    viewObserver.observe(main, { childList: true, subtree: true });
  }
}

export function initMotion() {
  if (started) return;
  started = true;
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', () => {
    syncScrollEffects();
    syncAllGliders(document, true);
  }, { passive: true });
  document.addEventListener('pointerdown', spawnRippleAndPress, { passive: true });
  document.addEventListener('click', handleActionFeedback, { passive: true });
  document.addEventListener('input', handleGameInputFeedback, { passive: true });
  syncScrollEffects();
  watchAsyncHydration();
}

export function animateView(root) {
  syncScrollEffects();
  if (!root || !isCommunity()) return;
  syncAllGliders(document, false);
  if (reduced() || isCreatePage()) return;
  watchAsyncHydration();
  if (document.body.dataset.page === 'home') animateHomeExperience(root);
  else {
    heroCleanup?.();
    heroCleanup = null;
  }
  if (document.body.dataset.page === 'profile' || document.body.dataset.page === 'settings') {
    bindProfileScrollSpy(root);
  }
  hydrateInteractiveNodes(root);
}
