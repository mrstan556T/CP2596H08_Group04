// event-ai.js | Concordia Group 04 | Inline collapsible Gemini-style AI panel in Event settings
import { request } from './gateway.js';
import { esc, icon, paint, toast } from './ui.js';

let history = [];
let busy = false;
let readyFlag = false;

function getCategories(formEl) {
  const sel = formEl?.elements?.categoryId;
  if (!sel) return [];
  return Array.from(sel.options)
    .filter((o) => o.value)
    .map((o) => ({ id: o.value, name: o.text.trim() }));
}

function renderMessages(box) {
  if (!history.length) {
    box.innerHTML = `<div class="ai-empty"><span>What event would you like to create?</span></div>`;
    return;
  }
  box.innerHTML = history
    .map((m) =>
      m.role === 'user'
        ? `<div class="ai-msg ai-msg-user"><div class="ai-msg-bubble">${esc(m.text).replace(/\n/g, '<br>')}</div></div>`
        : `<div class="ai-msg ai-msg-assistant"><span class="ai-msg-mark">${icon('sparkles', 14)}</span><div class="ai-msg-text">${esc(m.text).replace(/\n/g, '<br>')}</div></div>`,
    )
    .join('');
  paint();
  box.scrollTop = box.scrollHeight;
}

export function eventAiPanelHtml() {
  return `<div class="ai-inline-slot" id="eventAiSlot" aria-hidden="true">
    <div class="ai-inline-inner">
      <section class="ai-inline-card" aria-label="Create with AI">
        <div class="ai-modal-head">
          <h2>${icon('sparkles', 15)}<span>Create with AI</span></h2>
          <div class="ai-modal-head-actions">
            <button type="button" class="ai-icon-btn" data-ai-reset title="New chat" aria-label="New chat">${icon('rotate-ccw', 14)}</button>
            <button type="button" class="ai-icon-btn ai-close-btn" data-ai-close title="Close" aria-label="Close">${icon('x', 16)}</button>
          </div>
        </div>
        <div class="ai-chat-body" role="log" aria-live="polite"></div>
        <div class="ai-status" role="status"></div>
        <div class="ai-composer">
          <div class="ai-pill">
            <textarea class="ai-input" rows="1" placeholder="Ask Gemini..."></textarea>
            <button type="button" class="ai-generate-btn" data-ai-generate title="Generate draft" hidden>
              ${icon('wand-sparkles', 13)}<span>Draft</span>
            </button>
            <button type="button" class="ai-send-btn" data-ai-send aria-label="Send">
              ${icon('arrow-up', 15)}
            </button>
          </div>
        </div>
      </section>
    </div>
  </div>`;
}

export function toggleEventAiPanel(formEl, onApply, forceOpen) {
  const slot = formEl?.querySelector('#eventAiSlot');
  if (!slot) return;

  const isOpen = slot.classList.contains('is-open');
  const nextOpen = typeof forceOpen === 'boolean' ? forceOpen : !isOpen;

  const body = slot.querySelector('.ai-chat-body');
  const input = slot.querySelector('.ai-input');
  const status = slot.querySelector('.ai-status');
  const sendBtn = slot.querySelector('[data-ai-send]');
  const genBtn = slot.querySelector('[data-ai-generate]');
  const closeBtn = slot.querySelector('[data-ai-close]');
  const resetBtn = slot.querySelector('[data-ai-reset]');
  const headerBtn = document.querySelector('button.header-ai-btn');

  const setBusy = (state, label = '') => {
    busy = state;
    if (status) status.textContent = label;
    if (sendBtn) sendBtn.disabled = state;
    if (genBtn) genBtn.disabled = state || history.length === 0;
    if (input) input.disabled = state;
  };

  const updateGenButton = () => {
    if (!genBtn) return;
    genBtn.hidden = history.length === 0;
    genBtn.disabled = busy || history.length === 0;
    genBtn.classList.toggle('is-ready', readyFlag && history.length > 0);
  };

  const resizeInput = () => {
    if (!input) return;
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 104) + 'px';
  };

  const sendMessage = async () => {
    const clean = (input?.value || '').trim();
    if (!clean || busy) return;
    history.push({ role: 'user', text: clean });
    input.value = '';
    resizeInput();
    renderMessages(body);
    setBusy(true, 'Thinking…');
    try {
      const res = await request('assistant.eventWizard', {
        mode: 'chat',
        messages: history.slice(-16),
        categories: getCategories(formEl),
      });
      readyFlag = res?.ready === true;
      history.push({
        role: 'assistant',
        text: res?.reply || 'Ready when you are.',
      });
      renderMessages(body);
      setBusy(false, '');
      updateGenButton();
    } catch (err) {
      history.pop();
      renderMessages(body);
      input.value = clean;
      resizeInput();
      setBusy(false, err?.reason || 'Could not reach AI.');
      updateGenButton();
    }
  };

  const generateDraft = async () => {
    if (busy || !history.length) return;
    setBusy(true, 'Creating draft…');
    try {
      const res = await request('assistant.eventWizard', {
        mode: 'generate',
        messages: history.slice(-16),
        categories: getCategories(formEl),
      });
      if (!res?.event) throw Error('Invalid draft.');
      onApply(res);
      setBusy(false, '');
      slot.classList.remove('is-open');
      slot.setAttribute('aria-hidden', 'true');
      headerBtn?.setAttribute('aria-pressed', 'false');
      toast('AI draft applied.');
    } catch (err) {
      setBusy(false, err?.reason || 'Failed to generate draft.');
      updateGenButton();
    }
  };

  if (!slot.dataset.bound) {
    slot.dataset.bound = '1';
    closeBtn.onclick = () => toggleEventAiPanel(formEl, onApply, false);
    resetBtn.onclick = () => {
      if (busy) return;
      history = [];
      readyFlag = false;
      input.value = '';
      resizeInput();
      renderMessages(body);
      setBusy(false, '');
      updateGenButton();
      input.focus();
    };
    sendBtn.onclick = sendMessage;
    genBtn.onclick = generateDraft;
    input.oninput = resizeInput;
    input.onkeydown = (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
      }
    };
    paint();
  }

  slot.classList.toggle('is-open', nextOpen);
  slot.setAttribute('aria-hidden', String(!nextOpen));
  headerBtn?.setAttribute('aria-pressed', String(nextOpen));

  if (nextOpen) {
    renderMessages(body);
    updateGenButton();
    const sidebar = formEl.querySelector('.sidebar-col') || formEl.querySelector('.write-event');
    if (sidebar) sidebar.scrollTo({ top: 0, behavior: 'smooth' });
    setTimeout(() => input?.focus({ preventScroll: true }), 180);
  }
}
