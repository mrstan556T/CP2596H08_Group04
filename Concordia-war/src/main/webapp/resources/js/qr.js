// QR version 1, byte mode, level L, mask 0. Ticket IDs are short ASCII strings.
export function qr(text) {
  if (!/^[A-Za-z0-9_-]{1,17}$/.test(text)) throw new Error('Unsupported ticket code');
  const bits = (n, len) => n.toString(2).padStart(len, '0');
  const bytes = (
    '0100' +
    bits(text.length, 8) +
    [...text].map((c) => bits(c.charCodeAt(0), 8)).join('') +
    '0000'
  )
    .match(/.{8}/g)
    .map((x) => parseInt(x, 2));
  for (let i = 0; bytes.length < 19; i++) bytes.push(i % 2 ? 17 : 236);
  function mul(x, y) {
    let p = 0;
    while (y) {
      if (y & 1) p ^= x;
      x = (x << 1) ^ (x & 128 ? 285 : 0);
      y >>= 1;
    }
    return p;
  }
  const parity = Array(7).fill(0);
  for (const b of bytes) {
    const k = b ^ parity.shift();
    parity.push(0);
    [127, 122, 154, 164, 11, 68, 117].forEach((c, i) => (parity[i] ^= mul(k, c)));
  }
  const stream = bytes
    .concat(parity)
    .map((b) => bits(b, 8))
    .join('');
  const m = Array.from({ length: 21 }, () => Array(21));
  for (const [x, y] of [
    [3, 3],
    [17, 3],
    [3, 17],
  ])
    for (let a = -4; a <= 4; a++)
      for (let b = -4; b <= 4; b++) {
        const r = Math.max(Math.abs(a), Math.abs(b));
        if (m[y + b] && x + a >= 0 && x + a <= 20) m[y + b][x + a] = +(r !== 4 && r !== 2);
      }
  for (let i = 8; i < 13; i++) m[6][i] = m[i][6] = 1 - (i % 2);
  for (let i = 0; i < 15; i++) {
    const v = (0x77c4 >> i) & 1;
    if (i < 8) m[i < 6 ? i : i + 1][8] = m[8][20 - i] = v;
    else m[8][i === 8 ? 7 : 14 - i] = m[i + 6][8] = v;
  }
  m[13][8] = 1;
  let k = 0,
    up = true;
  for (let x = 20; x > 0; x -= 2) {
    if (x === 6) x--;
    for (let j = 0; j < 21; j++) {
      const y = up ? 20 - j : j;
      for (const a of [x, x - 1]) if (m[y][a] == null) m[y][a] = +stream[k++] ^ +((a + y) % 2 === 0);
    }
    up = !up;
  }
  return `<svg viewBox="-4 -4 29 29" role="img" aria-label="QR ${text}" width="114" shape-rendering="crispEdges"><rect x="-4" y="-4" width="29" height="29" fill="white"/><path d="${m.map((row, y) => row.map((v, x) => (v ? 'M' + x + ' ' + y + 'h1v1h-1z' : '')).join('')).join('')}"/></svg>`;
}
