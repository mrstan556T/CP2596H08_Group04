import { refundLimit, releasable, usd } from './rules.js';
import { request } from './gateway.js';
import { $, $$, esc, table, btn, area, modal, paint, toast, select } from './ui.js';

export const records = (name, offline = '') => `<div data-records="${name}" role="status">Loading…</div>`;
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
  if (key === 'report' && $('[name=hostedEvent]') && !params.eventId) {
    root.textContent = 'Choose an event first.';
    return;
  }
  root.textContent = 'Loading…';
  try {
    const response = await request('records.list', { view: key, ...params }, controller.signal);
    if (controller.signal.aborted || !root.isConnected) return;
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
    const cells = rows.map((row, i) => {
      if (row.cells.length !== columns.length) throw new Error();
      const values = row.cells.map(esc);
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
  } catch {
    if (controller.signal.aborted || !root.isConnected) return;
    root.innerHTML = '<p>Records unavailable.</p>' + btn('Retry', 'recordRetry');
    $('button', root).onclick = () => refresh(root);
  }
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
  return `<p>${esc(row.details)}</p>`;
}
function review(root, row, allowed) {
  const view = root.dataset.records;
  const editableGame =
    view === 'games' &&
    row.status === 'DRAFT' &&
    ['MILLIONAIRE', 'CROSSWORD'].includes(row.kind);
  const d = modal(
    'Review record',
    `<strong>${esc(row.cells[0])}${view === 'games' && row.cells[1] ? ' · ' + esc(row.cells[1]) : ''}</strong>${view === 'games' ? gameDetailsHtml(row) : '<p>' + esc(row.details) + '</p>'}<p>${esc(summary(view, row))}</p><p>${esc(row.evidenceSummary)}</p>${(row.history || []).map((h) => '<p>' + esc(h.reason) + '</p>').join('')}${editableGame ? '<button type="button" data-edit-game>Edit draft questions</button>' : ''}<form method="post" class="stack">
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
                if (root.isConnected) refresh(root);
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
      d.close();
      toast('Decision recorded.');
    } catch {
      $('.feedback', f).textContent = 'Decision unconfirmed. Check the latest status.';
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
      form.elements.reason.readOnly = true;
      try {
        const receipt = await request('settlement.confirm', {requestKey,items,reason:form.elements.reason.value.trim()});
        if (receipt.status !== 'POSTED' || receipt.count !== items.length) throw Error();
        dialog.close();
        toast('Released · Audit reference ' + receipt.auditId);
        if (root.isConnected) refresh(root);
      } catch {
        $('.feedback',form).textContent = 'Release unconfirmed. Retry the same batch or close and refresh to check holds.';
        submit.disabled = false;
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
