import { mountRecords } from './records.js';
import { request } from './gateway.js';
import { getCachedProfile, peekProfile } from './home-sections.js';
import { syncProfileSummary } from './member.js';
import { collectQuestions, openGameEditor, questionCard } from './minigames.js';
import {
  actions,
  forms,
  modal,
  btn,
  field,
  form,
  toast,
  esc,
  $,
  icon,
  assignIds,
  paint,
  showUnavailable,
} from './ui.js';

let policiesCache = null;
document.addEventListener('sessionchange', () => {
  policiesCache = null;
});

function bind(key, op, submit, payload = (f) => new FormData(f)) {
  forms[key] = async (f) => {
    const button = $('button[type=submit]', f);
    if (button.disabled) return;

    const output = $('.feedback', f);
    output.textContent = 'Working…';
    button.disabled = true;
    button.dataset.busy = 'true';
    try {
      const result = await request(op, payload(f));
      if (!f.isConnected || f.closest('dialog:not([open])')) return;
      output.textContent = '';
      if (result?.status === 'SIGN_IN_REQUIRED') return actions.auth('login');
      submit(result, f);
    } catch (err) {
      output.textContent = err?.reason || err?.message || 'Unable to confirm the request. Check your records before retrying.';
    } finally {
      button.disabled = false;
      delete button.dataset.busy;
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
    if (f.dataset.form === 'profile') document.dispatchEvent(new Event('profilechange'));
    if (f.dataset.form === 'policies') policiesCache = null;
    hydrateForms(true);
  }
  if (['policies', 'moderator', 'voucher', 'achievement', 'wheel', 'publishGame'].includes(f.dataset.form)) {
    document.dispatchEvent(new Event('recordschange'));
    mountRecords();
  }
  toast(message);
};
bind(
  'moderator',
  'accounts.invite',
  (r, f) => {
    if (r?.status !== 'INVITED') throw new Error();
    f.closest('dialog')?.close();
    document.dispatchEvent(new Event('recordschange'));
    mountRecords();
    const copyText = `Email: ${r.email}\nUsername: ${r.username}\nTemporary password: ${r.tempPassword}\nSign in at Concordia and confirm the 6-digit email OTP.`;
    const d = modal(
      'Moderator invited',
      `<p style="margin:0 0 10px">An invitation email has been sent to <strong>${esc(r.email)}</strong>. They can sign in right away using these credentials + email 2FA code:</p>
       <pre class="inspect-text-pre" style="margin:0 0 12px">${esc(copyText)}</pre>
       <div class="row" style="justify-content:flex-end;gap:8px">${btn('Copy credentials', 'copyModCreds', '', 'primary')}</div>`,
    );
    $('[data-do=copyModCreds]', d).onclick = async () => {
      try {
        await navigator.clipboard.writeText(copyText);
        toast('Credentials copied.');
      } catch {
        toast('Could not copy automatically.');
      }
    };
  },
);
for (const [name, op, status, message] of [
  ['profile', 'profile.update', 'SAVED', 'Profile updated.'],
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
  document.dispatchEvent(new Event('recordschange'));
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
  button.dataset.busy = 'true';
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
    if (addBtn) addBtn.innerHTML = icon('plus', 15) + ' Add question';
    assignIds(container);
    paint();
    toast('Manual draft saved.');
    document.dispatchEvent(new Event('recordschange'));
    mountRecords();
    openGameEditor(result);
  } catch (err) {
    if (f.isConnected)
      output.textContent =
        err?.reason || err?.message || 'Unable to save manual draft. Check your entries and try again.';
  } finally {
    button.disabled = false;
    delete button.dataset.busy;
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
  (f) => {
    const np = f.elements.newPassword.value;
    const cp = f.elements.confirmPassword?.value;
    if (cp != null && np !== cp) throw Error('New password and confirmation do not match.');
    if (np.length < 8 || !/[A-Z]/.test(np) || !/[a-z]/.test(np) || !/[0-9]/.test(np))
      throw Error('Password must be 8–128 characters and include uppercase, lowercase, and a number.');
    return { currentPassword: f.elements.currentPassword.value, newPassword: np };
  },
);
bind('changeOtp', 'profile.passwordConfirm', (r) => {
  if (r.status !== 'UPDATED') throw Error();
  actions.signOut();
});
function applyFormData(form, fields, profile, data) {
  for (const el of fields) {
    if (el.name && el.type !== 'file' && Object.hasOwn(data, el.name)) el.value = data[el.name] ?? '';
    el.disabled = false;
  }
  form.querySelector('[name=version]')?.remove();
  const version = document.createElement('input');
  version.type = 'hidden';
  version.name = 'version';
  version.value = data.version;
  form.append(version);
  if (profile) {
    syncProfileSummary(data);
    if (data.avatarUrl && $('[data-preview=avatarFile]', form)) {
      const avatar = $('[data-preview=avatarFile]', form);
      avatar.src = data.avatarUrl;
      avatar.hidden = false;
    }
  }
}

export async function hydrateForms(force = false) {
  const form = $('[data-form=profile],[data-form=policies]');
  if (!form) return;
  const profile = form.dataset.form === 'profile';
  const fields = Array.from(form.elements);
  const msg = $('.feedback', form);
  const cached = !force ? (profile ? peekProfile() : policiesCache) : null;
  if (cached && cached.version != null) {
    applyFormData(form, fields, profile, cached);
    msg.textContent = '';
    if (!profile) {
      request('policies.get', {})
        .then((fresh) => {
          if (!fresh || fresh.version == null) return;
          policiesCache = fresh;
          if (form.isConnected && JSON.stringify(fresh) !== JSON.stringify(cached)) {
            applyFormData(form, fields, false, fresh);
          }
        })
        .catch(() => {});
    }
    return;
  }
  fields.forEach((el) => (el.disabled = true));
  msg.textContent = 'Loading…';
  try {
    const data = profile ? await getCachedProfile(force) : await request('policies.get', {});
    if (!form.isConnected) return;
    if (!data || data.version == null) throw new Error();
    if (!profile) policiesCache = data;
    applyFormData(form, fields, profile, data);
    msg.textContent = '';
  } catch {
    msg.textContent = 'Current values unavailable. ';
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.textContent = 'Retry';
    retry.onclick = () => hydrateForms(true);
    msg.append(retry);
  }
}
