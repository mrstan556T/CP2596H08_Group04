import { refundLimit, releasable, usd } from './rules.js';
import { request } from './gateway.js';
import { $, $$, esc, table, btn, area, modal, paint, toast, select } from './ui.js';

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
  games: { PUBLISH: 'Publish game' },
  offers: { PUBLISH: 'Publish locked terms', ARCHIVE: 'Archive', RESTORE: 'Restore' },
};
function filters(root) {
  const panel = root.closest('.panel') || root;
  const data = { zone: document.body.dataset.zone };
  for (const el of $$('input[name],select[name]', panel)) {
    if (el.closest('[data-records]')) continue;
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
  const cached = cacheKey ? recordCache.get(cacheKey) : null;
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
    if (actionable) headers.push('');
    const formatCell = (v) => {
      const s = String(v ?? '');
      const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?Z$/.exec(s);
      return m ? `${m[1]} ${m[2]} UTC` : s;
    };
    const cells = rows.map((row, i) => {
      if (row.cells.length !== columns.length) throw new Error();
      const values = row.cells.map((v) => esc(formatCell(v)));
      if (batch) values.push(allowed[i].includes('RELEASE')
        ? `<input type="checkbox" data-release="${i}" aria-label="Release ticket ${esc(row.id)}">` : '');
      if (actionable) values.push(allowed[i].length ? btn('Review', 'recordReview', i) : '');
      return values;
    });
    if (['refunds', 'escrow'].includes(key)) {
      headers.push('Reconciliation');
      rows.forEach((r, i) => cells[i].push(esc(summary(key, r))));
    }
    root.innerHTML =
      (response.global ? '<p>All-time totals. Event filters apply to event reports only.</p>' : '') +
      table(headers, cells);
    if (batch) mountSettlement(root, rows);
    if (key === 'report' && rows.length && params.zone === 'admin') reportChart(root, response);
    if (key === 'report' && rows.length && params.zone !== 'member') {
      const download = document.createElement('button');
      download.textContent = 'Download report';
      download.onclick = async () => {
        if (download.disabled) return;
        download.disabled = true;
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
        a.download = 'report.csv';
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      };
      root.append(download);
    }
    if (totals && ['ledger', 'report'].includes(key))
      $$('.kpis h3').forEach((el, i) => {
        el.textContent = totals[i] ?? '—';
        el.removeAttribute('aria-label');
      });
    $$('[data-do=recordReview]', root).forEach(
      (b) => (b.onclick = () => review(root, rows[b.dataset.id], allowed[b.dataset.id])),
    );
    paint();
  };
  if (cached) {
    try {
      paintResponse(cached);
    } catch {}
  } else {
    root.innerHTML = '<div class="cc-skel-table" aria-label="Loading records"></div>';
  }
  try {
    const response = await request('records.list', { view: key, ...params }, controller.signal);
    if (controller.signal.aborted || !root.isConnected) return;
    const changed = !cached || JSON.stringify(response) !== JSON.stringify(cached);
    if (cacheKey) recordCache.set(cacheKey, response);
    if (changed) paintResponse(response);
  } catch {
    if (cached || controller.signal.aborted || !root.isConnected) return;
    root.innerHTML = '<p>Records unavailable.</p>' + btn('Retry', 'recordRetry');
    $('button', root).onclick = () => refresh(root);
  }
}
function review(root, row, allowed) {
  const view = root.dataset.records;
  const d = modal(
    'Review record',
    `<strong>${esc(row.cells[0])}</strong><p>${esc(row.details)}</p><p>${esc(summary(view, row))}</p><p>${esc(row.evidenceSummary)}</p>${(row.history || []).map((h) => '<p>' + esc(h.reason) + '</p>').join('')}<form method="post" class="stack">
 <label>Decision<select required name="decision"><option value="">Choose an action</option>${allowed.map((k) => `<option value="${k}">${view === 'refunds' && k === 'RECONCILE' && row.unknownOutcome ? 'Confirmed not posted · retry' : choices[view][k]}</option>`).join('')}</select></label>
 ${area('Reason', 'reason', '', 'required maxlength="300"')}<button class="primary" type="submit">Confirm decision</button><p class="feedback" role="status"></p></form>`,
  );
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
    filter.matches('select,input[type=date]') &&
    !filter.closest('.filters') &&
    filter.name !== 'hostedEvent'
  )
    filter.closest('.panel')?.querySelectorAll('[data-records]').forEach(refresh);
});
let timer;
document.addEventListener('input', (e) => {
  const root = e.target.closest('.panel')?.querySelector('[data-records]');
  if (root && e.target.type === 'search') {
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
  if (view === 'offers' && action === 'PUBLISH')
    return (
      row.status === 'DRAFT' && row.stock > 0 && row.budget > 0 && Date.parse(row.expiresAt) > Date.now()
    );
  return true;
}
function summary(view, r) {
  const next = r.unknownOutcome ? 'Verify operation ' + r.operationId + ' before retrying' : r.holdReason || r.nextAction || r.nextOwner || '';
  if (view === 'refunds')
    return `Entitled ${usd(r.entitlementCents)} · Pending ${usd(r.pendingCents)} · Posted ${usd(r.postedCents)} · ${r.source || 'Unfunded'} · ${refundLimit(r) ? 'Available ' + usd(refundLimit(r)) : 'On hold'} · ${next}`;
  if (view === 'escrow')
    return `${releasable(r) ? 'Cleared ' + usd(r.clearedCents) : 'Release blocked'} · ${next}`;
  return next;
}

function mountSettlement(root, rows) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'primary';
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

function reportChart(root, {reportId,columns,rows}) {
  const series = {
    'Sales and platform fees': [1,2,3,4], 'Account growth': [1], 'Account status': [1],
    'Wallet balances by status': [2,3,4], 'Payout rate': [2],
  }[reportId];
  if (!series) return;
  const grouped = series.length > 1;
  const bars = grouped
    ? series.map((i) => [columns[i], rows.reduce((sum, r) => sum + Number(r.cells[i]), 0)])
    : rows.map(({cells}) => [cells[0], Number(cells[series[0]])]);
  const peak = Math.max(1,...bars.map(([,value]) => Math.abs(value)));
  root.insertAdjacentHTML('afterbegin', `<figure class="stack"><figcaption>${esc(grouped ? reportId : columns[series[0]])}</figcaption>${bars.map(([label,value]) =>
    `<div><div class="between"><span>${esc(label)}</span><strong>${esc(value.toLocaleString('en-US',{maximumFractionDigits:2}))}${reportId === 'Payout rate' ? '%' : ''}</strong></div>
    <progress style="width:100%" max="${peak}" value="${Math.abs(value)}" aria-label="${esc(label)}"></progress></div>`).join('')}</figure>`);
}
