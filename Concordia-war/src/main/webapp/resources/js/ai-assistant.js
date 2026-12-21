import { connected, request } from './gateway.js';
import { localScope, roleHome, signedIn } from './auth.js';
import { actions, modal, icon, $, esc, paint } from './ui.js';
import { eventCommands } from './discover.js';
import { guide } from './chat-guide.js';

let thread = [],
  draft = '',
  panel,
  owner;
document.addEventListener('sessionchange', () => {
  thread = [];
  draft = '';
  owner = null;
  panel?.close();
});
const mark = '<img src="resources/assets/cc-glass.webp" alt="">';
actions.chat = () => {
  if (panel?.open) return;
  const role = signedIn() ? roleHome().split('/')[0] : document.body.dataset.zone;
  const who = ['admin', 'moderator'].includes(role) ? role : signedIn() ? 'member' : 'guest';
  const scope = who + localScope();
  if (thread.at(-1)?.pending) draft = thread.pop().question;
  if (scope !== owner) {
    thread = [];
    draft = '';
    owner = scope;
  }
  const events = eventCommands(),
    local = guide(who, events);
  const remote = connected();
  const operation = signedIn() ? 'assistant.ask' : 'assistant.publicAsk';
  const d = (panel = modal(
    'Concordia Assistant',
    `<div class="talk-log" role="log" aria-label="Messages"></div>
 <div class="guide-matches"></div>
 <form data-form="askGuide"><textarea name="question" rows="1" maxlength="600" aria-label="Message Concordia" placeholder="Ask Concordia…" required></textarea><button type="submit" aria-label="Send message">${icon('arrow-up', 20)}</button></form>
 <small class="talk-note">Read-only · Never share passwords or verification codes.</small>`,
    'talk-panel',
  ));
  const bar = $('.modalbar', d),
    log = $('.talk-log', d),
    input = $('textarea', d),
    form = input.form,
    send = $('[type=submit]', d),
    matches = $('.guide-matches', d);
  bar.insertAdjacentHTML('afterbegin', mark);
  $('h2', bar).insertAdjacentHTML('beforeend', '<small></small>');
  $('button', bar).insertAdjacentHTML(
    'beforebegin',
    `<button type="button" class="round" aria-label="New chat" title="New chat">${icon('square-pen', 18)}</button>`,
  );
  const status = $('h2 small', bar);
  let device = false,
    active;
  status.textContent = remote ? 'AI chat' : 'Local guide';
  if (!remote && globalThis.LanguageModel)
    LanguageModel.availability()
      .then((state) => {
        if (state === 'available' && d.open) {
          device = true;
          status.textContent = 'On-device AI';
        }
      })
      .catch(() => {});
  const chips = (options) =>
    `<div class="talk-options">${options.map((s) => `<button type="button" data-prompt>${esc(s)}${icon('arrow-up-right', 15)}</button>`).join('')}</div>`;
  function cards(rows) {
    return rows
      .map(
        (e) =>
          `<button type="button" data-event="${events.indexOf(e)}"><span>${esc(e.name)}<small>${esc(e.subtitle)}</small></span>${icon('arrow-up-right', 16)}</button>`,
      )
      .join('');
  }
  function render() {
    log.innerHTML = thread.length
      ? thread
          .map(
            (
              m,
            ) => `<div class="talk-pair"><p class="talk-question">${esc(m.question)}</p><div class="talk-reply"><small>${esc(m.source)}</small>
 ${
   m.pending
     ? '<span role="status" class="talk-typing">Thinking…</span>'
     : `<div class="feedback">${esc(m.text)}</div>
 ${m.events ? `<div class="guide-matches">${cards(events.filter((e) => m.events.includes(e.name)))}</div>` : ''}
 ${m.link ? `<a href="#/${m.link.path}">${esc(m.link.label)} ${icon('arrow-right', 15)}</a>` : ''}
 ${m.suggestions ? chips(m.suggestions) : ''}
 ${m.failed ? '<button type="button" data-retry>Retry AI</button>' : ''}`
 }</div></div>`,
          )
          .join('')
      : `<div class="talk-intro">${mark}<h3>How can I help?</h3><p>Ask about events or get help with ${who === 'guest' ? 'Concordia' : who === 'member' ? 'your tickets and rewards' : 'your workspace'}.</p>${chips(local.suggestions)}</div>`;
    paint();
    if (thread.length) log.scrollTop = log.scrollHeight;
  }
  function sync() {
    send.disabled = !!active || !input.value.trim();
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 110) + 'px';
    draft = input.value;
    matches.innerHTML = draft.trim().length >= 2 ? cards(local.matches(draft).slice(0, 2)) : '';
    if (matches.innerHTML) paint();
  }
  function stop() {
    active?.abort();
    active = null;
  }
  function reset() {
    stop();
    thread = [];
    input.value = '';
    sync();
    render();
    input.focus();
  }
  $('button', bar).onclick = reset;
  d.addEventListener('close', () => {
    stop();
    if (panel === d && thread.at(-1)?.pending) {
      draft = thread.pop().question;
    }
    if (panel === d) panel = null;
  });
  const resize = () => {
    d.style.setProperty('--view', `${window.visualViewport?.height || innerHeight}px`);
    d.style.setProperty(
      '--lift',
      `${Math.max(0, innerHeight - (window.visualViewport?.height || innerHeight) - (window.visualViewport?.offsetTop || 0))}px`,
    );
  };
  resize();
  window.visualViewport?.addEventListener('resize', resize);
  d.addEventListener('close', () => window.visualViewport?.removeEventListener('resize', resize));
  d.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (e.target.closest('a')) d.close();
    if (!b || active) return;
    if (b.hasAttribute('data-event')) {
      draft = '';
      d.close();
      events[b.dataset.event]?.go();
    }
    if (b.hasAttribute('data-prompt')) {
      input.value = b.textContent;
      form.requestSubmit();
    }
    if (b.hasAttribute('data-retry')) {
      const m = thread[Array.from(log.children).indexOf(b.closest('.talk-pair'))];
      input.value = m.question;
      form.requestSubmit();
    }
  });
  input.oninput = sync;
  input.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      form.requestSubmit();
    }
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    const question = input.value.trim();
    if (!question || active) return;
    const history = thread
      .slice(-5)
      .filter((m) => !m.failed && m.source === status.textContent)
      .map((m) => ({ question: m.question, answer: m.text }));
    const fallback = local.answer(question, thread.at(-1)?.topic);
    const m = { question, pending: true, source: status.textContent };
    thread.push(m);
    thread = thread.slice(-30);
    const ctrl = (active = new AbortController());
    input.value = '';
    sync();
    render();
    input.focus();
    let session, timer;
    try {
      if (remote || device) {
        const answer = async () => {
          if (remote) return (await request(operation, { question, history }, ctrl.signal))?.answer;
          session = await LanguageModel.create({
            signal: ctrl.signal,
            initialPrompts: [
              {
                role: 'system',
                content: `You are Concordia's read-only event guide. Use only these facts. Never claim account access or actions. Keep answers short.\n${local.context}\nPublic listings: ${events
                  .slice(0, 12)
                  .map((e) => e.name + ' ' + e.subtitle)
                  .join('\n')}`,
              },
              ...history.flatMap((t) => [
                { role: 'user', content: t.question },
                { role: 'assistant', content: t.answer },
              ]),
            ],
          });
          return session.prompt(question, { signal: ctrl.signal });
        };
        const reply = await Promise.race([
          answer(),
          new Promise((_, reject) => {
            timer = setTimeout(() => {
              reject(Error());
              ctrl.abort();
            }, 25000);
          }),
        ]);
        if (typeof reply !== 'string' || !reply.trim()) throw Error();
        m.text = reply.trim();
      } else Object.assign(m, fallback);
    } catch {
      Object.assign(m, fallback, { failed: true, source: 'AI unavailable · Local guide' });
    } finally {
      clearTimeout(timer);
      session?.destroy();
      if (active === ctrl && d.open && scope === owner) {
        m.pending = false;
        active = null;
        sync();
        render();
      }
    }
  };
  input.value = draft;
  render();
  sync();
  input.focus({ preventScroll: true });
};
