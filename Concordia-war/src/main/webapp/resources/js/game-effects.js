import { icon } from './ui.js';

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const preference = 'concordia.gameSound';
let muted = false;
try {
  muted = localStorage.getItem(preference) === 'off';
} catch {
  // Private browsing may disable storage.
}

// Short, non-musical mechanical and UI sounds. Open the audio device only on a user gesture.
let audio;
let volume;
export function enableAudio() {
  if (muted) return;
  try {
    if (!audio) {
      audio = new (window.AudioContext || window.webkitAudioContext)();
      volume = audio.createGain();
      volume.connect(audio.destination);
    }
    volume.gain.value = 1;
    if (audio.state === 'suspended') audio.resume().catch(() => {});
  } catch {
    // Games are playable when the device cannot provide audio.
  }
}

export function soundSwitch(button) {
  if (!window.AudioContext && !window.webkitAudioContext) {
    button.hidden = true;
    return;
  }
  function update() {
    button.innerHTML = icon(muted ? 'volume-x' : 'volume-2', 20);
    button.title = muted ? 'Turn sound on' : 'Mute sounds';
    button.setAttribute('aria-pressed', String(!muted));
  }
  update();
  button.onclick = () => {
    muted = !muted;
    if (muted && volume) volume.gain.value = 0;
    if (!muted) enableAudio();
    try {
      localStorage.setItem(preference, muted ? 'off' : 'on');
    } catch {
      // The in-memory setting still works.
    }
    update();
    window.lucide.createIcons({ root: button });
    sound('select');
  };
}

function pulse(from, to, seconds, gain, type = 'sine', delay = 0) {
  const at = audio.currentTime + delay;
  const osc = audio.createOscillator();
  const envelope = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, at);
  osc.frequency.exponentialRampToValueAtTime(to, at + seconds);
  envelope.gain.setValueAtTime(0.0001, at);
  envelope.gain.exponentialRampToValueAtTime(gain, at + 0.003);
  envelope.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
  osc.connect(envelope).connect(volume);
  osc.start(at);
  osc.stop(at + seconds + 0.01);
}

export function sound(name, strength = 1) {
  if (!audio || audio.state !== 'running' || muted || document.hidden) return;
  switch (name) {
    case 'tick':
      pulse(1650, 420, 0.035, 0.085 * strength, 'triangle');
      pulse(335, 130, 0.044, 0.13 * strength);
      break;
    case 'spin':
      pulse(115, 640, 0.38, 0.09, 'triangle');
      break;
    case 'stop':
      pulse(280, 60, 0.18, 0.22);
      pulse(1750, 390, 0.07, 0.11, 'triangle');
      break;
    case 'key':
      pulse(670, 310, 0.048, 0.055, 'triangle');
      break;
    case 'select':
      pulse(480, 750, 0.075, 0.08);
      break;
    case 'countdown':
      pulse(1100, 880, 0.096, 0.065);
      break;
    case 'wrong':
      pulse(260, 95, 0.24, 0.12, 'triangle');
      pulse(270, 102, 0.22, 0.08, 'triangle', 0.05);
      break;
    case 'correct':
      pulse(510, 1440, 0.21, 0.105);
      pulse(900, 2180, 0.17, 0.045, 'sine', 0.035);
      break;
    case 'coin':
      pulse(1500 * strength, 1730 * strength, 0.19, 0.06);
      pulse(3210 * strength, 3350 * strength, 0.135, 0.023);
      break;
  }
}

export const coin = '<img class="mg-coin" src="resources/assets/xu.svg" alt="" draggable="false">';

export function collectCoins(from, wallet, result, audible = true) {
  const total = wallet.querySelector('[data-mg-total]');
  const destination = wallet.querySelector('.mg-coin');
  const show = (amount) => { total.textContent = amount.toLocaleString('en-US'); };
  const count = Math.min(12, result.coins);
  if (!count || reducedMotion() || !from.animate || document.hidden) {
    show(result.balance);
    if (count && audible) sound('coin');
    return;
  }
  const start = from.getBoundingClientRect();
  const end = destination.getBoundingClientRect();
  const dx = start.left + start.width / 2 - end.left - end.width / 2;
  const dy = start.top + start.height / 2 - end.top - end.height / 2;
  const lift = Math.max(48, Math.min(170, Math.abs(dx) * 0.38));
  // Children travel in the wallet's coordinate system, so scrolling won't detach the landing point.
  show(result.balance - result.coins);
  for (let i = 0; i < count; i++) {
    const sprite = destination.cloneNode(false);
    sprite.className = 'mg-flying-coin';
    wallet.append(sprite);
    const spread = Math.sin(i * 2.4) * 42;
    const frames = Array.from({ length: 31 }, (_, j) => {
      const t = j / 30;
      const arc = 4 * t * (1 - t);
      const x = dx * (1 - t) + spread * arc;
      const y = dy * (1 - t) - (lift + spread) * arc;
      const scale = 1 + 0.37 * arc;
      return {
        transform: `translate3d(${x}px,${y}px,0) scale(${scale}) rotateY(${t * 720}deg)`,
        opacity: Math.min(1, 10 * t),
      };
    });
    const flight = sprite.animate(frames, {
      duration: 780, delay: 140 + i * 78, easing: 'cubic-bezier(.28,.04,.65,.6)', fill: 'both',
    });
    flight.onfinish = () => {
      sprite.remove();
      if (!wallet.isConnected) return;
      show(result.balance - result.coins + Math.round(result.coins * (i + 1) / count));
      if (audible) sound('coin', 0.92 + i * 0.02);
      destination.animate([{ transform: 'scale(1.32)' }, { transform: 'scale(1)' }], 230);
    };
  }
}
