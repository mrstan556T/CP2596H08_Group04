import { request } from './gateway.js';
import { localScope, roleHome, signedIn } from './auth.js';
import { actions, modal, icon, $, esc, paint } from './ui.js';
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
function formatReply(text) {
  return esc(text)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/^\s*[\*\-]\s+/gm, '• ');
}
actions.chat = () => {
  if (!signedIn() || panel?.open) return;
  const role = signedIn() ? roleHome().split('/')[0] : document.body.dataset.zone;
  const who = ['admin', 'moderator'].includes(role) ? role : signedIn() ? 'member' : 'guest';
  const scope = who + localScope();
  if (thread.at(-1)?.pending) draft = thread.pop().question;
  if (scope !== owner) {
    thread = [];
    draft = '';
    owner = scope;
  }
  const prompts = {
    guest: ['Which events are coming up?', 'What free events are available?'],
    member: ['Show my tickets', 'What is my wallet balance?', 'Which events are coming up?'],
    moderator: ['Summarize the review queue', 'How many pending cases are there?'],
    admin: ['Summarize revenue and platform fees', 'Show policy history'],
  };
  const operation = signedIn() ? 'assistant.ask' : 'assistant.publicAsk';
  const d = (panel = modal(
    'Concordia Assistant',
    `<div class="talk-log" role="log" aria-label="Messages"></div>

 <form data-form="askGuide"><textarea name="question" rows="1" maxlength="600" aria-label="Message Concordia" placeholder="Ask Concordia…" required></textarea><button type="submit" aria-label="Send message">${icon('arrow-up', 20)}</button></form>
 <small class="talk-note">Read-only · Never share passwords or verification codes.</small>`,
    'talk-panel',
  ));
  const bar = $('.modalbar', d),
    log = $('.talk-log', d),
    input = $('textarea', d),
    form = input.form,
    send = $('[type=submit]', d);
  bar.insertAdjacentHTML('afterbegin', mark);
  $('h2', bar).insertAdjacentHTML('beforeend', '<small></small>');
  $('button', bar).insertAdjacentHTML(
    'beforebegin',
    `<button type="button" class="round" aria-label="New chat" title="New chat">${icon('square-pen', 18)}</button>`,
  );
  const status = $('h2 small', bar);
  let active;
  status.textContent = 'Gemini · Read only';
  const chips = (options) =>
    `<div class="talk-options">${options.map((s) => `<button type="button" data-prompt>${esc(s)}${icon('arrow-up-right', 15)}</button>`).join('')}</div>`;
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
     : `<div class="feedback">${formatReply(m.text)}</div>
 ${m.failed ? '<button type="button" data-retry>Retry AI</button>' : ''}`
 }</div></div>`,
          )
          .join('')
      : `<div class="talk-intro">${mark}<h3>How can I help?</h3><p>Ask about events or get help with ${who === 'guest' ? 'Concordia' : who === 'member' ? 'your tickets and wallet' : 'your workspace'}.</p>${chips(prompts[who])}</div>`;
    paint();
    if (thread.length) log.scrollTop = log.scrollHeight;
  }
  function sync() {
    send.disabled = !!active || !input.value.trim();
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 110) + 'px';
    draft = input.value;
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
      .filter((item) => !item.pending && !item.failed && item.text?.trim())
      .slice(-5)
      .map((item) => ({
        question: item.question.slice(0, 600),
        answer: item.text.slice(0, 1500),
      }));
    const m = { question, pending: true, source: status.textContent };
    thread.push(m);
    thread = thread.slice(-30);
    const ctrl = (active = new AbortController());
    input.value = '';
    sync();
    render();
    input.focus();
    const timer = setTimeout(() => ctrl.abort(), 25000);
    try {
      const reply = await request(operation, { question, history }, ctrl.signal);
      if (!reply?.answer?.trim()) throw Error();
      m.text = reply.answer.trim();
    } catch (error) {
      m.text = error.reason || 'Gemini is unavailable. Continue manually or retry.';
      m.source = 'Concordia';
      m.failed = true;
    } finally {
      clearTimeout(timer);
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
