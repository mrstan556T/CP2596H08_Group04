import { records } from './records.js';
import { peekRewards } from './home-sections.js';

import { signedIn } from './auth.js';
import { icon, modal, actions, field, select, form, btn, panel, $, $$, paint, segTabs } from './ui.js';
const modes = ['Lucky Wheel', 'Millionaire', 'Crossword'];
function illustration(i) {
  const faces = [
    '<b class="arc-wheel"></b>',
    '<b class="arc-deck"><i>?</i></b>',
    `<b class="arc-tiles">${[...' PLAY I   V   E  ']
      .slice(1)
      .map((c) => (c === ' ' ? '<i></i>' : `<i>${c}</i>`))
      .join('')}</b>`,
  ];
  return `<span class="arc-poster arc-${i}" aria-hidden="true">${faces[i]}</span>`;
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
  const streak = r && Number.isSafeInteger(r.streak) ? `${r.streak}-day streak` : '&nbsp;';
  const dailyCoins =
    r && Number.isSafeInteger(r.dailyCheckinCoins) ? `${r.dailyCheckinCoins} coins` : 'coins';
  const baseCoins =
    r && Number.isSafeInteger(r.maxMiniGameRewardPerPlay)
      ? `up to ${r.maxMiniGameRewardPerPlay} base coins`
      : 'base coins';
  const claimed = r?.dailyClaimed === true;
  return `<section class="arc-balance">
 <div><span>${icon('coins', 20)} Coin balance</span><strong data-game-balance aria-live="polite">${bal}</strong><a href="#/member/store">Browse rewards ${icon('arrow-right', 16)}</a></div>
 <div class="arc-check"><span>${icon('calendar-check', 20)} Daily check-in</span><b data-streak>${streak}</b><p>Check in daily to collect <span data-checkin-coins>${dailyCoins}</span>. Resets at midnight in Vietnam.</p>
 ${btn(claimed ? icon('check', 15) + ' Checked in today' : 'Check in today', 'attendance', '', 'primary', claimed ? 'disabled' : '')}</div>
 </section>
 <section class="arc-library"><h2>Mini-games</h2><p>Earn <span data-base-coins>${baseCoins}</span> per game each day.${''}</p>
 <div class="arc-shelf">${modes.map((mode, i) => btn(illustration(i) + `<span class="arc-caption"><strong>${mode}</strong><small>${['Spin for coins', 'Test your knowledge', 'Solve the clues'][i]}</small>${icon('arrow-right', 18)}</span>`, 'showGame', i)).join('')}</div>
 <details><summary>How rewards work</summary><p>Each game counts once on the day you finish, even if you score zero. Your highest eligible attendance tier adds a bonus to your first qualifying game of the day. Coins cannot be exchanged for cash.</p><a href="#/member/achievements">View milestones</a></details></section>`;
}
actions.showGame = (i, button) => {
  const practice = button.dataset.practice === 'true';
  modal(
    modes[i],
    illustration(i) +
      `<p>${rules[i]}</p><small>${practice ? 'Practice only. Come back tomorrow to earn more.' : 'Only your first completed round today earns coins.'}</small>` +
      btn(practice ? 'Practice' : 'Start game', 'startGame', i, 'primary'),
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
