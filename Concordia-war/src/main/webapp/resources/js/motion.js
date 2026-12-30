/* Shared member motion. Keep the header in place when the router replaces the content. */
let started = false;
let profileSpy = null;
let revealObserver;
let observeRaf = 0;
let scrollRaf = 0;
let entrance;
const coins = new Map();
const gliderMemory = new Map();
const preference = matchMedia('(prefers-reduced-motion: reduce)');
const reduced = () => preference.matches;
const A = () => window.anime;
const L = () => window.lottie;
const isCommunity = () => document.body.classList.contains('community');

function syncScrollEffects() {
  const y = Math.max(0, window.scrollY);
  document.body.classList.toggle('scrolled', y > 10);
  if (document.body.dataset.page !== 'home') return;
  const art = document.querySelector('.showcase-art');
  if (art) art.style.setProperty('--hero-offset', reduced() ? '0px' : Math.min(56, y * .1) + 'px');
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
    coins.set(el, anim);
    const host = el.closest('.panel, .store-wallet-bar') || el;
    host.addEventListener('pointerenter', () => {
      if (el.isConnected && !reduced()) anim.goToAndPlay(0, true);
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

// Persistent FLIP sliding indicator: remembers last active rect per bar key so even re-rendered tabs glide smoothly.
function syncGlider(container, activeSelector, gliderClass, instant) {
  let glider = container.querySelector(`:scope > .${gliderClass}`);
  const active = container.querySelector(activeSelector);
  const key = gliderClass + ':' + (container.getAttribute('aria-label') || container.dataset.tabGroup || container.className);
  if (!active?.offsetWidth) {
    if (glider) {
      glider.style.opacity = '0';
      glider.style.pointerEvents = 'none';
    }
    return;
  }
  const target = {
    left: active.offsetLeft,
    top: active.offsetTop,
    width: active.offsetWidth,
    height: active.offsetHeight,
  };
  const prev = gliderMemory.get(key);
  let wasNew = false;
  if (!glider) {
    glider = document.createElement('span');
    glider.className = gliderClass;
    glider.setAttribute('aria-hidden', 'true');
    container.append(glider);
    container.classList.add('has-glider');
    wasNew = true;
  } else if (glider.hidden) {
    glider.hidden = false;
  }
  const moved = prev && (Math.abs(prev.left - target.left) > 1 || Math.abs(prev.width - target.width) > 1);
  if (wasNew && moved && !instant && !reduced()) {
    glider.style.transition = 'none';
    glider.style.width = prev.width + 'px';
    glider.style.height = prev.height + 'px';
    glider.style.transform = `translate3d(${prev.left}px,${prev.top}px,0)`;
    glider.style.opacity = '1';
    void glider.offsetWidth;
  } else if ((wasNew && !moved) || instant || reduced()) {
    glider.style.transition = 'none';
  }
  if (!(wasNew && !moved) && !instant && !reduced()) {
    glider.style.transition = '';
  }
  glider.style.width = target.width + 'px';
  glider.style.height = target.height + 'px';
  glider.style.transform = `translate3d(${target.left}px,${target.top}px,0)`;
  glider.style.opacity = '1';
  gliderMemory.set(key, target);
}

function syncAllGliders(root = document, instant = false) {
  if (!isCommunity()) return;
  const nav = document.querySelector('#bar nav.main-nav');
  if (nav) syncGlider(nav, ':scope > [aria-current]', 'cc-nav-glide', instant);
  root.querySelectorAll('.seg-tabs, .browse-tabs').forEach((bar) => {
    syncGlider(
      bar,
      ':scope > a[aria-current="page"], :scope > button[aria-selected="true"], :scope > button[aria-pressed="true"]',
      'cc-seg-glide',
      instant,
    );
  });
}

function handleActionFeedback(e) {
  if (!isCommunity()) return;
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
    if (e.pointerType !== 'mouse' || card.disabled || reduced()) return;
    triggerArcadeHover(card, true);
  });
  card.addEventListener('pointerleave', () => {
    triggerArcadeHover(card, false);
  });
}

function triggerArcadeHover(card, entering) {
  if (reduced()) return;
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

// Reveal progress without overwriting real balances or other server-rendered values.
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

function animateRoute(root) {
  entrance?.cancel();
  if (reduced() || document.body.dataset.page === 'home') return;
  const view = root.querySelector('.member-view') || root.querySelector('.member-body') || root.firstElementChild;
  if (view?.animate) {
    entrance = view.animate(
      [{ opacity: .72, transform: 'translateY(4px)' }, { opacity: 1, transform: 'translateY(0)' }],
      { duration: 200, easing: 'cubic-bezier(.22,1,.36,1)' },
    );
  }
}

// Observe only content below the first screen. It stays readable if motion is disabled.
function watchSections(root) {
  revealObserver?.disconnect();
  if (!isCommunity() || reduced() || !window.IntersectionObserver) return;
  const sections = root.querySelectorAll(
    '.home-picks > *, .home-edition > section, .home-invitations > section, .detail-card, ' +
    '.member-body > section, .profile-main > section, .ach-track-panel, .arc-shelf > button, ' +
    '.event-grid > article, .event-grid > .saved-card-wrap',
  );
  revealObserver = new IntersectionObserver((entries, observer) => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      observer.unobserve(target);
      if (!target.isConnected || reduced() || target.matches(':focus-within')) continue;
      target.animate?.(
        [{ opacity: .38, transform: 'translateY(16px)' }, { opacity: 1, transform: 'translateY(0)' }],
        { duration: 480, easing: 'cubic-bezier(.2,.8,.2,1)', id: 'member-section' },
      );
    }
  });
  for (const section of sections) {
    if (section.getBoundingClientRect().top >= innerHeight) revealObserver.observe(section);
  }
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

function hydrateInteractiveNodes(root) {
  for (const [el, animation] of coins) {
    if (el.isConnected) continue;
    animation.destroy();
    coins.delete(el);
  }
  syncAllGliders(root);
  if (reduced() || !isCommunity()) return;
  mountLottieCoins(root);
  animateBars(root);
  root.querySelectorAll('.arc-shelf > button').forEach(bindArcadeHover);
}

// Ignore text edits, SVG frames and other DOM updates that cannot add new controls.
function watchAsyncHydration() {
  const main = document.getElementById('main');
  const observer = new MutationObserver((changes) => {
    if (observeRaf || !isCommunity()) return;
    const inserted = changes.some(({ addedNodes, removedNodes }) =>
      [...addedNodes, ...removedNodes].some((node) => node instanceof HTMLElement),
    );
    if (!inserted) return;
    observeRaf = requestAnimationFrame(() => {
      observeRaf = 0;
      hydrateInteractiveNodes(main);
    });
  });
  observer.observe(main, { childList: true, subtree: true });
}

export function initMotion() {
  if (started) return;
  started = true;
  const measure = () => {
    syncScrollEffects();
    syncAllGliders(document, true);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', measure, { passive: true });
  document.fonts?.addEventListener('loadingdone', measure);
  preference.addEventListener('change', () => {
    entrance?.cancel();
    for (const anim of document.getAnimations()) {
      if (anim.id === 'member-section') anim.cancel();
    }
    for (const anim of coins.values()) anim.goToAndStop(0, true);
    measure();
    watchSections(document.getElementById('main'));
    hydrateInteractiveNodes(document.getElementById('main'));
  });
  document.addEventListener('click', handleActionFeedback, { passive: true });
  document.addEventListener('input', handleGameInputFeedback, { passive: true });
  measure();
  watchAsyncHydration();
}

export function animateView(root, changedPage = false) {
  if (!root) return;
  if (root.id === 'main') {
    profileSpy?.disconnect();
    syncScrollEffects();
    watchSections(root);
    if (changedPage && isCommunity()) animateRoute(root);
    if (isCommunity() && ['profile', 'settings'].includes(document.body.dataset.page)) {
      bindProfileScrollSpy(root);
    }
  }
  hydrateInteractiveNodes(root);
}
