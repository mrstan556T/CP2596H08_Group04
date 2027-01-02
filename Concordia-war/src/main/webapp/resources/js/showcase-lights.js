// Coordinates use the source photos at half size. CSS crops the photo and canvas together.
const fraction = (x) => x - Math.floor(x);
const textures = new Map();

// Cache the soft-edged light sources so moving them only requires an image draw.
function texture(color, cone) {
  const key = color + cone;
  if (textures.has(key)) return textures.get(key);
  const tile = document.createElement('canvas');
  tile.width = 128;
  tile.height = cone ? 512 : 128;
  const g = tile.getContext('2d');
  if (cone) {
    const light = g.createLinearGradient(0, 0, 0, 512);
    light.addColorStop(0, '#ffffff');
    light.addColorStop(.16, color);
    light.addColorStop(.62, color + '99');
    light.addColorStop(1, color + '00');
    g.fillStyle = light;
    g.globalAlpha = .095;
    for (let i = 1; i <= 18; i++) {
      const spread = 4 + 60 * (i / 18) ** 2;
      g.beginPath();
      g.moveTo(62, 0);
      g.lineTo(66, 0);
      g.lineTo(64 + spread, 512);
      g.lineTo(64 - spread, 512);
      g.fill();
    }
  } else {
    const light = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    light.addColorStop(0, '#ffffff');
    light.addColorStop(.08, color);
    light.addColorStop(.3, color + '70');
    light.addColorStop(1, color + '00');
    g.fillStyle = light;
    g.fillRect(0, 0, 128, 128);
  }
  textures.set(key, tile);
  return tile;
}

function glow(g, color, x, y, radius, alpha, height = radius) {
  g.globalAlpha = alpha;
  g.drawImage(texture(color, false), x - radius, y - height, radius * 2, height * 2);
}

function ray(g, color, x, y, angle, width, length, alpha) {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  g.globalAlpha = alpha;
  g.drawImage(texture(color, true), -width / 2, 0, width, length);
  g.restore();
}

const rig = [[316, 193], [378, 192], [439, 190], [565, 188], [630, 186], [697, 185]];
const paper = ['#ffda65', '#ff94d9', '#fff7dc', '#d3afff'];
function concert(g, t) {
  // Light cones pivot at the lamps on the truss. The pairs sweep in opposite directions.
  g.globalCompositeOperation = 'lighter';
  const swing = Math.sin(t * 1.55);
  rig.forEach(([x, y], i) => {
    const angle = (i - 2.5) * .13 + (i % 2 ? 1 : -1) * swing * .51;
    const light = i % 2 ? '#ffd45a' : '#c898ff';
    const strength = .68 + .22 * Math.sin(t * 4.4 + i);
    ray(g, light, x, y, angle, 144, 380, strength * .62);
    ray(g, light, x, y, angle, 26, 375, strength * .8);
    glow(g, light, x, y, 24, strength);
  });
  const beat = .5 + .35 * Math.sin(t * 6);
  glow(g, '#ffacff', 606, 308, 125, beat, 5);
  glow(g, '#ffdb79', 394, 307, 100, 1 - beat, 4);
  // The foil turns edge-on and drifts sideways as it falls through the light.
  g.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 66; i++) {
    const seed = fraction(i * .618034);
    const fall = fraction(i * .414214 + t * (.13 + fraction(i * .73205) * .11));
    const x = 205 + seed * 760 + 23 * Math.sin(5 * fall + i);
    const y = 138 + fall * 444;
    const size = 2 + i % 7;
    g.save();
    g.translate(x, y);
    g.rotate(i + (1.1 + seed) * t);
    g.globalAlpha = Math.sin(fall * Math.PI) ** .42;
    g.fillStyle = paper[i % paper.length];
    g.fillRect(-size / 2, -1, size, size * .56 * Math.sin(t * 4 + i));
    g.restore();
  }
  for (let i = 0; i < 30; i++) {
    const x = 244 + fraction(i * .381966) * 710;
    const y = 477 + fraction(i * .473) * 68;
    const pulse = Math.max(0, Math.sin(t * (2 + i % 5 * .24) + i * 2.4)) ** 6;
    if (pulse > .02) glow(g, '#fff5cb', x, y, 5 + i % 6, pulse);
  }
}

// Leave the runners in front of the moving ribbons. Only trace the parts intersecting the paths.
const infield = new Path2D(`
  M0 0H960V540H0Z
  M74 250H198L224 308 200 301 205 348 185 429 198 448 165 451 165 394 145 351 128 440 128 460 105 459 86 365Z
  M310 258H385L383 327Q407 354 369 391L376 415 361 426 348 393 362 361 345 350
  326 401 318 437 324 461 300 466 311 368 304 342 322 304 305 300Z
  M413 253L424 245 458 243 509 246 545 265 559 221 412 193Z
  M412 245L425 244 420 291 406 320 397 317 407 293Z
  M457 235H518L512 285 509 329 518 355 512 420 527 442 498 449 487 368
  472 381 433 378 418 394 413 382 425 352 464 349 470 336 450 316 457 286Z
  M756 257L803 235 887 232 900 294 863 297 858 337 871 380 849 401 806 464
  831 489 815 498 780 483 806 430 791 424 803 380 819 373 799 330 773 338 763 311Z
  M777 275L802 260 806 297 796 316 782 318Z
`);
// Equally spaced horizontal control points let us locate the leading glint on each curve.
const trails = [
  [425, 428, 207, 347, 4.3, 0],
  [452, 414, 226, 354, 1.8, .047],
  [354, 298, 486, 334, 3.2, .51],
  [333, 317, 469, 335, 1.3, .54],
  [424, 440, 466, 486, 3, .23],
  [441, 459, 484, 505, 1.8, .32],
].map(([a, b, c, d, width, offset]) => ({
  path: new Path2D(`M0 ${a} C320 ${b} 640 ${c} 960 ${d}`),
  y: (u) => a * (1 - u) ** 3 + 3 * b * u * (1 - u) ** 2 + 3 * c * u * u * (1 - u) + d * u ** 3,
  width, offset,
}));

function relay(g, t) {
  g.save();
  g.clip(infield, 'evenodd');
  trails.forEach(({ path, y, width, offset }) => {
    const x = fraction(t / 2.32 + offset) * 1540 - 30;
    const streak = g.createLinearGradient(x - 510, 0, x + 6, 0);
    streak.addColorStop(0, '#ff550000');
    streak.addColorStop(.45, '#ff5000b5');
    streak.addColorStop(.75, '#ff9632');
    streak.addColorStop(.93, '#ffe288');
    streak.addColorStop(.985, '#ffffff');
    streak.addColorStop(1, '#ffffee00');
    g.strokeStyle = streak;
    g.lineWidth = width * 7;
    g.globalAlpha = .16;
    g.stroke(path);
    g.lineWidth = width * 2.5;
    g.globalAlpha = .45;
    g.stroke(path);
    g.lineWidth = width;
    g.globalAlpha = 1;
    g.stroke(path);
    if (x < 995) {
      glow(g, '#ffae30', x, y(x / 960), 11 * width, .9, width * 4);
      glow(g, '#fff4bc', x, y(x / 960), 7 * width, 1, width * .8);
    }
  });
  g.restore();
  glow(g, '#ffab52', 826 + 110 * Math.sin(t * .87), 66, 245, .32, 185);
  for (let i = 0; i < 18; i++) {
    const pulse = Math.max(0, Math.sin(t * 2.1 + i * 3.64)) ** 8;
    if (pulse < .02) continue;
    const x = 260 + fraction(i * .618034) * 600;
    const y = x > 560 ? 120 + fraction(i * .149) * 48 : 60 + fraction(i * .149) * 100;
    glow(g, '#fff9df', x, y, 16, pulse);
    glow(g, '#fff9df', x, y, 30, pulse, 1.8);
  }
}

// Screen corners and the edges of the broadcast stage.
const panels = [
  ['M416 146L456 145 457 188 418 187Z', 166],
  ['M585 182L659 179 639 228 581 228Z', 230],
  ['M717 118L865 102 846 193 708 191Z', 454],
  ['M475 216L535 215 551 249 644 251 668 215 718 233', 284],
  ['M530 259L546 263 607 270 625 265', 97],
].map(([path, length]) => ({ path: new Path2D(path), length }));

function esports(g, t) {
  g.globalCompositeOperation = 'lighter';
  for (const side of [-1, 1]) {
    const [x, y, color] = side === 1 ? [698, 267, '#28eaff'] : [430, 249, '#ff347f'];
    const angle = side * (2.67 + .41 * Math.sin(t * 1.42 + side * .65));
    for (let i = -1; i <= 1; i++) {
      ray(g, color, x, y, angle + i * .065, i ? 7 : 13, 370, i ? .62 : 1);
    }
    ray(g, color, x, y, angle, 90, 355, .45);
    glow(g, color, x, y, 37, .95);
    glow(g, color, x, y, 80, .72, 3);
  }
  panels.forEach(({ path, length }, i) => {
    g.strokeStyle = i === 0 || i === 3 ? '#ff3885' : '#62f7ff';
    g.setLineDash([length * .29, length * .71]);
    g.lineDashOffset = -(t * 115 + i * 53);
    g.globalAlpha = .27;
    g.lineWidth = 5;
    g.stroke(path);
    g.globalAlpha = .95;
    g.lineWidth = 1.25;
    g.stroke(path);
  });
  for (let i = 0; i < 34; i++) {
    const lift = fraction(t * (.2 + i % 3 * .045) + i * .414214);
    const x = 314 + fraction(i * .618034) * 500;
    const y = 418 - lift * (156 + i % 7 * 15);
    const color = i % 4 ? '#55eeff' : '#ff408d';
    const size = 1.3 + (i % 4) * .7;
    glow(g, color, x, y, size * 3, .42 * Math.sin(lift * Math.PI));
    g.globalAlpha = .82 * Math.sin(lift * Math.PI);
    g.fillStyle = color;
    g.fillRect(x - size / 2, y - size / 2, size, size);
  }
}

const scenes = { concert, relay, esports };
export function showcaseLights() {
  // Keep the last frame of each scene available for a drag or a transition.
  const layers = new Map();
  let current, frame, last;
  function paint(now) {
    const { g, draw } = current;
    const canvas = g.canvas;
    if (!canvas.isConnected) return;
    // Skip extra display ticks on high-refresh screens.
    if (!last || now - last >= 11) {
      if (last) current.time += Math.min(64, now - last) / 1000;
      last = now;
      g.clearRect(0, 0, canvas.width, canvas.height);
      g.save();
      const scale = canvas.width / 960;
      g.scale(scale, scale);
      draw(g, current.time);
      g.restore();
    }
    frame = requestAnimationFrame(paint);
  }
  return {
    setScene(image) {
      if (current?.image === image) return;
      cancelAnimationFrame(frame);
      current = layers.get(image);
      if (!image) return;
      if (!current) {
        const g = image.parentElement.querySelector('canvas').getContext('2d');
        if (!g) return;
        current = { image, g, draw: scenes[image.dataset.scene], time: 0 };
        layers.set(image, current);
      }
      last = 0;
      frame = requestAnimationFrame(paint);
    },
  };
}
