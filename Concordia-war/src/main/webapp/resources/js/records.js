import { refundLimit, releasable, usd } from './rules.js';
import { request } from './gateway.js';
import { $, $$, esc, table, btn, area, modal, paint, toast, select, icon, empty } from './ui.js';
import { PALETTE, renderAreaChart, renderBarChart, renderDoughnutChart, renderGaugeChart } from './analytics-charts.js';

export const records = (name, offline = '') =>
  `<div data-records="${name}" role="status"><div class="cc-skel-table" aria-label="Loading records"></div></div>`;
const recordCache = new Map();
document.addEventListener('sessionchange', () => recordCache.clear());
document.addEventListener('ledgerchange', () => recordCache.clear());
document.addEventListener('recordschange', () => recordCache.clear());
const choices = {
  attendance: { VERIFY_ATTENDANCE: 'Verify attendance evidence', REQUEST_EVIDENCE: 'Request more evidence' },
  cases: { RECORD_VIOLATION: 'Record violation', VERIFY: 'Verify evidence', ESCALATE: 'Refer to Management' },
  referrals: {
    APPROVE: 'Approve reviewed claim',
    REJECT: 'Reject claim',
    UPHOLD: 'Uphold ruling',
    OVERTURN: 'Overturn ruling',
  },
  refunds: { POST: 'Confirm remaining refund', RECONCILE: 'Reconcile pending amount' },
  escrow: { RELEASE: 'Confirm cleared amount' },
  moderators: { SUSPEND: 'Suspend', RESTORE: 'Restore' },
  members: {
    REJECT_HOST: 'Reject Paid Host application',
    REVOKE_HOST: 'Revoke Paid Host verification',
    VERIFY_HOST: 'Verify Paid Host',
    FREEZE_SALES: 'Restrict sales and withdrawals',
    SUSPEND: 'Suspend',
    RESTORE: 'Restore',
  },
  withdrawals: {
    APPROVE: 'Approve request', REJECT: 'Reject request', MARK_UNKNOWN: 'Hold for reconciliation',
    CONFIRM_PAID: 'Reconciled as paid', CONFIRM_FAILED: 'Reconciled as failed · restore funds',
  },
  milestones: { PUBLISH: 'Publish locked milestone' },
  games: { PUBLISH: 'Publish game', DEACTIVATE: 'Deactivate game', DELETE_DRAFT: 'Delete draft' },
  offers: { PUBLISH: 'Publish locked terms', ARCHIVE: 'Archive', RESTORE: 'Restore' },
};
function filters(root) {
  const panel = root.closest('.panel') || root;
  const data = { zone: document.body.dataset.zone };
  for (const el of $$('input[name],select[name]', panel)) {
    if (el.closest('[data-records]') || el.matches('[data-local-filter],[data-table-filter]')) continue;
    data[el.name] = el.tagName === 'SELECT' ? el.selectedOptions[0]?.text : el.value.trim();
  }
  if (root.dataset.records === 'report') {
    data.eventId = $('[name=hostedEvent]')?.value;
    data.from = $('.filters [name=from]')?.value;
    data.to = $('.filters [name=to]')?.value;
    data.categoryId = $('.filters [name=categoryId]')?.value;
  }
  return data;
}
async function refresh(root) {
  root.controller?.abort();
  const controller = (root.controller = new AbortController());
  const key = root.dataset.records,
    params = filters(root);
  if (params.from && params.to && params.to < params.from) {
    root.textContent = 'Choose an end date on or after the start date.';
    return;
  }
  if (key === 'report' && $('[name=hostedEvent]') && !/^\d+$/.test(params.eventId || '')) {
    root.textContent = 'Choose a hosted event above to view its report.';
    return;
  }
  const cacheable =
    ['ledger', 'coins'].includes(key) || ['moderator', 'admin'].includes(params.zone);
  const cacheKey = cacheable ? JSON.stringify({ key, ...params }) : null;
  const cachedEntry = cacheKey ? recordCache.get(cacheKey) : null;
  const cached = cachedEntry?.data || null;
  const fresh = cachedEntry && Date.now() - cachedEntry.at < 15000;
  const paintResponse = (response) => {
    const { columns, rows, totals } = response;
    if (!Array.isArray(columns) || !columns.length || !Array.isArray(rows)) throw new Error();
    if (key === 'report' && document.body.dataset.zone === 'moderator' && response.scope !== 'AGGREGATE')
      throw Error();
    if (
      key === 'report' &&
      params.zone === 'member' &&
      (response.scope !== 'OWN_EVENT' || String(response.eventId) !== params.eventId)
    )
      throw Error();
    const allowed = rows.map((row) =>
      (row.actions || []).filter((a) => Object.hasOwn(choices[key] || {}, a) && eligible(key, a, row)),
    );
    const batch = key === 'escrow' && allowed.some((a) => a.includes('RELEASE'));
    const actionable = allowed.some((a) => a.length);
    const headers = columns.map(esc);
    if (batch) headers.push('Batch');
    if (actionable) headers.push('Action');
    const formatCell = (v) => {
      const s = String(v ?? '');
      const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?Z$/.exec(s);
      return m ? `${m[1]} ${m[2]} UTC` : s;
    };
    const cells = rows.map((row, i) => {
      if (row.cells.length !== columns.length) throw new Error();
      const values = row.cells.map((v, ci) => formatTableCell(columns[ci], formatCell(v), ci, key));
      if (batch) values.push(allowed[i].includes('RELEASE')
        ? `<input type="checkbox" data-release="${i}" aria-label="Release ticket ${esc(row.id)}">` : '');
      if (actionable) {
        const isPubOffer =
          key === 'offers' &&
          (row.status === 'PUBLISHED' || String(row.cells[4] || '').toUpperCase() === 'PUBLISHED');
        values.push(allowed[i].length ? `<div class="cell-actions">${btn(isPubOffer ? 'Manage' : 'Review', 'recordReview', i)}</div>` : '');
      }
      return values;
    });
    if (['refunds', 'escrow'].includes(key)) {
      headers.push('Reconciliation');
      rows.forEach((r, i) => {
        const text = summary(key, r);
        const parts = text.split(' · ');
        const truncated = parts.length > 2 || text.length > 64;
        const shortText = parts.length > 2 ? parts.slice(0, 2).join(' · ') + '…' : text;
        cells[i].push(
          truncated
            ? `<div class="cell-expand-wrap"><span class="cell-compact" title="${esc(text)}">${esc(shortText)}</span><button type="button" class="cell-expand-btn" data-do="inspectText" data-title="Reconciliation details" data-full="${esc(text)}">Details</button></div>`
            : `<span class="cell-compact">${esc(text)}</span>`,
        );
      });
    }
    if (key === 'report') {
      root.innerHTML = buildReportView(response, params, headers, cells);
      mountReportCanvas(root, response);
      if (rows.length && params.zone !== 'member') {
        const download = $('.export-csv-btn', root);
        if (download) {
          download.onclick = async () => {
            if (download.disabled) return;
            download.disabled = true;
            download.dataset.busy = 'true';
            try {
              const grant = await request('reports.authorizeExport', { ...params, reportId: response.reportId });
              if (
                !grant?.auditId ||
                !download.isConnected ||
                (params.zone === 'moderator' && grant.scope !== 'AGGREGATE')
              )
                throw Error();
            } catch {
              toast('Export not authorized or audit unavailable.');
              return;
            } finally {
              download.disabled = false;
              delete download.dataset.busy;
            }
            const data = [columns, ...rows.map((r) => r.cells)]
              .map((row) =>
                row
                  .map(
                    (v) =>
                      '"' +
                      String(v ?? '')
                        .replace(/^[\s]*[=+@-]/, "'$&")
                        .replaceAll('"', '""') +
                      '"',
                  )
                  .join(','),
              )
              .join('\n');
            const a = document.createElement('a');
            a.href = URL.createObjectURL(new Blob([data], { type: 'text/csv' }));
            a.download = (response.reportId || 'report').toLowerCase().replace(/[^a-z0-9]+/g, '-') + '.csv';
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 1000);
          };
        }
      }
    } else if (key === 'coins') {
      mountCoinHistory(root, headers, rows, cells);
    } else {
      root.innerHTML = table(headers, cells);
      if (batch) mountSettlement(root, rows);
      const bar = root.closest('.panel')?.querySelector('.table-toolbar');
      if (bar) {
        const q = bar.querySelector('[data-table-filter]');
        if (q) q.dispatchEvent(new Event('input', { bubbles: true }));
        else {
          const counter = bar.querySelector('[data-row-count]');
          if (counter) counter.textContent = rows.length ? `${rows.length} ${rows.length === 1 ? 'record' : 'records'}` : '';
        }
      }
    }
    if (totals && ['ledger', 'report'].includes(key))
      $$('.kpis h3').forEach((el, i) => {
        el.textContent = totals[i] ?? '—';
        el.removeAttribute('aria-label');
      });
    $$('[data-do=recordReview]', root).forEach(
      (b) => (b.onclick = () => review(root, rows[b.dataset.id], allowed[b.dataset.id], columns)),
    );
    paint();
  };
  if (cached) {
    try {
      paintResponse(cached);
    } catch {}
    if (fresh) return;
  } else {
    root.innerHTML = '<div class="cc-skel-table" aria-label="Loading records"></div>';
  }
  try {
    const response = await request('records.list', { view: key, ...params }, controller.signal);
    if (controller.signal.aborted || !root.isConnected) return;
    const changed = !cached || JSON.stringify(response) !== JSON.stringify(cached);
    if (cacheKey) recordCache.set(cacheKey, { data: response, at: Date.now() });
    if (changed) paintResponse(response);
  } catch {
    if (cached || controller.signal.aborted || !root.isConnected) return;
    root.innerHTML = `<div class="cc-error-box"><span>Records unavailable.</span>${btn('Retry', 'recordRetry', '', 'outline')}</div>`;
    $('button', root).onclick = () => refresh(root);
  }
}
const COIN_FILTER_RULES = [
  null,
  /check[\s_-]?in|daily/i,
  /game|wheel|quiz|crossword|play/i,
  /achieve|milestone|bonus/i,
  /redeem|voucher|spend/i,
];

function rwPageSlots(page, totalPages) {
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

function mountCoinHistory(root, headers, rows, cells) {
  const panelEl = root.closest('.panel');
  const bar = panelEl?.querySelector('.table-toolbar');
  const searchEl = bar?.querySelector('[data-coin-search]');
  const typeEl = bar?.querySelector('[data-coin-type]');
  const counterEl = bar?.querySelector('[data-row-count]');
  const plainRows = rows.map((r, i) => ({
    cells: cells[i],
    raw: r.cells.map((v) => String(v ?? '')),
    haystack: r.cells.map((v) => String(v ?? '').replaceAll('_', ' ')).join(' ').toLowerCase(),
  }));

  let page = 1;
  let pageSize = Number(root.dataset.pageSize || 10);
  if (![10, 25, 50].includes(pageSize)) pageSize = 10;

  const getFiltered = () => {
    const q = (searchEl?.value || '').trim().toLowerCase();
    const selIdx = typeEl ? typeEl.selectedIndex : 0;
    const rule = COIN_FILTER_RULES[selIdx] || null;
    return plainRows.filter((item) => (!q || item.haystack.includes(q)) && (!rule || rule.test(item.haystack)));
  };

  root._coinExport = () => ({
    headers: headers.map((h) => h.replace(/<[^>]+>/g, '')),
    rows: getFiltered().map((item) => item.raw),
  });

  const renderPage = () => {
    const filtered = getFiltered();
    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    if (page > totalPages) page = totalPages;
    const start = (page - 1) * pageSize;
    const slice = filtered.slice(start, start + pageSize);

    if (counterEl) {
      const q = (searchEl?.value || '').trim();
      const selIdx = typeEl ? typeEl.selectedIndex : 0;
      counterEl.textContent = plainRows.length
        ? q || selIdx > 0
          ? `${total.toLocaleString('en-US')} of ${plainRows.length.toLocaleString('en-US')} shown`
          : `${plainRows.length.toLocaleString('en-US')} ${plainRows.length === 1 ? 'record' : 'records'}`
        : '';
    }

    const emptyHtml = plainRows.length
      ? `<div class="rw-empty-inline">No matching coin transactions.</div>`
      : empty('No coin history yet', 'Check in daily or play mini-games to earn your first coins.', 'coins');

    const pagerHtml =
      total > 10
        ? `<div class="rw-pager" aria-label="Coin history pagination">
            <div class="rw-pager-info">
              <span>Showing <strong>${(start + 1).toLocaleString('en-US')}–${Math.min(start + pageSize, total).toLocaleString('en-US')}</strong> of <strong>${total.toLocaleString('en-US')}</strong></span>
              <div class="rw-size-group" role="group" aria-label="Rows per page">${[10, 25, 50]
                .map(
                  (sz) =>
                    `<button type="button" data-coin-size="${sz}" aria-pressed="${pageSize === sz}">${sz}</button>`,
                )
                .join('')}</div>
            </div>
            ${
              totalPages > 1
                ? `<div class="rw-pager-nav">
                    <button type="button" class="rw-pg-btn" data-coin-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>${icon('chevron-left', 14)}<span>Prev</span></button>
                    <div class="rw-pg-nums">${rwPageSlots(page, totalPages)
                      .map((slot) =>
                        slot === '…'
                          ? '<span class="rw-pg-gap" aria-hidden="true">…</span>'
                          : `<button type="button" class="rw-pg-num" data-coin-page="${slot}" aria-current="${slot === page ? 'page' : 'false'}">${slot}</button>`,
                      )
                      .join('')}</div>
                    <button type="button" class="rw-pg-btn" data-coin-page="${page + 1}" ${page >= totalPages ? 'disabled' : ''}><span>Next</span>${icon('chevron-right', 14)}</button>
                  </div>`
                : ''
            }
          </div>`
        : '';

    root.innerHTML = table(headers, slice.map((item) => item.cells), emptyHtml) + pagerHtml;
    paint();
    $$('[data-coin-page]', root).forEach((b) => {
      b.onclick = () => {
        const next = Number(b.dataset.coinPage);
        if (next >= 1 && next <= totalPages && next !== page) {
          page = next;
          renderPage();
        }
      };
    });
    $$('[data-coin-size]', root).forEach((b) => {
      b.onclick = () => {
        const sz = Number(b.dataset.coinSize);
        if (sz !== pageSize) {
          pageSize = sz;
          root.dataset.pageSize = String(sz);
          page = 1;
          renderPage();
        }
      };
    });
  };

  if (searchEl) {
    searchEl.oninput = () => {
      page = 1;
      renderPage();
    };
  }
  if (typeEl) {
    typeEl.onchange = () => {
      page = 1;
      renderPage();
    };
  }
  renderPage();
}

function gameDetailsHtml(row) {
  try {
    const data = JSON.parse(row.details || '{}');
    if (Array.isArray(data.segments))
      return `<div class="game-preview-list stack">${data.segments
        .map(
          (s) =>
            `<p><strong>${esc(s.label)}</strong> · ${esc(s.coinReward)} coins · ${esc((s.basisPoints / 100).toFixed(2))}%</p>`,
        )
        .join('')}</div>`;
    if (Array.isArray(data.questions))
      return `<div class="game-preview-list stack">${data.questions
        .map((q, i) => {
          const opts = Array.isArray(q.choices) ? q.choices : Array.isArray(q.options) ? q.options : null;
          const meta = q.direction
            ? ` · ${esc(q.direction)} (${esc(q.row)}, ${esc(q.column)})`
            : '';
          return `<section><strong>${i + 1}. ${esc(q.prompt)}</strong>${opts ? '<ol>' + opts.map((o) => '<li>' + esc(o) + '</li>').join('') + '</ol>' : ''}<p>Answer: ${esc(q.answer ?? q.correct)}${meta}</p></section>`;
        })
        .join('')}</div>`;
  } catch {}
  return row.details ? `<p class="review-note">${esc(row.details)}</p>` : '';
}
function review(root, row, allowed, columns = []) {
  const view = root.dataset.records;
  const modalTitles = {
    cases: 'Review dispute',
    attendance: 'Verify attendance',
    offers: 'Manage offer',
    milestones: 'Review milestone',
    games: 'Review game version',
    withdrawals: 'Review payout request',
    refunds: 'Review refund',
  };
  const heading =
    view === 'withdrawals'
      ? `Request #${row.cells[0]} · ${row.cells[1]} · $${row.cells[3]}`
      : row.cells[0];
  const note =
    view === 'withdrawals' && !row.details && row.cells[2]
      ? `Destination: ${row.cells[2]}`
      : view === 'games'
        ? ''
        : row.details;
  const fmtVal = (v) => {
    const s = String(v ?? '');
    const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?Z$/.exec(s);
    if (m) return `${m[1]} ${m[2]} UTC`;
    return s.includes('@') ? s : prettyLabel(s);
  };
  const fieldsHtml =
    columns.length > 1
      ? `<dl class="review-meta-grid">${columns
          .slice(1)
          .map((col, idx) => {
            const val = row.cells[idx + 1];
            if (val == null || val === '') return '';
            return `<div><dt>${esc(col)}</dt><dd>${esc(fmtVal(val))}</dd></div>`;
          })
          .filter(Boolean)
          .join('')}</dl>`
      : '';
  const meta =
    (view === 'games' ? gameDetailsHtml(row) : '') +
    [note, summary(view, row), row.evidenceSummary]
      .filter(Boolean)
      .map((line) => `<p class="review-note">${esc(line)}</p>`)
      .join('');
  const editableGame =
    view === 'games' &&
    row.editable === true &&
    ['MILLIONAIRE', 'CROSSWORD'].includes(row.kind);
  const d = modal(
    modalTitles[view] || 'Review record',
    `<div class="review-summary"><div class="review-head"><h3>${esc(heading)}</h3></div>${fieldsHtml}${meta}${(row.history || []).map((h) => '<p class="review-note">' + esc(h.reason) + '</p>').join('')}</div>${editableGame ? '<button type="button" class="outline" data-edit-game>Edit draft questions</button>' : ''}<form method="post" class="stack">
 <label>Decision<select required name="decision"><option value="">Choose an action</option>${allowed.map((k) => `<option value="${k}">${view === 'refunds' && k === 'RECONCILE' && row.unknownOutcome ? 'Confirmed not posted · retry' : choices[view][k]}</option>`).join('')}</select></label>
 ${area('Reason', 'reason', '', 'required maxlength="300"')}<button class="primary" type="submit">Confirm decision</button><p class="feedback" role="status"></p></form>`,
  );
  const editGameBtn = $('[data-edit-game]', d);
  if (editGameBtn) {
    editGameBtn.onclick = () => {
      try {
        const parsed = JSON.parse(row.details || '{}');
        if (!Array.isArray(parsed.questions) || !parsed.questions.length) throw new Error();
        d.close();
        document.dispatchEvent(
          new CustomEvent('editgamedraft', {
            detail: {
              draft: {
                id: row.id,
                kind: row.kind,
                gameType: row.kind === 'MILLIONAIRE' ? '0' : '1',
                title: row.topic || row.cells[1] || '',
                maxRewardCoins: row.cap ?? row.cells[2] ?? 10,
                questions: parsed.questions,
              },
              onDone: () => {
                if (root.isConnected) refresh(root, true);
              },
            },
          }),
        );
      } catch {
        toast('Unable to open draft editor.');
      }
    };
  }
  for (const appeal of [false, true]) {
    if (!(appeal ? row.hasAppealEvidence : row.hasEvidence)) continue;
    const show = document.createElement('button');
    show.type = 'button';
    show.textContent = appeal ? 'View appeal evidence' : 'View private evidence';
    $('form', d).before(show);
    show.onclick = async () => {
      show.disabled = true;
      show.dataset.busy = 'true';
      try {
        const r = await request('support.evidence', { id: row.id, appeal });
        const image = new Image();
        image.src = r.image;
        image.alt = 'Evidence';
        image.style.maxWidth = '100%';
        show.replaceWith(image);
      } catch {
        show.textContent = 'Unable to load evidence. Retry';
        show.disabled = false;
      } finally {
        delete show.dataset.busy;
      }
    };
  }
  $('form', d).onsubmit = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    const f = e.target,
      b = $('button', f);
    if (b.disabled) return;
    b.disabled = true;
    b.dataset.busy = 'true';
    try {
      if (!allowed.includes(f.elements.decision.value) || !eligible(view, f.elements.decision.value, row))
        throw Error();
      if (!row.id || row.version == null) throw new Error();
      const result = await request('records.decide', {
        view,
        ...(view === 'refunds' && f.elements.decision.value === 'POST'
          ? { amountCents: refundLimit(row) }
          : view === 'escrow'
            ? { amountCents: row.clearedCents }
            : {}),
        ...(view === 'withdrawals' && row.status === 'PROCESSING'
          ? {confirmedOutcome: f.elements.decision.value === 'CONFIRM_PAID' ? 'PAID' : 'FAILED'} : {}),
        ...(view === 'refunds' && row.unknownOutcome && f.elements.decision.value === 'RECONCILE'
          ? {confirmedOutcome: 'NOT_POSTED', operationId: row.operationId} : {}),
        id: row.id,
        version: row.version,
        decision: f.elements.decision.value,
        reason: f.elements.reason.value.trim(),
      });
      if (result?.id !== row.id || result.status !== 'RECORDED') throw new Error();
      recordCache.clear();
      d.close();
      toast('Decision recorded.');
    } catch {
      $('.feedback', f).textContent = 'Decision unconfirmed. Check the latest status.';
    } finally {
      delete b.dataset.busy;
    }
    if (root.isConnected) refresh(root);
  };
}
export function mountRecords() {
  $$('[data-records]').forEach(refresh);
}
document.addEventListener('change', (e) => {
  const filter = e.target;
  if (filter.matches('[name=hostedEvent]') || filter.closest('.filters'))
    $$('[data-records=report]').forEach(refresh);
  if (
    filter.matches('select:not([data-local-filter]),input[type=date]') &&
    !filter.closest('.filters') &&
    filter.name !== 'hostedEvent'
  )
    filter.closest('.panel')?.querySelectorAll('[data-records]').forEach(refresh);
});
let timer;
document.addEventListener('input', (e) => {
  const root = e.target.closest('.panel')?.querySelector('[data-records]');
  if (root && e.target.type === 'search' && !e.target.matches('[data-table-filter]')) {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (root.isConnected) refresh(root);
    }, 250);
  }
});

document.addEventListener('ledgerchange', mountRecords);

function eligible(view, action, row) {
  if (view === 'attendance')
    return (
      row.assigned === true && row.status === 'REFERRED' && Date.parse(row.endDate) + 1800000 <= Date.now()
    );
  if (view === 'refunds')
    return action === 'POST'
      ? refundLimit(row) > 0 && !row.holdReason
      : row.unknownOutcome || row.pendingCents > 0;
  if (view === 'escrow') return releasable(row);
  if (['milestones', 'games'].includes(view) && action === 'PUBLISH')
    return row.status === 'DRAFT' && row.validated === true;
  if (view === 'games' && action === 'DEACTIVATE') return row.status === 'ACTIVE';
  if (view === 'games' && action === 'DELETE_DRAFT') return row.status === 'DRAFT' && row.editable === true;
  if (view === 'offers' && action === 'PUBLISH')
    return (
      row.status === 'DRAFT' && row.stock > 0 && row.budget > 0 && Date.parse(row.expiresAt) > Date.now()
    );
  return true;
}
function summary(view, r) {
  const next = r.unknownOutcome ? 'Verify operation ' + r.operationId + ' before retrying' : r.holdReason || r.nextAction || r.nextOwner || '';
  if (view === 'refunds')
    return [
      `Entitled ${usd(r.entitlementCents)}`,
      `Pending ${usd(r.pendingCents)}`,
      `Posted ${usd(r.postedCents)}`,
      r.source ? prettyLabel(r.source) : 'Unfunded',
      refundLimit(r) ? 'Available ' + usd(refundLimit(r)) : 'On hold',
      next,
    ]
      .filter(Boolean)
      .join(' · ');
  if (view === 'escrow')
    return [releasable(r) ? 'Cleared ' + usd(r.clearedCents) : 'Release blocked', next]
      .filter(Boolean)
      .join(' · ');
  return next;
}

function mountSettlement(root, rows) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'primary settlement-batch-btn';
  const selected = () => $$('[data-release]:checked', root).map((el) => rows[Number(el.dataset.release)]);
  const total = (list) => usd(list.reduce((n, item) => n + item.clearedCents, 0));
  function update() {
    const list = selected();
    button.disabled = !list.length || list.length > 50;
    button.textContent = list.length > 50 ? 'Choose up to 50 tickets' : `Review batch · ${list.length} · ${total(list)}`;
  }
  for (const c of $$('[data-release]', root)) c.onchange = update;
  root.prepend(button);
  update();
  button.onclick = () => {
    const list = selected();
    const items = list.map(({id, clearedCents}) => ({id, amountCents: clearedCents}));
    const requestKey = crypto.randomUUID();
    const dialog = modal('Confirm escrow release',
      `<p>${items.length} tickets · ${total(list)}. All holds will be checked again.</p>
       <p>Ticket IDs · ${items.map((v) => esc(v.id)).join(', ')}</p>
       <form class="stack">${area('Reason','reason','','required maxlength="300"')}
       <button class="primary" type="submit">Release funds</button><p class="feedback" role="status"></p></form>`);
    const form = $('form', dialog);
    form.onsubmit = async (event) => {
      event.preventDefault();
      const submit = $('button',form);
      if (submit.disabled) return;
      submit.disabled = true;
      submit.dataset.busy = 'true';
      form.elements.reason.readOnly = true;
      try {
        const receipt = await request('settlement.confirm', {requestKey,items,reason:form.elements.reason.value.trim()});
        if (receipt.status !== 'POSTED' || receipt.count !== items.length) throw Error();
        recordCache.clear();
        dialog.close();
        toast('Released · Audit reference ' + receipt.auditId);
        if (root.isConnected) refresh(root);
      } catch {
        $('.feedback',form).textContent = 'Release unconfirmed. Retry the same batch or close and refresh to check holds.';
        submit.disabled = false;
      } finally {
        delete submit.dataset.busy;
      }
    };
  };
}

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const fmtInt = (n) => Math.round(num(n)).toLocaleString('en-US');
const fmtUsd = (n) => '$' + num(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtPct = (n) => num(n).toLocaleString('en-US', { maximumFractionDigits: 1 }) + '%';
const prettyLabel = (s) =>
  String(s ?? '—')
    .replace(/_/g, ' ')
    .replace(/\b([A-Z]{2,})\b/g, (m) => m[0] + m.slice(1).toLowerCase());
const STATUS_TONES = {
  ACTIVE: 'ok', PUBLISHED: 'ok', APPROVED: 'ok', RESOLVED: 'ok', PAID: 'ok', CONFIRMED: 'ok', VERIFIED: 'ok', UPHELD: 'ok', ADMITTED: 'ok', COMPLETED: 'ok', RELEASED: 'ok', UNUSED: 'ok', READY: 'ok',
  PENDING: 'warn', PENDING_REVIEW: 'warn', PROCESSING: 'warn', CHANGES_REQUESTED: 'warn', OPEN: 'warn', REFERRED: 'warn', ESCROW: 'warn', RESTRICTED: 'warn', ON_HOLD: 'warn', ESCALATED: 'warn',
  APPEALED: 'info',
  SUSPENDED: 'danger', REJECTED: 'danger', FAILED: 'danger', CANCELLED: 'danger', REVOKED: 'danger', VOID: 'danger', REMOVED: 'danger', NO_SHOW: 'danger', OVERTURNED: 'danger',
  DRAFT: 'neutral', ARCHIVED: 'neutral', CLOSED: 'neutral', INACTIVE: 'neutral', USED: 'neutral', EXPIRED: 'neutral',
};
function formatTableCell(colName, formatted, ci, viewKey = '') {
  const raw = String(formatted ?? '');
  const trimmed = raw.trim();
  const upper = trimmed.toUpperCase().replace(/\s+/g, '_');
  const col = String(colName || '');
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC$/.test(trimmed)) {
    return `<span class="cell-nowrap">${esc(trimmed)}</span>`;
  }
  if (viewKey === 'audit' && /action/i.test(col) && /^[a-z]+\.[a-z_]+$/i.test(trimmed)) {
    const label = trimmed.replace(/[._]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
    return `<span class="status-badge" data-tone="neutral">${esc(label)}</span>`;
  }
  if (Object.hasOwn(STATUS_TONES, upper) && (/status|state|review|lifecycle|outcome|type|funding/i.test(col) || trimmed === trimmed.toUpperCase())) {
    return `<span class="status-badge" data-tone="${STATUS_TONES[upper]}">${esc(prettyLabel(raw))}</span>`;
  }
  if (/^[A-Z][A-Z0-9_]{2,}$/.test(trimmed)) {
    if (/activity|source|bucket|case|type|track|branch|game/i.test(col)) {
      if (viewKey === 'coins') {
        const act = /check[\s_-]?in|daily/i.test(trimmed)
          ? 'checkin'
          : /game|wheel|quiz|crossword|play/i.test(trimmed)
            ? 'game'
            : /achieve|milestone|bonus/i.test(trimmed)
              ? 'achievement'
              : /redeem|voucher|spend/i.test(trimmed)
                ? 'redeem'
                : 'other';
        return `<span class="status-badge coin-act-badge" data-tone="neutral" data-coin-act="${act}">${esc(prettyLabel(raw))}</span>`;
      }
      return `<span class="status-badge" data-tone="neutral">${esc(prettyLabel(raw))}</span>`;
    }
    return esc(prettyLabel(raw));
  }
  if (ci > 0 && /^[+-]?\$?-?\d[\d,]*(\.\d+)?%?$/.test(trimmed)) {
    const isDelta = /^(usd|change)$/i.test(col.trim());
    const isMoney =
      /usd|budget|held|paid|refund|revenue|fee/i.test(col) ||
      (viewKey === 'ledger' && /balance/i.test(col));
    const n = Number(trimmed.replace(/[^0-9.-]/g, ''));
    const cls = isDelta && n > 0 ? 'cell-num num-pos' : isDelta && n < 0 ? 'cell-num num-neg' : 'cell-num';
    let display = isDelta && n > 0 && !trimmed.startsWith('+') ? '+' + trimmed : raw;
    if (isMoney && Number.isFinite(n)) {
      const absFmt = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      display = isDelta
        ? `${n > 0 ? '+' : n < 0 ? '-' : ''}$${absFmt}`
        : `${n < 0 ? '-' : ''}$${absFmt}`;
    } else if (viewKey === 'offers' && /cost/i.test(col)) {
      display = `${n.toLocaleString('en-US')} coins`;
    } else if (viewKey === 'coins' && Number.isFinite(n)) {
      const absInt = Math.abs(n).toLocaleString('en-US');
      display = isDelta ? `${n > 0 ? '+' : n < 0 ? '-' : ''}${absInt}` : `${absInt} coins`;
    }
    return `<span class="${cls}">${esc(display)}</span>`;
  }
  if (trimmed.length > 72 && !/email/i.test(col)) {
    const shortVal = trimmed.slice(0, 68).trimEnd() + '…';
    return `<div class="cell-expand-wrap"><span>${esc(shortVal)}</span><button type="button" class="cell-expand-btn" data-do="inspectText" data-title="${esc(col || 'Details')}" data-full="${esc(trimmed)}">Details</button></div>`;
  }
  return esc(raw);
}
const shortLbl = (s, max = 24) => (String(s).length > max ? String(s).slice(0, max - 1) + '…' : String(s));

function sumCol(rows, idx) {
  return rows.reduce((acc, r) => acc + num(r.cells[idx]), 0);
}

function reportActionLink(reportId, zone, eventId) {
  if (zone === 'member') {
    if (reportId === 'Occupancy') return ['Manage attendees', '#/member/attendees'];
    if (reportId === 'Registrations, check-ins and no-shows') return ['Open QR check-in', '#/member/checkin'];
    return ['My wallet', '#/member/wallet'];
  }
  const map = {
    'Sales and platform fees': ['Open settlements', '#/admin/settlements'],
    'Payout rate': ['Review payouts', '#/admin/settlements'],
    'Account growth': ['Manage accounts', '#/admin/accounts'],
    'Account status': ['Manage accounts', '#/admin/accounts'],
    'Wallet balances by status': ['Manage accounts', '#/admin/accounts'],
    Disputes: ['Referred cases', '#/admin/referrals'],
    'Dispute resolution': ['Open disputes', '#/moderator/cases'],
    'Event activity': ['Explore catalog', '#/member/discover'],
    Moderation: ['Open review queue', '#/moderator/event-queue'],
    'Rating distribution': ['Review queue', '#/moderator/event-queue'],
    Achievements: ['Platform policies', '#/admin/policies'],
    'Achievements by category and tier': ['Manage milestones', '#/moderator/milestones'],
    Favorites: ['Explore catalog', '#/member/discover'],
    'Saved events and categories': ['Manage categories', '#/moderator/categories'],
    'Booking conversion': ['Open review queue', '#/moderator/event-queue'],
    'Coin circulation': ['Manage offers', '#/moderator/inventory'],
    'Check-ins and games': ['Game studio', '#/moderator/games'],
    'Reward inventory': ['Platform policies', '#/admin/policies'],
    'Voucher redemptions': ['Manage offers', '#/moderator/inventory'],
    Games: ['Platform policies', '#/admin/policies'],
  };
  return map[reportId] || null;
}

function reportCards(reportId, columns, rows) {
  switch (reportId) {
    case 'Sales and platform fees': {
      const gmv = sumCol(rows, 1), paid = sumCol(rows, 2), ref = sumCol(rows, 3), fee = sumCol(rows, 4);
      return [
        ['Total GMV', fmtUsd(gmv), 'Gross ticket value'],
        ['Actual paid', fmtUsd(paid), 'Confirmed payments'],
        ['Refunded', fmtUsd(ref), paid > 0 ? fmtPct((ref / paid) * 100) + ' of paid' : 'No refunds'],
        ['Net platform fees', fmtUsd(fee), paid > 0 ? fmtPct((fee / paid) * 100) + ' take rate' : 'Platform share'],
      ];
    }
    case 'Account growth': {
      const total = sumCol(rows, 1);
      const peak = rows.reduce((b, r) => (num(r.cells[1]) > num(b.cells[1]) ? r : b), rows[0]);
      return [
        ['New accounts', fmtInt(total), `${rows.length} active month${rows.length === 1 ? '' : 's'}`],
        ['Peak month', peak.cells[0], `${fmtInt(peak.cells[1])} sign-ups`],
        ['Monthly average', fmtInt(total / rows.length), 'Accounts / month'],
      ];
    }
    case 'Account status':
    case 'Wallet balances by status': {
      const accounts = sumCol(rows, 1), avail = sumCol(rows, 2), escrow = sumCol(rows, 3), pend = sumCol(rows, 4);
      return [
        ['Accounts', fmtInt(accounts), `${rows.length} status groups`],
        ['Available', fmtUsd(avail), 'Spendable funds'],
        ['In escrow', fmtUsd(escrow), 'Awaiting settlement'],
        ['Pending payout', fmtUsd(pend), 'In withdrawal queue'],
      ];
    }
    case 'Payout rate': {
      const count = sumCol(rows, 1), vol = sumCol(rows, 3);
      const top = rows.reduce((b, r) => (num(r.cells[1]) > num(b.cells[1]) ? r : b), rows[0]);
      return [
        ['Total payouts', fmtInt(count), 'All requests'],
        ['Total volume', fmtUsd(vol), 'Requested & settled'],
        ['Leading status', prettyLabel(top.cells[0]), `${fmtPct(top.cells[2])} share`],
      ];
    }
    case 'Event activity':
    case 'Moderation': {
      const total = sumCol(rows, 2);
      const pub = rows
        .filter((r) => ['PUBLISHED', 'APPROVED'].includes(String(r.cells[0]).toUpperCase()))
        .reduce((a, r) => a + num(r.cells[2]), 0);
      const pend = rows
        .filter((r) => ['PENDING_REVIEW', 'PENDING'].includes(String(r.cells[0]).toUpperCase()))
        .reduce((a, r) => a + num(r.cells[2]), 0);
      return [
        ['Total events', fmtInt(total), `${rows.length} state groups`],
        ['Approved / live', fmtInt(pub), total ? fmtPct((pub / total) * 100) + ' of total' : '—'],
        ['Pending review', fmtInt(pend), 'Needs review'],
      ];
    }
    case 'Disputes':
    case 'Dispute resolution': {
      const total = sumCol(rows, 2);
      const closed = rows
        .filter((r) => ['RESOLVED', 'REJECTED', 'CLOSED', 'UPHELD', 'OVERTURNED'].includes(String(r.cells[1])))
        .reduce((a, r) => a + num(r.cells[2]), 0);
      return [
        ['Total cases', fmtInt(total), 'All dispute types'],
        ['Resolved / closed', fmtInt(closed), total ? fmtPct((closed / total) * 100) + ' resolved' : '—'],
        ['Open / active', fmtInt(total - closed), 'Needs attention'],
      ];
    }
    case 'Rating distribution': {
      const total = sumCol(rows, 1);
      const weighted = rows.reduce((a, r) => a + num(r.cells[0]) * num(r.cells[1]), 0);
      const five = rows.find((r) => num(r.cells[0]) === 5);
      return [
        ['Average rating', `${total ? (weighted / total).toFixed(2) : '0.00'} / 5.0`, `${fmtInt(total)} reviews`],
        ['5-star share', total ? fmtPct((num(five?.cells[1]) / total) * 100) : '0%', `${fmtInt(five?.cells[1] || 0)} five-star`],
      ];
    }
    case 'Achievements':
    case 'Achievements by category and tier':
      return [
        ['Total awards', fmtInt(sumCol(rows, 2)), 'Unlocked by members'],
        ['Milestone tiers', fmtInt(rows.length), 'Configured tracks'],
      ];
    case 'Favorites':
    case 'Saved events and categories': {
      const saved = sumCol(rows, 1), active = sumCol(rows, 2), conv = sumCol(rows, 3);
      return [
        ['Events saved', fmtInt(saved), `${rows.length} categories`],
        ['Active saves', fmtInt(active), 'Current bookmarks'],
        ['Converted bookings', fmtInt(conv), active ? fmtPct((conv / active) * 100) + ' conversion' : '—'],
      ];
    }
    case 'Booking conversion': {
      const orders = sumCol(rows, 1);
      const avg = rows.reduce((a, r) => a + num(r.cells[2]), 0) / rows.length;
      return [
        ['Total orders', fmtInt(orders), `${rows.length} events`],
        ['Avg conversion', fmtPct(avg), 'Confirmed bookings'],
      ];
    }
    case 'Coin circulation':
    case 'Check-ins and games': {
      const net = sumCol(rows, 2);
      return [
        ['Transactions', fmtInt(sumCol(rows, 1)), `${rows.length} sources`],
        ['Net coin flow', (net >= 0 ? '+' : '') + fmtInt(net), 'Across coin ledger'],
      ];
    }
    case 'Reward inventory':
    case 'Voucher redemptions': {
      const stock = sumCol(rows, 1), red = sumCol(rows, 2), used = sumCol(rows, 3);
      return [
        ['In stock', fmtInt(stock), `${rows.length} offers`],
        ['Redeemed', fmtInt(red), 'Claimed by members'],
        ['Used', fmtInt(used), red ? fmtPct((used / red) * 100) + ' applied' : 'Not yet applied'],
      ];
    }
    case 'Games': {
      const plays = sumCol(rows, 1), coins = sumCol(rows, 2);
      return [
        ['Games', fmtInt(rows.length), 'Mini-game catalog'],
        ['Total plays', fmtInt(plays), 'Recorded sessions'],
        ['Coins awarded', fmtInt(coins), plays ? `${fmtInt(coins / plays)} / play` : '—'],
      ];
    }
    case 'Free and paid tickets': {
      const issued = sumCol(rows, 1), voided = sumCol(rows, 2), paid = sumCol(rows, 3), ref = sumCol(rows, 4);
      return [
        ['Tickets issued', fmtInt(issued), `${fmtInt(issued - voided)} active`],
        ['Voided', fmtInt(voided), issued ? fmtPct((voided / issued) * 100) + ' void rate' : '—'],
        ['Paid revenue', fmtUsd(paid), 'Confirmed sales'],
        ['Refunded', fmtUsd(ref), 'Returned to buyers'],
      ];
    }
    case 'Occupancy': {
      const cap = num(rows[0].cells[0]), active = num(rows[0].cells[1]), rem = num(rows[0].cells[2]), pct = num(rows[0].cells[3]);
      return [
        ['Capacity', fmtInt(cap), 'Maximum guests'],
        ['Active tickets', fmtInt(active), 'Confirmed spots'],
        ['Remaining', fmtInt(rem), 'Open spots'],
        ['Occupancy', fmtPct(pct), 'Fill rate'],
      ];
    }
    case 'Registrations, check-ins and no-shows': {
      const reg = num(rows[0].cells[0]), adm = num(rows[0].cells[1]), ns = num(rows[0].cells[2]);
      return [
        ['Registered', fmtInt(reg), 'Confirmed guests'],
        ['Admitted', fmtInt(adm), 'Checked in'],
        ['No-shows', fmtInt(ns), 'Did not attend'],
        ['Check-in rate', fmtPct(reg > 0 ? (adm / reg) * 100 : 0), 'Attendance rate'],
      ];
    }
    default:
      return [['Records', fmtInt(rows.length), columns.length + ' columns']];
  }
}

function mountReportCanvas(root, { reportId, rows }) {
  const canvas = $('.report-canvas', root);
  if (!canvas || !rows?.length) return;
  switch (reportId) {
    case 'Sales and platform fees': {
      const top = [...rows].sort((a, b) => num(b.cells[2]) - num(a.cells[2])).slice(0, 8);
      renderBarChart(
        canvas,
        top.map((r) => shortLbl(r.cells[0])),
        [
          { label: 'GMV', data: top.map((r) => num(r.cells[1])), color: '#94a3b8', unit: '$' },
          { label: 'Paid', data: top.map((r) => num(r.cells[2])), color: '#234ec6', unit: '$' },
          { label: 'Platform fees', data: top.map((r) => num(r.cells[4])), color: '#0d9488', unit: '$' },
          { label: 'Refunded', data: top.map((r) => num(r.cells[3])), color: '#e11d48', unit: '$' },
        ],
        { unit: '$' },
      );
      break;
    }
    case 'Account growth':
      renderAreaChart(
        canvas,
        rows.slice(-12).map((r) => r.cells[0]),
        rows.slice(-12).map((r) => num(r.cells[1])),
        { label: 'New accounts', color: '#234ec6' },
      );
      break;
    case 'Account status':
      renderDoughnutChart(
        canvas,
        rows.map((r) => prettyLabel(r.cells[0])),
        rows.map((r) => num(r.cells[1])),
      );
      break;
    case 'Wallet balances by status':
      renderBarChart(
        canvas,
        rows.map((r) => prettyLabel(r.cells[0])),
        [
          { label: 'Available', data: rows.map((r) => num(r.cells[2])), color: '#234ec6', unit: '$' },
          { label: 'Escrow', data: rows.map((r) => num(r.cells[3])), color: '#0d9488', unit: '$' },
          { label: 'Pending payout', data: rows.map((r) => num(r.cells[4])), color: '#d97706', unit: '$' },
        ],
        { unit: '$' },
      );
      break;
    case 'Payout rate':
      renderDoughnutChart(
        canvas,
        rows.map((r) => `${prettyLabel(r.cells[0])} (${fmtUsd(r.cells[3])})`),
        rows.map((r) => num(r.cells[1])),
      );
      break;
    case 'Event activity':
    case 'Moderation':
    case 'Disputes':
    case 'Dispute resolution':
    case 'Achievements':
    case 'Achievements by category and tier': {
      const sorted = [...rows].sort((a, b) => num(b.cells[2]) - num(a.cells[2])).slice(0, 10);
      renderBarChart(
        canvas,
        sorted.map((r) => `${prettyLabel(r.cells[0])} · ${prettyLabel(r.cells[1])}`),
        [{ label: 'Count', data: sorted.map((r) => num(r.cells[2])), colors: PALETTE }],
        { horizontal: true, showLegend: false },
      );
      break;
    }
    case 'Rating distribution':
      renderBarChart(
        canvas,
        rows.map((r) => `${r.cells[0]} ★`),
        [{ label: 'Reviews', data: rows.map((r) => num(r.cells[1])), colors: ['#e11d48', '#f97316', '#eab308', '#0d9488', '#234ec6'] }],
        { showLegend: false },
      );
      break;
    case 'Favorites':
    case 'Saved events and categories':
      renderBarChart(
        canvas,
        rows.map((r) => shortLbl(r.cells[0])),
        [
          { label: 'Active saves', data: rows.map((r) => num(r.cells[2])), color: '#234ec6' },
          { label: 'Converted bookings', data: rows.map((r) => num(r.cells[3])), color: '#0d9488' },
        ],
      );
      break;
    case 'Booking conversion': {
      const sorted = [...rows].sort((a, b) => num(b.cells[2]) - num(a.cells[2])).slice(0, 8);
      renderBarChart(
        canvas,
        sorted.map((r) => shortLbl(r.cells[0])),
        [{ label: 'Confirmed %', data: sorted.map((r) => num(r.cells[2])), color: '#234ec6', unit: '%' }],
        { horizontal: true, unit: '%', showLegend: false },
      );
      break;
    }
    case 'Coin circulation':
    case 'Check-ins and games':
      renderBarChart(
        canvas,
        rows.map((r) => prettyLabel(r.cells[0])),
        [
          {
            label: 'Net coins',
            data: rows.map((r) => num(r.cells[2])),
            colors: rows.map((r) => (num(r.cells[2]) < 0 ? '#e11d48' : '#234ec6')),
          },
        ],
        { horizontal: true, showLegend: false },
      );
      break;
    case 'Reward inventory':
    case 'Voucher redemptions':
      renderBarChart(
        canvas,
        rows.map((r) => shortLbl(r.cells[0])),
        [
          { label: 'In stock', data: rows.map((r) => num(r.cells[1])), color: '#234ec6' },
          { label: 'Redeemed', data: rows.map((r) => num(r.cells[2])), color: '#6366f1' },
          { label: 'Used', data: rows.map((r) => num(r.cells[3])), color: '#0d9488' },
        ],
      );
      break;
    case 'Games':
      renderBarChart(
        canvas,
        rows.map((r) => shortLbl(r.cells[0])),
        [
          { label: 'Plays', data: rows.map((r) => num(r.cells[1])), color: '#234ec6' },
          { label: 'Coins awarded', data: rows.map((r) => num(r.cells[2])), color: '#d97706' },
        ],
      );
      break;
    case 'Free and paid tickets':
      renderBarChart(
        canvas,
        rows.map((r) => prettyLabel(r.cells[0])),
        [
          { label: 'Issued', data: rows.map((r) => num(r.cells[1])), color: '#0b57d0' },
          { label: 'Voided', data: rows.map((r) => num(r.cells[2])), color: '#c5221f' },
        ],
      );
      break;
    case 'Occupancy': {
      const pct = num(rows[0].cells[3]);
      renderGaugeChart(canvas, pct, { accent: pct >= 85 ? '#137333' : '#0b57d0', label: 'Occupied' });
      const bar = $('.report-canvas-side', root);
      if (bar) {
        renderBarChart(
          bar,
          ['Active tickets', 'Remaining spots'],
          [{ label: 'Spots', data: [num(rows[0].cells[1]), Math.max(0, num(rows[0].cells[2]))], colors: ['#0b57d0', '#e3e7ee'] }],
          { horizontal: true, showLegend: false },
        );
      }
      break;
    }
    case 'Registrations, check-ins and no-shows': {
      const reg = num(rows[0].cells[0]), adm = num(rows[0].cells[1]), ns = num(rows[0].cells[2]);
      const rate = reg > 0 ? (adm / reg) * 100 : 0;
      renderGaugeChart(canvas, rate, { accent: '#137333', label: 'Checked in' });
      const bar = $('.report-canvas-side', root);
      if (bar) {
        renderBarChart(
          bar,
          ['Admitted', 'Pending door', 'No-shows'],
          [{ label: 'Guests', data: [adm, Math.max(0, reg - adm - ns), ns], colors: ['#137333', '#0b57d0', '#c5221f'] }],
          { horizontal: true, showLegend: false },
        );
      }
      break;
    }
  }
}

function buildReportView(response, params, headers, cells) {
  const { reportId, columns, rows, global: isGlobal } = response;
  const scopeLabel =
    params.zone === 'member'
      ? 'Own event · Private'
      : isGlobal
        ? 'All-time totals'
        : params.from || params.to || params.categoryId
          ? 'Filtered range'
          : 'All matching events';
  const jump = reportActionLink(reportId, params.zone, params.eventId);
  const toolbar =
    params.zone === 'member'
      ? ''
      : `<div class="viz-toolbar">
    <div class="viz-meta">
      <span class="viz-scope">${icon(isGlobal ? 'globe' : 'filter', 14)} ${esc(scopeLabel)}</span>
      <span class="viz-count">${rows.length} ${rows.length === 1 ? 'row' : 'rows'}</span>
    </div>
    <div class="viz-actions">
      ${jump ? `<a class="viz-jump-btn" href="${jump[1]}">${esc(jump[0])} ${icon('arrow-up-right', 14)}</a>` : ''}
      ${rows.length ? `<button type="button" class="export-csv-btn">${icon('download', 15)} Export CSV</button>` : ''}
    </div>
  </div>`;
  if (!rows.length) {
    return (
      toolbar +
      empty('No records for ' + (reportId || 'this report'), 'Adjust date or category filters, or check back after new activity.', 'chart-column')
    );
  }
  const cards = reportCards(reportId, columns, rows);
  const kpiHtml = `<div class="viz-kpis">${cards
    .map(
      ([label, val, sub]) =>
        `<div class="viz-kpi"><small>${esc(label)}</small><strong>${esc(val)}</strong>${sub ? `<span>${esc(sub)}</span>` : ''}</div>`,
    )
    .join('')}</div>`;

  const isGauge = ['Occupancy', 'Registrations, check-ins and no-shows'].includes(reportId);
  const isDonut = ['Account status', 'Payout rate'].includes(reportId);
  let chartBox;
  if (isGauge) {
    const pct =
      reportId === 'Occupancy'
        ? num(rows[0].cells[3])
        : num(rows[0].cells[0]) > 0
          ? (num(rows[0].cells[1]) / num(rows[0].cells[0])) * 100
          : 0;
    const sub = reportId === 'Occupancy' ? 'Occupied' : 'Checked in';
    chartBox = `<div class="viz-card viz-gauge-grid">
      <div class="viz-gauge-wrap"><canvas class="report-canvas"></canvas><div class="donut-center"><strong>${fmtPct(pct)}</strong><span>${sub}</span></div></div>
      <div class="viz-side-canvas"><canvas class="report-canvas-side"></canvas></div>
    </div>`;
  } else if (isDonut) {
    const total = sumCol(rows, 1);
    chartBox = `<div class="viz-card viz-donut-grid">
      <div class="viz-gauge-wrap"><canvas class="report-canvas"></canvas><div class="donut-center"><strong>${fmtInt(total)}</strong><span>total</span></div></div>
      <div class="bento-legend">${rows
        .map(
          (r, i) =>
            `<div class="legend-chip"><i style="background:${PALETTE[i % PALETTE.length]}"></i><span>${esc(prettyLabel(r.cells[0]))}</span><strong>${esc(r.cells[1])}</strong></div>`,
        )
        .join('')}</div>
    </div>`;
  } else if (params.zone === 'member') {
    const issued = sumCol(rows, 1);
    const voided = sumCol(rows, 2);
    const paidUsd = sumCol(rows, 3);
    const activeRate = issued > 0 ? Math.round(((issued - voided) / issued) * 100) : 0;
    const avgTicket = issued > 0 ? paidUsd / issued : 0;
    chartBox = `<div class="viz-member-bento">
      <div class="viz-card"><div class="viz-canvas-stage"><canvas class="report-canvas"></canvas></div></div>
      <aside class="viz-insights-pane">
        <h3>Key ratios</h3>
        <ul class="viz-insights-list">
          <li><span>Active ticket rate</span><strong>${activeRate}%</strong></li>
          <li><span>Average paid per ticket</span><strong>${fmtUsd(avgTicket)}</strong></li>
          <li><span>Pricing tiers tracked</span><strong>${rows.length}</strong></li>
        </ul>
        <div class="viz-insights-links">
          <a class="btn-outline-link" href="#/member/attendees">Manage guests</a>
          <a class="btn-outline-link" href="#/member/checkin">Open QR check-in</a>
        </div>
      </aside>
    </div>`;
  } else {
    chartBox = `<div class="viz-card"><div class="viz-canvas-stage"><canvas class="report-canvas"></canvas></div></div>`;
  }

  const alignedCells = cells.map((row) =>
    row.map((cell, ci) => {
      const raw = String(rows[0]?.cells[ci] ?? '');
      const numeric = ci > 0 && /^-?\d+(\.\d+)?$/.test(raw);
      return numeric ? `<span class="viz-num">${cell}</span>` : cell;
    }),
  );
  return `<div class="report-viz">
    ${toolbar}
    ${kpiHtml}
    ${chartBox}
    <div class="viz-table-wrap">${table(headers, alignedCells)}</div>
  </div>`;
}
