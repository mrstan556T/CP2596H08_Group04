import { supportsRequests, retryCatalog } from './data.js';
import { draftTools, draftId, setDraftId, readDraft, syncDraftCount } from './drafts.js';
import { request, eventPayload } from './gateway.js';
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
import { cmsCanvasHtml, cmsInspectorHtml, mountCms, renderCmsReadOnly } from './cms.js';
import { openMapPicker, mountInlineMiniMap, geocodePlace } from './map-picker.js';
import { eventAiPanelHtml, toggleEventAiPanel } from './event-ai.js';
const dateValue = (date) => new Date(+date + 7 * 3600000).toISOString().slice(0, 16);
const normalizeHexColor = (val, fallback = '#111111') => {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed;
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed))
    return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`;
  return fallback;
};
const getContrastColor = (hex) => {
  const clean = normalizeHexColor(hex).slice(1);
  const r = parseInt(clean.substring(0, 2), 16);
  const g = parseInt(clean.substring(2, 4), 16);
  const b = parseInt(clean.substring(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 155 ? '#0f172a' : '#ffffff';
};
const formatShortDate = (value) =>
  new Date(value).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
const formatWindow = (openVal, closeVal, fallbackText) => {
  if (openVal && closeVal) return `${formatShortDate(openVal)} – ${formatShortDate(closeVal)}`;
  if (openVal) return `From ${formatShortDate(openVal)}`;
  if (closeVal) return `Until ${formatShortDate(closeVal)}`;
  return fallbackText;
};
export function creator() {
  const start = new Date();
  start.setUTCHours(start.getUTCHours() + 2, 0, 0, 0);
  const controls =
    btn('Drafts', 'openDrafts', '', 'header-draft-btn', 'data-drafts-trigger') +
    btn(icon('sparkles', 14) + ' Create with AI', 'openEventAi', '', 'header-ai-btn') +
    btn('Save draft', 'saveDraft', '', 'header-draft-btn') +
    btn('Publish event', 'publishDirect', '', 'header-publish-btn');
  return `${pageHeader('Create event', 'Step 1 of 2 · Complete the details, then review before submitting.', controls)}
 <form method="post" class="composer" data-form="event">
 <div class="hero-stage-col">
  <section class="event-hero" id="eventHero" aria-label="Event hero preview">
   <div class="event-hero-bar">
    <span id="heroModeBadge">Create event</span>
    <span class="event-hero-category" id="printCategory">Category</span>
   </div>
   <div class="draft-art event-hero-banner">${img(2)}</div>
   <div class="event-hero-body">
    <div class="event-hero-meta">
     <span class="event-hero-meta-item">${icon('calendar', 15)}<span id="printDate"></span></span>
     <span class="event-hero-meta-item">${icon('map-pin', 15)}<span id="printVenue">Venue to be announced</span></span>
    </div>
    <strong id="printTitle">Event name</strong>
    <p id="printDescription" class="event-hero-desc">Short event summary will appear here.</p>
   </div>
   <div class="event-hero-stats">
    <div class="event-hero-stat">
     ${icon('ticket', 18)}
     <div><small>Admission</small><strong id="printAdmission">Free</strong></div>
    </div>
    <div class="event-hero-stat">
     ${icon('users', 18)}
     <div><small>Capacity</small><strong id="printCapacity">Not set</strong></div>
    </div>
    <div class="event-hero-stat">
     ${icon('clock', 18)}
     <div><small>Ticket sales</small><strong id="printSalesWindow">Immediate – Event start</strong></div>
    </div>
    <div class="event-hero-stat">
     ${icon('qr-code', 18)}
     <div><small>Check-in</small><strong id="printCheckinWindow">1h before – Event end</strong></div>
    </div>
   </div>
  </section>
  ${cmsCanvasHtml()}
  <input name="contentBlocks" type="hidden" value="[]">
 </div>
 <div class="sidebar-col">
  ${eventAiPanelHtml()}
  <div class="write-event stack">
  <div class="toolbar-head">
   <h2 class="toolbar-title">Event settings</h2>
  </div>
  <fieldset class="stack cover-editor"><legend>Hero appearance</legend>
   <div class="swatches">${[0, 1, 2, 3, 4, 6].map((i) => btn(img(subjects[i][0]), 'coverChoice', i, '', `aria-label="Cover ${subjects[i][1]}" aria-pressed="${!i}"`)).join('')}</div>
   <input name="coverKey" type="hidden" value="2">
   <input name="bannerUrl" type="hidden" value="">
   <input name="priceLocked" type="hidden"><input name="revisionId" type="hidden"><input name="revisionVersion" type="hidden">
   <label class="file-choice">${icon('image-plus', 15)} Upload banner<input type="file" name="bannerFile" accept="image/jpeg,image/png,image/webp"></label>
  </fieldset>
  <fieldset class="stack"><legend>Event details</legend>${field('Event name', 'title', '', 'text', 'placeholder="Event name" required maxlength="150"')}
  <div class="details-row">${categoryField()}<label class="theme-color-field"><span>Theme color</span><span class="theme-color-control"><input type="color" data-color-picker="themeColor" value="#111111" aria-label="Pick hero theme color"><input type="text" name="themeColor" value="#111111" maxlength="7" placeholder="#111111" aria-label="Hero theme hex color"></span></label></div></fieldset>
  <fieldset class="dates"><legend>Date and time</legend>${field('Starts', 'startDate', dateValue(start), 'datetime-local')}${field('Ends', 'endDate', dateValue(+start + 3600000), 'datetime-local')}<small>${icon('globe', 15)} Vietnam time · GMT+7</small></fieldset>
  <fieldset class="dates"><legend>Sale and admission windows</legend>${[
    ['Sale opens', 'saleStart'],
    ['Sale closes', 'saleEnd'],
    ['Doors open', 'checkinStart'],
    ['Admission closes', 'checkinEnd'],
  ]
    .map(([title, key]) => field(title, key, '', 'datetime-local', ''))
    .join('')}</fieldset>
  <fieldset class="stack location-summary"><legend>Location and summary</legend><div class="venue-field-row">${field('Venue', 'venue', '', 'text', 'required maxlength="200" placeholder="Venue name and address"')}${btn(icon('maximize-2', 14) + ' Expand', 'pickMap', '', 'map-pick-btn')}</div>
  <input type="hidden" name="venueLat"><input type="hidden" name="venueLng">
  <div class="inline-map-box" id="venueMiniMap"></div>
  ${toggle('Reveal address only after booking', 'hideVenue')}
  <div class="description-field">${area('Short summary', 'description', '', 'required placeholder="What can guests expect?"')}</div>
  </fieldset>
  <fieldset class="stack"><legend>Tickets</legend>
   <div class="grid">${select('Ticket type', 'pricingType', ['Free', 'Paid'])}${field('Capacity', 'maxCapacity', '', 'number', 'required min="1" placeholder="Guests"')}</div>
   <div class="admission-options">${toggle('Open a waitlist when full', 'waitlistEnabled')}${toggle('Require organizer approval', 'requiresApproval')}</div>
   <div class="grid" id="paid" hidden><p id="paid-status">Paid hosts must be verified by Management before submission.</p>${field('Ticket price, USD', 'ticketPrice', '', 'number', 'disabled required min="0.01" step="0.01"')}${select('Platform fee voucher', 'userVoucherId', ['None'], 0, 'disabled')}</div>
   ${area('Ticket and refund terms', 'terms', '', 'maxlength="1500"')}
  </fieldset>
  <fieldset class="stack cms-sidebar-section"><legend>Content builder</legend>
   ${cmsInspectorHtml()}
  </fieldset>
  <p class="feedback" role="status"></p>
 </div>
 </div></form>`;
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
  if (draft().bannerUrl) draft().bannerUrl.value = '';
  draft().coverKey.value = subjects[i][0];
  delete draft().title.form.dataset.submissionId;
  const status = $('.draft-status');
  if (status) status.textContent = 'Unsaved changes on this device';
  setCover('resources/assets/' + subjects[i][0] + '.jpg');
};
changes.bannerFile = (input) => {
  const file = input.files[0];
  if (!file) return;
  input.setCustomValidity('');
  if (file.size > 10 * 1024 * 1024) {
    input.setCustomValidity('Choose an image no larger than 10 MiB.');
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
      if (draft().bannerUrl) draft().bannerUrl.value = '';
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
actions.pickMap = () => {
  const f = draft();
  if (!f?.venue) return;
  openMapPicker(f.venue, {
    latInput: f.venueLat,
    lngInput: f.venueLng,
    onConfirm: ({ lat, lng }) => {
      const box = $('#venueMiniMap');
      if (box) {
        mountInlineMiniMap(box, {
          lat,
          lng,
          editable: true,
          venueInput: f.venue,
          onPick: (p) => {
            f.venueLat.value = String(p.lat);
            f.venueLng.value = String(p.lng);
            if (p.address) f.venue.value = p.address;
            f.venue.dispatchEvent(new Event('input', { bubbles: true }));
          },
        });
      }
    },
  });
};
actions.openEventAi = () => {
  const formEl = $('[data-form=event]');
  if (!formEl) return;
  toggleEventAiPanel(formEl, (draftData) => {
    const f = formEl.elements;
    const ev = draftData.event || {};
    if (ev.title != null) f.title.value = ev.title;
    if (ev.categoryId && [...f.categoryId.options].some((o) => o.value === ev.categoryId)) {
      f.categoryId.value = ev.categoryId;
    }
    if (ev.themeColor) f.themeColor.value = normalizeHexColor(ev.themeColor);
    if (ev.startDate) f.startDate.value = ev.startDate;
    if (ev.endDate) f.endDate.value = ev.endDate;
    if (ev.saleStart && f.saleStart) f.saleStart.value = ev.saleStart;
    if (ev.saleEnd && f.saleEnd) f.saleEnd.value = ev.saleEnd;
    if (ev.checkinStart && f.checkinStart) f.checkinStart.value = ev.checkinStart;
    if (ev.checkinEnd && f.checkinEnd) f.checkinEnd.value = ev.checkinEnd;
    if (ev.venue != null) f.venue.value = ev.venue;
    if (ev.venue) {
      geocodePlace(ev.venue).then((pos) => {
        if (!pos || !f.venue?.isConnected) return;
        if (f.venueLat) f.venueLat.value = String(pos.lat);
        if (f.venueLng) f.venueLng.value = String(pos.lng);
        const box = formEl.querySelector('#venueMiniMap');
        if (box) {
          mountInlineMiniMap(box, {
            lat: pos.lat,
            lng: pos.lng,
            editable: true,
            venueInput: f.venue,
            onPick: ({ lat, lng, address }) => {
              if (f.venueLat) f.venueLat.value = String(lat);
              if (f.venueLng) f.venueLng.value = String(lng);
              if (address) {
                f.venue.value = address;
                f.venue.dispatchEvent(new Event('input', { bubbles: true }));
              }
            },
          });
        }
      });
    }
    if (ev.description != null) f.description.value = ev.description;
    if (ev.maxCapacity != null) f.maxCapacity.value = String(ev.maxCapacity);
    if (ev.terms != null) f.terms.value = ev.terms;
    if (ev.pricingType != null) {
      f.pricingType.value = String(ev.pricingType);
      changes.pricingType(f.pricingType);
      if (Number(ev.pricingType) === 1 && ev.ticketPrice != null) {
        f.ticketPrice.value = String(ev.ticketPrice);
      }
      if (
        Number(ev.pricingType) === 1 &&
        (formEl.dataset.eligible !== 'true' || formEl.dataset.restricted === 'true')
      ) {
        markFieldError(
          formEl,
          f.pricingType,
          'Paid events require Verified Paid Host status. Switch to Free or verify your host account in My events.',
        );
      }
    }
    if (ev.coverUrl) {
      f.bannerFile.value = '';
      if (ev.coverUrl.startsWith('resources/assets/')) {
        const m = ev.coverUrl.match(/resources\/assets\/(\w+)\.jpg/);
        if (m) f.coverKey.value = m[1];
        if (f.bannerUrl) f.bannerUrl.value = '';
      } else {
        f.coverKey.value = '';
        if (f.bannerUrl) f.bannerUrl.value = ev.coverUrl;
      }
      setCover(ev.coverUrl);
    }
    if (Array.isArray(draftData.blocks)) {
      f.contentBlocks.value = JSON.stringify(draftData.blocks);
      formEl.dispatchEvent(new Event('cms-reload'));
    }
    // Sync custom dropdown labels & live hero preview
    formEl.querySelectorAll('select[name="pricingType"], select[name="categoryId"]').forEach((sel) => {
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    });
    formEl.dispatchEvent(new Event('input', { bubbles: true }));
  });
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
  const bg = normalizeHexColor(f.themeColor?.value);
  const ink = getContrastColor(bg);
  modal(
    'Preview',
    `<div style="background:${bg};color:${ink};border-radius:12px;overflow:hidden;margin-bottom:14px"><img class="cover" src="${esc($('.draft-art img').src)}" alt="" style="border-radius:0;margin:0"><div style="padding:16px 18px"><small style="color:${ink};opacity:0.8">${esc(f.categoryId.value ? f.categoryId.selectedOptions[0].text : 'Category')}</small><h2 style="color:${ink};margin:4px 0 6px">${esc(f.title.value) || 'Event name'}</h2><p style="color:${ink};opacity:0.9;margin:0">${esc($('#printDate').textContent)}${f.endDate.value ? ' – ' + esc(new Date(f.endDate.value).toLocaleString('en-US', { dateStyle: 'long', timeStyle: 'short' })) : ''}</p></div></div><b>${f.hideVenue.checked ? 'Private location' : esc(f.venue.value) || 'Venue to be announced'}</b><p>${esc(f.description.value)}</p><b>${+f.pricingType.value ? (f.ticketPrice.value ? Number(f.ticketPrice.value).toLocaleString('en-US') + ' USD' : 'Price not set') : 'Free'} · ${esc(f.maxCapacity.value) || '—'} spots</b>${renderCmsReadOnly(f.contentBlocks?.value)}`,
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
  request('profile.get', {})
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
    request('rewards.inventory', {})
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
      $('#heroModeBadge').textContent = 'Revise event';
      if (f.priceLocked.value === 'true') {
        f.ticketPrice.readOnly = true;
        f.pricingType.onchange = () => {
          f.pricingType.value = saved.values.get('pricingType');
          changes.pricingType(f.pricingType);
        };
      }
    }
  }
  const colorPicker = $('[data-color-picker=themeColor]', f.title.form);
  if (colorPicker) {
    colorPicker.value = normalizeHexColor(f.themeColor.value);
    colorPicker.oninput = () => {
      f.themeColor.value = colorPicker.value;
      update();
    };
  }
  function update() {
    const hero = $('#eventHero');
    const bg = normalizeHexColor(f.themeColor.value);
    const ink = getContrastColor(bg);
    const accent = ink === '#ffffff' ? '#d4d4d8' : '#52525b';
    if (hero) {
      hero.style.setProperty('--hero-bg', bg);
      hero.style.setProperty('--hero-ink', ink);
      hero.style.setProperty('--hero-accent', accent);
    }
    if (colorPicker && /^#[0-9a-fA-F]{3}$|^#[0-9a-fA-F]{6}$/.test((f.themeColor.value || '').trim())) {
      colorPicker.value = bg;
    }
    $('#printTitle').textContent = f.title.value.trim() || 'Event name';
    $('#printCategory').textContent =
      f.categoryId.value && f.categoryId.selectedOptions[0]
        ? f.categoryId.selectedOptions[0].text
        : 'Category';
    $('#printDate').textContent = f.startDate.value
      ? new Date(f.startDate.value).toLocaleString('en-US', { dateStyle: 'long', timeStyle: 'short' })
      : '';
    $('#printVenue').textContent = f.hideVenue.checked
      ? 'Private location (revealed after booking)'
      : f.venue.value.trim() || 'Venue to be announced';
    $('#printDescription').textContent =
      f.description.value.trim() || 'Short event summary will appear here.';
    $('#printAdmission').textContent = +f.pricingType.value
      ? f.ticketPrice.value
        ? Number(f.ticketPrice.value).toLocaleString('en-US') + ' USD'
        : 'Paid · price not set'
      : 'Free';
    $('#printCapacity').textContent = f.maxCapacity.value ? `${f.maxCapacity.value} guests` : 'Not set';
    $('#printSalesWindow').textContent = formatWindow(
      f.saleStart.value,
      f.saleEnd.value,
      'Immediate – Event start',
    );
    $('#printCheckinWindow').textContent = formatWindow(
      f.checkinStart.value,
      f.checkinEnd.value,
      '1h before – Event end',
    );
  }
  f.title.form.addEventListener('input', (e) => {
    delete f.title.form.dataset.submissionId;
    if (e.target?.classList?.contains('is-invalid')) {
      e.target.classList.remove('is-invalid');
      e.target.closest('label')?.querySelector('.field-error-msg')?.remove();
    }
    const status = $('.draft-status');
    if (status) status.textContent = 'Unsaved changes on this device';
    update();
  });
  f.title.form.addEventListener('change', (e) => {
    if (e.target?.classList?.contains('is-invalid')) {
      e.target.classList.remove('is-invalid');
      e.target.closest('label')?.querySelector('.field-error-msg')?.remove();
    }
    update();
  });
  f.startDate.oninput = () => {
    if (f.startDate.value && f.endDate.value <= f.startDate.value)
      f.endDate.value = dateValue(Date.parse(f.startDate.value + '+07:00') + 3600000);
    update();
  };
  mountCustomSelects(f.title.form);
  const miniMapBox = f.title.form.querySelector('#venueMiniMap');
  if (miniMapBox) {
    mountInlineMiniMap(miniMapBox, {
      lat: f.venueLat?.value,
      lng: f.venueLng?.value,
      editable: true,
      venueInput: f.venue,
      onPick: ({ lat, lng, address }) => {
        if (f.venueLat) f.venueLat.value = String(lat);
        if (f.venueLng) f.venueLng.value = String(lng);
        if (address) {
          f.venue.value = address;
          f.venue.dispatchEvent(new Event('input', { bubbles: true }));
        }
      },
    });
  }
  mountCms(f.title.form, () => {
    delete f.title.form.dataset.submissionId;
    const status = $('.draft-status');
    if (status) status.textContent = 'Unsaved changes on this device';
  });
  update();
  syncDraftCount();
}
let customSelectListenersBound = false;
function mountCustomSelects(root) {
  const selects = root.querySelectorAll('select[name="pricingType"], select[name="categoryId"], select[name="userVoucherId"]');
  const closeAll = (except) => {
    root.querySelectorAll('.cc-select.is-open').forEach((wrap) => {
      if (wrap === except) return;
      wrap.classList.remove('is-open');
      wrap.querySelector('.cc-select-trigger')?.setAttribute('aria-expanded', 'false');
      const menu = wrap.querySelector('.cc-select-menu');
      if (menu) menu.hidden = true;
    });
  };
  selects.forEach((select) => {
    if (select.dataset.enhanced === '1') return;
    select.dataset.enhanced = '1';
    const wrap = document.createElement('div');
    wrap.className = 'cc-select';
    select.parentNode.insertBefore(wrap, select);
    wrap.appendChild(select);
    select.classList.add('cc-select-native');
    select.tabIndex = -1;

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'cc-select-trigger';
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-expanded', 'false');
    const labelSpan = document.createElement('span');
    labelSpan.className = 'cc-select-value';
    trigger.appendChild(labelSpan);
    trigger.insertAdjacentHTML(
      'beforeend',
      '<svg class="cc-select-chevron" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
    );
    wrap.appendChild(trigger);

    const menu = document.createElement('ul');
    menu.className = 'cc-select-menu';
    menu.setAttribute('role', 'listbox');
    menu.hidden = true;
    wrap.appendChild(menu);

    const syncLabel = () => {
      const opt = select.selectedOptions[0] || select.options[0];
      labelSpan.textContent = opt ? opt.textContent.trim() : '';
      trigger.disabled = select.disabled;
    };
    const buildMenu = () => {
      menu.innerHTML = '';
      Array.from(select.options).forEach((opt) => {
        const li = document.createElement('li');
        li.setAttribute('role', 'option');
        li.dataset.value = opt.value;
        li.setAttribute('aria-selected', String(opt.value === select.value));
        if (opt.disabled) li.setAttribute('aria-disabled', 'true');
        const text = document.createElement('span');
        text.textContent = opt.textContent.trim();
        li.appendChild(text);
        if (opt.value === select.value) {
          li.insertAdjacentHTML(
            'beforeend',
            '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>',
          );
        }
        li.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (opt.disabled) return;
          select.value = opt.value;
          syncLabel();
          select.dispatchEvent(new Event('change', { bubbles: true }));
          closeAll();
          trigger.focus();
        });
        menu.appendChild(li);
      });
    };

    trigger.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (select.disabled) return;
      const opening = !wrap.classList.contains('is-open');
      closeAll(opening ? wrap : null);
      if (opening) {
        buildMenu();
        wrap.classList.add('is-open');
        trigger.setAttribute('aria-expanded', 'true');
        menu.hidden = false;
      } else {
        closeAll();
      }
    });

    select.addEventListener('change', syncLabel);
    new MutationObserver(syncLabel).observe(select, {
      childList: true,
      attributes: true,
      attributeFilter: ['disabled'],
    });
    syncLabel();
  });

  if (!customSelectListenersBound) {
    customSelectListenersBound = true;
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.cc-select')) {
        document.querySelectorAll('.cc-select.is-open').forEach((wrap) => {
          wrap.classList.remove('is-open');
          wrap.querySelector('.cc-select-trigger')?.setAttribute('aria-expanded', 'false');
          const menu = wrap.querySelector('.cc-select-menu');
          if (menu) menu.hidden = true;
        });
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        document.querySelectorAll('.cc-select.is-open').forEach((wrap) => {
          wrap.classList.remove('is-open');
          wrap.querySelector('.cc-select-trigger')?.setAttribute('aria-expanded', 'false');
          const menu = wrap.querySelector('.cc-select-menu');
          if (menu) menu.hidden = true;
        });
      }
    });
  }
}
export { eventTools as ops, eventTools as attendees } from './operations.js';
actions.loadDraft = async (id, button) => {
  try {
    const record = id === 'new' ? null : await readDraft(id);
    if (!button.isConnected) return;
    if (id !== 'new' && !record) return toast('Draft no longer available.');
    if (button.closest('dialog')) close();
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
  setDraftId(record?.id, data?.title);
  if (form) actions.render();
  else
    actions.navigate(data?.revisionId ? 'host/edit/' + encodeURIComponent(data.revisionId) : 'member/create');
}
actions.reviseEvent = async (id, button) => {
  if (button.disabled) return;
  button.disabled = true;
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
      themeColor: r.themeColor || '#111111',
      venueLat: r.venueLat != null ? String(r.venueLat) : '',
      venueLng: r.venueLng != null ? String(r.venueLng) : '',
      contentBlocks: typeof r.contentJson === 'string' ? r.contentJson : '[]',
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
    <button class="primary" type="button" ${''}>${'Submit for review'}</button>
    ${btn('Save draft', 'saveDraft')}${btn('Back to editing', 'close', '', 'plain')}<p class="feedback" role="status"></p>`,
  );
  const button = $('.body > button.primary', dialog);
  button.onclick = async () => {
    if (button.disabled || !form.reportValidity()) return;
    button.disabled = true;
    try {
      const response = await request(event.revisionId ? 'events.resubmit' : 'events.submit', body);
      if (
        !response?.id ||
        (event.revisionId && String(response.id) !== event.revisionId) ||
        !['PENDING_REVIEW', ...(event.ticketPrice ? [] : ['PUBLISHED'])].includes(response.status)
      )
        throw new Error();
      if (dialog.open) dialog.close();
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
    }
  };
};
function clearFieldErrors(form) {
  if (!form) return;
  form.querySelectorAll('.is-invalid').forEach((el) => el.classList.remove('is-invalid'));
  form.querySelectorAll('.field-error-msg').forEach((el) => el.remove());
}
function markFieldError(form, fieldEl, msg) {
  clearFieldErrors(form);
  if (fieldEl) {
    fieldEl.classList.add('is-invalid');
    const host = fieldEl.closest('label') || fieldEl.parentElement;
    if (host) {
      const note = document.createElement('small');
      note.className = 'field-error-msg';
      note.textContent = msg;
      host.append(note);
    }
    fieldEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    fieldEl.focus?.({ preventScroll: true });
  }
  const fb = $('.feedback', form);
  if (fb) fb.textContent = msg;
  toast(msg);
}
actions.publishDirect = async (_, button) => {
  const form = $('[data-form=event]');
  if (!form || button.disabled) return;
  clearFieldErrors(form);
  if (!form.checkValidity()) {
    const firstBad = form.querySelector(':invalid');
    markFieldError(
      form,
      firstBad,
      firstBad?.validationMessage || 'Please complete the highlighted field.',
    );
    return;
  }
  const body = eventPayload(form);
  const event = JSON.parse(body.get('event'));
  const fields = form.elements;
  if (event.endDate <= event.startDate) {
    markFieldError(form, fields.endDate, 'Event end time must be after start time.');
    return;
  }
  if (
    event.ticketPrice > 0 &&
    (form.dataset.eligible !== 'true' || form.dataset.restricted === 'true')
  ) {
    markFieldError(
      form,
      fields.pricingType,
      'Paid events require Verified Paid Host status. Switch to Free or verify your host account in My events.',
    );
    return;
  }
  if (
    event.revisionId &&
    fields.priceLocked.value === 'true' &&
    (+fields.ticketPrice.value !== Number(saved?.values.get('ticketPrice')) ||
      fields.pricingType.value !== saved?.values.get('pricingType'))
  ) {
    markFieldError(form, fields.ticketPrice, 'The price is locked after the first sale.');
    return;
  }
  if (event.saleStart && event.saleEnd && event.saleStart >= event.saleEnd) {
    markFieldError(form, fields.saleEnd, 'Sale closes must be after Sale opens.');
    return;
  }
  if (event.saleEnd && event.saleEnd > event.endDate) {
    markFieldError(form, fields.saleEnd, 'Sale closes cannot be after the event ends.');
    return;
  }
  if (event.checkinStart && event.checkinEnd && event.checkinStart >= event.checkinEnd) {
    markFieldError(form, fields.checkinEnd, 'Admission closes must be after Doors open.');
    return;
  }
  if (event.checkinEnd && event.checkinEnd > event.endDate) {
    markFieldError(form, fields.checkinEnd, 'Admission closes cannot be after the event ends.');
    return;
  }
  button.disabled = true;
  const prevText = button.textContent;
  button.textContent = 'Publishing…';
  try {
    const response = await request(event.revisionId ? 'events.resubmit' : 'events.submit', body);
    if (
      !response?.id ||
      (event.revisionId && String(response.id) !== event.revisionId) ||
      !['PENDING_REVIEW', ...(event.ticketPrice ? [] : ['PUBLISHED'])].includes(response.status)
    )
      throw new Error();
    if (form.isConnected) {
      form.remove();
      saved = undefined;
      setDraftId(undefined);
      if (response.status === 'PUBLISHED') {
        await retryCatalog();
        actions.navigate('events/' + encodeURIComponent(response.id));
      } else {
        actions.navigate('member/events');
      }
    }
    toast(response.status === 'PUBLISHED' ? 'Event published.' : 'Event sent for review.');
  } catch (error) {
    fail(error.reason || 'Submission could not be confirmed. Check Hosting before trying again.');
    button.disabled = false;
    button.textContent = prevText;
  }
};
actions.editField = (key) => {
  close();
  draft()[key].focus();
};
