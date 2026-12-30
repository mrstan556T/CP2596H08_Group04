import { request } from './gateway.js';
import { signedIn, isStaff } from './auth.js';
import { modal, area, form, forms, field, actions, $$, toast, icon, btn } from './ui.js';
let notes = new Map();
export function replaceFavorites(rows) {
  notes = new Map(rows.map((r) => [String(r.id), r]));
}
const read = () => new Set(notes.keys());
export const bookmarked = (id) => read().has(String(id));
export const savedNote = (id) => notes.get(String(id)) || null;
export function bookmark(event) {
  if (isStaff()) return '';
  const saved = bookmarked(event.id);
  return btn(
    icon('bookmark', 19),
    'bookmark',
    event.id,
    'pin-event',
    `aria-label="${saved ? 'Remove from saved events' : 'Save event'}" aria-pressed="${saved}"`,
  );
}
function sync() {
  const ids = read();
  for (const button of $$('[data-do="bookmark"]')) {
    const saved = ids.has(button.dataset.id);
    button.setAttribute('aria-label', saved ? 'Remove from saved events' : 'Save event');
    button.setAttribute('aria-pressed', String(saved));
  }
  document.dispatchEvent(new Event('savedchange'));
}
actions.bookmark = async (id) => {
  if (isStaff()) return;
  if (!signedIn()) return actions.auth('login');
  try {
    const saved = !bookmarked(id);
    replaceFavorites(await request('favorites.save', { id, saved }));
    sync();
    toast(saved ? 'Event saved.' : 'Removed from saved events.');
  } catch {
    toast('Could not update saved events.');
  }
};
actions.note = (id) => {
  const data = notes.get(id);
  if (!data) return;
  const d = modal(
    'Private note',
    form(
      'note',
      field('Group', 'group', data.group, 'text', 'maxlength="60"') +
        area('Note', 'note', data.note, 'maxlength="500"'),
      'Save note',
    ),
  );
  d.querySelector('form').dataset.event = id;
};
forms.note = async (f) => {
  try {
    replaceFavorites(
      await request('favorites.note', { id: f.dataset.event, ...Object.fromEntries(new FormData(f)) }),
    );
    f.closest('dialog').close();
    sync();
    toast('Private note saved.');
  } catch {
    toast('Could not save your note.');
  }
};
