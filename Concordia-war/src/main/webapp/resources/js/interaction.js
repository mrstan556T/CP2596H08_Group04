let nextId = 0;

// Keep the browser's form semantics but show consistent, English error messages.
function explain(field) {
  const v = field.validity;
  if (v.customError) return field.validationMessage;
  if (v.badInput) return 'Enter a valid value.';
  if (v.valueMissing) return field.matches('select') ? 'Choose an option.' : 'This field is required.';
  if (v.typeMismatch) return field.type === 'email' ? 'Enter a valid email address.' : 'Enter a valid URL.';
  if (v.rangeUnderflow) return 'Minimum value: ' + field.min;
  if (v.rangeOverflow) return 'Maximum value: ' + field.max;
  if (v.patternMismatch && field.type === 'tel') return 'Enter 8 to 20 characters using digits, spaces or +.';
  if (v.patternMismatch && field.name === 'otp') return 'Enter the 6-digit code.';
  if (v.patternMismatch) return 'Enter digits only.';
  if (v.stepMismatch) return 'Use increments of ' + (field.step || 1) + '.';
  return 'Check this value.';
}
document.addEventListener(
  'invalid',
  (event) => {
    const field = event.target;
    if (!field.form) return;
    if (!field.id) field.id = 'field-' + ++nextId;
    event.preventDefault();
    let hint = document.getElementById(field.id + '-error');
    if (!hint) {
      hint = document.createElement('span');
      hint.id = field.id + '-error';
      hint.className = 'field-error';
      hint.setAttribute('role', 'alert');
      field.insertAdjacentElement('afterend', hint);
      field.setAttribute('aria-errormessage', hint.id);
      field.setAttribute('aria-invalid', 'true');
    }
    hint.textContent = explain(field);
    if (field === field.form.querySelector(':invalid')) field.focus();
  },
  true,
);
document.addEventListener(
  'input',
  (e) => {
    const form = e.target.form;
    if (!form) return;
    for (const el of form.querySelectorAll('[aria-invalid=true]')) {
      if (el !== e.target && !el.validity.customError) continue;
      document.getElementById(el.getAttribute('aria-errormessage'))?.remove();
      el.removeAttribute('aria-invalid');
      el.removeAttribute('aria-errormessage');
    }
  },
  true,
);

document.addEventListener('keydown', (e) => {
  const menu = e.target.closest('details#me');
  if (!menu) return;
  const trigger = menu.querySelector('summary');
  if (!trigger) return;
  if (e.key === 'Escape') {
    menu.open = false;
    trigger.focus();
    return;
  }
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
  e.preventDefault();
  menu.open = true;
  const links = [...menu.querySelectorAll('a,button')];
  if (!links.length) return;
  const i = links.indexOf(e.target);
  const next =
    e.key === 'Home'
      ? 0
      : e.key === 'End'
        ? links.length - 1
        : e.key === 'ArrowDown'
          ? i + 1
          : (i < 0 ? 0 : i) - 1;
  links[(next + links.length) % links.length].focus();
});
document.addEventListener('focusin', (e) => {
  const menu = document.querySelector('details#me[open]');
  if (menu && !menu.contains(e.target)) menu.open = false;
});
