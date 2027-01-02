import { reviews, bindReviews, privateVenue } from './review-tools.js';
import { renderCmsReadOnly } from './cms.js';
import { mountInlineMiniMap } from './map-picker.js';

import { registration } from './admission.js';
import { bookmark, bookmarked, savedNote } from './collection.js';
import { $, $$, actions, ib, toast, btn, esc, heroPalette, icon, modal, paint, select } from './ui.js';
import { catalog, pricing, catalogError, retryCatalog } from './data.js';

import { eventType, types } from './categories.js';

let editorial = catalog == null;
const dayMs = 86400000;
const zone = 'Asia/Ho_Chi_Minh';
const formatter = new Intl.DateTimeFormat('en-US', {
  timeZone: zone,
  month: 'short',
  year: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'VND' });
const dateKey = (t) => new Date(t + 7 * 3600000).toISOString().slice(0, 10);
function stamp(value) {
  if (typeof value !== 'string') return typeof value === 'number' ? value : NaN;
  const str = value.replace(' ', 'T');
  return Date.parse(
    str.length === 10 ? str + 'T00:00:00+07:00' : /[zZ]|[+-]\d\d:?\d\d$/.test(str) ? str : str + '+07:00',
  );
}
const normalize = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replaceAll('đ', 'd');
const dateLabel = new Intl.DateTimeFormat('en-US', {
  timeZone: zone,
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});
const formatEvent = (e) =>
  e.dateOnly ? dateLabel.formatRange(e.start, e.lastDay) : formatter.format(e.start);
const price = (e) => Number(e.ticketPrice || 0);
const ticket = (e) =>
  e.ticketPrice == null
    ? 'Admission not listed'
    : price(e)
      ? e.currency === 'USD'
        ? '$' + price(e).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        : money.format(price(e))
      : 'Free';
const online = (e) => e.format === 'ONLINE' || e.online === true;
const venue = (e) =>
  online(e) ? 'Online' : e.hideVenue ? 'Private location' : e.venue || 'Venue to be announced';
const score = (e) => Number(e.trendingScore ?? e.recentBookings ?? 0);
let entries = [],
  pageSize = 12;
const defaults = { query: '', subject: '', cost: 0, when: 0, area: '', tab: 'featured', day: '' };
let filters = { ...defaults };
let jumpToDate = false;
actions.findOnDate = (day) => {
  jumpToDate = day >= dateKey(Date.now());
  if (jumpToDate) filters = { ...defaults, day, when: 5 };
  actions.navigate('member/discover');
};
export function searchCatalog(q) {
  filters = { ...defaults, query: String(q || '').trim() };
  pageSize = 12;
  jumpToDate = true;
  actions.navigate('member/discover');
}

export function imageFor(e) {
  const src = String(e.bannerUrl || '');
  return src
    ? `<img src="${esc(src)}" alt="" loading="lazy">`
    : '';
}
function categoryLabel(e) {
  return `<span data-event-type="${e.index}">${esc(eventType(e)?.name ?? e.category ?? 'Uncategorized')}</span>`;
}
const symbols = {
  festivals: 'sparkles',
  music: 'music-2',
  sports: 'trophy',
  exhibitions: 'gallery-horizontal',
  technology: 'laptop',
  networking: 'users',
  community: 'users',
  wellness: 'heart-pulse',
  coffee: 'coffee',
  crafts: 'palette',
};
function symbolFor(c) {
  if (!c) return 'shapes';
  if (symbols[c.id]) return symbols[c.id];
  const n = String(c.name || '').toLowerCase();
  if (/well|yoga|health|fit/.test(n)) return 'heart-pulse';
  if (/art|craft|clay|paint|design/.test(n)) return 'palette';
  if (/communit|network|meetup|social/.test(n)) return 'users';
  if (/tech|code|dev|ai|startup|game|esport/.test(n)) return 'laptop';
  if (/coffee|food|culin|drink|tea/.test(n)) return 'coffee';
  if (/music|concert|vinyl|band|dj/.test(n)) return 'music-2';
  if (/sport|run|marathon|gym/.test(n)) return 'trophy';
  if (/fest|party|show|expo|exhibit/.test(n)) return 'sparkles';
  return 'shapes';
}
const available = (e) =>
  e.registrationOpen !== false && (e.remainingSeats == null || e.remainingSeats > 0 || e.waitlistEnabled);
function categoryCounts() {
  const counts = new Map();
  for (const e of entries) {
    const key = eventType(e)?.id;
    if (available(e)) counts.set(key, (counts.get(key) || 0) + 1);
  }
  return counts;
}
export function cityEdition(featured) {
  const counts = categoryCounts();
  const topics = types()
    .filter((c) => counts.has(c.id))
    .map((c) => ({
      ...c,
      count: counts.get(c.id),
      symbol: symbolFor(c),
      event: entries.findLast((e) => eventType(e)?.id === c.id && available(e)),
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 3);
  const topIds = new Set(featured.map((e) => e.id));
  const others = entries.filter((e) => !topIds.has(e.id));
  return {
    topics,
    events: others.slice(0, 6).map((e) => ({ ...e, place: venue(e) })),
  };
}
actions.cityCategory = (subject) => {
  filters = { ...defaults, subject };
  pageSize = 12;
  jumpToDate = true;
  actions.navigate('member/discover');
};
function categoryButtons() {
  const counts = categoryCounts();
  const allBtn = btn('<strong>All</strong>', 'pickSubject', '', 'category-link');
  return (
    allBtn +
    types()
      .filter((c) => c.active || counts.has(c.id))
      .sort((a, b) => (counts.get(b.id) || 0) - (counts.get(a.id) || 0))
      .map((c) => btn('<strong>' + esc(c.name) + '</strong>', 'pickSubject', c.id, 'category-link'))
      .join('')
  );
}
document.addEventListener('categorieschange', () => {
  const bar = $('.topic-words');
  if (!bar) return;
  bar.innerHTML = categoryButtons();
  syncCategories();
  if (filters.subject && !Array.from(bar.children).some((b) => b.dataset.id === filters.subject))
    filters.subject = '';
  for (const label of $$('[data-event-type]')) {
    const event = entries.find((e) => e.index === +label.dataset.eventType);
    if (event) label.textContent = eventType(event)?.name ?? event.category ?? 'Uncategorized';
  }
  results();
});
function card(e, kind) {
  const { index, start } = e;
  const time = `<time datetime="${e.dateOnly ? e.startDate : new Date(start).toISOString()}">${formatEvent(e)}</time>`;
  const image = `<span class="event-image">${imageFor(e)}</span>`;
  const name = `<strong>${esc(e.title)}</strong>`;
  const cost =
    e.ticketPrice == null
      ? `<span class="event-cost">${categoryLabel(e)}</span>`
      : `<span class="event-cost">${Number(e.remainingSeats) === 0 && e.remainingSeats != null ? (e.waitlistEnabled ? 'Waitlist' : 'Sold out') : esc(ticket(e))}</span>`;
  const info = `<span class="meta">${icon(online(e) ? 'video' : 'map-pin', 14)}<span class="meta-text">${esc(venue(e))}</span></span>`;
  const rem = e.remainingSeats != null ? Number(e.remainingSeats) : null;
  const rightMeta =
    rem != null && rem > 0 && rem <= 10
      ? `<small class="spots-low">${rem} left</small>`
      : Number.isInteger(e.registrationCount) && e.registrationCount > 0
        ? `<small>${e.registrationCount} going</small>`
        : rem != null && rem > 0
          ? `<small>${rem} spots</small>`
          : '';
  return btn(
    `${image}${cost}<span class="event-copy">${time}${name}${info}<span class="event-by"><span>${e.sourceName ? 'Source · ' + esc(e.sourceName) : e.host ? 'By ' + esc(e.host) : online(e) ? 'Online' : 'In person'}</span>${rightMeta}</span></span>`,
    'eventInfo',
    index,
    'listing ' + kind,
  );
}
function loadEntries() {
  if (editorial !== (catalog == null)) filters = { ...defaults };
  editorial = catalog == null;
  entries = catalog
    .map((e, index) => {
      const start = stamp(e.startDate),
        dateOnly = String(e.startDate).length === 10;
      const end = stamp(e.endDate);
      const validEnd = Number.isFinite(end) && end > start;
      const lastDay = validEnd ? end - (dateOnly ? 0 : 1) : start;
      return {
        ...e,
        index,
        start,
        lastDay,
        dateOnly,
        expires: dateOnly ? lastDay + dayMs : validEnd ? end : start,
      };
    })
    .filter(
      (e) =>
        Number.isFinite(e.start) &&
        e.expires > Date.now() &&
        e.isPublic !== false &&
        !['DRAFT', 'REJECTED', 'PENDING_REVIEW', 'PRIVATE'].includes(e.status),
    )
    .sort((a, b) => a.start - b.start);
}
export function eventCommands() {
  loadEntries();
  const now = Date.now();
  return entries.map((e) => {
    const place = venue(e);
    const date = formatEvent(e);
    const cost = e.ticketPrice == null ? '' : ticket(e);
    return {
      key: 'event:' + e.id,
      name: e.title,
      terms: [
        place, eventType(e)?.name || e.category, e.host, e.sourceName, date,
        onDate(e, now, 1) ? 'today hom nay' : '',
        onDate(e, now, 2) ? 'tomorrow ngay mai' : '',
        onDate(e, now, 3) ? 'weekend cuoi tuan' : '',
        online(e) ? 'truc tuyen' : '',
        cost === 'Free' ? 'free mien phi' : cost ? 'paid co phi ' + cost : '',
      ].join(' '),
      icon: 'calendar-days',
      image: imageFor(e),
      date,
      place,
      cost,
      go: () => actions.navigate('events/' + encodeURIComponent(e.id)),
    };
  });
}
function picks() {
  return [...entries]
    .sort(
      (a, b) =>
        Number(!!b.featured) - Number(!!a.featured) ||
        score(b) - score(a) ||
        (a.pick || 999) - (b.pick || 999),
    )
    .slice(0, 9);
}
export function lineup() {
  loadEntries();
  const lead = picks()[0];
  const rest = entries.filter((e) => e.id !== lead?.id);
  // Never combine booking counts and trend scores in the same ranking.
  const metric = rest.some((e) => Number(e.trendingScore) > 0) ? 'trendingScore' : 'recentBookings';
  const ranked = rest
    .filter((e) => Number.isFinite(+e[metric]) && +e[metric] > 0)
    .sort((a, b) => b[metric] - a[metric]);
  const curated = rest.filter((e) => Number(e.pick) > 0).sort((a, b) => a.pick - b.pick);
  const candidates = ranked.length ? ranked : curated.length ? curated : rest;
  return {
    lead,
    items: candidates.slice(0, 3),
    heading: ranked.length ? 'Trending now' : curated.length ? 'Top picks' : 'Coming up',
  };
}
export function eventById(id) {
  loadEntries();
  return entries.find((e) => String(e.id) === id);
}
function eventTile(e) {
  return `<article class="event-tile">${card(e, 'grid-card')}${bookmark(e)}</article>`;
}
export function monthCounts(year, month, length) {
  loadEntries();
  return Array.from({ length }, (_, i) => {
    const key = new Date(year, month, i + 1).toLocaleDateString('sv-SE');
    return entries.filter((e) => dateKey(e.start) <= key && dateKey(e.lastDay) >= key).length;
  });
}
export function calendarPicks(period) {
  loadEntries();
  const rows = entries.filter(
    (e) =>
      dateKey(e.start).slice(0, period.length) <= period &&
      dateKey(e.lastDay).slice(0, period.length) >= period,
  );
  if (!rows.length) return '';
  return `<div class="suggested"><h3>Happening soon</h3>${rows
    .slice(0, period.length === 10 ? rows.length : 5)
    .map(
      (e) =>
        `<article>${btn(imageFor(e) + '<span><small>' + formatEvent(e) + '</small><strong>' + esc(e.title) + '</strong></span>', 'eventInfo', e.index, 'plain')}${bookmark(e)}</article>`,
    )
    .join('')}</div>`;
}
let savedCollectionFilter = 'ALL';
export function savedEvents() {
  if (catalogError) {
    return `<div id="bookmarks"><div class="panel saved-empty" role="alert">${icon('cloud-off', 32)}<h2>Unable to load saved events</h2>${btn('Retry', 'retryCatalog', '', 'primary')}</div></div>`;
  }
  loadEntries();
  const saved = entries.filter((e) => bookmarked(e.id));
  const groups = new Map();
  for (const e of saved) {
    const g = savedNote(e.id)?.group?.trim() || 'General';
    groups.set(g, (groups.get(g) || 0) + 1);
  }
  if (savedCollectionFilter !== 'ALL' && !groups.has(savedCollectionFilter)) savedCollectionFilter = 'ALL';
  const visible =
    savedCollectionFilter === 'ALL'
      ? saved
      : saved.filter((e) => (savedNote(e.id)?.group?.trim() || 'General') === savedCollectionFilter);
  const filterBar = saved.length
    ? `<div class="saved-toolbar">
        <div class="seg-tabs saved-filter-tabs" role="tablist" aria-label="Filter saved collections">
          <button type="button" role="tab" data-do="savedFilter" data-id="ALL" aria-selected="${savedCollectionFilter === 'ALL'}">All saved</button>
          ${[...groups.entries()]
            .map(
              ([g]) =>
                `<button type="button" role="tab" data-do="savedFilter" data-id="${esc(g)}" aria-selected="${savedCollectionFilter === g}">${esc(g)}</button>`,
            )
            .join('')}
        </div>
      </div>`
    : '';
  return `<div id="bookmarks">${filterBar}
  ${
    visible.length
      ? `<div class="event-grid saved-grid">${visible
          .map((e) => {
            const meta = savedNote(e.id);
            const tag = meta?.group && meta.group !== 'General' ? meta.group : '';
            const noteText = meta?.note?.trim() || '';
            return `<div class="saved-card-wrap">${eventTile(e)}<div class="saved-note-bar">${
              tag || noteText
                ? `<div class="saved-note-meta">${tag ? `<span class="micro-pill">${esc(tag)}</span>` : ''}${noteText ? `<span class="saved-note-preview" title="${esc(noteText)}">${esc(noteText)}</span>` : ''}</div>`
                : '<span class="saved-note-empty">Add a note or tag</span>'
            }${btn(noteText || tag ? 'Edit note' : 'Add note', 'note', e.id, 'outline saved-note-btn')}</div></div>`;
          })
          .join('')}</div>`
      : `<div class="panel saved-empty">${icon('bookmark', 32)}<h2>Save plans for later</h2><p>Bookmark any event on Discover to organize it into collections and add private notes here.</p><a class="new-event" href="#/member/discover">Explore events</a></div>`
  }</div>`;
}
actions.savedFilter = (group) => {
  savedCollectionFilter = group || 'ALL';
  if (!$('#bookmarks')) return;
  $('#bookmarks').outerHTML = savedEvents();
  paint();
};
document.addEventListener('savedchange', () => {
  if (!$('#bookmarks')) return;
  $('#bookmarks').outerHTML = savedEvents();
  paint();
});
let listView = false;
actions.viewEvents = (id) => {
  listView = id === 'list';
  $('.event-grid').classList.toggle('as-list', listView);
  $$('[data-do=viewEvents]').forEach((b) => b.setAttribute('aria-pressed', String(id === b.dataset.id)));
};
function syncCategories() {
  const bar = $('.topic-words'),
    more = $('[data-do=allCategories]');
  if (!bar || !more) return;
  more.hidden = bar.children.length <= 10;
  const expanded = bar.classList.contains('expanded');
  more.textContent = expanded ? 'Fewer' : 'More';
  more.setAttribute('aria-expanded', String(expanded));
}
actions.allCategories = () => {
  $('.topic-words').classList.toggle('expanded');
  syncCategories();
};
actions.eventTab = (id) => {
  if (id === 'free' || filters.tab === 'free') filters.cost = id === 'free' ? 1 : 0;
  filters.tab = id;
  $('[name=cost]').value = filters.cost;
  pageSize = 12;
  results();
};
export function discovery() {
  loadEntries();
  const places = [
    ...new Set(
      entries
        .filter((e) => !online(e) && !e.hideVenue)
        .map((e) => e.area || e.venue)
        .filter(Boolean),
    ),
  ];
  const areas = [
    ['', 'All locations'],
    ['city', 'In person'],
    ...(entries.some(online) ? [['online', 'Online']] : []),
    ...places.map((p) => ['place-' + p, p]),
  ];
  if (!areas.some(([key]) => key === filters.area)) filters.area = '';
  return `<div id="discover"><div class="explore-wrap discover-content">
 <div class="discover-hero-head">
   <h1>Discover</h1>
   <div class="discover-hero-actions">${btn(icon('calendar-days', 16) + ' Plan a day', 'dayPlanner', '', 'outline', 'aria-label="Plan a day" title="Plan a day"')}${btn(icon('shuffle', 16) + ' Surprise me', 'surprise', '', 'outline shuffle', 'aria-label="Surprise me" title="Surprise me"')}</div>
 </div>
 <section id="upcoming" aria-label="Filter events">
   <div id="event-filters" class="discover-toolbar" role="search">
     <div class="discover-filter-input">${icon('search', 19)}<input type="search" name="query" value="${esc(filters.query)}" aria-label="Filter events" placeholder="Search events or venues"></div>
     <select name="area" aria-label="Location">${areas.map(([key, name]) => `<option value="${esc(key)}" ${key === filters.area ? 'selected' : ''}>${esc(name)}</option>`).join('')}</select>
     <select name="when" aria-label="Date">${['Any date', 'Today', 'Tomorrow', 'This weekend', 'Next 7 days', 'Pick a date'].map((t, i) => `<option value="${i}" ${i == filters.when ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>
     <input class="day-picker" type="date" name="day" aria-label="Event date" min="${dateKey(Date.now())}" value="${esc(filters.day)}" ${filters.when === 5 ? '' : 'hidden'}>
     <select name="cost" aria-label="Tickets">${pricing.map((t, i) => `<option value="${i}" ${i == filters.cost ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>
   </div>
   <div id="categories" class="discover-categories">
     <div class="topic-words">${categoryButtons()}</div>
     ${btn('More', 'allCategories', '', 'plain more-cats-btn')}
   </div>
   <div class="result-options">
     <div class="browse-tabs" role="group" aria-label="Sort events">${[
       ['featured', 'Featured'],
       ['soon', 'Upcoming'],
       ['free', 'Free'],
       ['new', 'New'],
     ]
       .map(([id, text]) => btn(text, 'eventTab', id, 'plain'))
       .join('')}</div>
     <div class="layout-switch">${ib('layout-grid', 'Grid view', 'viewEvents', 'grid')}${ib('list', 'List view', 'viewEvents', 'list')}</div>
   </div>
 </section>
 <section id="events">
   <div class="listing-meta-row" hidden>
     <div id="active-filter-chips" class="active-filter-chips" hidden></div>
     ${btn('', 'reset', '', 'plain reset-events')}
   </div>
   ${editorial ? '<div class="catalog-notes"><span>Public schedules · Illustrative photos</span></div>' : ''}<div class="event-grid"></div>
 </section>
 </div></div>`;
}
actions.dayPlanner = () => {
  modal('Plan a day', plan() || '<p>No scheduled dates yet.</p>', 'drawer');
  const first = $('.day-choices button');
  if (first) actions.planDay(first.dataset.id);
};
const dayName = new Intl.DateTimeFormat('en-US', {
  timeZone: zone,
  weekday: 'short',
  month: 'short',
  day: 'numeric',
});
function plan() {
  const days = new Set();
  for (const event of entries) {
    const first = stamp(dateKey(Math.max(Date.now(), event.start)));
    for (let d = first; d <= event.lastDay && d < first + 366 * dayMs; d += dayMs) days.add(dateKey(d));
  }
  const dates = [...days].sort();
  if (!dates.length) return '';
  return `<section class="day-plan"><h2>Plan a day out</h2><p>Choose a date to see what’s on, including events that span several days.</p><div class="day-choices" role="group" aria-label="Dates with events">${dates.map((d) => btn(dayName.format(stamp(d)), 'planDay', d, 'plain')).join('')}</div><div class="day-agenda" aria-live="polite"></div></section>`;
}
actions.planDay = (day) => {
  for (const b of $$('.day-choices button')) b.setAttribute('aria-pressed', String(b.dataset.id === day));
  $('.day-agenda').innerHTML = entries
    .filter((e) => dateKey(e.start) <= day && dateKey(e.lastDay) >= day)
    .map((e) =>
      btn(
        `<span>${e.dateOnly ? 'Time TBA' : new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', minute: '2-digit' }).format(e.start)}</span><strong>${esc(e.title)}</strong><span>${esc(venue(e))}</span>${icon('arrow-up-right')}`,
        'eventInfo',
        e.index,
        'plain',
      ),
    )
    .join('');
  paint();
};
function onDate({ start, lastDay }, now, when = filters.when) {
  const day = dateKey(start),
    today = dateKey(now);
  const diff = (Date.parse(day) - Date.parse(today)) / 86400000;
  const last = (Date.parse(dateKey(lastDay)) - Date.parse(today)) / dayMs;
  const weekday = (new Date(today).getUTCDay() + 6) % 7;
  switch (when) {
    case 1:
      return diff <= 0 && last >= 0;
    case 2:
      return diff <= 1 && last >= 1;
    case 3:
      return weekday + last >= 5 && weekday + diff <= 6;
    case 4:
      return last >= 0 && diff < 7;
    case 5:
      return !filters.day || (day <= filters.day && filters.day <= dateKey(lastDay));
    default:
      return true;
  }
}
let matches = [],
  previousPick;
actions.surprise = () => {
  const options = matches.filter((e) => e !== previousPick && e.expires > Date.now());
  if (!options.length) return results();
  previousPick = options[Math.floor(Math.random() * options.length)];
  actions.eventInfo(previousPick.index);
};
function results() {
  const q = normalize(filters.query.trim()),
    now = Date.now();
  const list = entries.filter(
    (e) =>
      e.expires > now &&
      onDate(e, now) &&
      (!filters.area ||
        (filters.area === 'online'
          ? online(e)
          : !online(e) &&
            (filters.area === 'city' ||
              (!e.hideVenue && 'place-' + (e.area || e.venue) === filters.area)))) &&
      (filters.tab !== 'free' || (e.ticketPrice != null && price(e) === 0)) &&
      (filters.tab !== 'new' || Number.isFinite(stamp(e.publishedAt))) &&
      (!filters.subject || (eventType(e)?.id === filters.subject && available(e))) &&
      (!filters.cost || (e.ticketPrice != null && filters.cost === (price(e) > 0 ? 2 : 1))) &&
      normalize([e.title, e.host, e.sourceName, eventType(e)?.name, venue(e)].join(' ')).includes(q),
  );
  if (filters.tab === 'new') list.sort((a, b) => stamp(b.publishedAt) - stamp(a.publishedAt));
  if (filters.tab === 'featured') {
    const curated = picks().map((e) => e.id);
    const rank = (e) => (curated.includes(e.id) ? curated.indexOf(e.id) : curated.length);
    list.sort((a, b) => rank(a) - rank(b));
  }
  for (const b of $$('[data-do=eventTab]'))
    b.setAttribute('aria-pressed', String(b.dataset.id === filters.tab));
  for (const b of $$('.topic-words button'))
    b.setAttribute('aria-pressed', String(b.dataset.id === filters.subject));
  matches = list;
  $('.shuffle').hidden = list.length < 2;
  const active = !!(
    q ||
    filters.subject ||
    filters.cost ||
    filters.when ||
    filters.area ||
    filters.tab !== 'featured'
  );
  const chipBox = $('#active-filter-chips');
  let chipCount = 0;
  if (chipBox) {
    const chips = [];
    if (filters.query.trim()) chips.push(['query', `"${filters.query.trim()}"`]);
    if (filters.subject) chips.push(['subject', types().find((c) => c.id === filters.subject)?.name || 'Category']);
    if (filters.area) {
      const areaLbl = filters.area === 'city' ? 'In person' : filters.area === 'online' ? 'Online' : filters.area.replace(/^place-/, '');
      chips.push(['area', areaLbl]);
    }
    if (filters.when) {
      const whenLbl = ['Any date', 'Today', 'Tomorrow', 'This weekend', 'Next 7 days', filters.day || 'Custom date'][filters.when] || 'Date';
      chips.push(['when', whenLbl]);
    }
    if (filters.cost) chips.push(['cost', pricing[filters.cost] || 'Price']);
    chipCount = chips.length;
    chipBox.hidden = !chips.length;
    chipBox.innerHTML = chips.length
      ? chips
          .map(
            ([k, lbl]) =>
              `<button type="button" class="filter-chip-active" data-do="removeFilter" data-id="${k}"><span>${esc(lbl)}</span>${icon('x', 13)}</button>`,
          )
          .join('') + btn('Clear all', 'reset', '', 'plain filter-clear-all')
      : '';
  }
  const resetBtn = $('.reset-events');
  if (resetBtn) {
    resetBtn.hidden = !active || chipCount > 0;
    resetBtn.textContent = 'Reset';
  }
  const metaRow = $('.listing-meta-row');
  if (metaRow) {
    metaRow.hidden = chipCount === 0 && !(active && chipCount === 0);
  }
  const grid = $('.event-grid');
  if (catalogError) {
    grid.innerHTML =
      '<div class="no-upcoming" role="alert"><h3>Unable to load events</h3>' +
      btn('Retry', 'retryCatalog') +
      '</div>';
    return;
  }
  grid.innerHTML = list.length
    ? list.slice(0, pageSize).map(eventTile).join('') +
      (list.length > pageSize
        ? btn('View all ' + list.length + ' events ' + icon('arrow-down'), 'moreEvents', '', 'more-events')
        : '')
    : `<div class="no-upcoming">${icon(active ? 'search-x' : 'calendar-days', 30)}<h3>${active ? 'No matching events' : 'No upcoming events yet'}</h3><p>${filters.tab === 'new' && !entries.some((e) => e.publishedAt) ? 'No publication dates have been provided yet.' : (filters.tab === 'free' || filters.cost) && !entries.some((e) => e.ticketPrice != null) ? 'Ticket prices have not been published. Check the source for admission details.' : active ? 'Try another day or clear your filters.' : 'New dates will appear here as hosts publish events.'}</p>${active ? btn('Clear filters', 'reset') : btn('Plan an event ' + icon('plus'), 'creator')}</div>`;
  paint();
}
export function mountDiscovery() {
  const box = $('#event-filters');
  actions.viewEvents(listView ? 'list' : 'grid');
  if (jumpToDate) {
    jumpToDate = false;
    requestAnimationFrame(() => {
      if (box.isConnected) actions.scroll(filters.day || filters.subject || filters.query ? 'upcoming' : 'hero-top');
    });
  }
  syncCategories();
  $('.city-guide').addEventListener(
    'error',
    (e) => {
      const img = e.target;
      if (img.dataset?.backup) {
        img.src = img.dataset.backup;
        delete img.dataset.backup;
        img.classList.remove('fallback');
      }
    },
    true,
  );
  box.onkeydown = (e) => {
    if (e.key === 'Enter' && e.target.name === 'query' && !e.isComposing) {
      e.preventDefault();
      actions.scroll('events');
    }
  };
  box.oninput = (e) => {
    const { name, value } = e.target;
    if (!Object.hasOwn(defaults, name)) return;
    if (name === 'cost' && filters.tab === 'free') filters.tab = 'soon';
    filters[name] = typeof defaults[name] === 'number' ? Number(value) : value;
    $('.day-picker').hidden = filters.when !== 5;
    pageSize = 12;
    results();
  };
  if (filters.subject && !$('.topic-words [data-id="' + filters.subject + '"]')) filters.subject = '';
  results();
}
function reset(subject = '') {
  filters = { ...defaults, subject };
  for (const el of $$('#event-filters input,#event-filters select')) el.value = filters[el.name];
  $('.day-picker').hidden = true;
  pageSize = 12;
  results();
}
actions.reset = () => reset();
actions.removeFilter = (key) => {
  if (!Object.hasOwn(defaults, key)) return;
  filters[key] = defaults[key];
  if (key === 'when') filters.day = '';
  if (key === 'cost' && filters.tab === 'free') filters.tab = 'featured';
  for (const el of $$('#event-filters input,#event-filters select')) {
    if (el.name in filters) el.value = filters[el.name];
  }
  const dp = $('.day-picker');
  if (dp) dp.hidden = filters.when !== 5;
  pageSize = 12;
  results();
};
actions.pickSubject = (i) => {
  filters.subject = filters.subject === i ? '' : i;
  pageSize = 12;
  results();
  const eventsEl = $('#events');
  if (eventsEl && eventsEl.getBoundingClientRect().top > window.innerHeight * 0.82)
    actions.scroll('events');
};
actions.moreEvents = () => {
  const previous = pageSize;
  pageSize = matches.length;
  results();
  $$('.event-tile .grid-card')[previous]?.focus();
};
actions.shareSource = async (id) => {
  const e = entries.find((row) => row.index === Number(id));
  if (!e?.sourceUrl) return;
  try {
    if (navigator.share) await navigator.share({ title: e.title, url: e.sourceUrl });
    else {
      await navigator.clipboard.writeText(e.sourceUrl);
      toast('Source link copied.');
    }
  } catch (error) {
    if (error.name !== 'AbortError')
      modal('Copy source link', `<input readonly aria-label="Source URL" value="${esc(e.sourceUrl)}">`);
  }
};
actions.eventInfo = (id) => {
  const e = entries.find((row) => row.index === +id);
  if (e) actions.navigate('events/' + encodeURIComponent(e.id));
};
export function details(key) {
  const e = eventById(key);
  if (!e && catalogError) {
    return `<section class="sheet event-status" role="alert">${icon('cloud-off', 32)}<h1>Unable to load this event</h1>${btn('Retry', 'retryCatalog', '', 'primary')}</section>`;
  }
  if (!e)
    return `<section class="sheet event-status">${icon('calendar-x', 32)}<h1>Event unavailable</h1><p>This event is not listed in the current schedule.</p><a class="new-event" href="#/member/discover">Explore events</a></section>`;
  const closed = {
    POSTPONED: 'Postponed · Registration paused',
    CANCELED: 'Cancelled',
    CANCELLED: 'Cancelled',
    SOLD_OUT: 'Sold out',
  }[e.status];
  const heroBg = /^#[0-9a-fA-F]{6}$/.test(e.themeColor || '') ? e.themeColor : '#111111';
  const { ink: heroInk, accent: heroAccent } = heroPalette(heroBg);
  const cmsHtml = renderCmsReadOnly(e.contentJson || e.layoutJson || '[]');
  const hasCoords = !e.hideVenue && e.venueLat != null && e.venueLng != null && e.venueLat !== '' && e.venueLng !== '';
  const spotsText = closed || (e.remainingSeats != null ? `${esc(e.remainingSeats)} spots left` : 'Availability not listed');
  const cap = Number(e.maxCapacity) || 0;
  const reg = Number(e.registrationCount) || (cap && e.remainingSeats != null ? Math.max(0, cap - Number(e.remainingSeats)) : 0);
  const fillPct = cap > 0 ? Math.min(100, Math.round((reg / cap) * 100)) : 0;
  const hostInitial =
    String(e.host || 'C')
      .replace(/^[^A-Za-z0-9]+/, '')
      .slice(0, 1)
      .toUpperCase() || 'C';
  return `<section class="event-detail-page">
 <div class="detail-top-nav">
  <a class="back-pill" href="#/member/discover">${icon('arrow-left', 15)}<span>Discover</span></a>
  <div class="row detail-actions">${bookmark(e)}${btn(icon('link', 16) + '<span>Copy link</span>', 'copyEventLink', e.id, 'outline', 'aria-label="Copy link" title="Copy link"')}${btn(icon('calendar-plus', 16) + '<span>Add to calendar</span>', 'calendarFile', e.index, 'outline', 'aria-label="Add to calendar" title="Add to calendar"')}${e.sourceUrl ? btn(icon('share', 16) + '<span>Share source</span>', 'shareSource', e.index, 'outline', 'aria-label="Share source" title="Share source"') : ''}</div>
 </div>
 <article class="detail-sheet ${cmsHtml ? 'has-cms' : ''}">
  <header class="detail-hero" style="--hero-bg:${esc(heroBg)};--hero-ink:${heroInk};--hero-accent:${heroAccent};">
   <div class="detail-hero-banner">${imageFor(e)}</div>
   <div class="detail-hero-body">
    <div class="detail-hero-meta">
     <span class="detail-hero-meta-item">${icon('calendar-days', 16)}<span>${esc(formatEvent(e))} · ${e.dateOnly ? 'Time to be confirmed' : 'GMT+7'}</span></span>
     <span class="detail-hero-meta-item">${icon('map-pin', 16)}<span id="venue-display">${esc(venue(e))}</span></span>
    </div>
    <h1>${esc(e.title)}</h1>
    <p class="detail-hero-desc">${esc(e.description)}</p>
   </div>
   <div class="detail-hero-stats">
    <div class="detail-hero-stat"><div><small>Admission</small><strong>${esc(ticket(e))}</strong></div></div>
    <div class="detail-hero-stat"><div><small>Availability</small><strong>${spotsText}</strong></div></div>
    <div class="detail-hero-stat"><div><small>Category</small><strong>${esc(eventType(e)?.name || 'General')}</strong></div></div>
    <div class="detail-hero-stat"><div><small>Organizer</small><strong>${esc(e.host || 'Not listed')}</strong></div></div>
   </div>
  </header>
  ${cmsHtml ? `<div class="detail-cms-wrap">${cmsHtml}</div>` : ''}
 </article>
 <div class="detail-lower">
  <div class="detail-main-col">
   ${hasCoords ? `<section class="detail-card"><h2>Location</h2><div class="inline-map-box" id="detailMiniMap"></div></section>` : ''}
   <section class="detail-card"><h2>Tickets &amp; refunds</h2><p>${esc(e.terms || e.refundTerms || 'Check the organizer’s terms before booking.')}</p></section>
   <section class="detail-card"><h2>Reviews</h2>${reviews(e)}</section>
  </div>
  <aside class="detail-side-col">
   <div class="detail-card booking-card">
    <div class="booking-head">
      <div class="booking-price">${esc(ticket(e))}</div>
      <span class="status-badge" data-tone="${closed ? 'danger' : 'ok'}">${closed ? 'Closed' : 'Open'}</span>
    </div>
    <p class="booking-meta">${spotsText}${cap > 0 ? ` · ${reg} / ${cap} registered` : ''}</p>
    ${cap > 0 ? `<div class="occ-bar booking-occ"><i style="width:${fillPct}%"></i></div>` : ''}
    <div class="booking-line">${closed || (e.sourceUrl ? `<small>Public schedule · Illustrative photo</small><a class="action" href="${esc(e.sourceUrl)}" target="_blank" rel="noopener noreferrer">Check schedule · ${esc(e.sourceName)} ↗</a>` : registration(e))}</div>
    <div class="booking-org-row">
      <span class="booking-org-av" aria-hidden="true">${esc(hostInitial)}</span>
      <div><small>Hosted by</small><strong>${esc(e.host || 'Concordia organizer')}</strong></div>
    </div>
   </div>
  </aside>
 </div>
</section>`;
}
// Calendar export is local. It does not book a ticket or disclose a hidden venue.
const utc = (t) => new Date(t).toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
const calendarText = (value) =>
  String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\r\n?|\n/g, '\\n')
    .replace(/[;,]/g, '\\$&');
function fold(line) {
  const encoder = new TextEncoder();
  let length = 0,
    result = '';
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (length + size > 75) {
      result += '\r\n ';
      length = 1;
    }
    length += size;
    result += char;
  }
  return result;
}
actions.copyEventLink = async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    toast('Event link copied to clipboard.');
  } catch {
    toast('Copy link from your browser address bar.');
  }
};
actions.calendarFile = (id) => {
  const event = entries.find((row) => row.index === +id);
  if (event) exportCalendar([event]);
};
export function exportTicketIcs(r) {
  if (!r?.startDate) return;
  const start = stamp(r.startDate);
  if (!Number.isFinite(start)) return;
  exportCalendar([
    {
      id: r.eventId || r.id || 'ticket',
      index: 0,
      title: r.title || 'Concordia Event',
      startDate: r.startDate,
      endDate: r.endDate || '',
      start,
      expires: start + 7200000,
      dateOnly: false,
      venue: r.venue || '',
      description: 'Ticket code: ' + (r.code || 'Available in My tickets'),
    },
  ]);
}
actions.exportSaved = () => exportCalendar(entries.filter((e) => bookmarked(e.id) && e.expires > Date.now()));
function exportCalendar(items) {
  if (!items.length) return toast('No upcoming events to export.');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Concordia//Events//EN'];
  for (const e of items) {
    const end = stamp(e.endDate);
    lines.push(
      'BEGIN:VEVENT',
      'UID:' + encodeURIComponent(e.id ?? e.start + '-' + e.index) + '@concordia.local',
      'DTSTAMP:' + utc(Date.now()),
      e.dateOnly ? 'DTSTART;VALUE=DATE:' + e.startDate.replaceAll('-', '') : 'DTSTART:' + utc(e.start),
    );
    if (e.dateOnly) lines.push('DTEND;VALUE=DATE:' + dateKey(e.expires).replaceAll('-', ''));
    else if (Number.isFinite(end) && end > e.start) lines.push('DTEND:' + utc(end));
    if (e.sourceUrl) lines.push('URL:' + e.sourceUrl);
    lines.push(
      'SUMMARY:' + calendarText(e.title),
      'LOCATION:' + calendarText(venue(e)),
      'DESCRIPTION:' + calendarText(e.description),
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR', '');
  const file = new Blob([lines.map(fold).join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const a = document.createElement('a');
  a.download = items.length > 1 ? 'concordia-plans.ics' : 'concordia-event.ics';
  a.href = URL.createObjectURL(file);
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

document.addEventListener('resumeEvent', ({ detail }) => {
  loadEntries();
  const item = entries.find((e) => String(e.id) === detail);
  if (item) actions.eventInfo(item.index);
  else toast('This event is no longer available.');
});
export function mountDetails(key) {
  const e = eventById(key);
  if (!e) return;
  if (e.hideVenue) privateVenue(e.id, $('#venue-display'));
  const miniMapEl = $('#detailMiniMap');
  if (miniMapEl && !e.hideVenue && e.venueLat != null && e.venueLng != null) {
    mountInlineMiniMap(miniMapEl, { lat: e.venueLat, lng: e.venueLng, editable: false });
  }
  bindReviews(e);
}

actions.retryCatalog = async (_, button) => {
  button.disabled = true;
  button.dataset.busy = 'true';
  try {
    await retryCatalog();
  } finally {
    delete button.dataset.busy;
  }
  if (button.isConnected) actions.render();
};
