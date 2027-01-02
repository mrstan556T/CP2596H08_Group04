import { btn, esc, icon } from './ui.js';
import { coin } from './game-effects.js';

export const sectors = 15;
export const angle = 360 / sectors;

export const gameModes = [
  { api: 'WHEEL', kind: 'LUCKY_WHEEL', title: 'Lucky Wheel' },
  { api: 'TRIVIA', kind: 'MILLIONAIRE', title: 'Millionaire' },
  { api: 'CROSSWORD', kind: 'CROSSWORD', title: 'Crossword' },
];

export function gamesHub(inventory) {
  const balance = Number.isSafeInteger(inventory?.balance) ? inventory.balance.toLocaleString('en-US') : '—';
  return `<div class="panel rewards-unavailable" role="alert" hidden>Unable to load your rewards.
    ${btn('Retry', 'retryBalance', '', 'outline')}</div>
    <div class="rewards-bento" aria-busy="true">
      <section class="mg-balance">${lights()}
        <div class="mg-wallet">${coin}<strong><span data-game-balance data-mg-total aria-live="polite">${balance}</span> coins</strong></div>
        <div><a href="#/member/store">Redeem</a><span data-tier-bonus-pill hidden></span></div>
      </section>
      <section class="mg-check-in">
        <h2>Daily check-in</h2>
        <div class="mg-streak">${icon('flame', 19)}<span data-streak>Daily streak</span></div>
        <div class="mg-dots" data-streak-dots aria-hidden="true"></div>
        ${btn('Check in', 'attendance', '', 'mg-blue', 'disabled')}
      </section>
    </div>
    <section class="arc-library">
      <div class="mg-library-head">
        <h2>Daily mini-games</h2><span data-played-summary>Loading…</span>
        <a href="#/member/achievements">Milestones ${icon('arrow-up-right', 17)}</a>
      </div>
      <div class="mg-games">${gameModes.map((m, i) => btn(
        `<span class="mg-cover" aria-hidden="true">${lights()}<span data-art>${gameCover(i, inventory)}</span></span>
         <span class="mg-game-title"><strong>${m.title}</strong><span data-game-badge>Loading…</span></span>`,
        'showGame', i, 'mg-game', 'disabled',
      )).join('')}</div>
    </section>
    <section class="mg-stage" data-mg-stage hidden aria-label="Mini-game"></section>`;
}

export function updateGamesHub(page, data) {
  const { playedToday = [], dailyBonus, streak, dailyClaimed, dailyCheckinCoins, games } = data;
  let liveCount = 0;
  let doneCount = 0;
  for (const card of page.querySelectorAll('[data-do=showGame]')) {
    const index = Number(card.dataset.id);
    const kind = gameModes[index].kind;
    const live = games.some((g) => g.kind === kind);
    const played = playedToday.includes(kind);
    if (live) liveCount++;
    if (live && played) doneCount++;
    card.disabled = !live || played;
    card.dataset.played = String(played);
    card.querySelector('[data-game-badge]').textContent = !live ? 'Unavailable' : played ? '✓ Played' : 'Play';
    if (index === 0) card.querySelector('[data-art]').innerHTML = gameCover(index, data);
  }
  page.querySelector('[data-played-summary]').textContent = liveCount
    ? `${doneCount} of ${liveCount} played` : 'No games available';
  const bonus = page.querySelector('[data-tier-bonus-pill]');
  bonus.hidden = !(dailyBonus > 0);
  if (!bonus.hidden) bonus.textContent = `+${dailyBonus} daily bonus`;
  if (Number.isSafeInteger(streak) && streak >= 0) {
    page.querySelector('[data-streak]').textContent = `${streak}-day streak`;
    page.querySelector('[data-streak-dots]').innerHTML = Array.from({ length: 7 }, (_, i) =>
      `<i class="${i < Math.min(7, streak) ? 'lit' : ''}"></i>`).join('');
  }
  const checkin = page.querySelector('.rewards-bento [data-do=attendance]');
  checkin.disabled = dailyClaimed || !Number.isSafeInteger(dailyCheckinCoins);
  checkin.textContent = dailyClaimed ? '✓ Checked in' : checkin.disabled ? 'Unavailable' : `Check in +${dailyCheckinCoins}`;
}

// The published basis points determine the draw. Repetition only lays out the fifteen equal wedges.
export function wheelPrizes(segments, cap) {
  const byValue = new Map();
  for (const segment of segments ?? []) {
    const value = Math.min(cap, segment.coinReward);
    if (!Number.isSafeInteger(value) || value < 0 || value > 10) continue;
    byValue.set(value, (byValue.get(value) || 0) + segment.basisPoints);
  }
  const prizes = [...byValue].sort(([a], [b]) => a - b);
  if (!prizes.length) return { slots: [], prizes };
  const n = prizes.length;
  const weights = n * (n - 1) / 2 || 1;
  const counts = prizes.map((_, i) => 1 + Math.round((sectors - n) * (n - 1 - i) / weights));
  let left = sectors - counts.reduce((sum, v) => sum + v, 0);
  for (let i = 0; left !== 0; i = (i + 1) % n) {
    if (left < 0 && counts[i] === 1) continue;
    counts[i] += Math.sign(left);
    left -= Math.sign(left);
  }
  const slots = [prizes[n - 1][0]];
  const used = counts.map(() => 0);
  used[n - 1]++;
  while (slots.length < sectors) {
    let next = -1;
    let best = -Infinity;
    for (let i = 0; i < n; i++) {
      if (used[i] >= counts[i]) continue;
      const priority = counts[i] * (slots.length + 1) / sectors - used[i]
        - (slots.at(-1) === prizes[i][0] ? 2 : 0);
      if (priority > best) {
        next = i;
        best = priority;
      }
    }
    slots.push(prizes[next][0]);
    used[next]++;
  }
  return { slots, prizes };
}

export function wheelArt(slots, playable = false) {
  if (!slots.length) return '<span class="mg-empty-wheel"></span>';
  const half = Math.PI / sectors;
  const x = (240 * Math.sin(half)).toFixed(3);
  const y = (240 * Math.cos(half)).toFixed(3);
  const rim = slots.map((v, i) => {
    const color = v === slots[0] && v >= 5 ? '#ff5024'
      : ['#175df8', '#f3f7ff', '#1245ce', '#f3f7ff', '#092c96', '#1764ff'][i % 6];
    return `<g transform="rotate(${angle * i})"><path fill="${color}" stroke="#deebff" stroke-width="1.7"
      d="M0 0 L-${x} -${y} A240 240 0 0 1 ${x} -${y}Z"/>
      <circle transform="rotate(${angle / 2})" cy="-245" r="4.7" fill="#ffb229" stroke="#fff5c0" stroke-width="2"/></g>`;
  }).join('');
  const labels = slots.map((v, i) => {
    const a = i * angle * Math.PI / 180;
    const dark = (i % 6 === 1 || i % 6 === 3) && !(v === slots[0] && v >= 5);
    return `<span class="mg-value${dark ? ' is-ink' : ''}" style="left:${50 + 34 * Math.sin(a)}%;top:${50 - 34 * Math.cos(a)}%">${coin}<b>${v}</b></span>`;
  }).join('');
  const hub = playable
    ? '<button type="button" class="mg-hub" data-mg-spin aria-label="Spin the wheel">SPIN</button>'
    : '<span class="mg-hub"></span>';
  return `<span class="mg-wheel">
    <span class="mg-rotor" aria-hidden="true">
      <svg viewBox="-250 -250 500 500"><circle r="248" fill="#1349c6" stroke="#afe7ff" stroke-width="3"/>${rim}</svg>
      ${labels}
    </span>
    <svg class="mg-pointer" viewBox="0 0 52 58" aria-hidden="true">
      <path d="M9 3H43Q51 3 48 11L30 52Q26 60 22 52L4 11Q1 3 9 3Z" fill="#ff5024" stroke="white" stroke-width="3"/>
      <path d="M9 9H43L26 17Z" fill="#ffb07e"/>
    </svg>${hub}</span>`;
}

export function lights() {
  return '<span class="mg-lights" aria-hidden="true"><i></i><i></i></span>';
}

export function choiceLabel(i, name) {
  return `<b>${String.fromCharCode(65 + i)}</b><span>${esc(name)}</span>`;
}

export function clockFace(seconds) {
  return `<span class="mg-clock"><svg viewBox="0 0 60 60" aria-hidden="true">
    <circle cx="30" cy="30" r="26" pathLength="100"/><circle cx="30" cy="30" r="26" pathLength="100"/></svg>
    <strong>${seconds}s</strong></span>`;
}

// The covers are illustrations, with no round payload, inputs, buttons, or running timers.
export function gameCover(index, inventory) {
  if (index === 0) {
    const config = inventory?.activeGames?.find((g) => g.kind === 'LUCKY_WHEEL');
    const cap = Math.min(config?.cap ?? 10, inventory?.maxMiniGameRewardPerPlay ?? 10);
    return wheelArt(wheelPrizes(inventory?.wheelSegments, cap).slots);
  }
  if (index === 1) {
    return `<span class="mg-quiz-cover">
      <span class="mg-question-meta">${icon('music-2', 16)} Live music &nbsp; · &nbsp; Question 4 of 10 ${clockFace(5)}</span>
      <strong>What do you call a band’s return<br>to the stage for one last song?</strong>
      <span class="mg-options">${['Interlude', 'Encore', 'Soundcheck', 'Overture'].map((v, i) =>
        `<span class="mg-choice${i === 1 ? ' is-selected' : ''}">${choiceLabel(i, v)}</span>`).join('')}</span>
    </span>`;
  }
  const cells = ['  B  ', 'STAGE', 'I N C', 'M D H', 'G   _'];
  return `<span class="mg-cover-grid">${cells.map((row, y) => [...row].map((letter, x) => {
    if (letter === ' ') return '';
    const state = (y === 1 || x === 2) ? 'is-right' : x === 0 ? 'is-wrong' : letter === '_' ? 'is-cur' : '';
    const num = y === 0 ? 1 : y === 1 && x === 0 ? 2 : y === 1 && x === 4 ? 3 : '';
    return `<span class="mg-cell ${state}" style="grid-column:${x + 1};grid-row:${y + 1}"><small>${num}</small>${letter === '_' ? '' : letter}</span>`;
  }).join('')).join('')}</span>`;
}
