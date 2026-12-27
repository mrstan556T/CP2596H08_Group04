/* CONCORDIA — Zero-library 60fps UI physics (sticky scroll state + Member Pass tilt) */

let started = false;
let isScrolled = null;
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function syncScrollState() {
  const next = window.scrollY > 12;
  if (next === isScrolled) return;
  isScrolled = next;
  document.body.classList.toggle('scrolled', next);
}

function bindPassTilt(card) {
  let rect = null;
  let raf = 0;
  let mx = 0;
  let my = 0;
  let px = 0.5;
  let py = 0.5;

  card.addEventListener('pointerenter', (e) => {
    if (e.pointerType !== 'mouse' || reduced()) return;
    rect = card.getBoundingClientRect();
  });

  card.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType !== 'mouse' || !rect || !rect.width || !rect.height) return;
      px = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      py = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
      mx = (px - 0.5) * 14;
      my = (0.5 - py) * 14;
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        card.style.setProperty('--mx', `${(px * 100).toFixed(1)}%`);
        card.style.setProperty('--my', `${(py * 100).toFixed(1)}%`);
        card.style.transform = `perspective(1100px) rotateX(${my.toFixed(2)}deg) rotateY(${mx.toFixed(2)}deg) scale(1.015)`;
      });
    },
    { passive: true },
  );

  card.addEventListener('pointerleave', () => {
    rect = null;
    if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
    card.style.transform = '';
  });
}

export function initMotion() {
  if (started) return;
  started = true;
  window.addEventListener('scroll', syncScrollState, { passive: true });
  syncScrollState();
}

export function animateView(root) {
  syncScrollState();
  if (!root || reduced()) return;
  const pass = root.querySelector('.city-pass');
  if (pass) bindPassTilt(pass);
}
