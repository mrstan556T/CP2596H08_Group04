// The two edges are animated separately, leaving the original CC mark untouched.
const cool = ['#2435e6', '#0762ff', '#0caaff', '#bcfaff', '#8956ff'];
const warm = ['#ff2355', '#ff5028', '#ff8b4e', '#fff3c7', '#f74b92'];
const { sin, cos, PI } = Math;

function gradient(ctx, x, y, colors) {
  const paint = ctx.createLinearGradient(0, 0, x, y);
  colors.forEach((color, i) => paint.addColorStop(i / (colors.length - 1), color));
  return paint;
}

function flow(ctx, t, palette, drift, compact, band) {
  const [deep, rich, mid, light, edge] = palette;
  const a = sin(t * .83);
  const b = cos(t * .67);
  const c = sin(t * 1.14 + 1.2);
  const height = band * (.93 + drift * .08);
  ctx.save();
  ctx.scale(1, height);
  // The moving curves describe the twist of a translucent ribbon.
  const back = [380 + 100 * a, 95 + 75 * b, 640 + 155 * c, 960 + 200 * b, -180 + 125 * a, 132 + 100 * c];
  const front = [680 + 130 * b, 180 + 125 * c, -110 + 110 * a, 605 + 85 * a, 430 + 125 * b, -30 + 128 * a];
  const rim = [150 + 65 * c, 350 + 100 * a, 485 + 130 * b, 675 + 145 * c, -280 + 160 * c, 355 + 125 * b];

  function curve(p) {
    ctx.moveTo(-120, p[0]);
    ctx.bezierCurveTo(p[1], p[2], p[3], p[4], 1120, p[5]);
  }
  function veil(p, color) {
    ctx.beginPath();
    curve(p);
    ctx.lineTo(1120, -400);
    ctx.lineTo(-120, -400);
    ctx.fillStyle = color;
    ctx.fill();
  }
  function silk(p, q, color, count) {
    ctx.beginPath();
    curve(p);
    ctx.lineTo(1120, q[5]);
    ctx.bezierCurveTo(q[3], q[4], q[1], q[2], -120, q[0]);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    // The fine strands bunch up at folds and open out again with the current.
    const line = [];
    for (let i = 0; i <= count; i++) {
      const k = i / count;
      const u = .5 - .5 * cos(PI * k);
      for (let j = 0; j < p.length; j++) line[j] = p[j] + u * (q[j] - p[j]);
      ctx.beginPath();
      curve(line);
      ctx.lineWidth = compact ? 2.7 : 1.55;
      ctx.strokeStyle = i % 4 === 0 ? '#ffffff' : light;
      ctx.globalAlpha = .08 + .28 * (.5 + .5 * cos(t * 3 - k * 14)) ** 3;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  veil(rim, gradient(ctx, 300, 375, [mid + '6f', mid + '70', '#ffffff00']));
  veil(front, gradient(ctx, 250, 520, [edge + '93', mid + '68', light + '32', '#ffffff00']));
  veil(back, gradient(ctx, 710, 355, [deep, rich, mid, light, edge + '25']));
  silk(back, rim, gradient(ctx, 880, 440, [rich, edge, mid, light + 'ae', mid + 'ba', edge + '64']), compact ? 20 : 38);
  silk(front, rim, gradient(ctx, 120, 390, [light + '79', '#ffffff86', rich + 'cf', deep + 'bf', mid + 'bf', light + '6e']), compact ? 14 : 26);
  const upper = [105 + 130 * c, 170 + 80 * a, -20 + 220 * b, 460 + 220 * b, 340 + 190 * a, -145 + 105 * b];
  silk(upper, back, gradient(ctx, 400, 300, [edge + 'bb', rich + '40', light + '9e', deep + 'd3', mid + 'bb']), compact ? 10 : 16);
  veil(upper, gradient(ctx, 630, 140, [mid + '8e', deep + 'ef', rich, mid + '99']));
  // Travelling light caught along the folds.
  [back, rim, front].forEach((p, i) => {
    const u = (t * .29 + i * .38) % 1, v = 1 - u;
    const x = -120 * v ** 3 + 3 * v * v * u * p[1] + 3 * v * u * u * p[3] + 1120 * u ** 3;
    const y = p[0] * v ** 3 + 3 * v * v * u * p[2] + 3 * v * u * u * p[4] + p[5] * u ** 3;
    const gleam = ctx.createRadialGradient(x, y, 0, x, y, 67);
    gleam.addColorStop(0, '#fffffff7');
    gleam.addColorStop(.08, '#ffffff99');
    gleam.addColorStop(.4, '#ffffff31');
    gleam.addColorStop(1, '#ffffff00');
    ctx.fillStyle = gleam;
    ctx.fillRect(x - 67, y - 67, 134, 134);
  });
  ctx.restore();
}

function paint(ctx, time, x, y, turn, compact) {
  const { width, height } = ctx.canvas;
  const angle = (turn - (compact ? 1 : 0)) * PI / 2;
  const scale = 1 + .18 * Math.abs(sin(2 * angle));
  ctx.setTransform(width / 1000, 0, 0, height / 1000, 0, 0);
  ctx.save();
  ctx.translate(500, 500);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  ctx.translate(-500, -500);
  ctx.fillStyle = gradient(ctx, 60, 1060, ['#7cb5ff', '#d7ecff', '#fff', '#ffe5ee', '#ffbf86']);
  ctx.fillRect(-200, -200, 1400, 1400);
  // A shorter wave keeps the horizontal wordmark clear on phones.
  const band = 1.11 - (compact ? .31 : .27) * Math.abs(sin(angle));
  flow(ctx, time + x * .45, cool, y, compact, band);
  ctx.translate(1000, 1000);
  ctx.rotate(PI);
  flow(ctx, time * .92 + 2.4 - x * .45, warm, -y, compact, band);
  ctx.restore();
  const light = ctx.createRadialGradient(500, 500, 60, 500 + 20 * x, 500 + 25 * y, 530);
  light.addColorStop(0, '#fffffffa');
  light.addColorStop(.32, '#fffffff1');
  light.addColorStop(.58, '#ffffff30');
  light.addColorStop(1, '#ffffff00');
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, 1000, 1000);
}

// Each form has its own orientation. Only the light turns, so type and branding stay sharp.
const turns = { login: 0, register: 2, resetRequest: -1, resetConfirm: -2, verifyOtp: 1 };

export function mountAccountArt(dialog) {
  const canvas = dialog.querySelector('.account-wave');
  const brand = dialog.querySelector('.account-art');
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const listeners = new AbortController();
  const { signal } = listeners;
  let compact, step = dialog.dataset.step;
  let target = turns[step], turn = target, start = target;
  let frame, last = 0, changed = 0, time = 1.25;
  let x = 0, y = 0, pointerX = 0, pointerY = 0;

  function draw(now) {
    if (!dialog.open || !dialog.isConnected || document.hidden) return;
    if (step !== dialog.dataset.step) {
      step = dialog.dataset.step;
      start = turn;
      target = turns[step];
      changed = now;
    }
    if (reduced.matches) {
      turn = target;
      paint(ctx, 1.25, 0, 0, turn, compact);
      return;
    }
    if (!last || now - last > 14) {
      const dt = last ? Math.min(60, now - last) / 1000 : 0;
      last = now;
      time += dt * .85;
      x += (pointerX - x) * dt * 5;
      y += (pointerY - y) * dt * 5;
      const u = Math.min(1, (now - changed) / 920);
      turn = start + (target - start) * (1 - (1 - u) ** 4 * (1 + 4 * u));
      paint(ctx, time, x, y, turn, compact);
    }
    frame = requestAnimationFrame(draw);
  }
  function refresh() {
    cancelAnimationFrame(frame);
    last = 0;
    draw(performance.now());
  }
  function resize() {
    const ratio = Math.min(devicePixelRatio, 1.5);
    const width = Math.round(canvas.clientWidth * ratio);
    const height = Math.round(canvas.clientHeight * ratio);
    if (!width || !height) {
      cancelAnimationFrame(frame);
      last = 0;
      return;
    }
    // The brand spans the full width when the layout stacks on phones.
    compact = brand.clientWidth === canvas.clientWidth;
    // CSS handles small height changes during a step transition without reallocating every frame.
    if (last && width === canvas.width && Math.abs(height - canvas.height) < height * .15) return;
    canvas.width = width;
    canvas.height = height;
    refresh();
  }
  dialog.addEventListener('pointermove', (event) => {
    if (reduced.matches || event.pointerType !== 'mouse') return;
    const box = dialog.getBoundingClientRect();
    pointerX = 2 * (event.clientX - box.left) / box.width - 1;
    pointerY = 2 * (event.clientY - box.top) / box.height - 1;
  }, { signal });
  dialog.addEventListener('pointerleave', () => { pointerX = pointerY = 0; }, { signal });
  reduced.addEventListener('change', refresh, { signal });
  document.addEventListener('visibilitychange', refresh, { signal });
  const size = new ResizeObserver(resize);
  size.observe(canvas);
  const steps = new MutationObserver(() => {
    if (reduced.matches) refresh();
  });
  steps.observe(dialog, { attributes: true, attributeFilter: ['data-step'] });
  dialog.addEventListener('close', () => {
    listeners.abort();
    size.disconnect();
    steps.disconnect();
    cancelAnimationFrame(frame);
  }, { once: true });
}
