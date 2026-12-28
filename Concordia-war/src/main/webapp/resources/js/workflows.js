import { mountRecords } from './records.js';
import { request } from './gateway.js';
import { collectQuestions, openGameEditor, questionCard } from './minigames.js';
import { actions, forms, modal, btn, field, form, toast, esc, $, assignIds, paint, showUnavailable } from './ui.js';

function bind(key, op, submit, payload = (f) => new FormData(f)) {
  forms[key] = async (f) => {
    const button = $('button[type=submit]', f);
    if (button.disabled) return;

    const output = $('.feedback', f);
    output.textContent = 'Working…';
    button.disabled = true;
    try {
      const result = await request(op, payload(f));
      if (!f.isConnected || f.closest('dialog:not([open])')) return;
      output.textContent = '';
      if (result?.status === 'SIGN_IN_REQUIRED') return actions.auth('login');
      submit(result, f);
    } catch {
      output.textContent = 'Unable to confirm the request. Check your records before retrying.';
    } finally {
      button.disabled = false;
    }
  };
}
const saved = (status, message) => (r, f) => {
  if (r?.status !== status) throw new Error();
  f.closest('dialog')?.close();
  if (f.dataset.form === 'review') {
    $('dialog.event-sheet[open]')?.close();
    $('dialog[open] [data-do=ticketReview]')?.remove();
  }
  if (['profile', 'policies'].includes(f.dataset.form)) {
    f.querySelector('[name=version]')?.remove();
    hydrateForms();
  }
  if (['policies', 'moderator', 'voucher', 'achievement', 'wheel', 'publishGame'].includes(f.dataset.form))
    mountRecords();
  toast(message);
};
for (const [name, op, status, message] of [
  ['profile', 'profile.update', 'SAVED', 'Profile updated.'],
  ['moderator', 'accounts.invite', 'INVITED', 'Moderator invitation sent.'],
  ['policies', 'policies.save', 'SAVED', 'Policies saved.'],
  ['achievement', 'milestones.save', 'SAVED', 'Milestone saved.'],
  ['voucher', 'offers.create', 'CREATED', 'Offer created.'],
  ['review', 'reviews.submit', 'CREATED', 'Review submitted.'],
])
  bind(name, op, saved(status, message), (f) => {
    const body = new FormData(f);
    if (name === 'achievement') body.set('status', 'DRAFT');
    if (name === 'voucher') {
      if (+body.get('budget') <= 0 || +body.get('stockQuantity') <= 0) throw Error();
      body.set('isActive', 'false');
      body.set('status', 'DRAFT');
    }
    if (name === 'policies') {
      const effective = body.get('effectiveAt') + ':00+07:00';
      if (!(Date.parse(effective) > Date.now())) throw Error();
      body.set('effectiveAt', effective);
    }
    for (const toggle of f.querySelectorAll('input[type=checkbox]'))
      body.set(toggle.name, String(toggle.checked));
    if (!body.get('avatarFile')?.size) body.delete('avatarFile');
    return body;
  });

bind('wheel', 'games.saveWheel', saved('SAVED', 'Wheel saved.'), (f) => {
  const segments = [...f.querySelectorAll('#slices fieldset')].map((row) => ({
    label: $('[name=label]', row).value.trim(),
    colorHex: $('[name=colorHex]', row).value,
    coinReward: Number($('[name=coinReward]', row).value),
    basisPoints: Math.round(Number($('[name=probability]', row).value) * 100),
  }));
  if (
    segments.some((r) => r.coinReward > 10 || r.coinReward < 0) ||
    segments.reduce((sum, row) => sum + row.basisPoints, 0) !== 10000
  )
    throw new Error();
  return { segments, status: 'DRAFT' };
});
bind('generateGame', 'games.generate', (result) => {
  if (
    !result?.previewId ||
    !Array.isArray(result.questions) ||
    !result.questions.length ||
    result.questions.some(
      (q) => typeof q?.prompt !== 'string' || !q.prompt.trim() || !String(q.answer ?? '').trim(),
    )
  )
    throw new Error();
  mountRecords();
  openGameEditor(result);
});
forms.manualGame = async (f) => {
  const button = $('button[type=submit]', f);
  if (button.disabled) return;
  const output = $('.feedback', f);
  const container = $('.question-editor', f);
  const quiz = f.elements.manualGameType.value === '0';
  let questions;
  try {
    questions = collectQuestions(container, quiz);
  } catch (err) {
    output.textContent = err.message;
    return;
  }
  output.textContent = 'Saving draft…';
  button.disabled = true;
  try {
    const result = await request('games.manual', {
      gameType: quiz ? '0' : '1',
      title: f.elements.title.value.trim(),
      maxRewardCoins: Number(f.elements.maxRewardCoins.value),
      questions,
    });
    if (!f.isConnected) return;
    if (!result?.previewId || !Array.isArray(result.questions) || !result.questions.length) throw new Error();
    output.textContent = '';
    f.reset();
    container.dataset.quiz = '1';
    container.innerHTML = questionCard(true, 0);
    const addBtn = $('[data-do=addQuestion]', f);
    if (addBtn) addBtn.textContent = 'Add question';
    assignIds(container);
    paint();
    toast('Manual draft saved.');
    mountRecords();
    openGameEditor(result);
  } catch {
    if (f.isConnected) output.textContent = 'Unable to save manual draft. Check your entries and try again.';
  } finally {
    button.disabled = false;
  }
};
bind('publishGame', 'games.publish', saved('PUBLISHED', 'Game published.'));
bind('generateEvent', 'events.describe', (r, f) => {
  if (!r?.description?.trim()) throw new Error();
  const d = modal(
    'Review description',
    '<p>' + esc(r.description) + '</p>' + btn('Use description', 'useText', '', 'primary'),
  );
  $('[data-do=useText]', d).onclick = () => {
    const target = $('[data-form=event] [name=description]');
    target.value = r.description;
    target.dispatchEvent(new Event('input', { bubbles: true }));
    d.close();
    f.closest('dialog').close();
    target.focus();
  };
});
bind(
  'password',
  'profile.passwordChallenge',
  (result, f) => {
    if (result?.status !== 'OTP_REQUIRED' || !result.challengeId) throw new Error();
    f.reset();
    modal(
      'Confirm password change',
      form(
        'changeOtp',
        '<input type="hidden" name="challengeId" value="' +
          esc(result.challengeId) +
          '">' +
          field(
            'Email verification code',
            'otp',
            '',
            'text',
            'required inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}"',
          ),
        'Confirm change',
      ),
    );
  },
  (f) => ({ currentPassword: f.elements.currentPassword.value, newPassword: f.elements.newPassword.value }),
);
bind('changeOtp', 'profile.passwordConfirm', (r) => {
  if (r.status !== 'UPDATED') throw Error();
  actions.signOut();
});
export async function hydrateForms() {
  const form = $('[data-form=profile],[data-form=policies]');
  if (!form) return;
  const profile = form.dataset.form === 'profile';
  const fields = Array.from(form.elements);
  fields.forEach((el) => (el.disabled = true));
  const msg = $('.feedback', form);
  msg.textContent = 'Loading…';
  try {
    const data = await request(profile ? 'profile.get' : 'policies.get', {});
    if (!form.isConnected) return;
    if (!data || data.version == null) throw new Error();
    for (const el of fields) {
      if (el.name && el.type !== 'file' && Object.hasOwn(data, el.name)) el.value = data[el.name] ?? '';
      el.disabled = false;
    }
    const version = document.createElement('input');
    version.type = 'hidden';
    version.name = 'version';
    version.value = data.version;
    form.append(version);
    if (profile && data.avatarUrl && $('[data-preview=avatarFile]', form)) {
      const avatar = $('[data-preview=avatarFile]', form);
      avatar.src = data.avatarUrl;
      avatar.hidden = false;
    }
    msg.textContent = '';
  } catch {
    msg.textContent = 'Current values unavailable. ';
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.textContent = 'Retry';
    retry.onclick = hydrateForms;
    msg.append(retry);
  }
}
