import { request } from './gateway.js';
import { setCatalog } from './data.js';
import { esc, $$ } from './ui.js';
let current = [];
export const replaceTypes = (rows) => {
  current = rows;
};
export const types = () => current;
export const typeById = (id) => current.find((c) => c.id === String(id));
export const eventType = (e) => typeById(e.categoryId);
export function categoryOptions(mode = 'create', selected = '') {
  const reporting = mode === 'report';
  return (
    `<option value="" ${reporting ? '' : 'disabled ' + (!selected ? 'selected' : '')}>${reporting ? 'All categories' : 'Select a category'}</option>` +
    types()
      .filter((c) => reporting || c.active || (mode === 'assign' && c.id === selected))
      .map(
        (c) =>
          `<option value="${c.id}" ${c.id === selected ? 'selected' : ''}>${esc(c.name)}${c.active ? '' : ' (archived)'}</option>`,
      )
      .join('')
  );
}
export const categoryField = (mode = 'create') =>
  `<label>Category<select name="categoryId" data-category-select="${mode}" ${mode === 'create' ? 'required' : ''}>${categoryOptions(mode)}</select></label>`;

function refresh() {
  for (const select of $$('[data-category-select]')) {
    const id = select.value;
    select.innerHTML = categoryOptions(select.dataset.categorySelect, id);
    select.value = Array.from(select.options).some((o) => o.value === id) ? id : '';
  }
  document.dispatchEvent(new Event('categorieschange'));
}

async function save(operation, body) {
  const data = await request('categories.' + operation, body);
  replaceTypes(data.categories);
  setCatalog(data.events);
  refresh();
}
export const saveType = (id, name) => save('save', { id, name });
export const setActive = (id, active) => save('active', { id, active });
export const assignType = (eventId, id) => save('assign', { eventId, id });
