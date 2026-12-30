import { records, mountRecords } from './records.js';
import { request } from './gateway.js';
import { getCachedRewards, peekRewards } from './home-sections.js';

import { signedIn } from './auth.js';
import {
  icon,
  modal,
  actions,
  changes,
  field,
  select,
  form,
  btn,
  panel,
  $,
  $$,
  esc,
  paint,
  toast,
  assignIds,
  segTabs,
} from './ui.js';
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
  return `<div class="panel rewards-unavailable" role="alert" hidden>Unable to load your rewards. ${btn('Retry', 'retryBalance', '', 'outline')}</div>
  <div class="rewards-bento" aria-busy="true">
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
      ${btn(claimed ? 'Checked in today' : 'Check in today', 'attendance', '', 'primary', 'disabled')}
    </section>
  </div>
  <section class="arc-library">
    <div class="arc-section-head">
      <div>
        <div class="arc-head-line"><h2>Daily mini-games</h2><span class="micro-pill" data-played-summary>Loading…</span></div>
        <p>Earn <span data-base-coins>${baseCoins}</span> per game each day.</p>
      </div>
      <a class="btn-outline-link" href="#/member/achievements">Milestones</a>
    </div>
    <div class="arc-shelf">${modes
      .map(
        (mode, i) =>
          btn(
            illustration(i) +
              `<span class="arc-status-chip" data-game-badge>Loading…</span>` +
              `<span class="arc-caption"><span class="arc-meta"><strong>${mode}</strong><small>${['Spin the precision wheel', 'Answer timed trivia rounds', 'Solve intersecting word clues'][i]}</small></span><span class="arc-play-pill">Play</span></span>`,
            'showGame',
            i,
            '',
            'disabled',
          ),
      )
      .join('')}</div>
    <details class="rewards-rules-box"><summary>How rewards work</summary><p>Each game counts once on the day you finish. Your highest attendance tier adds a permanent daily bonus to your first qualifying game each day. Coins redeem for vouchers only.</p></details>
  </section>`;
}
function topicPickerHtml(i, inv) {
  if (i === 0) return '';
  const kind = ['LUCKY_WHEEL', 'MILLIONAIRE', 'CROSSWORD'][i];
  const list = Array.isArray(inv?.activeGames)
    ? inv.activeGames.filter((g) => g.kind === kind)
    : null;
  if (list === null) return '<div data-topic-picker><small>Loading topics…</small></div>';
  if (!list.length)
    return '<div data-topic-picker><p class="feedback">No published topic is available yet.</p></div>';
  if (list.length === 1)
    return `<div data-topic-picker><p><strong>Topic:</strong> ${esc(list[0].topic)}</p><input type="hidden" name="gameId" value="${esc(list[0].id)}"></div>`;
  return `<div data-topic-picker><label>Choose a topic<select name="gameId">${list
    .map(
      (g) =>
        `<option value="${esc(g.id)}">${esc(g.topic)} (up to ${esc(g.cap)} coins)</option>`,
    )
    .join('')}</select></label></div>`;
}
actions.showGame = async (i, button) => {
  const index = Number(i);
  const practice = button.dataset.practice === 'true';
  const cached = peekRewards();
  const d = modal(
    modes[index],
    illustration(index) +
      `<div class="game-intro-copy"><p>${rules[index]}</p>${topicPickerHtml(index, cached)}<small>${practice ? 'Practice round only. Come back tomorrow to earn coins.' : 'First completed round of this game type today earns coins.'}</small></div>` +
      btn(practice ? 'Start practice' : 'Start game', 'startGame', index, 'primary'),
    'game-dialog',
  );
  const syncTopics = (inv) => {
    if (!d.open || index === 0) return;
    const slot = $('[data-topic-picker]', d);
    if (!slot) return;
    slot.outerHTML = topicPickerHtml(index, inv);
    const kind = ['LUCKY_WHEEL', 'MILLIONAIRE', 'CROSSWORD'][index];
    const hasAny = Array.isArray(inv?.activeGames) && inv.activeGames.some((g) => g.kind === kind);
    const startBtn = $('[data-do=startGame]', d);
    if (startBtn && Array.isArray(inv?.activeGames)) startBtn.disabled = !hasAny;
    assignIds(d);
  };
  if (cached) syncTopics(cached);
  try {
    syncTopics(await getCachedRewards(!cached));
  } catch {}
};
const palette = ['#4e46ca', '#24a79a', '#ae4293', '#eb864b'];
function slice(index) {
  return `<fieldset class="wheel-slice-row">${field('Segment name', 'label', '', 'text', 'required placeholder="e.g. 5 coins"')}${field('Color', 'colorHex', palette[index % palette.length], 'color')}${field('Coins', 'coinReward', '', 'number', 'min="0" max="10" required placeholder="0–10"')}${field('Odds (%)', 'probability', '', 'number', 'required step="0.01" min="0.01" max="100" placeholder="50"')}${btn(icon('trash-2', 15), 'removeSlice', '', 'plain danger-icon', 'aria-label="Remove segment" title="Remove segment"')}</fieldset>`;
}
export function questionCard(quiz, index, q = {}) {
  if (quiz) {
    const opts = Array.isArray(q.choices) ? q.choices : Array.isArray(q.options) ? q.options : ['', '', '', ''];
    const correct = Number.isInteger(q.correct) ? q.correct : 0;
    return `<fieldset class="question-item stack" data-kind="quiz">
      <div class="between"><strong>Question ${index + 1}</strong>${btn(icon('trash-2', 15), 'removeQuestion', '', 'plain danger-icon', 'aria-label="Remove question" title="Remove question"')}</div>
      ${field('Prompt', 'qPrompt', q.prompt ?? '', 'text', 'required maxlength="300"')}
      <div class="form-grid-2">
        ${[0, 1, 2, 3].map((n) => field('Choice ' + String.fromCharCode(65 + n), 'qChoice' + n, opts[n] ?? '', 'text', 'required maxlength="200"')).join('')}
      </div>
      ${select('Correct choice', 'qCorrect', ['Choice A', 'Choice B', 'Choice C', 'Choice D'], correct)}
    </fieldset>`;
  }
  const word = String(q.correct ?? q.answer ?? '').toUpperCase();
  const dir = String(q.direction ?? 'ACROSS').toUpperCase() === 'DOWN' ? 1 : 0;
  return `<fieldset class="question-item stack" data-kind="crossword">
    <div class="between"><strong>Clue ${index + 1}</strong>${btn(icon('trash-2', 15), 'removeQuestion', '', 'plain danger-icon', 'aria-label="Remove clue" title="Remove clue"')}</div>
    ${field('Clue', 'qPrompt', q.prompt ?? '', 'text', 'required maxlength="300"')}
    <div class="form-grid-2">
      ${field('Answer (A–Z, 2–25 letters)', 'qWord', word, 'text', 'required maxlength="25" pattern="[A-Za-z]{2,25}"')}
      ${select('Direction', 'qDir', ['ACROSS', 'DOWN'], dir)}
      ${field('Start row (0–29)', 'qRow', q.row ?? 0, 'number', 'required min="0" max="29"')}
      ${field('Start column (0–29)', 'qCol', q.column ?? 0, 'number', 'required min="0" max="29"')}
    </div>
  </fieldset>`;
}
export function collectQuestions(container, quiz) {
  const items = $$('.question-item', container);
  if (!items.length || items.length > 20)
    throw new Error('Provide between 1 and 20 ' + (quiz ? 'questions.' : 'clues.'));
  const letters = new Map();
  return items.map((card, i) => {
    const prompt = $('[name=qPrompt]', card).value.trim();
    if (!prompt) throw new Error((quiz ? 'Question ' : 'Clue ') + (i + 1) + ' needs a prompt.');
    if (quiz) {
      const choices = [0, 1, 2, 3].map((n) => $('[name=qChoice' + n + ']', card).value.trim());
      if (choices.some((c) => !c) || new Set(choices).size !== 4)
        throw new Error('Question ' + (i + 1) + ' must have four distinct choices.');
      const correct = Number($('[name=qCorrect]', card).value);
      if (!Number.isInteger(correct) || correct < 0 || correct > 3)
        throw new Error('Question ' + (i + 1) + ' needs a valid correct choice.');
      return { prompt, choices, correct };
    }
    const correct = $('[name=qWord]', card).value.trim().toUpperCase();
    if (!/^[A-Z]{2,25}$/.test(correct))
      throw new Error('Clue ' + (i + 1) + ' answer must use 2 to 25 English letters (A–Z).');
    const direction = ['ACROSS', 'DOWN'][Number($('[name=qDir]', card).value)] || 'ACROSS';
    const row = Number($('[name=qRow]', card).value);
    const column = Number($('[name=qCol]', card).value);
    if (!Number.isInteger(row) || !Number.isInteger(column) || row < 0 || column < 0)
      throw new Error('Clue ' + (i + 1) + ' needs valid non-negative coordinates.');
    let x = column,
      y = row;
    for (const ch of correct) {
      if (x >= 30 || y >= 30)
        throw new Error('Clue ' + (i + 1) + ' extends past the 30×30 crossword grid.');
      const key = y * 30 + x;
      if (letters.has(key) && letters.get(key) !== ch)
        throw new Error('Clue ' + (i + 1) + ' conflicts with another word at row ' + y + ', column ' + x + '.');
      letters.set(key, ch);
      if (direction === 'DOWN') y++;
      else x++;
    }
    return { prompt, row, column, direction, correct };
  });
}
function renumberQuestions(container, quiz) {
  $$('.question-item', container).forEach((card, i) => {
    $('strong', card).textContent = (quiz ? 'Question ' : 'Clue ') + (i + 1);
  });
}
export function openGameEditor(result, onDone) {
  const quiz = String(result.gameType) === '0' || result.kind === 'MILLIONAIRE';
  const list = Array.isArray(result.questions) ? result.questions : [];
  if (!list.length) throw new Error();
  let previewId = result.previewId || '';
  const gameId = result.id || result.gameId || 0;
  let dirty = false;
  const d = modal(
    'Review & edit ' + (quiz ? 'Millionaire' : 'Crossword') + ' draft',
    `<form class="stack" method="post" data-form="editGameDraft">
      <div class="form-grid-2">
        ${field('Title / topic', 'title', result.title ?? result.topic ?? '', 'text', 'required maxlength="100"')}
        ${field('Coin limit', 'maxRewardCoins', result.maxRewardCoins ?? result.cap ?? 10, 'number', 'required min="0" max="10"')}
      </div>
      <div class="question-editor stack" data-quiz="${quiz ? '1' : '0'}">
        ${list.map((q, i) => questionCard(quiz, i, q)).join('')}
      </div>
      <div class="row">
        ${btn(icon('plus', 15) + ' ' + (quiz ? 'Add question' : 'Add clue'), 'addQuestion', '', 'outline')}
        <button type="button" class="outline" data-save-draft>Save draft edits</button>
      </div>
      <label class="toggle"><input name="reviewed" type="checkbox" required>I checked every prompt and answer for accuracy before publishing.</label>
      <button class="primary" type="submit">Publish game</button>
      <p class="feedback" role="status"></p>
    </form>`,
    'game-editor-dialog',
  );
  const f = $('form', d);
  const editor = $('.question-editor', f);
  const saveBtn = $('[data-save-draft]', f);
  const publishBtn = $('button[type=submit]', f);
  const reviewed = $('[name=reviewed]', f);
  const feedback = $('.feedback', f);
  const markDirty = () => {
    dirty = true;
    reviewed.checked = false;
    feedback.textContent = 'Unsaved edits. Save draft edits before publishing.';
  };
  f.addEventListener('input', (e) => {
    if (e.target.name !== 'reviewed') markDirty();
  });
  f.addEventListener('change', (e) => {
    if (e.target.name !== 'reviewed') markDirty();
  });
  editor.addEventListener('questionschanged', markDirty);
  const saveDraft = async () => {
    if (saveBtn.disabled) return false;
    if (!f.elements.title.reportValidity() || !f.elements.maxRewardCoins.reportValidity()) return false;
    let questions;
    try {
      questions = collectQuestions(editor, quiz);
    } catch (err) {
      feedback.textContent = err.message;
      return false;
    }
    saveBtn.disabled = true;
    publishBtn.disabled = true;
    saveBtn.dataset.busy = 'true';
    feedback.textContent = 'Saving draft…';
    try {
      const saved = await request('games.updateDraft', {
        ...(previewId ? { previewId } : { gameId }),
        gameType: quiz ? '0' : '1',
        title: f.elements.title.value.trim(),
        maxRewardCoins: Number(f.elements.maxRewardCoins.value),
        questions,
      });
      if (!d.open) return false;
      if (saved?.status !== 'SAVED' || !saved.previewId) throw new Error();
      previewId = saved.previewId;
      dirty = false;
      feedback.textContent = 'Draft saved. Check the confirmation box to publish.';
      toast('Draft updated.');
      document.dispatchEvent(new Event('recordschange'));
      mountRecords();
      onDone?.();
      return true;
    } catch (err) {
      if (d.open)
        feedback.textContent =
          err?.reason || err?.message || 'Unable to save draft edits. Check your fields and try again.';
      return false;
    } finally {
      saveBtn.disabled = false;
      publishBtn.disabled = false;
      delete saveBtn.dataset.busy;
    }
  };
  saveBtn.onclick = saveDraft;
  f.onsubmit = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (publishBtn.disabled) return;
    if (!reviewed.reportValidity()) return;
    if (dirty) {
      feedback.textContent = 'Save draft edits before publishing.';
      return;
    }
    publishBtn.disabled = true;
    saveBtn.disabled = true;
    publishBtn.dataset.busy = 'true';
    feedback.textContent = 'Publishing…';
    try {
      const res = previewId
        ? await request('games.publish', { previewId, reviewed: 'on' })
        : await request('records.decide', {
            view: 'games',
            id: gameId,
            version: 'DRAFT',
            decision: 'PUBLISH',
            reason: 'Reviewed in draft editor',
          });
      if (!d.open) return;
      if (res?.status !== 'PUBLISHED' && res?.status !== 'RECORDED') throw new Error();
      d.close();
      toast('Game published.');
      document.dispatchEvent(new Event('recordschange'));
      mountRecords();
      onDone?.();
    } catch (err) {
      if (d.open)
        feedback.textContent =
          err?.reason || err?.message || 'Unable to publish this game. Check its status and try again.';
    } finally {
      publishBtn.disabled = false;
      saveBtn.disabled = false;
      delete publishBtn.dataset.busy;
    }
  };
}
document.addEventListener('editgamedraft', (e) => {
  if (e.detail?.draft) openGameEditor(e.detail.draft, e.detail.onDone);
});
export const gameStudio = () =>
  segTabs('mod-games', ['Game versions', 'Prize wheel', 'AI generator', 'Manual builder']) +
  `<div data-tab-panel="mod-games" data-tab-index="0">` +
  panel(
    '',
    records('games', '<p>Connect to review saved drafts. Published terms are locked.</p>'),
  ) +
  `</div><div data-tab-panel="mod-games" data-tab-index="1" hidden>` +
  panel('Prize wheel builder', form('wheel', `<div class="wheel-stage"><div class="odds-art" aria-hidden="true"></div><output id="sum" aria-live="polite">Allocate 100% across all segments</output></div><div id="slices" class="stack">${slice(0)}${slice(1)}</div><div class="row">${btn(icon('plus', 15) + ' Add segment', 'addSlice', '', 'outline')}</div>`, 'Save wheel draft')) +
  `</div><div data-tab-panel="mod-games" data-tab-index="2" hidden>` +
  panel('AI game generator', form('generateGame', `<div class="form-grid-2">${select('Game', 'gameType', ['Millionaire', 'Crossword'])}${select('Difficulty', 'difficulty', ['Easy', 'Medium', 'Hard'])}</div>${field('Topic', 'promptIdea', '', 'text', 'required placeholder="e.g. Can Tho food & culture"')}<div class="form-grid-2">${field('Questions', 'count', '5', 'number', 'min="1" max="20" required')}${field('Coin limit', 'maxRewardCoins', '10', 'number', 'min="0" max="10" required')}</div>`, 'Generate preview')) +
  `</div><div data-tab-panel="mod-games" data-tab-index="3" hidden>` +
  panel(
    'Manual game builder',
    form(
      'manualGame',
      `<div class="form-grid-2">${select('Game', 'manualGameType', ['Millionaire', 'Crossword'])}${field('Coin limit', 'maxRewardCoins', '10', 'number', 'required min="0" max="10"')}</div>${field('Title / topic', 'title', '', 'text', 'required maxlength="100" placeholder="e.g. Can Tho Heritage Quiz"')}
      <div id="manual-questions" class="question-editor stack" data-quiz="1">${questionCard(true, 0)}</div>
      <div class="row">${btn(icon('plus', 15) + ' Add question', 'addQuestion', '', 'outline')}</div>`,
      'Save manual draft',
    ),
  ) +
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
actions.addQuestion = (_, b) => {
  const f = b.closest('form');
  const container = $('.question-editor', f);
  if (!container) return;
  const quiz = container.dataset.quiz === '1';
  const count = $$('.question-item', container).length;
  if (count >= 20) {
    toast('Maximum 20 items per game.');
    return;
  }
  container.insertAdjacentHTML('beforeend', questionCard(quiz, count));
  assignIds(container);
  paint();
  container.dispatchEvent(new Event('questionschanged'));
};
actions.removeQuestion = (_, b) => {
  const container = b.closest('.question-editor');
  if (!container) return;
  if ($$('.question-item', container).length <= 1) {
    toast('Keep at least one item.');
    return;
  }
  const quiz = container.dataset.quiz === '1';
  b.closest('.question-item').remove();
  renumberQuestions(container, quiz);
  container.dispatchEvent(new Event('questionschanged'));
};
changes.manualGameType = (sel) => {
  const f = sel.closest('form');
  const container = $('.question-editor', f);
  if (!container) return;
  const quiz = sel.value === '0';
  container.dataset.quiz = quiz ? '1' : '0';
  container.innerHTML = questionCard(quiz, 0);
  const addBtn = $('[data-do=addQuestion]', f);
  if (addBtn) addBtn.innerHTML = icon('plus', 15) + ' ' + (quiz ? 'Add question' : 'Add clue');
  assignIds(container);
  paint();
};
document.addEventListener('input', (e) => {
  if (e.target.form?.dataset.form === 'wheel') updateOdds();
});
