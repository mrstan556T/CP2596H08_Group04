import { localScope } from './auth.js';
// Only explicit user saves persist. No account, payment or ticket data is stored here.
import { $, actions, btn, icon, esc, modal, close, toast } from './ui.js';
let activeId;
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
export function draftId() {
  return activeId;
}
export function setDraftId(id) {
  activeId = id;
}
export const draftTools = () => `<div class="draft-tools">
  ${btn(icon('folder-open') + ' Drafts', 'openDrafts')}
  <small class="draft-status" role="status">Drafts are saved only in this browser.</small>
</div>`;

actions.saveDraft = async (_, button) => {
  const form = $('[data-form=event]');
  if (!form || button.disabled) return;
  const data = Object.fromEntries(new FormData(form));
  if (!data.title.trim()) {
    form.elements.title.focus();
    toast('Name your event before saving.');
    return;
  }
  button.disabled = true;
  try {
    const id = activeId || Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
    await transact((store) => store.put({ id, data, updated: Date.now() }), 'readwrite');
    if (form.isConnected) {
      activeId = id;
      $('.draft-status').textContent =
        'Saved locally at ' + new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
      toast('Draft saved on this device.');
    }
  } catch {
    toast('Could not save. Check available storage or try a smaller image.');
  } finally {
    button.disabled = false;
  }
};
export async function showDrafts(root) {
  if (!root) return;
  try {
    const rows = await transact((store) => store.getAll());
    if (!root.isConnected) return;
    root.innerHTML = rows.length
      ? rows
          .sort((a, b) => b.updated - a.updated)
          .map(
            ({ id, data, updated }) =>
              `<div class="draft-row">${btn('<strong>' + esc(data.title) + '</strong><small>Edited ' + new Date(updated).toLocaleString('en-US') + '</small>', 'loadDraft', id, 'plain')}${btn('Delete', 'deleteDraft', id, 'plain')}</div>`,
          )
          .join('')
      : '<p>No drafts saved in this browser.</p>';
  } catch {
    root.textContent = 'Browser storage is unavailable.';
  }
}
actions.openDrafts = () => {
  const d = modal(
    'Saved drafts',
    '<p>Opening a draft replaces unsaved changes in the editor.</p><div class="draft-index"></div>' +
      btn('Start a new event', 'loadDraft', 'new'),
  );
  showDrafts($('.draft-index', d));
};
actions.deleteDraft = (id) => {
  modal(
    'Delete draft?',
    '<p>This removes the saved copy from this device.</p>' +
      btn('Delete draft', 'confirmDelete', id, 'primary'),
  );
};
actions.confirmDelete = async (id) => {
  try {
    await transact((store) => store.delete(id), 'readwrite');
    if (id === activeId) activeId = undefined;
    close();
    await showDrafts($('.draft-index'));
  } catch {
    toast('The draft could not be deleted.');
  }
};
export async function readDraft(id) {
  return transact((store) => store.get(id));
}
