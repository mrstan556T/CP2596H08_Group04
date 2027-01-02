import { esc, assignIds, icon, actions, modal, $, field, btn, form, forms, toast, paint } from './ui.js';
import { request } from './gateway.js';

export const identity = () =>
  field('Full name', 'fullName', '', 'text', 'required maxlength="100" autocomplete="name"') +
  field('Username', 'username', '', 'text', 'required maxlength="50" autocomplete="username"') +
  field('Email', 'email', '', 'email', 'required maxlength="100" autocomplete="email"');
export const phone = () =>
  field(
    'Phone number (optional)',
    'phone',
    '',
    'tel',
    'maxlength="20" autocomplete="tel" pattern="[+0-9 ]{8,20}"',
  );
export const password = (title, name) =>
  field(
    title,
    name,
    '',
    'password',
    'required autocomplete="' + (name === 'currentPassword' ? 'current-password' : 'new-password') + '"',
  );

const passwordRules = [
  ['8+ characters', (value) => value.length >= 8],
  ['Uppercase', (value) => /[A-Z]/.test(value)],
  ['Lowercase', (value) => /[a-z]/.test(value)],
  ['Number', (value) => /[0-9]/.test(value)],
];
const meetsPasswordRules = (value) => passwordRules.every(([, test]) => test(value));

function accountField(label, name, type, autocomplete, value = '', attrs = '') {
  const secret = type === 'password';
  const toggle = secret
    ? btn(icon('eye', 20) + icon('eye-off', 20), 'reveal', '', 'account-reveal',
        `aria-label="Show password" aria-controls="cc-${name}"`)
    : '';
  return `<div class="account-input">
    <input id="cc-${name}" name="${name}" type="${type}" autocomplete="${autocomplete}"
      value="${esc(value)}" placeholder=" " autocapitalize="none" spellcheck="false" required ${attrs}>
    <label for="cc-${name}">${label}</label>${toggle}
  </div>`;
}
const newSecret = (name, label) =>
  accountField(label, name, 'password', 'new-password', '',
    'minlength="8" maxlength="128" aria-describedby="account-rules"') +
  `<ul id="account-rules" aria-label="Password requirements">${passwordRules.map(([text]) =>
    `<li>${text}<span class="sr-only"></span></li>`).join('')}</ul>`;
const codeField = (label) => accountField(label, 'otp', 'text', 'one-time-code', '',
  'inputmode="numeric" pattern="[0-9]{6}" maxlength="6"');
export const verify = () => form('verifyOtp', codeField('6-digit verification code'), 'Confirm');

function showPasswordProgress(input) {
  const items = input.form.querySelectorAll('#account-rules li');
  passwordRules.forEach(([, test], i) => {
    const met = test(input.value);
    if (items[i].hasAttribute('data-met') === met) return;
    items[i].toggleAttribute('data-met', met);
    items[i].querySelector('span').textContent = met ? ' met' : '';
  });
}

const destinations = {
  MEMBER: 'member/discover',
  MODERATOR: 'moderator/stats',
  ADMIN: 'admin/overview',
  MANAGEMENT: 'admin/overview',
};
let role,
  userId,
  activeAuthTab = 'register';
export const authTab = () => activeAuthTab;
export function localScope() {
  return role ? '.user.' + encodeURIComponent(userId) : '';
}
const localUser = (id) => {
  if (!role) return undefined;
  if (!Number.isSafeInteger(id) || id < 1) throw Error('Missing authenticated user ID.');
  return 'id.' + id;
};

export function roleHome() {
  return destinations[role];
}
export const isStaff = () => Boolean(role && role !== 'MEMBER');
export const roleLabel = () =>
  role === 'MODERATOR' ? 'Moderator' : role === 'ADMIN' || role === 'MANAGEMENT' ? 'Management' : '';
export async function restoreSession() {
  const session = await request('auth.session', {});
  if (session?.status === 'ANONYMOUS') role = undefined;
  else if (session?.status === 'AUTHENTICATED' && Object.hasOwn(destinations, session.role))
    role = session.role;
  else throw new Error('Invalid session response');
  userId = localUser(session.userId);
  document.dispatchEvent(new Event('sessionchange'));
}
export const signedIn = () => Boolean(role);
export function accountControl(cls = 'primary') {
  return role ? btn(icon('log-out') + ' Sign out', 'signOut', '', cls) : btn('Sign in', 'auth', 'login', cls);
}
actions.signOut = async () => {
  try {
    const result = await request('auth.logout', {});
    if (result?.status !== 'SIGNED_OUT') throw new Error();
    role = null;
    userId = undefined;
    history.replaceState(null, '', '#/');
    document.dispatchEvent(new Event('sessionchange'));
  } catch {
    toast('Could not sign out. Try again.');
  }
};
function portal(mode, challengeId, returnEvent) {
  activeAuthTab = mode === 'register' ? 'register' : 'login';
  const actionsGroup = $('#bar .account-actions');
  if (actionsGroup) actionsGroup.dataset.active = activeAuthTab;
  const old = $('.auth[open]');
  const previous = old?.querySelector('[name=email]')?.value.trim() || old?.dataset.accountId || '';
  const resetting = mode === 'resetRequest' || mode === 'resetConfirm';
  const username = !previous.includes('@') ? previous : '';
  const address =
    mode === 'register' && username ? '' : previous || old?.querySelector('[name=username]')?.value || '';
  returnEvent ??= old?.dataset.returnEvent;
  const registration = mode === 'register',
    otp = mode === 'verifyOtp';
  const destination = returnEvent?.split('/')[1];
  const reason =
    new Map([
      ['games', 'play mini-games'],
      ['store', 'redeem your coins'],
      ['tickets', 'view your tickets'],
      ['favorites', 'view your saved events'],
      ['create', 'create an event'],
    ]).get(destination) || (returnEvent === '@create' ? 'create an event' : '');
  const title = {
    resetRequest: 'Reset password',
    resetConfirm: 'Set a new password',
    verifyOtp: 'Check your email',
    register: 'Create your account',
    login: 'Sign in',
  }[mode];
  let body, description;
  if (mode === 'resetRequest') {
    description = 'Enter the email for your Member or Moderator account to get a reset code.';
    body = form(mode, accountField('Email address', 'email', 'email', 'email',
      previous.includes('@') ? previous : '', 'maxlength="100"'), 'Send reset code');
  } else if (mode === 'resetConfirm') {
    description = 'If your account exists, check your email for a six-digit code.';
    body = form(
      mode,
      codeField('6-digit reset code') +
        newSecret('newPassword', 'New password') +
        accountField('Confirm password', 'confirmPassword', 'password', 'new-password', '',
          'minlength="8" maxlength="128"'),
      'Reset password',
    );
  } else if (otp) {
    description = 'Enter the six-digit code we sent to your email.';
    body = verify();
  } else if (registration) {
    description = 'Join Concordia to discover events and book tickets.';
    body = form(
      mode,
      accountField('Username', 'username', 'text', 'username', username,
        'pattern="[A-Za-z0-9_.\\-]{3,50}" title="3 to 50 letters, digits, dots, underscores or hyphens" maxlength="50"') +
        accountField('Email address', 'email', 'email', 'email', address, 'maxlength="100"') +
        newSecret('password', 'Password'),
      'Create account',
    );
  } else {
    description = reason ? `Sign in to ${reason}.` : 'Sign in to your Concordia account.';
    body = form(
      mode,
      accountField('Username or email', 'email', 'text', 'username', address, 'maxlength="100"') +
        accountField('Password', 'currentPassword', 'password', 'current-password') +
        btn('Forgot password?', 'recover', '', 'recovery-link'),
      'Sign in',
    );
  }
  const links =
    resetting || otp
      ? (mode === 'resetConfirm' ? btn('Request another code', 'recover', '', 'plain') : '') +
        btn('Back to sign in', 'auth', 'login', 'plain')
      : (registration ? 'Already have an account?' : 'New to Concordia?') +
        btn(registration ? 'Sign in' : 'Sign up', 'auth', registration ? 'login' : 'register', 'plain');
  const heading = `<div class="account-intro">
    <h2>${mode === 'login' ? 'Welcome back' : title}</h2>
    <p id="account-description">${description}</p>
  </div>`;
  const fields = `<div class="account-fields">${body}<div class="account-links">${links}</div></div>`;
  const d = old || modal(title,
    `<section id="account-panel">
      <canvas class="account-wave" aria-hidden="true"></canvas>
      <div class="account-art" aria-hidden="true">
        <div class="account-brand"><img src="resources/assets/cc.svg" alt="" width="100" height="70">Concordia</div>
      </div>
      <div class="account-sheet">${heading}${fields}</div>
    </section>`, 'auth access-pass cc-account');
  d.dataset.step = mode;
  if (!old) {
    import('./account-art.js').then(({ mountAccountArt }) => {
      if (d.open) mountAccountArt(d);
    }).catch(() => console.warn('Account animation unavailable. Showing the Concordia logo.'));
  }
  if (old) {
    // Keep one live dialog and one copy of the active form while the sheet resizes.
    const height = d.offsetHeight;
    d.getAnimations().find((animation) => animation.id === 'account-resize')?.cancel();
    d.setAttribute('aria-label', title);
    $('.modalbar h2', d).textContent = title;
    $('.account-intro', d).outerHTML = heading;
    $('.account-fields', d).outerHTML = fields;
    assignIds(d);
    paint();
    d.scrollTop = 0;
    if (matchMedia('(prefers-reduced-motion: no-preference)').matches && height !== d.offsetHeight) {
      d.animate({ height: [`${height}px`, `${d.offsetHeight}px`], overflow: ['clip', 'clip'] },
        { id: 'account-resize', duration: 360, easing: 'cubic-bezier(.22,.85,.22,1)' });
    }
  }
  d.setAttribute('aria-describedby', 'account-description');
  const passwordInput = $('input[aria-describedby="account-rules"]', d);
  if (passwordInput) {
    const update = () => showPasswordProgress(passwordInput);
    passwordInput.addEventListener('input', update);
    passwordInput.addEventListener('change', update);
    update();
  }
  if (resetting) d.dataset.accountId = previous;
  else delete d.dataset.accountId;
  if (returnEvent) d.dataset.returnEvent = returnEvent;
  if (challengeId) $('form', d).dataset.challengeId = challengeId;
  $(
    mode === 'resetRequest'
      ? '[name=email]'
      : otp || mode === 'resetConfirm'
        ? '[name=otp]'
        : registration
          ? username
            ? '[name=email]'
            : '[name=username]'
          : address
            ? 'input[type=password]'
            : '[name=email]',
    d,
  ).focus({ preventScroll: true });
}
actions.auth = (mode, source) =>
  portal(
    mode === 'register' ? 'register' : 'login',
    undefined,
    typeof source === 'string' ? source : undefined,
  );
actions.reveal = (_, b) => {
  const input = $('input', b.closest('.account-input'));
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  b.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
};
async function authenticate(form) {
  const output = $('.feedback', form);

  const op = form.dataset.form;
  if (op === 'register') {
    const pw = form.elements.password?.value || '';
    if (!meetsPasswordRules(pw)) {
      output.textContent =
        'Password must be 8–128 characters and include uppercase, lowercase, and a number.';
      return;
    }
  }
  const button = $('button[type=submit]', form);
  if (button.disabled) return;
  const originalLabel = button.textContent;
  button.disabled = true;
  button.dataset.busy = 'true';
  button.textContent =
    op === 'register' ? 'Creating account…' : op === 'verifyOtp' ? 'Verifying…' : 'Signing in…';
  try {
    const response = await request('auth.' + op, {
      ...Object.fromEntries(new FormData(form)),
      ...(op === 'login' && !form.elements.email.value.includes('@')
        ? { username: form.elements.email.value.trim() }
        : {}),
      ...(op === 'verifyOtp' ? { challengeId: form.dataset.challengeId } : {}),
    });
    if (!form.closest('dialog[open]')) return;
    if (response?.status === 'OTP_REQUIRED' && response.challengeId) {
      portal('verifyOtp', response.challengeId);
      return;
    }
    if (op === 'register') {
      output.textContent = 'Verify your email before signing in.';
      return;
    }
    if (response?.status === 'LOCKED') {
      output.textContent =
        'Your account has been locked by Platform Management.' +
        (response.reason ? ' Reason: ' + response.reason : '');
      return;
    }
    if (response?.status === 'CLOSED') {
      output.textContent = 'This account has been permanently closed.';
      return;
    }
    if (response?.status === 'INVALID') {
      output.textContent =
        op === 'verifyOtp'
          ? 'Invalid or expired verification code. Try again.'
          : 'Incorrect username/email or password.';
      return;
    }
    if (response?.status !== 'AUTHENTICATED') throw new Error();
    const key = String(response.role || '').toUpperCase();
    if (['ADMIN', 'MODERATOR', 'MANAGEMENT'].includes(key) && op !== 'verifyOtp') throw Error();
    if (!Object.hasOwn(destinations, key)) {
      output.textContent = 'Your account role is unavailable. Please contact support.';
      return;
    }
    const returnEvent = form.closest('dialog').dataset.returnEvent;
    role = key;
    userId = localUser(response.userId);
    const onOwnWorkspace =
      key !== 'MEMBER' && location.hash.startsWith('#/' + destinations[key].split('/')[0] + '/');
    if (key === 'MEMBER' && returnEvent?.startsWith('@member:'))
      history.replaceState(null, '', '#/' + returnEvent.slice(8));
    else if (key === 'MEMBER' && returnEvent?.startsWith('@checkout:'))
      history.replaceState(null, '', '#/checkout/' + encodeURIComponent(returnEvent.slice(10)));
    else if (
      (key !== 'MEMBER' && !onOwnWorkspace) ||
      returnEvent === '@create' ||
      !location.hash ||
      location.hash === '#/'
    )
      history.replaceState(
        null,
        '',
        '#/' + (key === 'MEMBER' && returnEvent === '@create' ? 'member/create' : destinations[key]),
      );
    form.closest('dialog').close();
    toast('Signed in.');
    document.dispatchEvent(new Event('sessionchange'));
    if (returnEvent && !returnEvent.startsWith('@') && key === 'MEMBER')
      document.dispatchEvent(new CustomEvent('resumeEvent', { detail: returnEvent }));
  } catch (error) {
    output.textContent = error.reason || 'Could not verify your details. Please try again.';
  } finally {
    button.disabled = false;
    delete button.dataset.busy;
    button.textContent = originalLabel;
  }
}
forms.login = forms.register = forms.verifyOtp = authenticate;

actions.recover = () => portal('resetRequest');
forms.resetRequest = async (f) => {
  const submit = $('button[type=submit]', f),
    message = $('.feedback', f);
  if (submit.disabled) return;
  const originalLabel = submit.textContent;
  submit.disabled = true;
  submit.dataset.busy = 'true';
  submit.textContent = 'Sending code…';
  try {
    const r = await request('auth.resetRequest', { email: f.elements.email.value });
    if (!f.isConnected || !f.closest('dialog').open) return;
    if (!r?.challengeId || r.status !== 'OTP_REQUIRED') throw new Error();
    portal('resetConfirm', r.challengeId);
  } catch (error) {
    message.textContent = error.reason || 'Unable to request a code. Try again.';
  } finally {
    submit.disabled = false;
    delete submit.dataset.busy;
    submit.textContent = originalLabel;
  }
};
forms.resetConfirm = async (f) => {
  const np = f.elements.newPassword.value;
  const cp = f.elements.confirmPassword?.value;
  if (cp != null && np !== cp) {
    $('.feedback', f).textContent = 'New password and confirmation do not match.';
    return;
  }
  if (!meetsPasswordRules(np)) {
    $('.feedback', f).textContent =
      'Password must be 8–128 characters and include uppercase, lowercase, and a number.';
    return;
  }
  const submit = $('button[type=submit]', f);
  if (submit.disabled) return;
  const originalLabel = submit.textContent;
  submit.disabled = true;
  submit.dataset.busy = 'true';
  submit.textContent = 'Updating password…';
  try {
    const r = await request('auth.resetConfirm', {
      challengeId: f.dataset.challengeId,
      otp: f.elements.otp.value,
      newPassword: f.elements.newPassword.value,
    });
    if (r?.status !== 'UPDATED') throw new Error();
    if (!f.closest('dialog[open]')) return;
    portal('login');
    toast('Password updated. Sign in again.');
  } catch {
    $('.feedback', f).textContent = 'Unable to reset your password. Check the code or request a new one.';
  } finally {
    submit.disabled = false;
    delete submit.dataset.busy;
    submit.textContent = originalLabel;
  }
};
