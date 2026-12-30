import { records } from './records.js';
import { peekRewards } from './home-sections.js';

import { signedIn } from './auth.js';
import { icon, modal, actions, field, select, form, btn, panel, $, $$, paint, segTabs } from './ui.js';
const modes = ['Lucky Wheel', 'Millionaire', 'Crossword'];
function illustration(i) {
  const faces = [
    `<div class="arc-stage-wheel">
      <span class="wheel-needle"></span>
      <span class="wheel-rotor">
        <span class="wheel-hub"></span>
      </span>
    </div>`,
    `<div class="arc-stage-cards">
      <span class="trivia-card t-back"></span>
      <span class="trivia-card t-mid"></span>
      <span class="trivia-card t-front"><b>?</b></span>
    </div>`,
    `<div class="arc-stage-grid">
      <span class="tile-cell lit" style="--d:0">P</span>
      <span class="tile-cell" style="--d:1">L</span>
      <span class="tile-cell lit" style="--d:2">A</span>
      <span class="tile-cell" style="--d:3">Y</span>
      <span class="tile-cell" style="--d:1">C</span>
      <span class="tile-cell lit" style="--d:2">O</span>
      <span class="tile-cell" style="--d:3">I</span>
      <span class="tile-cell lit" style="--d:4">N</span>
    </div>`,
  ];
  return `<span class="arc-poster arc-obsidian arc-${i}" aria-hidden="true">${faces[i]}</span>`;
}

const rules = [
  'Draw a prize from the wheel. Each segment has its own odds.',
  'Choose one answer for each question.',
  'Use the clues to fill in the grid. Letters are shared where words cross.',
];
export function games() {
  if (!signedIn())
    return `<div class="join-rewards"><h3>Play, earn and redeem</h3><p>Sign in to check in daily, play games and exchange coins for vouchers.</p>${btn('Sign in', 'auth', 'login', 'primary')}</div>`;
  const r = peekRewards();
  const bal = r && Number.isSafeInteger(r.balance) ? r.balance.toLocaleString('en-US') : '—';
  const streakNum = r && Number.isSafeInteger(r.streak) ? r.streak : 0;
  const streak = r && Number.isSafeInteger(r.streak) ? `${r.streak}-day streak` : 'Daily streak';
  const dailyCoins =
    r && Number.isSafeInteger(r.dailyCheckinCoins) ? `${r.dailyCheckinCoins} coins` : 'coins';
  const baseCoins =
    r && Number.isSafeInteger(r.maxMiniGameRewardPerPlay)
      ? `up to ${r.maxMiniGameRewardPerPlay} base coins`
      : 'base coins';
  const bonus = r && Number.isSafeInteger(r.dailyBonus) && r.dailyBonus > 0 ? r.dailyBonus : 0;
  const claimed = r?.dailyClaimed === true;
  const dots = Array.from({ length: 7 }, (_, i) => `<i class="${i < Math.min(7, streakNum) ? 'lit' : ''}" title="Day ${i + 1}"></i>`).join('');
  return `<div class="rewards-bento">
    <section class="panel rewards-balance-card">
      <div class="rewards-card-head">
        <span class="coin-moment-badge" aria-hidden="true">${icon('coins', 17)}</span>
        <h2>Coin balance</h2>
        <span class="status-badge rewards-bonus-chip" data-tone="ok" data-tier-bonus-pill ${bonus ? '' : 'hidden'}>+${bonus}/day</span>
      </div>
      <div class="rewards-coin-row"><strong data-game-balance aria-live="polite">${bal}</strong><span>coins</span></div>
      <div class="rewards-goal-box" data-next-goal>
        <span class="rewards-goal-text">Earn coins daily and exchange them for vouchers.</span>
      </div>
      <div class="rewards-card-foot">
        <a class="btn-outline-link" href="#/member/store">Redeem vouchers</a>
      </div>
    </section>
    <section class="panel arc-check rewards-streak-card">
      <div class="streak-head">
        <h2>Daily check-in</h2>
        <span class="streak-pill" data-streak>${streak}</span>
      </div>
      <div class="streak-dots" data-streak-dots aria-hidden="true">${dots}</div>
      <p>Collect <span data-checkin-coins>${dailyCoins}</span> daily · resets at midnight (GMT+7).</p>
      ${btn(claimed ? 'Checked in today' : 'Check in today', 'attendance', '', 'primary', claimed ? 'disabled' : '')}
    </section>
  </div>
  <section class="arc-library">
    <div class="arc-section-head">
      <div>
        <div class="arc-head-line"><h2>Daily mini-games</h2><span class="micro-pill" data-played-summary>0 / 3 played today</span></div>
        <p>Earn <span data-base-coins>${baseCoins}</span> per game each day.</p>
      </div>
      <a class="btn-outline-link" href="#/member/achievements">Milestones</a>
    </div>
    <div class="arc-shelf">${modes
      .map(
        (mode, i) =>
          btn(
            illustration(i) +
              `<span class="arc-status-chip" data-game-badge>Ready</span>` +
              `<span class="arc-caption"><span class="arc-meta"><strong>${mode}</strong><small>${['Spin the precision wheel', 'Answer timed trivia rounds', 'Solve intersecting word clues'][i]}</small></span><span class="arc-play-pill">Play</span></span>`,
            'showGame',
            i,
          ),
      )
      .join('')}</div>
    <details class="rewards-rules-box"><summary>How rewards work</summary><p>Each game counts once on the day you finish. Your highest attendance tier adds a permanent daily bonus to your first qualifying game each day. Coins redeem for vouchers only.</p></details>
  </section>`;
}
actions.showGame = (i, button) => {
  const practice = button.dataset.practice === 'true';
  modal(
    modes[i],
    illustration(i) +
      `<div class="game-intro-copy"><p>${rules[i]}</p><small>${practice ? 'Practice round only. Come back tomorrow to earn coins.' : 'First completed round today earns coins.'}</small></div>` +
      btn(practice ? 'Start practice' : 'Start game', 'startGame', i, 'primary'),
    'game-dialog',
  );
};
const palette = ['#4e46ca', '#24a79a', '#ae4293', '#eb864b'];
function slice(index) {
  return `<fieldset class="wheel-slice-row">${field('Segment name', 'label', '', 'text', 'required placeholder="e.g. 5 coins"')}${field('Color', 'colorHex', palette[index % palette.length], 'color')}${field('Coins', 'coinReward', '', 'number', 'min="0" max="10" required placeholder="0–10"')}${field('Odds (%)', 'probability', '', 'number', 'required step="0.01" min="0.01" max="100" placeholder="50"')}${btn(icon('trash-2', 15), 'removeSlice', '', 'plain danger-icon', 'aria-label="Remove segment" title="Remove segment"')}</fieldset>`;
}
export const gameStudio = () =>
  segTabs('mod-games', ['Game versions', 'Prize wheel', 'AI generator']) +
  `<div data-tab-panel="mod-games" data-tab-index="0">` +
  panel(
    '',
    records('games', '<p>Connect to review saved drafts. Published terms are locked.</p>'),
  ) +
  `</div><div data-tab-panel="mod-games" data-tab-index="1" hidden>` +
  panel('Prize wheel builder', form('wheel', `<div class="wheel-stage"><div class="odds-art" aria-hidden="true"></div><output id="sum" aria-live="polite">Allocate 100% across all segments</output></div><div id="slices" class="stack">${slice(0)}${slice(1)}</div><div class="row">${btn(icon('plus', 15) + ' Add segment', 'addSlice', '', 'outline')}</div>`, 'Save wheel draft')) +
  `</div><div data-tab-panel="mod-games" data-tab-index="2" hidden>` +
  panel('AI game generator', form('generateGame', `<div class="form-grid-2">${select('Game', 'gameType', ['Millionaire', 'Crossword'])}${select('Difficulty', 'difficulty', ['Easy', 'Medium', 'Hard'])}</div>${field('Topic', 'promptIdea', '', 'text', 'required placeholder="e.g. Can Tho food & culture"')}<div class="form-grid-2">${field('Questions', 'count', '5', 'number', 'min="1" required')}${field('Coin limit', 'maxRewardCoins', '10', 'number', 'min="0" max="10" required')}</div>`, 'Generate preview')) +
  `</div>`;
document.addEventListener('change', (e) => {
  if (e.target.name === 'gameType' && e.target.form?.dataset.form === 'generateGame') {
    const lbl = e.target.form.elements.count?.parentNode?.firstChild;
    if (lbl) lbl.textContent = +e.target.value === 1 ? 'Word clues' : 'Questions';
  }
});
function updateOdds() {
  const inputs = $$('[name=probability]');
  const sum = inputs.reduce((s, b) => s + Math.round(Number(b.value) * 100), 0);
  const total = $('#sum');
  total.textContent =
    'Total probability ' + (sum / 100).toLocaleString('en-US', { minimumFractionDigits: 2 }) + '%';
  let start = 0;
  const slices = inputs.map((input) => {
    const end = start + Math.round(Math.max(0, Math.min(100, +input.value)) * 100) / 100;
    const segment =
      input.closest('fieldset').querySelector('[name=colorHex]').value + ' ' + start + '% ' + end + '%';
    start = end;
    return segment;
  });
  $('.odds-art').style.background = 'conic-gradient(' + slices.join(',') + ', #ffffff20 ' + start + '% 100%)';
  if (sum !== 10000)
    total.textContent +=
      sum > 10000
        ? ' · Reduce by ' + ((sum - 10000) / 100).toFixed(2) + '%'
        : ' · ' + ((10000 - sum) / 100).toFixed(2) + '% remaining';
  total.dataset.state = sum === 10000 ? 'ready' : sum > 10000 ? 'over' : 'incomplete';
  inputs.forEach((b) => b.setCustomValidity(sum === 10000 ? '' : 'Probabilities must add up to 100%.'));
}
actions.addSlice = () => {
  $('#slices').insertAdjacentHTML('beforeend', slice($$('#slices fieldset').length));
  updateOdds();
  paint();
};
actions.removeSlice = (_, b) => {
  if ($$('#slices fieldset').length > 1) b.closest('fieldset').remove();
  updateOdds();
};
document.addEventListener('input', (e) => {
  if (e.target.form?.dataset.form === 'wheel') updateOdds();
});
