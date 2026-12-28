import {
  actions,
  forms,
  changes,
  $,
  btn,
  icon,
  field,
  form,
  modal,
  esc,
  close,
  toast,
  paint,
  assignIds,
  segTabs,
} from './ui.js';
import {
  types,
  typeById,
  eventType,
  categoryOptions,
  saveType,
  setActive,
  assignType,
} from './categories.js';
import { catalog } from './data.js';

const events = () => catalog;
function rows(activeTab = 0) {
  const items = events();
  const counts = new Map();
  for (const e of items) {
    const id = eventType(e)?.id;
    counts.set(id, (counts.get(id) || 0) + 1);
  }
  const activeCount = types().filter((c) => c.active).length;
  const archivedCount = types().filter((c) => !c.active).length;
  const totalCount = types().length;
  return `${segTabs('mod-categories', [`Categories (${totalCount})`, `Assign to events (${items.length})`], activeTab)}
 <div data-tab-panel="mod-categories" data-tab-index="0"${activeTab === 0 ? '' : ' hidden'}>
 <section class="panel stack">
 <div class="table-toolbar smart-bar" data-dirty="false">
   <div class="smart-search">${icon('search', 15)}<input type="search" name="findType" aria-label="Search categories" placeholder="Search categories…"></div>
   <select name="typeStatus" aria-label="Status"><option value="all">All (${totalCount})</option><option value="active">Active (${activeCount})</option><option value="archived">Archived (${archivedCount})</option></select>
   ${btn(icon('x', 14) + ' Clear', 'clearToolbar', '', 'plain toolbar-reset')}
   <span class="toolbar-meta">${activeCount} active · ${archivedCount} archived</span>
 </div>
 <div class="category-list">${types()
   .map((c) => {
     const count = counts.get(c.id) || 0;
     return `<div class="type-row" data-state="${c.active ? 'active' : 'archived'}"><div class="type-title">${icon('tag')}<strong>${esc(c.name)}</strong>${c.active ? '' : '<span class="status-badge" data-tone="neutral">Archived</span>'}</div>
 <span>${count} ${count === 1 ? 'event' : 'events'}</span>
 <div class="type-actions">${btn(icon('pencil', 15) + ' Rename', 'editCategory', c.id, 'plain')}${btn(c.active ? 'Archive' : 'Restore', 'toggleCategory', c.id)}</div></div>`;
   })
   .join(
     '',
   )}</div><p hidden id="no-types">No categories match your filters.</p></section>
 </div>
 <div data-tab-panel="mod-categories" data-tab-index="1"${activeTab === 1 ? '' : ' hidden'}>
 <section class="panel stack">
 <div class="table-toolbar smart-bar" data-dirty="false">
   <div class="smart-search">${icon('search', 15)}<input type="search" aria-label="Find event to classify" placeholder="Search events to classify…" name="findAssignment"></div>
   ${btn(icon('x', 14) + ' Clear', 'clearToolbar', '', 'plain toolbar-reset')}
 </div>
 <div class="category-list">${
   items
     .map((e) => {
       const current = eventType(e)?.id;
       return `<label class="assign-row"><span>${esc(e.title)}</span><select name="assignCategory" data-id="${esc(e.id)}">${categoryOptions('assign', current)}</select></label>`;
     })
     .join('') || '<p>No events available.</p>'
 }</div></section>
 </div>`;
}
export const categoryAdmin = () => `<div class="stack" id="category-admin">${rows()}</div>`;
document.addEventListener('categorieschange', () => {
  const root = $('#category-admin');
  if (!root) return;
  const focus = document.activeElement;
  const options = focus.name === 'assignCategory' ? focus.dataset.id : null;
  const activeTab = root.querySelector('[data-tab-panel="mod-categories"]:not([hidden])')?.dataset.tabIndex === '1' ? 1 : 0;
  const query = $('[name=findAssignment]', root)?.value || '';
  const search = $('[name=findType]', root)?.value || '';
  const status = $('[name=typeStatus]', root)?.value || 'all';
  root.innerHTML = rows(activeTab);
  $('[name=findType]', root).value = search;
  $('[name=typeStatus]', root).value = status;
  filterTypes();
  $('[name=findAssignment]', root).value = query;
  filterAssignments(query);
  paint();
  assignIds(root);
  if (options)
    Array.from(root.querySelectorAll('select'))
      .find((el) => el.dataset.id === options)
      ?.focus({ preventScroll: true });
});

actions.editCategory = (id) => {
  const type = typeById(id);
  const dialog = modal(
    type ? 'Rename category' : 'Add category',
    form(
      'categoryEditor',
      field(
        'Category name',
        'categoryName',
        type?.name ?? '',
        'text',
        'required maxlength="48" autocomplete="off" placeholder="e.g. Food & drink"',
      ),
      type ? 'Save changes' : 'Add category',
    ),
  );
  const editor = $('form', dialog);
  editor.dataset.id = id;
  editor.elements.categoryName.select();
};
forms.categoryEditor = async (editor) => {
  try {
    await saveType(editor.dataset.id, editor.elements.categoryName.value);
  } catch (error) {
    $('.feedback', editor).textContent = error.message;
    return;
  }
  close();
  toast(editor.dataset.id ? 'Category updated.' : 'Category added.');
};
actions.toggleCategory = async (id) => {
  const type = typeById(id);
  if (!type) return;
  if (!type.active) {
    try {
      await setActive(id, true);
      toast('Category restored.');
    } catch (error) {
      toast(error.message);
    }
    return;
  }
  const dialog = modal(
    'Archive category',
    form(
      'archiveCategory',
      `<p>Archive <b>${esc(type.name)}</b>? Existing events stay in their category and remain searchable. New events can’t use it until you restore it.</p>`,
      'Archive category',
    ),
  );
  $('form', dialog).dataset.id = id;
};
forms.archiveCategory = async (editor) => {
  try {
    await setActive(editor.dataset.id, false);
  } catch (error) {
    $('.feedback', editor).textContent = error.message;
    return;
  }
  close();
  toast('Category archived.');
};
changes.assignCategory = async (select) => {
  const event = events().find((e) => String(e.id) === select.dataset.id);
  if (!event) return;
  try {
    await assignType(event.id, select.value);
    toast('Event category updated.');
  } catch (error) {
    select.value = eventType(event)?.id ?? '';
    toast(error.message);
  }
};

function filterTypes() {
  const query = $('[name=findType]').value.trim().toLowerCase();
  const state = $('[name=typeStatus]').value;
  let visible = 0;
  for (const row of document.querySelectorAll('.type-row')) {
    row.hidden =
      (state !== 'all' && state !== row.dataset.state) ||
      !$('strong', row).textContent.toLowerCase().includes(query);
    if (!row.hidden) visible++;
  }
  $('#no-types').hidden = visible > 0;
}
document.addEventListener('input', (e) => {
  if (e.target.matches('[name=findType],[name=typeStatus]')) filterTypes();
});
document.addEventListener('change', (e) => {
  if (e.target.matches('[name=typeStatus]')) filterTypes();
});

function filterAssignments(query) {
  for (const row of document.querySelectorAll('.assign-row')) {
    row.hidden = !row.querySelector('span').textContent.toLowerCase().includes(query.trim().toLowerCase());
  }
}
document.addEventListener('input', (e) => {
  if (e.target.name === 'findAssignment') filterAssignments(e.target.value);
});
