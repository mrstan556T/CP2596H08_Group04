import { records, mountRecords } from './records.js';
import { request } from './gateway.js';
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
} from './ui.js';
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
  return `<section class="arc-balance">
 <div><span>${icon('coins', 20)} Coin balance</span><strong data-game-balance aria-live="polite">—</strong><a href="#/member/store">Browse rewards ${icon('arrow-right', 16)}</a></div>
 <div class="arc-check"><span>${icon('calendar-check', 20)} Daily check-in</span><b data-streak></b><p>Check in daily to collect <span data-checkin-coins>coins</span>. Resets at midnight in Vietnam.</p>
 ${btn('Check in today', 'attendance', '', 'primary')}</div>
 </section>
 <section class="arc-library"><h2>Mini-games</h2><p>Earn <span data-base-coins>base coins</span> per game each day.${''}</p>
 <div class="arc-shelf">${modes.map((mode, i) => btn(illustration(i) + `<span class="arc-caption"><strong>${mode}</strong><small>${['Spin for coins', 'Test your knowledge', 'Solve the clues'][i]}</small>${icon('arrow-up-right', 21)}</span>`, 'showGame', i)).join('')}</div>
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
  return `<fieldset class="grid">${field('Segment name', 'label')}${field('Color', 'colorHex', palette[index % palette.length], 'color')}${field('Coins', 'coinReward', '', 'number', 'min="0" max="10" required')}${field('Probability (%)', 'probability', '', 'number', 'required step="0.01" min="0.01" max="100"')}${btn('Remove segment', 'removeSlice')}</fieldset>`;
}
export function questionCard(quiz, index, q = {}) {
  if (quiz) {
    const opts = Array.isArray(q.choices) ? q.choices : Array.isArray(q.options) ? q.options : ['', '', '', ''];
    const correct = Number.isInteger(q.correct) ? q.correct : 0;
    return `<fieldset class="question-item stack" data-kind="quiz">
      <div class="between"><strong>Question ${index + 1}</strong>${btn('Remove', 'removeQuestion')}</div>
      ${field('Prompt', 'qPrompt', q.prompt ?? '', 'text', 'required maxlength="300"')}
      <div class="grid">
        ${[0, 1, 2, 3].map((n) => field('Choice ' + String.fromCharCode(65 + n), 'qChoice' + n, opts[n] ?? '', 'text', 'required maxlength="200"')).join('')}
      </div>
      ${select('Correct choice', 'qCorrect', ['Choice A', 'Choice B', 'Choice C', 'Choice D'], correct)}
    </fieldset>`;
  }
  const word = String(q.correct ?? q.answer ?? '').toUpperCase();
  const dir = String(q.direction ?? 'ACROSS').toUpperCase() === 'DOWN' ? 1 : 0;
  return `<fieldset class="question-item stack" data-kind="crossword">
    <div class="between"><strong>Clue ${index + 1}</strong>${btn('Remove', 'removeQuestion')}</div>
    ${field('Clue', 'qPrompt', q.prompt ?? '', 'text', 'required maxlength="300"')}
    <div class="grid">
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
      <div class="grid">
        ${field('Title / topic', 'title', result.title ?? result.topic ?? '', 'text', 'required maxlength="100"')}
        ${field('Coin limit', 'maxRewardCoins', result.maxRewardCoins ?? result.cap ?? 10, 'number', 'required min="0" max="10"')}
      </div>
      <div class="question-editor stack" data-quiz="${quiz ? '1' : '0'}">
        ${list.map((q, i) => questionCard(quiz, i, q)).join('')}
      </div>
      <div class="row">
        ${btn(quiz ? 'Add question' : 'Add clue', 'addQuestion')}
        <button type="button" data-save-draft>Save draft edits</button>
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
      mountRecords();
      onDone?.();
      return true;
    } catch {
      if (d.open) feedback.textContent = 'Unable to save draft edits. Check your fields and try again.';
      return false;
    } finally {
      saveBtn.disabled = false;
      publishBtn.disabled = false;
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
      mountRecords();
      onDone?.();
    } catch {
      if (d.open) feedback.textContent = 'Unable to publish this game. Check its status and try again.';
    } finally {
      publishBtn.disabled = false;
      saveBtn.disabled = false;
    }
  };
}
document.addEventListener('editgamedraft', (e) => {
  if (e.detail?.draft) openGameEditor(e.detail.draft, e.detail.onDone);
});
export const gameStudio = () =>
  panel(
    'Game versions',
    records('games', '<p>Connect to review saved drafts. Published terms are locked.</p>'),
  ) +
  `<div class="grid">${panel('Prize wheel', form('wheel', `<div class="wheel-stage"><div class="odds-art" aria-hidden="true"></div><output id="sum" aria-live="polite">Allocate 100% across all segments</output></div><div id="slices" class="stack">${slice(0)}${slice(1)}</div>${btn('Add segment', 'addSlice')}`, 'Save wheel draft'))}${panel('Create a game with AI', form('generateGame', select('Game', 'gameType', ['Millionaire', 'Crossword']) + field('Topic', 'promptIdea') + select('Difficulty', 'difficulty', ['Easy', 'Medium', 'Hard']) + field('Questions or squares', 'count', '', 'number', 'min="1" max="20" required') + field('Coin limit', 'maxRewardCoins', '10', 'number', 'min="0" max="10" required'), 'Generate preview'))}</div>` +
  panel(
    'Create a game manually',
    form(
      'manualGame',
      `<div class="grid">${select('Game', 'manualGameType', ['Millionaire', 'Crossword'])}${field('Title / topic', 'title', '', 'text', 'required maxlength="100"')}${field('Coin limit', 'maxRewardCoins', '10', 'number', 'required min="0" max="10"')}</div>
      <div id="manual-questions" class="question-editor stack" data-quiz="1">${questionCard(true, 0)}</div>
      <div class="row">${btn('Add question', 'addQuestion')}</div>`,
      'Save manual draft',
    ),
  );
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
  if (addBtn) addBtn.textContent = quiz ? 'Add question' : 'Add clue';
  assignIds(container);
  paint();
};
document.addEventListener('input', (e) => {
  if (e.target.form?.dataset.form === 'wheel') updateOdds();
});
