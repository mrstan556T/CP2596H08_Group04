import { $, $$, esc, icon } from './ui.js';
import { lights } from './game-art.js';
import { reducedMotion, sound } from './game-effects.js';

function buildGrid(questions) {
  const cells = new Map();
  const words = questions.map((q, index) => {
    const down = q.direction === 'DOWN';
    if ((!down && q.direction !== 'ACROSS') || !q.length ||
      ![q.row, q.column, q.length].every((v) => Number.isInteger(v) && v >= 0 && v <= 30)) {
      throw new Error('Invalid crossword coordinates.');
    }
    const word = { index, down, prompt: q.prompt, cells: [], state: '', revision: 0 };
    for (let i = 0; i < q.length; i++) {
      const x = q.column + (down ? 0 : i);
      const y = q.row + (down ? i : 0);
      const key = `${x}-${y}`;
      if (!cells.has(key)) cells.set(key, { x, y, key, words: [], value: '' });
      const cell = cells.get(key);
      cell.words.push(word);
      word.cells.push(cell);
      if (!i) cell.first = true;
    }
    return word;
  });
  const ordered = [...cells.values()].sort((a, b) => a.y - b.y || a.x - b.x);
  let count = 0;
  for (const cell of ordered) if (cell.first) cell.num = ++count;
  for (const w of words) w.num = w.cells[0].num;
  const x = ordered.map((cell) => cell.x);
  const y = ordered.map((cell) => cell.y);
  const left = Math.min(...x);
  const top = Math.min(...y);
  const cols = Math.max(...x) - left + 1;
  const rows = Math.max(...y) - top + 1;
  const grid = ordered.map((cell) => `<label class="mg-cell" data-cell="${cell.key}"
      style="grid-column:${cell.x - left + 1};grid-row:${cell.y - top + 1}">
      ${cell.num ? `<small>${cell.num}</small>` : ''}
      <input type="text" inputmode="text" maxlength="2" autocomplete="off" autocorrect="off"
        autocapitalize="characters" spellcheck="false" aria-label="Row ${cell.y - top + 1}, column ${cell.x - left + 1}">
    </label>`).join('');
  const group = (down) => {
    const entries = words.filter((w) => w.down === down).sort((a, b) => a.num - b.num);
    if (!entries.length) return '';
    return `<section><h3>${down ? 'Down' : 'Across'}</h3>
      ${entries.map((w) => `<button type="button" data-word="${w.index}">
        <b>${w.num}</b><span>${esc(w.prompt)} (${w.cells.length})</span>
        <i aria-hidden="true"></i></button>`).join('')}</section>`;
  };
  return { cells, words, cols, rows, grid, clues: group(false) + group(true) };
}

const valueOf = (word) => word.cells.map((c) => c.value).join('');
const locked = (cell) => cell.words.some((word) => word.state === 'right');
const firstOpen = (word) => word.cells.find((c) => !c.value) || word.cells.find((c) => !locked(c)) || word.cells[0];

export function mountCrossword(game, topic, round) {
  const { arena, show, active, signal, complete, send, interrupted, status } = game;
  const { cells, words, cols, rows, grid, clues } = buildGrid(round.questions);
  if (!words.length) throw new Error('Missing clues');
  const tabs = ['All', 'Across', 'Down'].filter((key, i) => !i || words.some((w) => w.down === (i === 2)));
  show(`<div class="mg-mobile-tabs">
      <button type="button" aria-pressed="true">Board</button>
      <button type="button" aria-pressed="false">Clues (${words.length})</button></div>
    <section class="mg-board">${lights()}
      <div class="mg-zoom">
        <button type="button" aria-label="Zoom out">${icon('minus', 16)}</button><output>100%</output>
        <button type="button" aria-label="Zoom in">${icon('plus', 16)}</button>
      </div>
      <div class="mg-board-clue">
        <button type="button" aria-label="Previous clue">${icon('chevron-left', 18)}</button>
        <span></span><button type="button" aria-label="Next clue">${icon('chevron-right', 18)}</button>
      </div>
      <div class="mg-grid-wrap">
        <div class="mg-grid" style="--cols:${cols};--rows:${rows}">${grid}</div>
      </div>
      <div class="mg-board-tools">
        <button type="button" data-direction>${icon('arrow-left-right', 14)} <span>Across</span></button>
        <button type="button" data-clear>Clear word</button><button type="button" data-reset>Reset</button>
      </div>
    </section>
    <aside class="mg-clues">
      <div><h2>${esc(topic)}</h2><span data-score aria-live="polite"></span></div>
      ${tabs.length > 2 ? `<div class="mg-filters">${tabs.map((tab, i) =>
        `<button type="button" aria-pressed="${!i}">${tab}</button>`).join('')}</div>` : ''}
      <div class="mg-clue-list">${clues}</div>
    </aside>
    <div class="mg-submit"><span role="status"></span><button type="button" class="mg-action">Submit puzzle</button></div>`, 'mg-crossword');
  const board = $('.mg-grid', arena);
  const wrap = $('.mg-grid-wrap', arena);
  const list = $('.mg-clue-list', arena);
  const feedback = $('.mg-submit span', arena);
  const submit = $('.mg-submit button', arena);
  const direction = $('[data-direction]', arena);
  const clear = $('[data-clear]', arena);
  const reset = $('[data-reset]', arena);
  const filters = $$('.mg-filters button', arena);
  const zoomers = $$('.mg-zoom button', arena);
  let zoom = 100;
  let current = words[0];
  let cursor = current.cells[0];
  let submitting = false;

  function fit() {
    const px = Math.max(26, Math.min(86,
      (wrap.clientWidth - 26) / cols - 3, (wrap.clientHeight - 26) / rows - 3));
    board.style.setProperty('--cell', `${Math.round(px * zoom / 100)}px`);
    $('.mg-zoom output', arena).textContent = `${zoom}%`;
    zoomers[0].disabled = zoom <= 80;
    zoomers[1].disabled = zoom >= 180;
  }
  zoomers.forEach((b, i) => {
    b.onclick = () => {
      zoom += i ? 20 : -20;
      fit();
      cursor.el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    };
  });
  const observer = new ResizeObserver(fit);
  observer.observe(wrap);
  function dispose() {
    observer.disconnect();
    words.forEach((w) => clearTimeout(w.timer));
  }
  signal.addEventListener('abort', dispose, { once: true });

  const mobileTabs = $$('.mg-mobile-tabs button', arena);
  function setTab(i) {
    arena.classList.toggle('show-clues', i === 1);
    mobileTabs.forEach((btn, at) => btn.setAttribute('aria-pressed', String(at === i)));
  }
  mobileTabs.forEach((btn, i) => { btn.onclick = () => setTab(i); });
  function filter(i) {
    filters.forEach((btn, at) => btn.setAttribute('aria-pressed', String(at === i)));
    $$('section', list).forEach((el, at) => { el.hidden = !!i && i !== at + 1; });
  }
  filters.forEach((btn, i) => { btn.onclick = () => filter(i); });

  function paintState(focus = false) {
    const solved = words.filter((w) => w.state === 'right').length;
    $('[data-score]', arena).textContent = `${solved} of ${words.length}`;
    $('.mg-board-clue span', arena).textContent =
      `${current.num}${current.down ? 'D' : 'A'} · ${current.prompt} (${current.cells.length})`;
    direction.disabled = cursor.words.length < 2;
    $('span', direction).textContent = current.down ? 'Down' : 'Across';
    clear.disabled = submitting || !current.cells.some((c) => c.value && !locked(c));
    reset.disabled = submitting || ![...cells.values()].some((c) => c.value);
    cells.forEach((cell) => {
      const right = locked(cell);
      const wrong = cell.words.some((w) => w.state === 'wrong');
      cell.el.classList.toggle('is-right', right);
      cell.el.classList.toggle('is-wrong', wrong);
      cell.el.classList.toggle('is-cur', cursor === cell);
      cell.el.classList.toggle('is-line', cell.words.includes(current));
      cell.input.readOnly = right || submitting;
      cell.input.tabIndex = cell === cursor ? 0 : -1;
      cell.input.setAttribute('aria-invalid', String(!right && wrong));
      if (cell.input.value !== cell.value) cell.input.value = cell.value;
    });
    words.forEach((w) => {
      w.btn.setAttribute('aria-pressed', String(current === w));
      w.btn.className = w.state ? `is-${w.state}` : '';
      $('i', w.btn).textContent = ({ right: '✓', wrong: '×', pending: '…' })[w.state] || '';
    });
    if (focus) {
      if (current.btn.parentElement.hidden) filter(0);
      cursor.input.focus({ preventScroll: true });
      cursor.input.select();
      cursor.el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      if (list.clientHeight) {
        const pos = current.btn.getBoundingClientRect().top - list.getBoundingClientRect().top;
        if (pos < 0 || pos + current.btn.offsetHeight > list.clientHeight)
          list.scrollTop += pos - list.clientHeight / 2;
      }
    }
  }

  function selectWord(word, cell = firstOpen(word)) {
    current = word;
    cursor = cell;
    setTab(0);
    paintState(true);
  }

  function check(word) {
    const revision = ++word.revision;
    clearTimeout(word.timer);
    word.state = '';
    const value = valueOf(word);
    if (value.length !== word.cells.length) return;
    word.state = 'pending';
    word.timer = setTimeout(async () => {
      try {
        const response = await send('games.checkWord', { roundId: round.roundId, word: word.index, value });
        if (!board.isConnected || submitting || revision !== word.revision) return;
        if (interrupted(response)) return dispose();
        if (response.status !== 'CHECKED') throw new Error();
        word.state = response.matches ? 'right' : 'wrong';
        sound(response.matches ? 'correct' : 'wrong');
        if (!reducedMotion()) word.cells.forEach((c, i) => {
          c.el.animate?.(response.matches
            ? [{ scale: 1 }, { scale: 1.1 }, { scale: 1 }]
            : [{ translate: '-3px' }, { translate: '3px' }, { translate: '0px' }],
          { duration: 260, delay: i * 35 });
        });
        paintState();
      } catch {
        if (board.isConnected && revision === word.revision) {
          word.state = '';
          feedback.textContent = 'Word check unavailable. You can still submit.';
          paintState();
        }
      }
    }, 145);
  }

  function write(cell, value) {
    if (submitting || locked(cell)) return;
    feedback.textContent = '';
    cell.value = value;
    cell.words.forEach(check);
    sound('key');
    if (value) {
      const start = current.cells.indexOf(cell) + 1;
      const next = current.cells.slice(start).find((c) => !c.value) ||
        current.cells.find((c) => !c.value) || current.cells.slice(start).find((c) => !locked(c));
      if (next) cursor = next;
      else {
        const word = words.find((w) => w.cells.some((c) => !c.value));
        if (word) {
          current = word;
          cursor = firstOpen(word);
        }
      }
    }
    paintState(true);
  }

  function changeDirection() {
    const other = cursor.words.find((w) => w !== current);
    if (other) selectWord(other, cursor);
  }
  direction.onclick = changeDirection;
  words.forEach((w) => {
    w.btn = $(`[data-word="${w.index}"]`, arena);
    w.btn.onclick = () => selectWord(w);
  });
  $$('.mg-board-clue button', arena).forEach((btn, i) => {
    btn.onclick = () => selectWord(words[(current.index + (i ? 1 : -1) + words.length) % words.length]);
  });
  cells.forEach((cell) => {
    cell.el = $(`[data-cell="${cell.key}"]`, board);
    const input = cell.input = $('input', cell.el);
    input.onpointerdown = () => {
      if (cell === cursor && input === document.activeElement) changeDirection();
    };
    input.onfocus = () => {
      cursor = cell;
      if (!cell.words.includes(current)) current = cell.words[0];
      input.select();
      paintState();
    };
    input.onclick = () => input.select();
    input.oninput = () => {
      const value = input.value.replace(/[^a-z]/gi, '').toUpperCase().slice(-1);
      write(cell, value);
    };
    input.onkeydown = (e) => {
      if (e.key === 'Backspace') {
        e.preventDefault();
        const prev = current.cells.slice(0, current.cells.indexOf(cell)).reverse().find((c) => !locked(c));
        if (prev && (!cell.value || locked(cell))) cursor = prev;
        write(cursor, '');
      } else if (e.key === ' ') {
        e.preventDefault();
        changeDirection();
      } else {
        const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
        if (!delta) return;
        e.preventDefault();
        const next = cells.get(`${cell.x + delta[0]}-${cell.y + delta[1]}`);
        if (next) selectWord(next.words.find((w) => w.down === !!delta[1]) || next.words[0], next);
      }
    };
  });
  clear.onclick = () => {
    const affected = new Set();
    current.cells.filter((c) => !locked(c)).forEach((c) => {
      c.value = '';
      c.words.forEach((w) => affected.add(w));
    });
    affected.forEach(check);
    feedback.textContent = '';
    selectWord(current);
  };
  reset.onclick = () => {
    cells.forEach((c) => { c.value = ''; });
    words.forEach(check);
    feedback.textContent = '';
    selectWord(words[0]);
  };
  submit.onclick = async () => {
    if (submitting) return;
    const missing = [...cells.values()].filter((c) => !c.value);
    if (missing.length) {
      feedback.textContent = `Fill ${missing.length} more ${missing.length === 1 ? 'letter' : 'letters'}.`;
      return selectWord(missing[0].words[0], missing[0]);
    }
    submitting = submit.disabled = true;
    feedback.textContent = '';
    paintState();
    try {
      const result = await send('games.finish', { roundId: round.roundId, answers: words.map(valueOf) });
      dispose();
      if (interrupted(result)) return;
      sound(result.correctCount === words.length ? 'correct' : 'select');
      complete(result);
    } catch {
      dispose();
      if (active()) status('Submission unconfirmed', 'Check your coin history before starting again.');
    }
  };
  fit();
  paintState();
}
