import { localScope } from './auth.js';
// Only explicit user saves persist. No account, payment or ticket data is stored here.
import { $, $$, actions, btn, icon, esc, modal, close, toast, paint } from './ui.js';

let activeId;
let activeTitle = '';
const storeName = 'drafts';

async function transact(operation, mode = 'readonly') {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('concordia-composer' + localScope(), 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName, { keyPath: 'id' });
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const request = operation(tx.objectStore(storeName));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

const makeId = () => Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');

export function draftId() {
  return activeId;
}

export function setDraftId(id, title = '') {
  activeId = id;
  activeTitle = String(title || '').trim();
}

export async function syncDraftCount() {
  try {
    const rows = await transact((store) => store.getAll());
    const n = Array.isArray(rows) ? rows.length : 0;
    const badge = $('#drafts-count');
    if (badge) badge.textContent = n ? String(n) : '';
    const navBadge = $('#nav-drafts-count');
    if (navBadge) navBadge.textContent = n ? String(n) : '';
    for (const trigger of $$('[data-drafts-trigger]')) {
      trigger.textContent = n ? `Drafts (${n})` : 'Drafts';
    }
    return n;
  } catch {
    return 0;
  }
}

export const draftTools = () => `<div class="draft-tools">
  ${btn(icon('folder-open') + ' Drafts', 'openDrafts')}
  <small class="draft-status" role="status">Drafts are saved only in this browser.</small>
</div>`;

const MAX_DRAFT_BYTES = 10 * 1024 * 1024;
function draftByteSize(data) {
  let bytes = 0;
  for (const [k, v] of Object.entries(data || {})) {
    bytes += k.length * 2;
    if (v instanceof Blob) bytes += v.size;
    else if (typeof v === 'string') bytes += v.length * 2;
  }
  return bytes;
}

async function persistDraft(button, forceNew = false) {
  const form = $('[data-form=event]');
  if (!form || button?.disabled) return;
  const data = Object.fromEntries(new FormData(form));
  const title = String(data.title || '').trim();
  if (!title) {
    form.elements.title?.focus();
    toast('Name your event before saving.');
    return;
  }
  if (draftByteSize(data) > MAX_DRAFT_BYTES) {
    toast('Draft exceeds the 10 MB limit. Use a smaller banner image.');
    return;
  }
  if (button) button.disabled = true;
  try {
    let id = !forceNew && activeId ? activeId : '';
    if (id && activeTitle && activeTitle.toLowerCase() !== title.toLowerCase()) {
      id = '';
    }
    const createdNew = !id;
    if (!id) id = makeId();
    await transact((store) => store.put({ id, data, updated: Date.now() }), 'readwrite');
    if (form.isConnected) {
      activeId = id;
      activeTitle = title;
      const statusEl = $('.draft-status');
      if (statusEl) {
        statusEl.textContent =
          'Saved locally at ' +
          new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
      }
    }
    const total = await syncDraftCount();
    for (const list of $$('.draft-index')) await showDrafts(list);
    toast(
      createdNew
        ? `Saved as new draft (${total} saved on this browser).`
        : `Draft updated (${total} saved on this browser).`,
    );
  } catch {
    toast('Could not save. Check available storage or try a smaller image.');
  } finally {
    if (button) button.disabled = false;
  }
}

actions.saveDraft = (_, button) => persistDraft(button, false);
actions.saveNewDraft = (_, button) => persistDraft(button, true);

function draftMetaLine(data, updated) {
  const parts = [];
  const venue = String(data?.venue || '').trim();
  if (venue) parts.push(venue);
  const price =
    data?.pricingType === '1' && Number(data?.ticketPrice) > 0
      ? `$${Number(data.ticketPrice).toFixed(2)}`
      : 'Free';
  parts.push(price);
  parts.push(
    'Saved ' +
      new Date(updated).toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      }),
  );
  return parts.join(' · ');
}

export async function showDrafts(root) {
  if (!root) return;
  try {
    const rows = await transact((store) => store.getAll());
    if (!root.isConnected) return;
    const badge = $('#drafts-count');
    if (badge) badge.textContent = rows.length ? String(rows.length) : '';
    const navBadge = $('#nav-drafts-count');
    if (navBadge) navBadge.textContent = rows.length ? String(rows.length) : '';
    for (const trigger of $$('[data-drafts-trigger]')) {
      trigger.textContent = rows.length ? `Drafts (${rows.length})` : 'Drafts';
    }
    const heroTotal = $('[data-draft-total]');
    if (heroTotal) heroTotal.textContent = `${rows.length} ${rows.length === 1 ? 'draft' : 'drafts'}`;
    const inPage = !!root.closest('.page-drafts');
    const sorted = rows.sort((a, b) => b.updated - a.updated);
    if (inPage) {
      root.innerHTML = sorted.length
        ? `<div class="ev-draft-grid">${sorted
            .map(
              ({ id, data, updated }) =>
                `<article class="ev-draft-card">
                  <div class="ev-draft-band">
                    <h3>${esc(data?.title || 'Untitled draft')}</h3>
                  </div>
                  <div class="ev-draft-body">
                    <p class="ev-draft-meta">${esc(draftMetaLine(data, updated))}</p>
                    <div class="ev-draft-foot">
                      <button type="button" class="ev-btn-az" data-do="loadDraft" data-id="${esc(id)}">Continue</button>
                      <div class="ev-draft-sub-acts">
                        <button type="button" class="outline ev-btn-out" data-do="duplicateDraft" data-id="${esc(id)}" title="Duplicate draft">Copy</button>
                        <button type="button" class="ev-btn-danger" data-do="deleteDraft" data-id="${esc(id)}">Delete</button>
                      </div>
                    </div>
                  </div>
                </article>`,
            )
            .join('')}</div>`
        : `<div class="ev-empty-v6">
            <h3>No drafts saved yet</h3>
            <p>Save an event as a draft to continue editing later.</p>
            <button type="button" class="ev-btn-az" data-do="loadDraft" data-id="new">Create new draft</button>
          </div>`;
      paint();
      return;
    }
    root.innerHTML = sorted.length
      ? sorted
          .map(
            ({ id, data, updated }) =>
              `<div class="draft-row">
                <button type="button" class="plain draft-row-main" data-do="loadDraft" data-id="${esc(id)}">
                  <strong>${esc(data?.title || 'Untitled draft')}</strong>
                  <small>${esc(draftMetaLine(data, updated))}</small>
                </button>
                <div class="draft-row-actions">
                  ${btn('Edit', 'loadDraft', id, 'outline tool-mini-btn')}
                  ${btn('Duplicate', 'duplicateDraft', id, 'outline tool-mini-btn')}
                  ${btn('Delete', 'deleteDraft', id, 'danger-outline tool-mini-btn')}
                </div>
              </div>`,
          )
          .join('')
      : '<p class="cc-muted">No drafts saved on this browser yet. Create an event and click Save draft to keep multiple drafts here.</p>';
  } catch {
    root.textContent = 'Browser storage is unavailable.';
  }
}

actions.openDrafts = () => {
  const inEditor = !!$('[data-form=event]');
  const topActions = `<div class="drafts-modal-actions">${
    inEditor ? btn('Save current as new draft', 'saveNewDraft', '', 'primary') : ''
  }${btn('Start blank event', 'loadDraft', 'new', 'outline')}</div>`;
  const d = modal(
    'Saved drafts',
    `<p class="cc-muted" style="margin:0">Keep multiple event drafts on this browser. Opening a draft replaces unsaved edits in the editor.</p>${topActions}<div class="draft-index"></div>`,
  );
  showDrafts($('.draft-index', d));
};

actions.duplicateDraft = async (id, button) => {
  if (button?.disabled) return;
  if (button) button.disabled = true;
  try {
    const rec = await transact((store) => store.get(id));
    if (!rec) return toast('Draft no longer available.');
    const copyTitle = `${String(rec.data?.title || 'Untitled draft').trim()} (Copy)`;
    const copyData = { ...rec.data, title: copyTitle };
    await transact((store) => store.put({ id: makeId(), data: copyData, updated: Date.now() }), 'readwrite');
    for (const list of $$('.draft-index')) await showDrafts(list);
    await syncDraftCount();
    toast('Draft duplicated.');
  } catch {
    toast('Could not duplicate this draft.');
  } finally {
    if (button) button.disabled = false;
  }
};

actions.deleteDraft = (id) => {
  modal(
    'Delete draft?',
    '<p>This removes the saved copy from this browser.</p>' +
      btn('Delete draft', 'confirmDelete', id, 'danger-outline'),
  );
};

actions.confirmDelete = async (id) => {
  try {
    await transact((store) => store.delete(id), 'readwrite');
    if (id === activeId) {
      activeId = undefined;
      activeTitle = '';
    }
    close();
    for (const list of $$('.draft-index')) await showDrafts(list);
    await syncDraftCount();
    toast('Draft deleted.');
  } catch {
    toast('The draft could not be deleted.');
  }
};

export async function readDraft(id) {
  return transact((store) => store.get(id));
}
