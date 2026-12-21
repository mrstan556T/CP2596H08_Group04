import { $$, icon, paint } from './ui.js';

// Use the neutral palette without reading or overwriting saved seasonal preferences.
export function apply() {
  document.documentElement.dataset.theme = 'default';
  document.body.dataset.forms = 'default';
  for (const el of $$('[data-art]')) {
    el.dataset.theme = 'default';
    for (const badge of $$('[data-emblem]:empty', el))
      badge.innerHTML = el.id === 'orb' ? icon('message-circle-more', 24) : icon('sparkles', 20);
    for (const title of $$('[data-season-title]', el)) title.textContent = 'Concordia';
    for (const greeting of $$('[data-greeting]', el))
      greeting.textContent = 'What would you like to discover?';
  }
  paint();
}
