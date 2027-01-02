import { records, mountRecords } from './records.js';
import { request } from './gateway.js';
import { peekRewards } from './home-sections.js';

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

import { angle, sectors, wheelPrizes, wheelArt, gameModes, gamesHub, lights, choiceLabel, clockFace } from './game-art.js';
import { coin, sound, enableAudio, soundSwitch, reducedMotion, collectCoins } from './game-effects.js';
import { mountCrossword } from './crossword.js';

export function games() {
  if (!signedIn()) return `<div class="join-rewards">${btn('Sign in', 'auth', 'login', 'primary')}</div>`;
  return gamesHub(peekRewards());
}

const units = (v) => Number.isSafeInteger(v) && v >= 0;
const refreshRewards = () => document.dispatchEvent(new Event('rewardschange'));
let activeStage;
function teardownStage() {
  activeStage?.abort();
  activeStage = null;
}
window.addEventListener('hashchange', teardownStage);
document.addEventListener('sessionchange', teardownStage);

actions.showGame = (index, button) => {
  const page = button.closest('.page-games');
  const mode = gameModes[Number(index)];
  if (!page || !mode || button.disabled || activeStage) return;
  const stage = $('[data-mg-stage]', page);
  const library = $('.arc-library', page);
  const bento = $('.rewards-bento', page);
  const inventory = peekRewards();
  if (!inventory || inventory.playedToday?.includes(mode.kind)) {
    refreshRewards();
    return;
  }
  activeStage = new AbortController();
  const { signal } = activeStage;
  const active = () => !signal.aborted && stage.isConnected;
  const lastScroll = window.scrollY;
  function close() {
    teardownStage();
    stage.hidden = true;
    stage.replaceChildren();
    page.classList.remove('mg-open');
    bento.hidden = library.hidden = false;
    const focus = button.disabled ? $('.mg-game:not(:disabled)', library) || $('a', bento) : button;
    focus.focus({ preventScroll: true });
    window.scrollTo({ top: lastScroll, behavior: 'instant' });
  }
  bento.hidden = library.hidden = true;
  page.classList.add('mg-open');
  stage.hidden = false;
  stage.innerHTML = `<div class="mg-bar">
    <button type="button" data-mg-exit aria-label="Back to mini-games">${icon('chevron-left', 20)}<span>Mini-games</span></button>
    <h1>${mode.title}</h1>
    <div class="mg-tools">
      <button type="button" data-sound aria-label="Game sound"></button>
      <div class="mg-wallet">${coin}<strong data-mg-total aria-live="polite">${inventory.balance.toLocaleString('en-US')}</strong></div>
    </div></div>
    <div class="mg-arena"></div>`;
  const arena = $('.mg-arena', stage);
  const wallet = $('.mg-wallet', stage);
  const exit = $('[data-mg-exit]', stage);
  exit.onclick = close;
  soundSwitch($('[data-sound]', stage));
  stage.addEventListener('click', enableAudio, { signal, capture: true });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || $('dialog[open]')) return;
    const panel = $('details[open]', stage);
    if (panel) panel.open = false;
    else close();
  }, { signal });
  exit.focus({ preventScroll: true });
  window.scrollTo({ top: 0, behavior: 'instant' });

  const topics = inventory.activeGames?.filter((g) => g.kind === mode.kind) || [];
  const quiz = mode.api === 'TRIVIA';

  function show(html, layout = '') {
    arena.className = `mg-arena ${layout}`;
    arena.innerHTML = html;
    paint();
  }

  function status(title, hint, retry) {
    if (!active()) return;
    show(`${lights()}<div class="mg-message" role="status">
      <h2>${esc(title)}</h2><p>${esc(hint)}</p>
      <button type="button" class="mg-action">${retry ? 'Try again' : 'Back to mini-games'}</button></div>`);
    $('.mg-action', arena).onclick = retry || close;
  }

  function interrupted(response) {
    if (!active()) return true;
    const reason = {
      LIMIT_REACHED: ['Played today', 'Your next round opens at midnight (GMT+7).'],
      UNPUBLISHED: ['Game unavailable', 'This game is no longer published.'],
      EXPIRED: ['Round expired', 'Open the game again to start a new round.'],
      STALE: ['Round updated', 'Reopen the game to resume the current question.'],
    }[response?.status];
    if (!reason) return false;
    status(...reason);
    refreshRewards();
    return true;
  }

  function complete(result, origin) {
    if (result?.status !== 'FINISHED' || !units(result.coins) || !units(result.balance)) {
      throw new Error('Result unavailable');
    }
    if (!active()) return;
    if (origin) {
      collectCoins(origin, wallet, result);
      return;
    }
    const score = result.correctCount;
    const title = result.outcome === 'TIMEOUT' ? 'Time’s up' : result.outcome === 'INCORRECT'
      ? 'Incorrect answer' : score === result.total ? 'Perfect round!' : 'Puzzle complete';
    const ticks = Array.from({ length: result.total }, (_, i) => {
      const state = i < score ? 'is-right' : i === score && quiz ? 'is-wrong' : '';
      return `<i class="${state}"></i>`;
    }).join('');
    show(`<div class="mg-message mg-result" role="status">${lights()}
      <h2>${icon(result.outcome === 'TIMEOUT' ? 'timer' : 'flag', 32)}${title}</h2>
      <strong>${coin}+${result.coins} ${result.coins === 1 ? 'coin' : 'coins'}</strong>
      <p>${score} of ${result.total} correct</p>
      <div class="mg-progress">${ticks}</div>
      <button type="button" class="mg-action">Done</button></div>
      ${quiz ? ladder(result, true) : ''}`, quiz ? 'mg-trivia' : '');
    $('.mg-action', arena).onclick = close;
    collectCoins($('.mg-result .mg-coin', arena), wallet, result);
  }

  // Even if a user leaves mid-request, invalidate the balance after a confirmed award.
  async function send(op, data) {
    const response = await request(op, data);
    if (response?.status === 'FINISHED') refreshRewards();
    return response;
  }

  const game = { arena, show, signal, active, close, complete, interrupted, send, status };

  async function start(id) {
    show(`${lights()}<div class="mg-loading" role="status">Loading ${mode.title}…</div>`);
    try {
      const round = await send('games.start', { game: mode.api, gameId: id });
      if (interrupted(round)) return;
      if (round.status === 'FINISHED') return complete(round);
      if (!round.roundId) throw new Error();
      const topic = topics.find((item) => item.id === (round.gameId ?? id))?.topic || mode.title;
      if (mode.api === 'WHEEL') playWheel(game, round);
      else if (quiz) playQuiz(game, topic, round);
      else mountCrossword(game, topic, round);
    } catch {
      status('Couldn’t open this round', 'Check your connection or try another topic.', () => start(id));
    }
  }

  if (mode.api === 'WHEEL') return start(topics[0]?.id);
  if (!topics.length) return status('No topics available', 'Please check back later.');
  show(`${lights()}<section class="mg-topics">
    <h2>Choose a topic</h2>
    ${quiz ? '<p>20 seconds per question</p>' : ''}
    ${topics.length > 5 ? '<input type="search" placeholder="Search topics" aria-label="Search topics">' : ''}
    <div class="mg-topic-list">${topics.map((g) =>
      `<button type="button" data-topic-id="${esc(g.id)}" aria-pressed="false">
        <span>${esc(g.topic || mode.title)}</span>
        <span>${coin}${Math.min(g.cap, inventory.maxMiniGameRewardPerPlay)}</span>${icon('check', 17)}
      </button>`).join('')}
      <p hidden>No matching topics</p>
    </div><button type="button" class="mg-action">Start game</button></section>`);
  const rows = $$('[data-topic-id]', arena);
  const submit = $('.mg-action', arena);
  let selected;
  function selectTopic(row) {
    selected?.setAttribute('aria-pressed', 'false');
    selected = row;
    row?.setAttribute('aria-pressed', 'true');
    submit.disabled = !row;
    $('.mg-topic-list p', arena).hidden = !!row;
  }
  selectTopic(rows[0]);
  rows.forEach((row) => {
    row.onclick = () => {
      selectTopic(row);
      sound('select');
    };
  });
  const filter = $('input', arena);
  if (filter) filter.oninput = () => {
    const text = filter.value.toLowerCase().trim();
    rows.forEach((row) => { row.hidden = !row.firstElementChild.textContent.toLowerCase().includes(text); });
    selectTopic(rows.find((row) => !row.hidden));
  };
  submit.onclick = () => start(Number(selected.dataset.topicId));
};

function playWheel(game, round) {
  const { arena, show, active, close, send, interrupted, complete, status } = game;
  const { slots, prizes } = wheelPrizes(round.segments, round.cap);
  if (slots.length !== sectors) throw new Error('No prizes');
  show(`${lights()}<details class="mg-odds">
    <summary>Odds</summary>${prizes.map(([v, odds]) =>
      `<span>${coin}${v}<strong>${odds / 100}%</strong></span>`).join('')}
    </details>
    ${wheelArt(slots, true)}
    <div class="mg-wheel-win" role="status"></div>`, 'mg-spin');
  const button = $('[data-mg-spin]', arena);
  const rotor = $('.mg-rotor', arena);
  const pointer = $('.mg-pointer', arena);
  const odds = $('.mg-odds', arena);
  const message = $('.mg-wheel-win', arena);
  button.onclick = async () => {
    if (button.disabled) return;
    button.disabled = true;
    odds.open = false;
    sound('spin');
    arena.classList.add('is-spinning');
    const reduced = reducedMotion();
    let target = null;
    let moving = true;
    let lastStep = 0;
    let coastEnd = null;
    let startAngle;
    let distance;
    let duration;
    const start = performance.now();
    const speed = 0.68; // degrees per millisecond
    const ramp = 750;

    function land() {
      moving = false;
      rotor.style.setProperty('--turn', `${target.rotation}deg`);
      arena.classList.remove('is-spinning');
      arena.classList.add('is-won');
      const { result } = target;
      button.textContent = `+${result.coins}`;
      button.setAttribute('aria-label', `${result.coins} coins credited`);
      const difference = result.coins - result.baseCoins;
      const adjustment = difference > 0 ? `+${difference} bonus` :
        difference < 0 ? `${-difference} applied to coin debt` : '';
      message.innerHTML = `${adjustment ? `<span>${adjustment}</span>` : ''}
        <button class="mg-action" type="button">Done</button>`;
      $('button', message).onclick = close;
      sound('stop');
      complete(result, button);
    }

    function tick(time) {
      if (!moving || !active()) return;
      const elapsed = Math.max(0, time - start);
      if (reduced) {
        if (target) return land();
        requestAnimationFrame(tick);
        return;
      }
      let rotation = elapsed < ramp ? speed * elapsed * elapsed / (2 * ramp) : speed * (elapsed - ramp / 2);
      // Cruise during a slow request. Brake only after the server has committed the winning prize.
      if (target && elapsed >= 2250 && coastEnd === null) {
        coastEnd = time;
        startAngle = rotation;
        distance = 1080 + (target.rotation - rotation % 360 + 360) % 360;
        duration = 3 * distance / speed;
      }
      if (coastEnd !== null) {
        const t = Math.min(1, (time - coastEnd) / duration);
        if (t === 1) return land();
        rotation = startAngle + distance * (1 - (1 - t) ** 3);
      }
      rotor.style.setProperty('--turn', `${rotation}deg`);
      const step = Math.floor(rotation / angle + 0.5);
      if (step !== lastStep) {
        lastStep = step;
        const fast = coastEnd === null || time - coastEnd < duration * 0.4;
        sound('tick', fast ? 0.5 : 1);
        pointer.animate?.([{ rotate: '-13deg' }, { rotate: '0deg' }], { duration: fast ? 34 : 115 });
      }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
    try {
      const result = await send('games.finish', { roundId: round.roundId });
      if (interrupted(result)) {
        moving = false;
        return;
      }
      const hits = slots.map((v, i) => v === result.baseCoins ? i : -1).filter((i) => i >= 0);
      if (result?.status !== 'FINISHED' || !hits.length || !units(result.coins)) throw new Error();
      // Only the landing position among equivalent labels varies on the client.
      const index = hits[Math.floor(Math.random() * hits.length)];
      target = { result, rotation: (360 - index * angle) % 360 };
    } catch {
      moving = false;
      status('Result unavailable', 'Check your coin history before trying again.');
      refreshRewards();
    }
  };
}

function ladder(round, finished = false) {
  const { correctCount, cap, total } = round;
  const rows = Array.from({ length: total }, (_, i) => {
    const n = total - i;
    const passed = n <= correctCount;
    const current = n === correctCount + 1;
    const state = finished && n === correctCount ? 'is-right'
      : current ? finished ? 'is-wrong' : 'is-current' : '';
    return `<li class="${state}" ${current && !finished ? 'aria-current="step"' : ''}>
      <span>${n}${passed ? icon('check', 16) : current && finished ? icon('x', 16) : ''}</span>
      <span>${coin}${Math.floor(cap * n / total)}</span></li>`;
  }).join('');
  return `<aside class="mg-ladder"><h2>Coin ladder</h2><ol reversed>${rows}</ol></aside>`;
}

function playQuiz(game, topic, round) {
  const { arena, show, signal, active, send, status, interrupted, complete } = game;
  const q = round.questions[0];
  const options = q.choices ?? q.options;
  const number = round.correctCount + 1;
  const duration = round.durationMs;
  const deadline = performance.now() + Math.min(duration, round.remainingMs);
  show(`<section class="mg-question">${lights()}
    <div class="mg-question-meta"><span>${esc(topic)}</span><span>Question ${number} of ${round.total}</span>
      ${clockFace(Math.ceil(duration / 1000))}</div>
    <h2 aria-live="polite">${esc(q.prompt)}</h2>
    <div class="mg-options">${options.map((v, i) =>
      `<button type="button" class="mg-choice" aria-pressed="false">${choiceLabel(i, v)}</button>`).join('')}</div>
    <button type="button" class="mg-action" disabled>Confirm answer</button>
    </section>${ladder(round)}`, 'mg-trivia');
  const choices = $$('.mg-choice', arena);
  const submit = $('.mg-action', arena);
  const clock = $('.mg-clock', arena);
  const countdown = $('strong', clock);
  const list = $('.mg-ladder ol', arena);
  const marker = $('.is-current', list);
  list.scrollTop = marker.offsetTop - list.clientHeight * 0.48;
  list.scrollLeft = marker.offsetLeft - list.clientWidth * 0.45;
  let selection = -1;
  let pending = false;
  let lastSeconds = null;
  let timer;
  const cleanup = () => clearTimeout(timer);
  signal.addEventListener('abort', cleanup, { once: true });
  choices.forEach((button, i) => {
    button.onclick = () => {
      if (pending || performance.now() >= deadline) return;
      selection = i;
      choices.forEach((el, at) => {
        el.classList.toggle('is-selected', at === i);
        el.setAttribute('aria-pressed', String(at === i));
      });
      submit.disabled = false;
      sound('select');
    };
  });

  async function answer(expired) {
    if (pending || !active()) return;
    pending = true;
    cleanup();
    signal.removeEventListener('abort', cleanup);
    choices.forEach((b) => { b.disabled = true; });
    submit.disabled = true;
    try {
      const data = { roundId: round.roundId };
      if (!expired) data.choice = selection;
      const next = await send('games.answer', data);
      if (interrupted(next)) return;
      if (next.status === 'QUESTION') return playQuiz(game, topic, next);
      if (!['NEXT', 'FINISHED'].includes(next.status)) throw new Error();
      const success = next.correctCount > round.correctCount;
      marker.classList.add(success ? 'is-right' : 'is-wrong');
      if (!expired) choices[selection]?.classList.add(success ? 'is-right' : 'is-wrong');
      sound(success ? 'correct' : 'wrong');
      setTimeout(() => {
        if (!active()) return;
        if (next.status === 'NEXT') {
          next.remainingMs -= next.revealMs;
          playQuiz(game, topic, next);
        } else complete(next);
      }, next.revealMs ?? 550);
    } catch {
      status('Answer unconfirmed', 'Reopen the game to resume or check your coin history.');
      refreshRewards();
    }
  }

  function updateClock() {
    if (!active() || pending) return;
    const left = Math.max(0, deadline - performance.now());
    const seconds = Math.ceil(left / 1000);
    clock.style.setProperty('--elapsed', 100 - 100 * left / duration);
    if (lastSeconds !== seconds) {
      lastSeconds = seconds;
      countdown.textContent = `${seconds}s`;
      clock.classList.toggle('is-low', seconds <= 5);
      if (seconds > 0 && seconds <= 5) sound('countdown');
    }
    if (!left) return answer(true);
    timer = setTimeout(updateClock, Math.min(left, 100));
  }
  submit.onclick = () => answer(performance.now() >= deadline);
  updateClock();
}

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
        <button type="button" class="danger-outline" data-delete-draft>${icon('trash-2', 14)} Delete draft</button>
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
  const deleteBtn = $('[data-delete-draft]', f);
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
      onDone?.({
        type: 'saved',
        draft: {
          id: saved.id || gameId,
          gameType: quiz ? '0' : '1',
          title: saved.title || f.elements.title.value.trim(),
          maxRewardCoins: Number(f.elements.maxRewardCoins.value),
          questions: Array.isArray(saved.questions) ? saved.questions : questions,
          previewId: saved.previewId,
          published: false,
        },
      });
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
  if (deleteBtn) {
    deleteBtn.onclick = () => {
      if (deleteBtn.disabled) return;
      confirmDeleteDraft(
        { previewId, gameId, title: f.elements.title.value.trim() || result.title || result.topic },
        () => {
          d.close();
          onDone?.({ type: 'deleted', id: gameId, previewId });
        },
      );
    };
  }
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
      onDone?.({ type: 'published', id: gameId, previewId });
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
function confirmDeleteDraft(target, onDeleted) {
  const title = target?.title || 'this draft';
  const dlg = modal(
    'Delete draft',
    `<p style="margin:0">Permanently delete unpublished draft <strong>${esc(title)}</strong>? This removes it from Game versions and cannot be undone.</p>
     <div class="row" style="justify-content:flex-end;margin-top:6px">
       <button type="button" class="outline" data-do="close">Cancel</button>
       <button type="button" class="danger-outline" data-confirm-delete-draft>${icon('trash-2', 14)} Delete draft</button>
     </div>
     <p class="feedback" role="status"></p>`,
  );
  const confirmBtn = $('[data-confirm-delete-draft]', dlg);
  const feedback = $('.feedback', dlg);
  confirmBtn.onclick = async () => {
    if (confirmBtn.disabled) return;
    confirmBtn.disabled = true;
    confirmBtn.dataset.busy = 'true';
    feedback.textContent = 'Deleting draft…';
    try {
      const payload = target?.previewId ? { previewId: target.previewId } : { gameId: target.gameId };
      const res = await request('games.deleteDraft', payload);
      if (!dlg.open) return;
      if (res?.status !== 'DELETED') throw new Error();
      dlg.close();
      toast('Draft deleted.');
      document.dispatchEvent(new Event('recordschange'));
      mountRecords();
      onDeleted?.();
    } catch (err) {
      if (dlg.open) {
        feedback.textContent =
          err?.reason || err?.message || 'Unable to delete this draft. It may already be published.';
        confirmBtn.disabled = false;
        delete confirmBtn.dataset.busy;
      }
    }
  };
}

const AI_STARTER_PROMPTS = [
  'Create a 5-question Millionaire quiz about Can Tho food & culture, max 10 coins',
  'Create an 8-word Crossword about live music & festivals, medium difficulty',
  'Create a hard 6-question Millionaire trivia about technology & innovation, max 8 coins',
  'Create an easy 6-word Crossword about Vietnam landmarks, max 6 coins',
];

const aiState = {
  messages: [],
  draft: null,
  input: '',
  busy: false,
  ctrl: null,
};

document.addEventListener('sessionchange', () => {
  aiState.ctrl?.abort();
  aiState.ctrl = null;
  aiState.busy = false;
  aiState.messages = [];
  aiState.draft = null;
  aiState.input = '';
});

function formatAiReply(text) {
  return esc(text)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\n/g, '<br>');
}

function previewCrosswordGridHtml(questions) {
  const cells = new Map();
  let minCol = Infinity;
  let minRow = Infinity;
  let maxCol = -1;
  let maxRow = -1;
  questions.forEach((q, i) => {
    const word = String(q.correct ?? q.answer ?? '').toUpperCase();
    const dir = String(q.direction ?? 'ACROSS').toUpperCase();
    const startCol = Number(q.column);
    const startRow = Number(q.row);
    if (!word || !Number.isInteger(startCol) || !Number.isInteger(startRow)) return;
    for (let offset = 0; offset < word.length; offset++) {
      const x = startCol + (dir === 'ACROSS' ? offset : 0);
      const y = startRow + (dir === 'DOWN' ? offset : 0);
      if (x < 0 || y < 0 || x >= 30 || y >= 30) continue;
      minCol = Math.min(minCol, x);
      minRow = Math.min(minRow, y);
      maxCol = Math.max(maxCol, x);
      maxRow = Math.max(maxRow, y);
      const key = `${x}-${y}`;
      if (!cells.has(key)) cells.set(key, { x, y, ch: word[offset], nums: [] });
      if (offset === 0) cells.get(key).nums.push(i + 1);
    }
  });
  if (!cells.size) return '';
  const cols = maxCol - minCol + 1;
  const rows = maxRow - minRow + 1;
  return `<div class="ai-cw-board-wrap">
    <div class="ai-cw-board" style="--cw-cols:${cols};--cw-rows:${rows}" aria-label="Crossword grid preview (${cols} by ${rows})">
      ${[...cells.values()]
        .map(
          (c) =>
            `<span class="ai-cw-cell" style="grid-column:${c.x - minCol + 1};grid-row:${c.y - minRow + 1}">${c.nums.length ? `<small>${esc(c.nums.join('/'))}</small>` : ''}<b>${esc(c.ch)}</b></span>`,
        )
        .join('')}
    </div>
  </div>`;
}

function previewQuestionsHtml(draft) {
  const quiz = String(draft.gameType) === '0' || draft.kind === 'MILLIONAIRE';
  const list = Array.isArray(draft.questions) ? draft.questions : [];
  if (quiz) {
    return `<ol class="ai-preview-quiz">${list
      .map((q, i) => {
        const opts = Array.isArray(q.choices) ? q.choices : Array.isArray(q.options) ? q.options : [];
        const right = Number.isInteger(q.correct) ? q.correct : -1;
        return `<li class="ai-preview-q">
          <div class="ai-preview-q-head"><span class="ai-preview-idx">Q${i + 1}</span><strong>${esc(q.prompt)}</strong></div>
          <ul class="ai-preview-choices">${opts
            .map(
              (c, n) =>
                `<li class="${n === right ? 'is-correct' : ''}"><b>${String.fromCharCode(65 + n)}</b><span>${esc(c)}</span>${n === right ? '<em class="ai-correct-pill">Correct</em>' : ''}</li>`,
            )
            .join('')}</ul>
        </li>`;
      })
      .join('')}</ol>`;
  }
  return `${previewCrosswordGridHtml(list)}
    <ol class="ai-preview-clues">${list
      .map((q, i) => {
        const word = String(q.correct ?? q.answer ?? '').toUpperCase();
        const dir = String(q.direction ?? 'ACROSS').toUpperCase() === 'DOWN' ? 'Down' : 'Across';
        return `<li class="ai-preview-clue">
          <span class="ai-preview-idx">${i + 1}</span>
          <div class="ai-preview-clue-body">
            <span class="ai-preview-dir">${esc(dir)}</span>
            <p>${esc(q.prompt)}</p>
          </div>
          <code class="ai-preview-word">${esc(word)}</code>
        </li>`;
      })
      .join('')}</ol>`;
}

function aiGameStudioHtml() {
  return `<div class="ai-game-split" data-ai-game-studio>
    <section class="panel ai-game-chat" aria-label="AI game chat">
      <div class="ai-game-head">
        <div class="ai-game-title">
          <span class="ai-game-mark">${icon('sparkles', 16)}</span>
          <div>
            <h2>AI Game Studio</h2>
            <small>Describe a Millionaire quiz or Crossword</small>
          </div>
        </div>
        <button type="button" class="outline tool-mini-btn" data-ai-game-reset title="Start a new chat">
          ${icon('rotate-ccw', 14)}<span>New chat</span>
        </button>
      </div>
      <div class="ai-game-log" role="log" aria-live="polite" aria-label="AI conversation"></div>
      <div class="ai-game-status" role="status"></div>
      <form class="ai-game-composer" data-ai-game-form>
        <div class="ai-game-pill">
          <textarea name="prompt" rows="1" maxlength="1200" aria-label="Describe the mini-game you want" placeholder="e.g. 6-question Millionaire about Can Tho culture, max 8 coins…"></textarea>
          <button type="submit" class="ai-game-send" data-ai-game-send aria-label="Send message">${icon('arrow-up', 16)}</button>
        </div>
        <small class="ai-game-hint">Supports Millionaire &amp; Crossword (1–20 items, 0–10 coins). Ask follow-ups to revise the active draft.</small>
      </form>
    </section>
    <section class="panel ai-game-preview" aria-label="Live draft preview" data-ai-game-preview></section>
  </div>`;
}

function mountAiGameStudio() {
  const root = $('[data-ai-game-studio]');
  if (!root || root.dataset.mounted === '1') return;
  root.dataset.mounted = '1';

  const logEl = $('.ai-game-log', root);
  const statusEl = $('.ai-game-status', root);
  const formEl = $('[data-ai-game-form]', root);
  const inputEl = $('textarea[name=prompt]', formEl);
  const sendBtn = $('[data-ai-game-send]', formEl);
  const resetBtn = $('[data-ai-game-reset]', root);
  const previewEl = $('[data-ai-game-preview]', root);

  const syncComposer = () => {
    sendBtn.disabled = aiState.busy || !inputEl.value.trim();
    resetBtn.disabled = aiState.busy;
    inputEl.disabled = aiState.busy;
    inputEl.style.height = 'auto';
    if (inputEl.scrollHeight > 0) {
      inputEl.style.height = Math.min(inputEl.scrollHeight, 112) + 'px';
    }
    aiState.input = inputEl.value;
  };

  const renderChat = () => {
    if (!logEl.isConnected) return;
    if (!aiState.messages.length) {
      logEl.innerHTML = `<div class="ai-game-empty">
        <span class="ai-game-empty-badge">${icon('sparkles', 22)}</span>
        <h3>What mini-game would you like to build?</h3>
        <p>Describe the topic, game type, difficulty, or coin limit in plain language. AI will generate a reviewable draft on the right.</p>
        <div class="ai-game-chips">${AI_STARTER_PROMPTS.map(
          (p) => `<button type="button" class="ai-game-chip" data-ai-starter>${esc(p)}${icon('arrow-up-right', 14)}</button>`,
        ).join('')}</div>
      </div>`;
      paint();
      return;
    }
    logEl.innerHTML = aiState.messages
      .map((m, idx) =>
        m.role === 'user'
          ? `<div class="ai-game-msg ai-game-msg-user"><div class="ai-game-bubble">${esc(m.text).replace(/\n/g, '<br>')}</div></div>`
          : `<div class="ai-game-msg ai-game-msg-assistant">
              <span class="ai-game-avatar">${icon('sparkles', 13)}</span>
              <div class="ai-game-reply">
                ${
                  m.pending
                    ? '<span class="ai-game-typing" role="status">Generating draft…</span>'
                    : `<div class="ai-game-reply-text">${formatAiReply(m.text)}</div>
                      ${m.meta ? `<span class="ai-game-meta-pill">${icon('check-circle-2', 13)}${esc(m.meta)}</span>` : ''}
                      ${m.failed ? `<button type="button" class="outline tool-mini-btn ai-game-retry" data-ai-retry="${idx}">Retry</button>` : ''}`
                }
              </div>
            </div>`,
      )
      .join('');
    paint();
    logEl.scrollTop = logEl.scrollHeight;
  };

  const renderPreview = () => {
    if (!previewEl.isConnected) return;
    const draft = aiState.draft;
    if (!draft || !Array.isArray(draft.questions) || !draft.questions.length) {
      previewEl.innerHTML = `<div class="ai-preview-blank">
        <span class="ai-preview-blank-icon">${icon('dices', 24)}</span>
        <h3>Live draft preview</h3>
        <p>Your generated Millionaire quiz or Crossword grid will appear here as soon as AI creates a draft.</p>
        <p class="ai-preview-sub">You can refine questions via chat, tweak them manually in the editor, and publish after review.</p>
      </div>`;
      paint();
      return;
    }
    const quiz = String(draft.gameType) === '0' || draft.kind === 'MILLIONAIRE';
    const count = draft.questions.length;
    const cap = Number.isFinite(Number(draft.maxRewardCoins)) ? Number(draft.maxRewardCoins) : 10;
    const published = draft.published === true;
    previewEl.innerHTML = `
      <div class="ai-preview-head">
        <div class="ai-preview-badges">
          <span class="badge">${quiz ? 'Millionaire' : 'Crossword'}</span>
          <span class="status-badge" data-tone="${published ? 'ok' : 'warn'}">${published ? 'Published' : 'Draft'}</span>
          <span class="ai-preview-stat">${count} ${quiz ? (count === 1 ? 'question' : 'questions') : count === 1 ? 'clue' : 'clues'}</span>
          <span class="ai-preview-stat">Up to ${cap} coins</span>
        </div>
        <h3>${esc(draft.title || (quiz ? 'Millionaire Quiz' : 'Crossword Puzzle'))}</h3>
      </div>
      <div class="ai-preview-scroll">${previewQuestionsHtml(draft)}</div>
      <div class="ai-preview-foot">
        ${
          published
            ? `<div class="ai-preview-locked">
                <span class="status-badge" data-tone="ok">Published · Terms locked</span>
                <button type="button" class="outline" data-ai-preview-new>${icon('plus', 14)} Start new game</button>
              </div>`
            : `<label class="toggle ai-preview-check">
                <input type="checkbox" data-ai-preview-reviewed>
                <span>I checked every prompt and answer for accuracy before publishing.</span>
              </label>
              <div class="ai-preview-actions">
                <div class="row" style="gap:8px;flex-wrap:wrap">
                  <button type="button" class="outline" data-ai-preview-edit>${icon('pencil', 14)} Edit in editor</button>
                  <button type="button" class="danger-outline" data-ai-preview-delete>${icon('trash-2', 14)} Delete draft</button>
                </div>
                <button type="button" class="primary" data-ai-preview-publish disabled>Publish game</button>
              </div>
              <p class="feedback" role="status" data-ai-preview-feedback></p>`
        }
      </div>`;
    paint();

    const newBtn = $('[data-ai-preview-new]', previewEl);
    if (newBtn) newBtn.onclick = () => resetChat();

    const editBtn = $('[data-ai-preview-edit]', previewEl);
    if (editBtn) {
      editBtn.onclick = () => {
        if (!aiState.draft) return;
        openGameEditor(aiState.draft, (evt) => {
          if (evt?.type === 'saved' && evt.draft) {
            aiState.draft = { ...evt.draft, published: false };
            renderPreview();
          } else if (evt?.type === 'published') {
            if (aiState.draft) aiState.draft.published = true;
            renderPreview();
          } else if (evt?.type === 'deleted') {
            aiState.draft = null;
            renderPreview();
          }
        });
      };
    }

    const delBtn = $('[data-ai-preview-delete]', previewEl);
    if (delBtn) {
      delBtn.onclick = () => {
        if (!aiState.draft || aiState.busy) return;
        confirmDeleteDraft(
          {
            previewId: aiState.draft.previewId,
            gameId: aiState.draft.id,
            title: aiState.draft.title,
          },
          () => {
            aiState.draft = null;
            renderPreview();
          },
        );
      };
    }

    const reviewBox = $('[data-ai-preview-reviewed]', previewEl);
    const publishBtn = $('[data-ai-preview-publish]', previewEl);
    const feedbackEl = $('[data-ai-preview-feedback]', previewEl);
    if (reviewBox && publishBtn) {
      reviewBox.onchange = () => {
        publishBtn.disabled = !reviewBox.checked || aiState.busy;
        if (feedbackEl) feedbackEl.textContent = '';
      };
      publishBtn.onclick = async () => {
        if (publishBtn.disabled || !aiState.draft?.previewId) return;
        publishBtn.disabled = true;
        if (editBtn) editBtn.disabled = true;
        publishBtn.dataset.busy = 'true';
        if (feedbackEl) feedbackEl.textContent = 'Publishing…';
        try {
          const res = await request('games.publish', {
            previewId: aiState.draft.previewId,
            reviewed: 'on',
          });
          if (!previewEl.isConnected) return;
          if (res?.status !== 'PUBLISHED') throw new Error();
          aiState.draft.published = true;
          toast('Game published.');
          document.dispatchEvent(new Event('recordschange'));
          mountRecords();
          renderPreview();
        } catch (err) {
          if (previewEl.isConnected) {
            if (feedbackEl)
              feedbackEl.textContent =
                err?.reason || err?.message || 'Unable to publish this draft. Try again.';
            publishBtn.disabled = !reviewBox.checked;
            if (editBtn) editBtn.disabled = false;
            delete publishBtn.dataset.busy;
          }
        }
      };
    }
  };

  const resetChat = () => {
    if (aiState.busy) return;
    aiState.ctrl?.abort();
    aiState.ctrl = null;
    aiState.messages = [];
    aiState.draft = null;
    inputEl.value = '';
    if (statusEl) statusEl.textContent = '';
    syncComposer();
    renderChat();
    renderPreview();
    inputEl.focus();
  };

  const sendPrompt = async (rawText) => {
    const text = String(rawText ?? inputEl.value).trim();
    if (!text || aiState.busy) return;

    const historyPayload = aiState.messages
      .filter((m) => !m.pending && !m.failed && m.text?.trim())
      .slice(-15)
      .map((m) => ({ role: m.role, text: m.text.slice(0, 1200) }));
    historyPayload.push({ role: 'user', text: text.slice(0, 1200) });

    aiState.messages.push({ role: 'user', text });
    const pendingMsg = { role: 'assistant', text: '', pending: true };
    aiState.messages.push(pendingMsg);
    aiState.messages = aiState.messages.slice(-30);

    aiState.busy = true;
    const ctrl = (aiState.ctrl = new AbortController());
    inputEl.value = '';
    if (statusEl) statusEl.textContent = 'Working with Gemini…';
    syncComposer();
    renderChat();

    const timer = setTimeout(() => ctrl.abort(), 65000);
    try {
      const activePreviewId =
        aiState.draft && !aiState.draft.published ? aiState.draft.previewId || '' : '';
      const res = await request(
        'games.chatGenerate',
        {
          messages: historyPayload,
          ...(activePreviewId ? { previewId: activePreviewId } : {}),
        },
        ctrl.signal,
      );
      if (aiState.ctrl !== ctrl) return;
      if (!res?.reply) throw new Error();
      pendingMsg.pending = false;
      pendingMsg.text = res.reply;
      if (res.action === 'draft' && res.draft?.previewId && Array.isArray(res.draft.questions)) {
        const d = res.draft;
        const quiz = String(d.gameType) === '0' || d.kind === 'MILLIONAIRE';
        const cnt = d.questions.length;
        aiState.draft = { ...d, published: false };
        pendingMsg.meta = `${res.updated ? 'Draft updated' : 'Draft created'} · ${quiz ? 'Millionaire' : 'Crossword'} · ${cnt} ${quiz ? (cnt === 1 ? 'question' : 'questions') : cnt === 1 ? 'clue' : 'clues'}`;
        document.dispatchEvent(new Event('recordschange'));
        mountRecords();
      }
    } catch (err) {
      if (aiState.ctrl !== ctrl) return;
      pendingMsg.pending = false;
      pendingMsg.failed = true;
      pendingMsg.retryText = text;
      pendingMsg.text =
        err?.reason ||
        err?.message ||
        'AI is unavailable right now. You can retry or switch to Manual builder.';
    } finally {
      clearTimeout(timer);
      if (aiState.ctrl === ctrl) {
        aiState.ctrl = null;
        aiState.busy = false;
        if (statusEl) statusEl.textContent = '';
        if (root.isConnected) {
          syncComposer();
          renderChat();
          renderPreview();
          inputEl.focus({ preventScroll: true });
        }
      }
    }
  };

  resetBtn.onclick = resetChat;
  inputEl.oninput = syncComposer;
  inputEl.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      formEl.requestSubmit();
    }
  };
  formEl.onsubmit = (e) => {
    e.preventDefault();
    e.stopPropagation();
    sendPrompt();
  };
  logEl.addEventListener('click', (e) => {
    if (aiState.busy) return;
    const starter = e.target.closest('[data-ai-starter]');
    if (starter) {
      sendPrompt(starter.textContent.trim());
      return;
    }
    const retry = e.target.closest('[data-ai-retry]');
    if (retry) {
      const idx = Number(retry.dataset.aiRetry);
      const msg = aiState.messages[idx];
      const retryText = msg?.retryText;
      if (retryText) {
        aiState.messages.splice(Math.max(0, idx - 1), 2);
        sendPrompt(retryText);
      }
    }
  });

  inputEl.value = aiState.input;
  syncComposer();
  renderChat();
  renderPreview();
}

document.addEventListener('pagerendered', mountAiGameStudio);
document.addEventListener('click', (e) => {
  const tab = e.target.closest?.('[data-do="segTab"][data-id="mod-games:2"]');
  if (!tab) return;
  requestAnimationFrame(() => {
    const input = $('[data-ai-game-studio] textarea[name=prompt]');
    if (!input) return;
    input.style.height = 'auto';
    if (input.scrollHeight > 0) input.style.height = Math.min(input.scrollHeight, 112) + 'px';
    input.focus({ preventScroll: true });
  });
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
  aiGameStudioHtml() +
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
