import { supportsRequests } from './data.js';
import { draftTools, draftId, setDraftId, readDraft } from './drafts.js';
import { request, eventPayload } from './gateway.js';
import { getCachedProfile, getCachedRewards } from './home-sections.js';
import { categoryField } from './categories.js';
import {
  pageHeader,
  actions,
  changes,
  btn,
  forms,
  close,
  toast,
  icon,
  img,
  modal,
  field,
  select,
  form,
  toggle,
  area,
  $,
  $$,
  esc,
} from './ui.js';
import { subjects } from './data.js';
import './poster.js';
const dateValue = (date) => new Date(+date + 7 * 3600000).toISOString().slice(0, 16);
export function creator() {
  const start = new Date();
  start.setUTCHours(start.getUTCHours() + 2, 0, 0, 0);
  const controls =
    btn(icon('eye') + ' Preview', 'previewDraft') +
    btn(icon('image-down') + ' Export poster', 'posterStudio');
  return `${pageHeader('Create event', 'Step 1 of 2 · Complete the details, then review before submitting.', controls)}
 <form method="post" class="composer" data-form="event">
 <div class="cover-tools">
 <div class="draft-art">${img(2)}<small>CONCORDIA</small><strong id="printTitle">Event name</strong><span id="printDate"></span></div>
 <div class="cover-editor"><h2>Event cover</h2><div class="swatches">${[0, 1, 2, 3, 4, 6].map((i) => btn(img(subjects[i][0]), 'coverChoice', i, '', `aria-label="Cover ${subjects[i][1]}" aria-pressed="${!i}"`)).join('')}</div>
 <input name="coverKey" type="hidden" value="2">
 <input name="priceLocked" type="hidden"><input name="revisionId" type="hidden"><input name="revisionVersion" type="hidden">
 <label class="file-choice">${icon('image-plus')} Upload cover image<input type="file" name="bannerFile" accept="image/jpeg,image/png,image/webp"></label>
</div></div>
<div class="write-event stack">${draftTools()}
 <fieldset class="stack"><legend>Event details</legend><label>Event name<input name="title" aria-label="Event name" placeholder="Give your event a clear title" required maxlength="150"></label>
 ${categoryField()}</fieldset>
 <fieldset class="dates"><legend>Date and time</legend>${field('Starts', 'startDate', dateValue(start), 'datetime-local')}${field('Ends', 'endDate', dateValue(+start + 3600000), 'datetime-local')}<small>${icon('globe', 15)} Vietnam time · GMT+7</small></fieldset>
 <fieldset class="stack"><legend>Sale and admission windows</legend><details class="optional-windows"><summary>Configure custom sale &amp; door windows <span>(optional)</span></summary><div class="dates">${[
   ['Sale opens', 'saleStart'],
   ['Sale closes', 'saleEnd'],
   ['Doors open', 'checkinStart'],
   ['Admission closes', 'checkinEnd'],
 ]
   .map(([title, key]) => field(title, key, '', 'datetime-local', ''))
   .join('')}</div></details></fieldset>
 <fieldset class="stack"><legend>Location and description</legend>${field('Venue', 'venue', '', 'text', 'required maxlength="200" placeholder="Venue name and address"')}
 ${toggle('Reveal address only after booking', 'hideVenue')}
 <div class="description-field">${area('About', 'description', '', 'required placeholder="What can guests expect?"')}${btn(icon('wand-sparkles', 16) + ' Write with AI', 'idea', '', 'plain')}</div>
 </fieldset><fieldset class="stack"><legend>Tickets</legend>
 <div class="grid">${select('Ticket type', 'pricingType', ['Free', 'Paid'])}${field('Capacity', 'maxCapacity', '', 'number', 'required min="1" placeholder="Guests"')}</div>
 <div class="admission-options">${toggle('Open a waitlist when full', 'waitlistEnabled')}${toggle('Require organizer approval', 'requiresApproval')}</div>
 <div class="grid" id="paid" hidden><p id="paid-status">Paid hosts must be verified by Management before submission.</p>${field('Ticket price (simulated USD)', 'ticketPrice', '', 'number', 'disabled required min="0.01" step="0.01"')}${select('Platform fee voucher', 'userVoucherId', ['None'], 0, 'disabled')}</div>
 </fieldset>${area('Ticket and refund terms', 'terms', '', 'maxlength="1500"')}
 ${btn('Save draft', 'saveDraft')}<button type="submit" class="primary">Review event ${icon('arrow-up-right')}</button><p class="feedback" role="status"></p></div> </form>`;
}
const draft = () => $('[data-form=event]').elements;
function setCover(src) {
  $('.draft-art img').src = src;
  $$('[data-do=coverChoice]').forEach((b) =>
    b.setAttribute('aria-pressed', String(src === 'resources/assets/' + subjects[b.dataset.id][0] + '.jpg')),
  );
}
actions.coverChoice = (i) => {
  draft().bannerFile.value = '';
  draft().coverKey.value = subjects[i][0];
  delete draft().title.form.dataset.submissionId;
  $('.draft-status').textContent = 'Unsaved changes on this device';
  setCover('resources/assets/' + subjects[i][0] + '.jpg');
};
changes.bannerFile = (input) => {
  const file = input.files[0];
  if (!file) return;
  if (file.size > 3 * 1024 * 1024) {
    input.setCustomValidity('Choose an image no larger than 3 MiB.');
    input.reportValidity();
    return;
  }
  const image = new Image(),
    url = URL.createObjectURL(file);
  image.onerror = () => {
    URL.revokeObjectURL(url);
    input.value = '';
    actions.coverChoice(0);
    modal('Invalid image', 'Choose a PNG, JPEG or WebP image.');
  };
  image.onload = () => {
    if (input.isConnected && input.files[0] === file) {
      draft().coverKey.value = '';
      setCover(url);
    } else URL.revokeObjectURL(url);
  };
  image.src = url;
};
changes.pricingType = (b) => {
  const paid = $('#paid');
  paid.hidden = b.value === '0';
  for (const el of paid.querySelectorAll('input,select')) el.disabled = paid.hidden;
};
actions.idea = () =>
  modal(
    'Write with AI',
    form(
      'generateEvent',
      area('What are you planning?', 'idea', '', 'required placeholder="Ideas, timing, guest count…"'),
      'Create draft',
    ),
  );
actions.previewDraft = () => {
  const f = draft();
  modal(
    'Preview',
    `<img class="cover" src="${esc($('.draft-art img').src)}" alt=""><h2>${esc(f.title.value) || 'Event name'}</h2>${f.categoryId.value ? '<small>' + esc(f.categoryId.selectedOptions[0].text) + '</small>' : ''}<p>${esc($('#printDate').textContent)} – ${f.endDate.value ? esc(new Date(f.endDate.value).toLocaleString('en-US', { dateStyle: 'long', timeStyle: 'short' })) : 'End time not set'}</p><b>${f.hideVenue.checked ? 'Private location' : esc(f.venue.value) || 'Venue to be announced'}</b><p>${esc(f.description.value)}</p><b>${+f.pricingType.value ? (f.ticketPrice.value ? Number(f.ticketPrice.value).toLocaleString('en-US') + ' USD' : 'Price not set') : 'Free'} · ${esc(f.maxCapacity.value) || '—'} spots</b>`,
    'drawer',
  );
};
let saved;
document.addEventListener('sessionchange', () => {
  const image = $('.draft-art img');
  for (const url of [image?.src, saved?.src]) if (url?.startsWith('blob:')) URL.revokeObjectURL(url);
  saved = undefined;
  setDraftId(undefined);
});
export function rememberDraft() {
  const el = $('[data-form=event]');
  if (!el) return;
  const src = $('.draft-art img').getAttribute('src');
  if (saved?.src.startsWith('blob:') && saved.src !== src) URL.revokeObjectURL(saved.src);
  saved = { values: new FormData(el), src, id: draftId() };
}
export function mountCreator() {
  const f = draft();
  if (!supportsRequests) {
    $('.admission-options', f.title.form)?.remove();
  }
  if (
    location.hash.startsWith('#/host/edit/') &&
    encodeURIComponent(saved?.values.get('revisionId') || '') !== location.hash.split('/')[3]
  ) {
    $('.member-body').innerHTML =
      '<h1>Revise event</h1><a href="#/member/events">Reopen the current revision from My events</a>';
    return;
  }
  if (!location.hash.startsWith('#/host/edit/') && saved?.values.get('revisionId')) saved = undefined;
  setDraftId(saved?.id);
  f.startDate.min = dateValue(Date.now());
  getCachedProfile()
    .then((p) => {
      if (!f.title.isConnected) return;
      f.title.form.dataset.eligible = String(p.paidHostVerified === true && !p.salesRestricted);
      f.title.form.dataset.restricted = String(!!p.salesRestricted);
      $('#paid-status').textContent = p.salesRestricted
        ? 'Sales are restricted. Contact support.'
        : p.paidHostVerified
          ? 'Paid host verified.'
          : 'Verification required before paid submission.';
    })
    .catch(() => {
      if (f.title.isConnected)
        $('#paid-status').textContent = 'Verification unavailable. Save a draft and retry.';
    });
  {
    const selected = saved?.values.get('userVoucherId');
    getCachedRewards()
      .then((r) => {
        const picker = f.userVoucherId;
        if (!picker?.isConnected) return;
        for (const item of r.vouchers) {
          if (
            item.status === 'UNUSED' &&
            item.type === 'HOST_FEE' &&
            item.id &&
            (!item.expiresAt || Date.parse(item.expiresAt) > Date.now())
          )
            picker.add(new Option(item.name, item.id, false, String(item.id) === selected));
        }
      })
      .catch(() => {
        if (f.userVoucherId?.isConnected) f.userVoucherId.options[0].text = 'None · vouchers unavailable';
      });
  }
  if (saved) {
    for (const [k, v] of saved.values) {
      if (k === 'bannerFile') {
        if (v.size) {
          const dt = new DataTransfer();
          dt.items.add(v);
          f[k].files = dt.files;
        }
      } else if (!f.namedItem(k)) continue;
      else if (f[k].type === 'checkbox') f[k].checked = true;
      else f[k].value = v;
    }
    if (!f.categoryId.value) {
      f.categoryId.value = '';
      if (saved.values.get('categoryId')) toast('Choose an active category before submitting.');
    }
    setCover(saved.src);
    changes.pricingType(f.pricingType);
    if (f.revisionId.value) {
      $('.page-create h1').textContent = 'Revise event';
      if (f.priceLocked.value === 'true') {
        f.ticketPrice.readOnly = true;
        f.pricingType.onchange = () => {
          f.pricingType.value = saved.values.get('pricingType');
          changes.pricingType(f.pricingType);
        };
      }
    }
  }
  f.title.form.addEventListener('input', () => {
    delete f.title.form.dataset.submissionId;
    $('.draft-status').textContent = 'Unsaved changes on this device';
  });
  function update() {
    $('#printTitle').textContent = f.title.value || 'Event name';
    $('#printDate').textContent = f.startDate.value
      ? new Date(f.startDate.value).toLocaleString('en-US', { dateStyle: 'long', timeStyle: 'short' })
      : '';
  }
  f.title.oninput = update;
  f.startDate.oninput = () => {
    if (f.startDate.value && f.endDate.value <= f.startDate.value)
      f.endDate.value = dateValue(Date.parse(f.startDate.value + '+07:00') + 3600000);
    update();
  };
  update();
}
export { eventTools as ops, eventTools as attendees } from './operations.js';
actions.loadDraft = async (id, button) => {
  try {
    const record = id === 'new' ? null : await readDraft(id);
    if (!button.isConnected) return;
    if (id !== 'new' && !record) return toast('Draft no longer available.');
    openEditor(record);
  } catch {
    toast('Unable to open this draft.');
  }
};
function openEditor(record) {
  const old = $('.draft-art img')?.getAttribute('src') || saved?.src;
  const data = record?.data;
  const values = new FormData();
  if (data) for (const [key, value] of Object.entries(data)) values.set(key, value);
  const src = data?.bannerFile?.size
    ? URL.createObjectURL(data.bannerFile)
    : data?.coverKey?.startsWith('media/')
      ? data.coverKey
      : 'resources/assets/' + (data?.coverKey || '2') + '.jpg';
  const form = $('[data-form=event]');
  // Prevent the route teardown from overwriting the newly selected record.
  if (form) form.remove();
  if (old?.startsWith('blob:')) URL.revokeObjectURL(old);
  saved = data ? { values, src, id: record.id } : undefined;
  setDraftId(record?.id);
  if (form) actions.render();
  else
    actions.navigate(data?.revisionId ? 'host/edit/' + encodeURIComponent(data.revisionId) : 'member/create');
}
actions.reviseEvent = async (id, button) => {
  if (button.disabled) return;
  button.disabled = true;
  button.dataset.busy = 'true';
  try {
    const r = await request('hosting.revision', { eventId: id });
    if (!button.isConnected) return;
    if (String(r.id) !== id || !(r.status === 'CHANGES_REQUESTED' || r.canEdit === true) || r.version == null)
      throw new Error();
    const data = {
      revisionId: id,
      revisionVersion: r.version,
      title: r.title,
      description: r.description,
      venue: r.venue,
      categoryId: r.categoryId,
      startDate: dateValue(Date.parse(r.startDate)),
      endDate: dateValue(Date.parse(r.endDate)),
      maxCapacity: r.maxCapacity,
      pricingType: r.pricingType === 'PAID' ? '1' : '0',
      ticketPrice: r.ticketPrice || '',
      coverKey: r.bannerUrl?.startsWith('media/')
        ? r.bannerUrl
        : r.bannerUrl?.match(/(\d+)\.jpg$/)?.[1] || '2',
    };
    for (const field of ['waitlistEnabled', 'requiresApproval']) if (r[field]) data[field] = 'on';
    if (r.isOwner === false) throw Error();
    if (r.salesCount > 0) data.priceLocked = 'true';
    for (const key of ['saleStart', 'saleEnd', 'checkinStart', 'checkinEnd'])
      if (r[key]) data[key] = dateValue(Date.parse(r[key]));
    data.terms = r.terms || '';
    if (r.hideVenue) data.hideVenue = 'on';
    if (r.bannerFile instanceof File) data.bannerFile = r.bannerFile;
    if (!data.coverKey && !data.bannerFile) throw new Error();
    const dialog = modal(
      'Revise event',
      `<p>${esc(r.note)}</p><p>Opening this event replaces unsaved changes in the editor.</p><button type="button" class="primary">Open editor</button>`,
    );
    $('button.primary', dialog).onclick = () => openEditor({ data });
  } catch {
    toast('Could not open this revision. Refresh the event status.');
  } finally {
    button.disabled = false;
    delete button.dataset.busy;
  }
};
forms.event = (form) => {
  const body = eventPayload(form);
  if (!form.dataset.submissionId)
    form.dataset.submissionId = Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
  body.set('submissionId', form.dataset.submissionId);
  const event = JSON.parse(body.get('event'));
  if (form.dataset.restricted === 'true' || (event.ticketPrice && form.dataset.eligible !== 'true')) {
    $('.feedback', form).textContent =
      'Sales unavailable. Check host verification and restrictions or save a draft.';
    return;
  }
  const fields = form.elements;
  if (
    event.revisionId &&
    fields.priceLocked.value === 'true' &&
    (+fields.ticketPrice.value !== Number(saved?.values.get('ticketPrice')) ||
      fields.pricingType.value !== saved?.values.get('pricingType'))
  ) {
    $('.feedback', form).textContent = 'The price is locked after the first sale.';
    return;
  }
  if (
    (event.saleStart && event.saleEnd && event.saleStart >= event.saleEnd) ||
    (event.checkinStart && event.checkinEnd && event.checkinStart >= event.checkinEnd) ||
    event.checkinEnd > event.endDate ||
    event.saleEnd > event.endDate
  ) {
    $('.feedback', form).textContent =
      'Check the opening and closing times. Windows must close by the end of the event.';
    return;
  }
  const time = (value) =>
    new Date(value).toLocaleString('en-US', {
      timeZone: 'Asia/Ho_Chi_Minh',
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  const rows = [
    ['Name', event.title, 'title'],
    ['Category', fields.categoryId.selectedOptions[0].text, 'categoryId'],
    ['Starts (GMT+7)', time(event.startDate), 'startDate'],
    ['Ends (GMT+7)', time(event.endDate), 'endDate'],
    ...['saleStart', 'saleEnd', 'checkinStart', 'checkinEnd']
      .filter((k) => event[k])
      .map((k) => [k.replace(/[A-Z]/g, (m) => ' ' + m.toLowerCase()), time(event[k]), k]),
    ['Terms', event.terms || 'Platform terms', 'terms'],
    ['Venue', event.venue + (event.hideVenue ? ' (private until booking)' : ' (public)'), 'venue'],
    ['Description', event.description, 'description'],
    [
      'Admission',
      event.ticketPrice ? event.ticketPrice.toLocaleString('en-US') + ' USD' : 'Free',
      'pricingType',
    ],
    ...(event.userVoucherId
      ? [['Fee voucher', fields.userVoucherId.selectedOptions[0].text, 'userVoucherId']]
      : []),
    ['Capacity', event.maxCapacity + ' guests', 'maxCapacity'],
    ...(supportsRequests
      ? [
          ['When full', event.waitlistEnabled ? 'Open waitlist' : 'Close registration', 'waitlistEnabled'],
          ['Approval', event.requiresApproval ? 'Organizer review' : 'Automatic', 'requiresApproval'],
        ]
      : []),
  ];
  const dialog = modal(
    'Step 2 of 2 · Review event',
    `<div class="review-lines">${rows
      .map(
        ([label, value, key]) =>
          `<section><small>${label}</small><strong>${esc(value)}</strong>${btn('Edit', 'editField', key, 'plain', `aria-label="Edit ${label}"`)}</section>`,
      )
      .join('')}</div>
    <p>${'Confirm all details. Paid events require a verified host and approval. Eligible free events can publish immediately. Terms lock at submission.'}</p>
    <div class="modal-actions"><button class="primary" type="button">${'Submit for review'}</button>${btn('Save draft', 'saveDraft')}${btn('Back to editing', 'close', '', 'plain')}</div><p class="feedback" role="status"></p>`,
  );
  const button = $('.modal-actions button.primary', dialog);
  button.onclick = async () => {
    if (button.disabled || !form.reportValidity()) return;
    button.disabled = true;
    button.dataset.busy = 'true';
    try {
      const response = await request(event.revisionId ? 'events.resubmit' : 'events.submit', body);
      if (
        !response?.id ||
        (event.revisionId && String(response.id) !== event.revisionId) ||
        !['PENDING_REVIEW', ...(event.ticketPrice ? [] : ['PUBLISHED'])].includes(response.status)
      )
        throw new Error();
      if (dialog.open) dialog.close();
      document.dispatchEvent(new Event('hostingchange'));
      if (form.isConnected) {
        form.remove();
        saved = undefined;
        setDraftId(undefined);
        actions.navigate('member/events');
      }
      toast(response.status === 'PUBLISHED' ? 'Event published.' : 'Event sent for review.');
    } catch (error) {
      $('.feedback', dialog).textContent =
        error.reason || 'Submission could not be confirmed. Check Hosting before trying again.';
      button.disabled = false;
    } finally {
      delete button.dataset.busy;
    }
  };
};
actions.editField = (key) => {
  close();
  draft()[key].focus();
};
