import { request } from './gateway.js';
import { getCachedRewards, peekRewards } from './home-sections.js';
import { celebrate, mountLottieSuccess, animateView } from './motion.js';
import { icon, actions, btn, $, modal, esc, table, paint, toast, field, changes, empty } from './ui.js';

let progressCache = null;
document.addEventListener('sessionchange', () => {
  progressCache = null;
});
document.addEventListener('rewardschange', () => {
  progressCache = null;
});

const units = (n) => Number.isSafeInteger(n) && n >= 0;
actions.attendance = async (_, b) => {
  if (b.disabled) return;
  b.disabled = true;
  try {
    const result = await request('rewards.daily', {});
    if (!b.isConnected) return;
    if (result?.status === 'ALREADY_CLAIMED') b.textContent = 'Already claimed today';
    else if (result?.status === 'CLAIMED' && units(result.coins)) {
      b.textContent = 'Claimed +' + result.coins + ' coins';
      celebrate(b);
    } else throw new Error();
    document.dispatchEvent(new Event('rewardschange'));
  } catch {
    toast('Check-in not confirmed. Check your coin history.');
    b.disabled = false;
  }
};
function vnDateLabel(iso) {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms - 60000 + 7 * 3600000);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}
function offerWindow(o) {
  const redeemBy = o.expiresAt ? 'Redeem by ' + vnDateLabel(o.expiresAt) : '';
  const useBy =
    Number.isInteger(o.usageDays) && o.usageDays > 0
      ? `Use within ${o.usageDays} ${o.usageDays === 1 ? 'day' : 'days'} after redemption`
      : o.useDate
        ? 'Use by ' +
          new Date(o.useDate + 'T00:00:00Z').toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
            timeZone: 'UTC',
          })
        : o.expiresAt
          ? 'Use by ' + vnDateLabel(o.expiresAt)
          : '';
  return [redeemBy, useBy].filter(Boolean).join(' · ');
}
function renderRewards(root, r) {
  if (!root?.isConnected) return;
  if (!units(r?.balance) || !Array.isArray(r?.offers) || !Array.isArray(r?.vouchers)) throw new Error();
  const offers = r.offers.filter(
    (o) => o.id && units(o.cost) && o.stock >= 0 && (!o.expiresAt || Date.parse(o.expiresAt) > Date.now()),
  );
  const activeVouchers = r.vouchers.filter((v) => ['UNUSED', 'ON_HOLD'].includes(v.status)).length;
  const offerFace = (o) => {
    const m = String(o.name || '').match(/(\$\d+(?:\.\d+)?|\d+%)/);
    if (m) return m[1] + ' OFF';
    const t = String(o.terms || '').match(/(\d+(?:\.\d+)?)\s*(USD|points)/i);
    if (t) return t[2].toLowerCase() === 'usd' ? `$${Number(t[1])} OFF` : `${Number(t[1])}% OFF`;
    return o.type === 'HOST_FEE' ? 'HOST PERK' : 'TICKET PERK';
  };
  const claimableCount = offers.filter((o) => o.stock > 0 && o.cost <= r.balance).length;
  root.innerHTML = `<div class="store-wallet-bar">
    <div class="store-wallet-stat">
      <span class="store-coin-icon">${icon('coins', 18)}</span>
      <div><small>Available coins</small><strong><span data-coins>${r.balance.toLocaleString('en-US')}</span> coins</strong></div>
    </div>
    <div class="store-wallet-stat">
      <div><small>Active vouchers</small><strong>${activeVouchers}</strong></div>
    </div>
    <div class="store-wallet-stat">
      <div><small>Ready to claim</small><strong>${claimableCount} of ${offers.length}</strong></div>
    </div>
    <a class="btn-outline-link" href="#/member/games">Earn coins</a>
  </div>
 <div class="offer-board">${
   offers
     .map((o, i) => {
       const canAfford = o.stock > 0 && o.cost <= r.balance;
       const pct = o.cost > 0 ? Math.min(100, Math.round((r.balance / o.cost) * 100)) : 100;
       const isHost = o.type === 'HOST_FEE';
       const win = offerWindow(o);
       return `<article class="redeem-card coupon-card" data-ready="${canAfford}">
         <div class="coupon-ticket-band">
           <div class="coupon-head">
             <span class="coupon-role-chip">${isHost ? 'Organizers' : 'Attendees'}</span>
             <span class="coupon-stock">${o.stock > 0 ? `${o.stock} left` : 'Out of stock'}</span>
           </div>
           <strong class="coupon-hero-value">${esc(offerFace(o))}</strong>
         </div>
         <div class="coupon-body">
           <h2>${esc(o.name)}</h2>
           <p class="coupon-terms">${esc(o.terms)}</p>
           ${win ? `<p class="coupon-terms">${esc(win)}</p>` : ''}
           ${
             !canAfford && o.stock > 0
               ? `<div class="coupon-progress"><div class="occ-bar"><i style="width:${pct}%"></i></div><small>${r.balance} / ${o.cost} coins · ${o.cost - r.balance} more needed</small></div>`
               : canAfford
                 ? `<div class="coupon-ready-note">Ready to redeem</div>`
                 : ''
           }
           <div class="coupon-foot">
             <strong class="coupon-cost">${o.cost.toLocaleString('en-US')} coins</strong>
             ${o.stock === 0 ? '<span class="status-badge" data-tone="neutral">Out of stock</span>' : canAfford ? btn('Redeem', 'redeemOffer', i, 'primary') : `<a class="btn-outline-link" href="#/member/games">Earn coins</a>`}
           </div>
         </div>
       </article>`;
     })
     .join('') ||
   empty('No offers available right now', 'Earn coins in mini-games and check back when new vouchers go live.', 'gift')
 }</div>`;
  paint();
  animateView(root);
  root
    .querySelectorAll('[data-do=redeemOffer]')
    .forEach((b) => (b.onclick = () => redeem(offers[b.dataset.id], r.balance)));
  const list = $('#voucher-list');

  const tone = (s) => (s === 'UNUSED' ? 'ok' : s === 'ON_HOLD' ? 'warn' : 'neutral');
  const label = (s) =>
    String(s || '')
      .replaceAll('_', ' ')
      .toLowerCase()
      .replace(/^\w/, (c) => c.toUpperCase());
  const show = () => {
    const sel = +($('#voucher-filter select')?.value || 0);
    const filtered = r.vouchers.filter(
      (v) => !sel || v.status === ['', 'UNUSED', 'ON_HOLD', 'USED', 'EXPIRED'][sel],
    );
    list.innerHTML = table(
      ['Code', 'Offer', 'Use by', 'Status'],
      filtered.map((v) => [
        `<div class="cell-expand-wrap"><code class="voucher-code">${esc(v.code.length > 18 ? v.code.slice(0, 14) + '…' : v.code)}</code><button type="button" class="cell-expand-btn" data-do="copyVoucher" data-id="${esc(v.code)}">Copy</button></div>`,
        esc(v.name),
        esc(vnDateLabel(v.expiresAt) || '—'),
        `<span class="status-badge" data-tone="${tone(v.status)}">${esc(label(v.status))}</span>`,
      ]),
      empty(
        sel ? 'No vouchers match this filter' : 'No vouchers yet',
        sel
          ? 'Switch to All statuses or clear your filter to see all redeemed vouchers.'
          : 'Redeem coins in Available offers to claim ticket or host fee vouchers.',
        'gift',
      ),
    );
    paint();
  };
  changes.voucherStatus = show;
  show();
}
export async function mountRewards(force = false) {
  const root = $('#reward-stock');
  if (!root) return;
  const cached = !force && peekRewards();
  if (cached) {
    try {
      renderRewards(root, cached);
    } catch {}
  }
  try {
    const r = await getCachedRewards(force);
    if (!root.isConnected) return;
    if (!cached || JSON.stringify(r) !== JSON.stringify(cached)) renderRewards(root, r);
  } catch {
    if (!cached && root.isConnected)
      root.innerHTML = '<p>Unable to load rewards.</p>' + btn('Retry', 'reloadRewards');
  }
}
actions.reloadRewards = () => mountRewards(true);
actions.copyVoucher = async (code) => {
  try {
    await navigator.clipboard.writeText(code);
    toast('Voucher code copied.');
  } catch {
    modal('Voucher code', `<input readonly value="${esc(code)}">`);
  }
};
function redeem(o, balance) {
  const win = offerWindow(o);
  const d = modal(
    'Redeem offer',
    `<h3>${esc(o.name)}</h3><p>${esc(o.terms)}</p>${win ? `<p><small>${esc(win)}</small></p>` : ''}<p>${o.cost} coins · Remaining balance ${balance - o.cost} coins</p>${btn('Confirm redemption', 'confirmRedeem', '', 'primary')}<p class="feedback" role="status"></p>`,
  );
  const b = $('[data-do=confirmRedeem]', d);
  b.onclick = async () => {
    if (b.disabled) return;
    b.disabled = true;
    try {
      const r = await request('rewards.redeem', {
        offerId: o.id,
        version: o.version,
        expectedCost: o.cost,
        requestId: crypto.randomUUID(),
      });
      if (['OUT_OF_STOCK', 'INSUFFICIENT_COINS'].includes(r?.status)) {
        $('.feedback', d).textContent = r.status === 'OUT_OF_STOCK' ? 'Out of stock.' : 'Not enough coins.';
        mountRewards();
        return;
      }
      if (r?.status !== 'REDEEMED' || !r.code) throw new Error();
      document.dispatchEvent(new Event('rewardschange'));
      document.dispatchEvent(new Event('ledgerchange'));
      celebrate(b);
      if (d.open) {
        $('.body', d).innerHTML =
          '<div class="arc-result"><span class="lottie-check-slot" aria-hidden="true"></span><h3>Voucher issued</h3><strong>' +
          esc(r.code) +
          '</strong></div>';
        mountLottieSuccess($('.lottie-check-slot', d));
      }
    } catch {
      $('.feedback', d).textContent = 'Redemption unconfirmed. Check My vouchers before trying again.';
    }
    mountRewards();
  };
}
actions.startGame = async (i, button) => {
  if (button.disabled) return;
  button.disabled = true;
  const d = button.closest('dialog'),
    body = $('.body', d);
  try {
    const game = ['WHEEL', 'TRIVIA', 'CROSSWORD'][i];
    const selectedId = $('[name=gameId]', d)?.value;
    const round = await request(
      'games.start',
      selectedId ? { game, gameId: Number(selectedId) } : { game },
    );
    if (!d.open) return;
    if (round?.status === 'UNPUBLISHED') {
      body.textContent = 'No published game is available yet.';
      return;
    }
    if (round?.status === 'LIMIT_REACHED') {
      body.textContent = 'No plays remaining today.';
      return;
    }
    if (!round?.roundId || !Array.isArray(round.questions) || (!round.questions.length && game !== 'WHEEL'))
      throw new Error();
    const grid = game === 'CROSSWORD' ? crossword(round.questions) : null;
    body.innerHTML =
      '<form class="stack game-play-form" method="post">' +
      (game === 'WHEEL' ? prizeWheel(round.segments) : grid ? grid.html : quiz(round.questions)) +
      '<button class="primary game-submit-btn" type="submit">' +
      (game === 'WHEEL' ? 'Spin the wheel' : 'Submit answers') +
      '</button><p class="feedback" role="status"></p></form>';
    const f = $('form', d);
    if (game === 'TRIVIA') mountQuiz(f);
    if (grid) {
      const cells = [...f.querySelectorAll('.word-board input')];
      const neighbor = (node, x, y) => {
        const [col, row] = node.name.slice(4).split('-').map(Number);
        return f.elements.namedItem('cell' + (col + x) + '-' + (row + y));
      };
      for (const node of cells) {
        node.onfocus = () => {
          node.select();
          grid.highlight(f, node.name.slice(4));
        };
        node.oninput = () => {
          if (node.value)
            (neighbor(node, 1, 0) || neighbor(node, 0, 1) || cells.find((c) => !c.value))?.focus();
        };
        node.onkeydown = (e) => {
          const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
          if (dir) {
            e.preventDefault();
            neighbor(node, ...dir)?.focus();
          }
        };
      }
      cells[0]?.focus();
    }
    f.onsubmit = async (e) => {
      e.preventDefault();
      e.stopPropagation();
      const submit = $('[type=submit]', f);
      if (submit.disabled) return;
      submit.disabled = true;
      try {
        const result = await request('games.finish', {
          roundId: round.roundId,
          answers: grid ? grid.answers(f) : [...new FormData(f).values()],
        });
        if (result?.status === 'FINISHED') document.dispatchEvent(new Event('rewardschange'));
        if (!d.open) return;
        if (result?.status === 'EXPIRED') {
          body.textContent = 'Time is up. This round has ended.';
          return;
        }
        if (result?.status !== 'FINISHED' || !units(result.coins)) throw new Error();
        const card = $(`[data-do=showGame][data-id="${i}"]`);
        if (card && result.practiceAvailable) {
          card.dataset.practice = 'true';
          $('small', card).textContent = 'Practice · Played today';
        }
        if (
          game === 'WHEEL' &&
          round.segments[result.segmentIndex] &&
          !matchMedia('(prefers-reduced-motion:reduce)').matches
        ) {
          const angle =
            (round.segments.slice(0, result.segmentIndex).reduce((sum, s) => sum + s.basisPoints, 0) +
              round.segments[result.segmentIndex].basisPoints / 2) *
            0.036;
          await $('.prize-disc', d).animate(
            [{ transform: 'rotate(0deg)' }, { transform: 'rotate(' + (2160 - angle) + 'deg)' }],
            { duration: 2400, easing: 'cubic-bezier(0.12, 0.85, 0.18, 1)', fill: 'forwards' },
          ).finished;
          if (!d.open) return;
        }
        if (result.coins > 0) celebrate(body);
        body.innerHTML =
          '<div class="arc-result">' +
          '<span class="lottie-check-slot" aria-hidden="true"></span>' +
          '<h3>' +
          result.coins +
          ' coins earned</h3><p>' +
          esc(result.summary) +
          '</p><a href="#/member/store">Browse rewards</a>' +
          btn('Back to games', 'close', '', 'primary') +
          '</div>';
        mountLottieSuccess($('.lottie-check-slot', body));
        paint();
        $('button', body).focus();
      } catch {
        $('.feedback', f).textContent = 'Result unavailable. Check coin history.';
      }
    };
  } catch {
    body.textContent = 'Unable to start this game. Try again later.';
  }
};

function quiz(questions) {
  return (
    `<div class="quiz-progress"><span aria-live="polite"></span><progress max="${questions.length}" value="1"></progress></div>` +
    questions
      .map((q, i) => {
        if (!Array.isArray(q.choices) || q.choices.length < 2 || q.choices.length > 26) throw Error();
        return `<fieldset class="quiz-step" ${i ? 'hidden' : ''}><legend tabindex="-1">${esc(q.prompt)}</legend>${q.choices.map((choice, n) => `<label><input required type="radio" name="q${i}" value="${n}"><b>${String.fromCharCode(65 + n)}</b><span>${esc(choice)}</span></label>`).join('')}</fieldset>`;
      })
      .join('') +
    `<div class="quiz-controls"><button type="button" class="quiz-back">Back</button><button type="button" class="quiz-next primary">Next question</button></div>`
  );
}
function mountQuiz(f) {
  const steps = [...f.querySelectorAll('.quiz-step')],
    back = $('.quiz-back', f),
    next = $('.quiz-next', f),
    submit = $('[type=submit]', f);
  let at = 0;
  function show(index) {
    at = index;
    steps.forEach((step, i) => (step.hidden = i !== at));
    back.disabled = !at;
    next.hidden = at === steps.length - 1;
    submit.hidden = !next.hidden;
    $('.quiz-controls', f).hidden = steps.length === 1;
    $('.quiz-progress span', f).textContent = `Question ${at + 1} of ${steps.length}`;
    $('progress', f).value = at + 1;
    $('legend', steps[at]).focus();
  }
  back.onclick = () => show(at - 1);
  next.onclick = () => {
    if ($('input', steps[at]).reportValidity()) show(at + 1);
  };
  f.onkeydown = (e) => {
    if (e.key === 'Enter' && e.target.type === 'radio' && !next.hidden) {
      e.preventDefault();
      next.click();
    }
  };
  show(0);
}
function prizeWheel(segments) {
  if (
    !Array.isArray(segments) ||
    !segments.length ||
    segments.some((s) => !Number.isInteger(s.basisPoints) || s.basisPoints <= 0) ||
    segments.reduce((sum, s) => sum + s.basisPoints, 0) !== 10000
  )
    throw new Error();
  let start = 0;
  const colors = segments.map((s, i) => {
    const prev = start;
    start += s.basisPoints;
    const color = /^#[a-fA-F0-9]{6}$/.test(s.colorHex)
      ? s.colorHex
      : 'hsl(' + ((217 + i * 137) % 360) + ' 42% 42%)';
    return color + ' ' + prev / 100 + '% ' + start / 100 + '%';
  });
  start = 0;
  const labels = segments.map((s) => {
    const angle = (start + s.basisPoints / 2) * 0.036;
    start += s.basisPoints;
    return s.basisPoints >= 600
      ? `<span style="transform:rotate(${angle}deg)">${esc(s.coinReward)}</span>`
      : '';
  });
  return `<div class="prize-frame"><div class="prize-disc" aria-hidden="true" style="background:conic-gradient(${colors.join(',')})">${labels.join('')}</div></div><details><summary>Prizes and odds</summary>${segments.map((s) => '<p>' + esc(s.label) + ' · ' + esc(s.coinReward) + ' coins · ' + s.basisPoints / 100 + '%</p>').join('')}</details>`;
}
function crossword(questions) {
  const cells = new Map();
  let columns = 0,
    rows = 0;
  const lines = questions.map((q, i) => {
    if (
      !['ACROSS', 'DOWN'].includes(q.direction) ||
      ![q.row, q.column, q.length].every((n) => Number.isInteger(n) && n >= 0 && n <= 30) ||
      !q.length
    )
      throw new Error();
    const line = [];
    for (let offset = 0; offset < q.length; offset++) {
      const x = q.column + (q.direction === 'ACROSS' ? offset : 0);
      const y = q.row + (q.direction === 'DOWN' ? offset : 0);
      const key = x + '-' + y;
      columns = Math.max(columns, x + 1);
      rows = Math.max(rows, y + 1);
      if (!cells.has(key)) cells.set(key, { x, y, numbers: [] });
      if (offset === 0) cells.get(key).numbers.push(i + 1);
      line.push(key);
    }
    return line;
  });
  const html = `<div class="word-scroll"><div class="word-board" style="grid-template-columns:repeat(${columns},var(--cell));grid-template-rows:repeat(${rows},var(--cell))">${[...cells].map(([id, c]) => `<label style="grid-column:${c.x + 1};grid-row:${c.y + 1}"><small>${c.numbers.join('/')}</small><input required maxlength="1" autocomplete="off" aria-label="Row ${c.y + 1}, column ${c.x + 1}" name="cell${id}"></label>`).join('')}</div></div><ol>${questions.map((q) => '<li>' + (q.direction === 'DOWN' ? 'Down' : 'Across') + ' · ' + esc(q.prompt) + ' (' + q.length + ')</li>').join('')}</ol>`;
  return {
    html,
    highlight(f, key) {
      f.querySelectorAll('.word-board label').forEach((label) => {
        const id = $('input', label).name.slice(4);
        label.classList.toggle(
          'related',
          lines.some((line) => line.includes(key) && line.includes(id)),
        );
      });
      f.querySelectorAll('ol li').forEach((li, i) => li.classList.toggle('related', lines[i].includes(key)));
    },
    answers: (f) =>
      lines.map((line) =>
        line
          .map((key) => f.elements['cell' + key].value)
          .join('')
          .toUpperCase(),
      ),
  };
}
function applyAchievements(root, rows) {
  if (!root?.isConnected) return;
  const statusSlot = $('#achievements-status', root);
  if (!Array.isArray(rows) || !rows.length) {
    root.querySelectorAll('.milestone .ach-progress-text').forEach((el) => (el.textContent = 'Not active yet'));
    if ($('#ach-rank-title', root)) $('#ach-rank-title', root).textContent = 'Attendance milestones';
    if ($('#ach-unlocked-count', root)) $('#ach-unlocked-count', root).textContent = '0';
    if ($('#ach-daily-bonus', root)) $('#ach-daily-bonus', root).textContent = '+0 / day';
    if (statusSlot) {
      statusSlot.innerHTML =
        '<p class="panel achievements-notice" role="status">Attendance milestones have not been published by moderators yet. Your check-ins will count here once tiers go live.</p>';
    }
    return;
  }
  if (statusSlot) statusSlot.innerHTML = '';
  let unlockedTotal = 0;
  let activeTotal = 0;
  let bestBonus = 0;
  let highestTier = '';
  const rankOrder = ['Bronze', 'Silver', 'Gold', 'Diamond'];
  for (const item of root.querySelectorAll('.milestone')) {
    const r = rows.find(
      (row) => row.branch === item.dataset.branch && row.tier === item.querySelector('b').textContent,
    );
    const labelEl = $('.ach-progress-text', item) || $('span', item);
    if (r && units(r.count) && units(r.target) && r.target > 0) {
      activeTotal++;
      const meter = $('progress', item);
      meter.max = r.target;
      meter.value = Math.min(r.target, r.count);
      if (units(r.rewardCoins)) {
        const note = $('small', item);
        note.hidden = false;
        note.textContent =
          `+${r.rewardCoins} coins` + (units(r.bonus) ? ` · +${r.bonus}/day game bonus` : '');
      }
      const unlocked = r.earned || r.count >= r.target;
      item.dataset.unlocked = String(unlocked);
      if (unlocked) {
        unlockedTotal++;
        if (units(r.bonus)) bestBonus = Math.max(bestBonus, r.bonus);
        if (rankOrder.indexOf(r.tier) > rankOrder.indexOf(highestTier)) highestTier = r.tier;
      }
      labelEl.innerHTML = unlocked
        ? `<em class="status-badge" data-tone="ok">Unlocked</em>`
        : `<strong>${r.count}</strong> / ${r.target} events`;
    } else {
      labelEl.textContent = 'Not active yet';
    }
  }
  if ($('#ach-rank-title', root)) {
    $('#ach-rank-title', root).textContent = highestTier
      ? `${highestTier} Tier Member`
      : 'Start your attendance journey';
  }
  const nextGoal = rows
    .filter((r) => !r.earned && units(r.count) && units(r.target) && r.target > r.count)
    .sort((a, b) => a.target - a.count - (b.target - b.count))[0];
  if ($('#ach-rank-sub', root) && nextGoal) {
    const need = nextGoal.target - nextGoal.count;
    const branchLbl = String(nextGoal.branch || '').toLowerCase() === 'paid' ? 'paid' : 'free';
    $('#ach-rank-sub', root).textContent =
      `Next unlock: ${nextGoal.tier} (${branchLbl}) · ${need} more ${need === 1 ? 'event' : 'events'} for +${nextGoal.rewardCoins || 0} coins` +
      (units(nextGoal.bonus) && nextGoal.bonus > 0 ? ` and +${nextGoal.bonus}/day game bonus.` : '.');
  }
  if ($('#ach-unlocked-count', root)) {
    $('#ach-unlocked-count', root).textContent = `${unlockedTotal} / ${activeTotal}`;
  }
  if ($('#ach-daily-bonus', root)) {
    $('#ach-daily-bonus', root).textContent = `+${bestBonus} / day`;
  }
  const activeFilter = $('[data-do="achFilter"][aria-selected="true"]', root);
  if (activeFilter) actions.achFilter(activeFilter.dataset.id);
  paint();
}

export async function mountAchievements() {
  const root = $('.page-achievements');
  if (!root) return;
  if (progressCache) applyAchievements(root, progressCache);
  try {
    const rows = await request('rewards.progress', {});
    if (!root.isConnected) return;
    progressCache = Array.isArray(rows) ? rows : [];
    applyAchievements(root, progressCache);
  } catch {
    if (root.isConnected) {
      if (!progressCache)
        root.querySelectorAll('.ach-progress-text').forEach((el) => (el.textContent = 'Unavailable'));
      $('#achievements-status', root).innerHTML =
        `<div class="panel achievements-notice" role="alert">Unable to refresh milestones. ${btn('Retry', 'retryMilestones', '', 'outline')}</div>`;
    }
  }
}
actions.retryMilestones = () => mountAchievements();
