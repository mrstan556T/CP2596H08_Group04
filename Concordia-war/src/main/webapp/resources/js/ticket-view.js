import { $, esc, icon, paint } from './ui.js';
import { catalog } from './data.js';

const dateFormat = (options) =>
  new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Ho_Chi_Minh', ...options });
const monthFormat = dateFormat({ month: 'long', year: 'numeric' });
const dayFormat = dateFormat({ day: 'numeric' });
const weekdayFormat = dateFormat({ weekday: 'long' });
const shortMonth = dateFormat({ month: 'short', year: 'numeric' });
const shortWeekday = dateFormat({ weekday: 'short' });
const timeFormat = dateFormat({ hour: 'numeric', minute: '2-digit' });

export function countdownText(iso) {
  const diff = Date.parse(iso) - Date.now();
  if (!Number.isFinite(diff)) return '';
  if (diff <= 0) return 'Live or started';
  const hrs = Math.round(diff / 3600000);
  if (hrs < 1) return 'Starting soon';
  if (hrs < 24) return `In ${hrs} ${hrs === 1 ? 'hour' : 'hours'}`;
  const days = Math.ceil(diff / 86400000);
  if (days === 1) return 'Tomorrow';
  return `In ${days} days`;
}

export function ticketStubKind(status) {
  const st = String(status || '').toUpperCase();
  if (['VALID', 'CONFIRMED'].includes(st)) return 'valid';
  if (['CHECKED_IN', 'ADMITTED'].includes(st)) return 'checked';
  if (['PENDING_PAYMENT', 'PENDING_APPROVAL', 'WAITLISTED', 'INVITED', 'OFFERED'].includes(st)) return 'pending';
  return 'muted';
}

const localDate = (iso) => {
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? new Date(ms + 7 * 3600000).toISOString().slice(0, 10) : '';
};
const months = Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleString('en-US', { month: 'short' }));
const periodLabel = (period) => {
  if (period === 'ALL' || period === 'UPCOMING') return 'By date';
  const [year, month, day] = period.split('-');
  return month ? `${months[Number(month) - 1]} ${day ? Number(day) + ', ' : ''}${year}` : year;
};

export function ticketPeriodControl() {
  return `<div class="ticket-period" role="group" aria-label="Ticket dates">
    <button type="button" data-period="UPCOMING" aria-pressed="true">Upcoming</button>
    <button type="button" data-period="ALL" aria-pressed="false">All dates</button>
    <button type="button" popovertarget="ticket-dates" aria-pressed="false" aria-haspopup="dialog">
      ${icon('calendar-days', 16)}<span>By date</span>${icon('chevron-down', 14)}
    </button>
  </div>`;
}

function options(key, choices, active) {
  return choices.map(([value, text]) =>
    `<button type="button" data-${key}="${value}" aria-pressed="${value === active}">${text}</button>`
  ).join('');
}

export function ticketWorkspace(period) {
  return `<div class="tickets-workspace">
    <div class="ticket-controls">
      <div class="ticket-statuses" role="group" aria-label="Ticket status">
        ${options('status', [['all', 'All'], ['valid', 'Valid'], ['pending', 'Pending'], ['checked', 'Checked in'], ['muted', 'Other']], 'all')}
      </div>
      <div class="ticket-filters">
        <label class="ticket-search">${icon('search', 17)}
          <input type="search" name="ticketSearch" aria-label="Search tickets by event, venue or ticket number" placeholder="Search tickets">
        </label>
        <button type="button" class="ticket-filter-toggle" popovertarget="ticket-filters" aria-haspopup="dialog">
          ${icon('sliders-horizontal', 16)}Filters<span hidden></span>
        </button>
      </div>
    </div>
    <div class="ticket-subline">
      <p id="tickets-summary-bar" role="status" aria-atomic="true">Loading tickets…</p>
      <div class="ticket-jump" hidden>
        <button type="button" data-tk-step="-1" aria-label="Previous page">${icon('chevron-left', 15)}</button>
        <label>Page <input type="number" inputmode="numeric" data-tk-jump aria-label="Page number" min="1" required></label>
        <span></span>
        <button type="button" data-tk-step="1" aria-label="Next page">${icon('chevron-right', 15)}</button>
      </div>
      <a class="ticket-explore" href="#/member/discover">Explore events ${icon('arrow-right', 16)}</a>
    </div>
    <div id="ticket-filters" class="ticket-pop" popover="auto" role="dialog" aria-label="Ticket filters">
      <div class="ticket-pop-head"><strong>Filters</strong><button type="button" data-reset-options>Reset</button></div>
      <div class="ticket-types" role="group" aria-label="Ticket type">
        ${options('type', [['all', 'All tickets'], ['qr', 'My QR codes'], ['guest', 'Guest tickets']], 'all')}
      </div>
      <div class="ticket-choice" role="group" aria-label="Event order"><span>Sort by</span>
        ${options('sort', [['asc', 'Earliest'], ['desc', 'Latest']], 'asc')}
      </div>
      <div class="ticket-choice" role="group" aria-label="Events per page"><span>Events per page</span>
        ${options('limit', [[10, 10], [25, 25], [50, 50]], 10)}
      </div>
      <button type="button" class="ticket-done" popovertarget="ticket-filters" popovertargetaction="hide">Done</button>
    </div>
    <div id="ticket-dates" class="ticket-pop" popover="auto" role="dialog" aria-label="Choose a month or year">
      <div class="ticket-year">
        <button type="button" data-year-step="-1" aria-label="Previous year">${icon('chevron-left', 17)}</button>
        <input inputmode="numeric" aria-label="Year" maxlength="4" autocomplete="off">
        <button type="button" data-year-step="1" aria-label="Next year">${icon('chevron-right', 17)}</button>
      </div>
      <div class="ticket-years" role="group" aria-label="Years with tickets"></div>
      <div class="ticket-months" role="group" aria-label="Month"></div>
      <div class="ticket-pop-foot">
        <button type="button" data-today>Today</button>
        <button type="button" data-full-year>View full year</button>
      </div>
    </div>
    <div id="my-tickets" data-date="${esc(period)}" aria-busy="true">
      <div class="cc-skel-card" aria-hidden="true"></div>
    </div>
  </div>`;
}

function tkPageSlots(page, totalPages) {
  if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1);
  const s = new Set([1, totalPages, page, page - 1, page + 1].filter((n) => n >= 1 && n <= totalPages));
  const sorted = [...s].sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && sorted[i] - sorted[i - 1] > 1) out.push('…');
    out.push(sorted[i]);
  }
  return out;
}

const normalize = (value) => String(value ?? '')
  .normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('đ', 'd').trim();

function summary(matches, count, total, period) {
  const parts = [`${count === total ? count : count + ' of ' + total} ${total === 1 ? 'ticket' : 'tickets'}`];
  if (count > matches.length) parts.push(`${matches.length} ${matches.length === 1 ? 'event' : 'events'}`);
  if (period === 'UPCOMING') {
    const future = matches.flat().filter(({ row }) => row.hasQr && Date.parse(row.startDate) > Date.now());
    if (future.length) {
      const next = Math.min(...future.map(({ row }) => Date.parse(row.startDate)));
      parts.push(`Next event ${countdownText(new Date(next).toISOString()).toLowerCase()}`);
    }
  }
  return parts.map((part) => `<span>${esc(part)}</span>`).join('');
}

function emptyTickets(period, filtered) {
  const all = period === 'ALL';
  const upcoming = period === 'UPCOMING';
  const title = filtered ? 'No matching tickets' : all ? 'No tickets yet' : upcoming ? 'No upcoming tickets'
    : `No tickets for ${periodLabel(period)}`;
  const description = filtered ? 'Try a different search or filter.' : all
    ? 'Your tickets will appear here after you book an event.' : 'Choose another date or see all your tickets.';
  const action = filtered ? '<button type="button" data-tk-reset-filter>Clear filters</button>'
    : all ? '<a href="#/member/discover">Explore events</a>'
      : '<button type="button" data-period="ALL">View all tickets</button>';
  return `<div class="ticket-empty">
    ${icon(filtered ? 'search' : 'ticket', 32)}
    <h2>${esc(title)}</h2><p>${description}</p>${action}
  </div>`;
}

// Keep the service index on each ticket. A group must never span two pages.
function groupByEvent(filtered) {
  const groups = new Map();
  for (const entry of filtered) {
    const { eventId } = entry.row;
    const key = eventId ? String(eventId) : entry.index;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(entry);
  }
  // Prefer a usable personal pass even if a guest or an older order came first.
  const rank = ({ row }) => row.hasQr ? 0 : row.forGuest ? 2 : 1;
  return [...groups.values()].map((group) => group.sort((a, b) => rank(a) - rank(b)));
}

function ticketAction({ row, index }, describedBy) {
  return `<button type="button" class="ticket-view" data-ticket="${index}" aria-haspopup="dialog" aria-describedby="${describedBy}">
    ${icon(row.actionIcon, 18)}${esc(row.action)}
  </button>`;
}

function ticketIdentity(row) {
  const label = row.forGuest ? 'Guest ticket' : 'Your ticket';
  return row.number ? `${label} #${esc(row.number)}` : label;
}

function additionalTickets(entries, titleId, expanded, start = 0) {
  const size = 8;
  const end = Math.min(start + size, entries.length);
  return `<div class="ticket-extras" id="${titleId}-more"${expanded ? '' : ' inert'}>
    <ul>${entries.slice(start, end).map((entry) => {
      const { row, index } = entry;
      return `<li data-kind="${ticketStubKind(row.status)}">
        <div id="ticket-owner-${index}">
          <strong>${ticketIdentity(row)}</strong>
          <span class="ticket-state">${esc(row.statusLabel)}</span>
        </div>
        ${ticketAction(entry, `${titleId} ticket-owner-${index}`)}
      </li>`;
    }).join('')}
    ${entries.length > size ? `<li class="ticket-batch" aria-label="More tickets for this event">
      <button type="button" data-extra-start="${start - size}" ${!start ? 'disabled' : ''}>Previous</button>
      <span>${start + 1}–${end} of ${entries.length}</span>
      <button type="button" data-extra-start="${end}" ${end === entries.length ? 'disabled' : ''}>Next</button>
    </li>` : ''}</ul>
  </div>`;
}

function ticketCard([first, ...others], single, expanded) {
  const { row, index } = first;
  const { title, venue, eventId, status, statusLabel, startDate } = row;
  const titleId = `ticket-title-${index}`;
  const date = new Date(startDate);
  const dated = Boolean(startDate) && Number.isFinite(date.getTime());
  const event = eventId && catalog.find((e) => e.id === String(eventId) && e.isPublic !== false);
  const cover = event?.bannerUrl;
  const art = `<div class="ticket-art" aria-hidden="true">
    ${cover ? `<img src="${esc(cover)}" alt="" loading="${single ? 'eager' : 'lazy'}" decoding="async">` : ''}
  </div>`;
  const dateBlock = dated ? `<time class="ticket-date-block" datetime="${esc(date.toISOString())}">
    <span>${esc((single ? monthFormat : shortMonth).format(date))}</span>
    <strong>${esc(dayFormat.format(date))}</strong>
    <span>${esc((single ? weekdayFormat : shortWeekday).format(date))}</span>
  </time>` : '<span class="ticket-date-block">Date unavailable</span>';
  const eventLink = eventId
    ? `<a class="ticket-info" href="#/events/${encodeURIComponent(eventId)}">${single ? 'Event details' : esc(title)} ${icon('arrow-up-right', 16)}</a>`
    : '';
  const more = others.length ? `<button type="button" class="ticket-more" aria-expanded="${expanded}"
      aria-controls="${titleId}-more" aria-describedby="${titleId}">
    ${others.length} more ${others.length === 1 ? 'ticket' : 'tickets'} ${icon('chevron-down', 15)}
  </button>` : '';
  const options = `<div class="ticket-options">
    ${ticketAction(first, `${titleId} ${titleId}-status`)}
    ${dated ? `<button type="button" class="ticket-calendar" data-do="ticketIcs" data-id="${index}"
        aria-label="Add to calendar" title="Add to calendar" aria-describedby="${titleId}">
      ${icon('calendar-plus', single ? 16 : 19)}${single ? 'Add to calendar' : ''}
    </button>` : ''}
  </div>`;
  return `<article class="ticket-card ${single ? 'is-featured' : 'is-compact'}" data-kind="${ticketStubKind(status)}" aria-labelledby="${titleId}">
    ${single ? '' : `<div class="ticket-edge">${dateBlock}${art}</div>`}
    <div class="ticket-face">
      ${single ? art : ''}
      <div class="ticket-topline">
        <span id="${titleId}-status" class="ticket-state">${row.forGuest ? ticketIdentity(row) + ' · ' : ''}${esc(statusLabel)}</span>
        ${single ? eventLink : more}
      </div>
      <div class="ticket-caption">
        <h2 id="${titleId}">${single || !eventLink ? esc(title) : eventLink}</h2>
        <div class="ticket-when">
          <span>${icon('clock', 17)}${dated ? esc(timeFormat.format(date)) + ' GMT+7' : 'Time unavailable'}</span>
          ${venue ? `<span>${icon('map-pin', 17)}<span>${esc(venue)}</span></span>` : ''}
        </div>
      </div>
    </div>
    ${single ? `<div class="ticket-stub">${dateBlock}${options}</div>` : options}
    ${others.length ? additionalTickets(others, titleId, expanded) : ''}
  </article>`;
}

function matchesFilter(row, filter) {
  if (filter === 'qr') return row.hasQr;
  if (filter === 'guest') return row.forGuest;
  return filter === 'all' || ticketStubKind(row.status) === filter;
}

function pager(ticketPage, totalPages, start, end, eventCount) {
  return totalPages > 1
      ? `<div class="tk-pager" role="navigation" aria-label="Ticket pages">
          <span class="tk-pager-info">Showing <strong>${start + 1}–${end}</strong> of <strong>${eventCount}</strong> events</span>
          <div class="tk-pager-nav">
            <button type="button" class="tk-pg-btn" data-tk-page="${ticketPage - 1}" ${ticketPage <= 1 ? 'disabled' : ''}>${icon('chevron-left', 14)}<span>Prev</span></button>
            <div class="tk-pg-nums">${tkPageSlots(ticketPage, totalPages)
              .map((slot) =>
                slot === '…'
                  ? '<span class="tk-pg-gap" aria-hidden="true">…</span>'
                  : `<button type="button" class="tk-pg-num" data-tk-page="${slot}" aria-current="${slot === ticketPage ? 'page' : 'false'}">${slot}</button>`,
              )
              .join('')}</div>
            <button type="button" class="tk-pg-btn" data-tk-page="${ticketPage + 1}" ${ticketPage >= totalPages ? 'disabled' : ''}><span>Next</span>${icon('chevron-right', 14)}</button>
          </div>
        </div>`
      : '';
}

function mountTicketPopups(page, signal) {
  for (const popup of page.querySelectorAll('.ticket-pop')) {
    const trigger = $(`[popovertarget="${popup.id}"]`, page);
    const place = () => {
      if (!popup.matches(':popover-open')) return;
      const anchor = trigger.getBoundingClientRect();
      if (anchor.bottom < 0 || anchor.top > innerHeight) return popup.hidePopover();
      const x = Math.min(innerWidth - popup.offsetWidth - 10, anchor.right - popup.offsetWidth);
      const y = anchor.bottom + 8 + popup.offsetHeight < innerHeight || anchor.top < popup.offsetHeight + 8
        ? anchor.bottom + 8 : anchor.top - popup.offsetHeight - 8;
      popup.style.left = Math.max(10, x) + 'px';
      popup.style.top = Math.max(10, Math.min(y, innerHeight - popup.offsetHeight - 10)) + 'px';
    };
    popup.addEventListener('toggle', place, { signal });
    window.addEventListener('resize', place, { signal });
    window.addEventListener('scroll', place, { passive: true, signal });
  }
}

function mountTicketDates(page, root, tickets, refresh, signal) {
  const popup = $('#ticket-dates', page);
  const input = $('input', popup);
  const today = localDate(new Date().toISOString());
  const counts = new Map();
  for (const item of tickets) {
    const month = item.date.slice(0, 7);
    if (month) counts.set(month, (counts.get(month) || 0) + 1);
  }
  const years = [...new Set([...counts.keys()].map((date) => date.slice(0, 4)))].sort();
  const yearList = $('.ticket-years', popup);
  const monthGrid = $('.ticket-months', popup);
  const fullYear = $('[data-full-year]', popup);
  const validYear = () => /^[1-9]\d{3}$/.test(input.value);
  function drawYear() {
    const year = input.value;
    for (const b of yearList.children) b.setAttribute('aria-pressed', String(b.dataset.year === year));
    fullYear.disabled = !validYear();
    fullYear.textContent = validYear() ? 'All of ' + year : 'View full year';
    monthGrid.innerHTML = months.map((name, i) => {
      const period = year + '-' + String(i + 1).padStart(2, '0');
      const n = counts.get(period) || 0;
      return `<button type="button" data-period="${esc(period)}" aria-pressed="${root.dataset.date === period}"
        ${validYear() ? '' : 'disabled'} aria-label="${name} ${esc(year)}, ${n} ${n === 1 ? 'ticket' : 'tickets'}">
        ${name}${n ? `<small>${n}</small>` : ''}
      </button>`;
    }).join('');
  }
  popup.addEventListener('beforetoggle', (e) => {
    if (e.newState !== 'open') return;
    const year = root.dataset.date.slice(0, 4);
    input.value = /^\d{4}$/.test(year) ? year : today.slice(0, 4);
    yearList.innerHTML = years.length === 1 && years[0] === input.value ? ''
      : years.map((y) => `<button type="button" data-year="${y}">${y}</button>`).join('');
    drawYear();
  }, { signal });
  input.addEventListener('focus', () => input.select(), { signal });
  input.addEventListener('input', drawYear, { signal });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      if (validYear()) fullYear.click();
    }
  }, { signal });
  page.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    const { year, yearStep, period } = button.dataset;
    if (year || yearStep) {
      const base = validYear() ? Number(input.value) : Number(today.slice(0, 4));
      input.value = year || String(Math.min(9999, Math.max(1000, base + Number(yearStep))));
      drawYear();
      return;
    }
    const selected = period || (button === fullYear && validYear() ? input.value : button.hasAttribute('data-today') ? today : '');
    if (!selected) return;
    root.dataset.date = selected;
    if (popup.matches(':popover-open')) popup.hidePopover();
    refresh();
    if (!button.isConnected) $('.ticket-period [aria-pressed=true]', page)?.focus({ preventScroll: true });
  }, { signal });
}

export function mountTicketList(root, tickets, addToCalendar, signal) {
  const page = root.closest('.page-tickets');
  const search = $('[name=ticketSearch]', page);
  const options = $('#ticket-filters', page);
  const dates = $('.ticket-period', page);
  const dateToggle = $('[popovertarget]', dates);
  const defaults = { type: 'all', sort: 'asc', limit: 10 };
  const state = { ...defaults, status: 'all' };
  const indexed = tickets.map((row, index) => ({ row, index, date: localDate(row.startDate) }));
  const groups = groupByEvent(indexed);
  const memberPeriod = (entry, period) => period === 'ALL' || (period === 'UPCOMING'
    ? entry.row.upcoming !== false : entry.date.startsWith(period));
  const jump = $('.ticket-jump', page);
  const pageInput = $('[data-tk-jump]', jump);
  const next = $('[data-tk-step="1"]', jump);
  let totalPages = 1, ticketPage = 1;
  let visibleGroups = [];

  function refresh(requestedPage = 1) {
    const period = root.dataset.date;
    const query = normalize(search.value);
    const status = state.status;
    const typed = [];
    const matches = [];
    let eventCount = 0;
    for (const group of groups) {
      const dated = group.filter((entry) => memberPeriod(entry, period));
      if (!dated.length) continue;
      eventCount++;
      // Guest orders may omit the venue. Only match locations returned for this member.
      const byEvent = !query || dated.some(({ row }) => normalize(`${row.title} ${row.venue || ''}`).includes(query));
      const filtered = dated.filter(({ row }) =>
        matchesFilter(row, state.type) && (byEvent || (row.number && ('#' + row.number).includes(query))));
      typed.push(...filtered.map(({ row }) => row));
      const entries = filtered.filter(({ row }) => matchesFilter(row, status));
      if (entries.length) matches.push(entries);
    }
    const direction = state.sort === 'asc' ? 1 : -1;
    matches.sort((a, b) => direction * (Date.parse(a[0].row.startDate) - Date.parse(b[0].row.startDate)));
    const count = matches.reduce((sum, group) => sum + group.length, 0);
    const total = indexed.filter((entry) => memberPeriod(entry, period)).length;
    for (const button of dates.querySelectorAll('[data-period]'))
      button.setAttribute('aria-pressed', String(button.dataset.period === period));
    dateToggle.setAttribute('aria-pressed', String(!['UPCOMING', 'ALL'].includes(period)));
    $('span', dateToggle).textContent = periodLabel(period);
    for (const key of ['status', 'type', 'sort', 'limit']) {
      for (const button of page.querySelectorAll(`button[data-${key}]`))
        button.setAttribute('aria-pressed', String(button.dataset[key] === String(state[key])));
    }
    $('[data-status=muted]', page).hidden = status !== 'muted' && !typed.some((row) => ticketStubKind(row.status) === 'muted');
    const active = Object.keys(defaults).filter((key) => state[key] !== defaults[key]).length;
    const badge = $('.ticket-filter-toggle span', page);
    badge.hidden = !active;
    badge.textContent = active || '';
    $('#tickets-summary-bar', page).innerHTML = summary(matches, count, total, period);
    totalPages = Math.max(1, Math.ceil(matches.length / state.limit));
    ticketPage = Math.max(1, Math.min(totalPages, requestedPage));
    jump.hidden = totalPages === 1;
    pageInput.disabled = jump.hidden;
    pageInput.max = totalPages;
    pageInput.value = ticketPage;
    $('span', jump).textContent = 'of ' + totalPages;
    $('[data-tk-step="-1"]', jump).disabled = ticketPage === 1;
    next.disabled = ticketPage === totalPages;
    next.setAttribute('aria-label', 'Next page');
    const start = (ticketPage - 1) * state.limit;
    const end = Math.min(start + state.limit, matches.length);
    visibleGroups = matches.slice(start, end);
    const cards = visibleGroups
      .map((group) => ticketCard(group, tickets.length === 1, matches.length === 1))
      .join('');
    root.innerHTML = cards
      ? `<div class="ticket-list">${cards}</div>${pager(ticketPage, totalPages, start, end, matches.length)}`
      : emptyTickets(period, eventCount > 0);
    root.setAttribute('aria-busy', 'false');
    for (const img of root.querySelectorAll('.ticket-art img')) {
      if (img.complete && !img.naturalWidth) img.remove();
      else img.addEventListener('error', () => img.remove(), { once: true });
    }
    paint();
  }

  function goTo(number) {
    if (!Number.isInteger(number) || number < 1 || number > totalPages) return;
    refresh(number);
    $('[data-ticket]', root)?.focus({ preventScroll: true });
    const controls = $('.ticket-controls', page);
    if (controls.getBoundingClientRect().top < 70) controls.scrollIntoView({ block: 'start' });
  }
  mountTicketPopups(page, signal);
  mountTicketDates(page, root, indexed, refresh, signal);
  search.addEventListener('input', () => refresh(), { signal });
  pageInput.addEventListener('focus', () => pageInput.select(), { signal });
  pageInput.addEventListener('input', () => {
    const editing = pageInput.valueAsNumber !== ticketPage;
    next.disabled = !editing && ticketPage === totalPages;
    next.setAttribute('aria-label', editing ? 'Go to page' : 'Next page');
  }, { signal });
  pageInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (pageInput.reportValidity()) goTo(pageInput.valueAsNumber);
    }
  }, { signal });
  page.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    const data = button.dataset;
    if (button.matches('.ticket-more')) {
      const panel = $('#' + button.getAttribute('aria-controls'), root);
      panel.inert = !panel.inert;
      button.setAttribute('aria-expanded', String(!panel.inert));
    } else if (data.tkPage && !button.disabled) {
      goTo(Number(data.tkPage));
    } else if (data.extraStart) {
      const panel = button.closest('.ticket-extras');
      const card = button.closest('.ticket-card');
      const id = card.getAttribute('aria-labelledby');
      const group = visibleGroups.find(([entry]) => id === 'ticket-title-' + entry.index);
      panel.outerHTML = additionalTickets(group.slice(1), id, true, Number(data.extraStart));
      paint();
      $('.ticket-extras [data-ticket]', card)?.focus({ preventScroll: true });
      $('.ticket-extras', card)?.scrollIntoView({ block: 'nearest' });
    } else if (button === next && pageInput.valueAsNumber !== ticketPage) {
      if (pageInput.reportValidity()) goTo(pageInput.valueAsNumber);
    } else if (data.tkStep) {
      goTo(ticketPage + Number(data.tkStep));
    } else if (data.do === 'ticketIcs') {
      addToCalendar(Number(data.id));
    } else if (button.hasAttribute('data-tk-reset-filter')) {
      search.value = '';
      Object.assign(state, defaults, { status: 'all' });
      refresh();
      search.focus({ preventScroll: true });
    } else if (button.hasAttribute('data-reset-options')) {
      Object.assign(state, defaults);
      refresh();
    } else if (options.contains(button) || button.closest('.ticket-statuses')) {
      const key = Object.keys(state).find((name) => Object.hasOwn(data, name));
      if (!key) return;
      state[key] = key === 'limit' ? Number(data[key]) : data[key];
      refresh();
    }
  }, { signal });
  refresh();
  $('.ticket-list', root)?.classList.add('is-entering');
}
