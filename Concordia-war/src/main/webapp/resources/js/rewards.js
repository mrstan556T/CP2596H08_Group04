import { request } from './gateway.js';
import { getCachedRewards, peekRewards } from './home-sections.js';
import { celebrate, mountLottieSuccess, animateView } from './motion.js';
import { collectCoins } from './game-effects.js';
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
      const wallet = b.closest('.rewards-bento')?.querySelector('.mg-wallet');
      if (wallet && units(result.balance)) collectCoins(b, wallet, result, false);
      else celebrate(b);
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
  const rwPageSlots = (p, tp) => {
    if (tp <= 7) return Array.from({ length: tp }, (_, i) => i + 1);
    const s = new Set([1, tp, p, p - 1, p + 1].filter((n) => n >= 1 && n <= tp));
    const sorted = [...s].sort((a, b) => a - b);
    const out = [];
    for (let i = 0; i < sorted.length; i++) {
      if (i > 0 && sorted[i] - sorted[i - 1] > 1) out.push('…');
      out.push(sorted[i]);
    }
    return out;
  };
  const renderOfferCard = (o) => {
    const idx = offers.indexOf(o);
    const canAfford = o.stock > 0 && o.cost <= r.balance;
    const pct = o.cost > 0 ? Math.min(100, Math.round((r.balance / o.cost) * 100)) : 100;
    const isHost = o.type === 'HOST_FEE';
    const win = offerWindow(o);
    return `<article class="redeem-card coupon-card" data-ready="${canAfford}" data-kind="${isHost ? 'host' : 'ticket'}">
      <div class="coupon-ticket-band">
        <span class="coupon-stub-ring" aria-hidden="true"></span>
        <div class="coupon-head">
          <span class="coupon-role-chip">${isHost ? 'Organizers' : 'Attendees'}</span>
          <span class="coupon-stock">${o.stock > 0 ? `${o.stock} left` : 'Out of stock'}</span>
        </div>
        <strong class="coupon-hero-value">${esc(offerFace(o))}</strong>
      </div>
      <div class="coupon-body">
        <h2>${esc(o.name)}</h2>
        <p class="coupon-terms">${esc(o.terms)}</p>
        ${win ? `<p class="coupon-dates">${esc(win)}</p>` : ''}
        ${
          !canAfford && o.stock > 0
            ? `<div class="coupon-progress"><div class="occ-bar"><i style="width:${pct}%"></i></div><small>${r.balance} / ${o.cost} coins · ${o.cost - r.balance} more needed</small></div>`
            : canAfford
              ? `<div class="coupon-ready-note">${icon('check', 13)}<span>Ready to redeem</span></div>`
              : ''
        }
        <div class="coupon-foot">
          <strong class="coupon-cost"><img src="resources/assets/xu.svg" width="17" height="17" alt="" aria-hidden="true"><span>${o.cost.toLocaleString('en-US')} coins</span></strong>
          ${o.stock === 0 ? '<span class="status-badge" data-tone="neutral">Out of stock</span>' : canAfford ? btn('Redeem', 'redeemOffer', idx, 'primary') : `<a class="btn-outline-link" href="#/member/games">Earn coins</a>`}
        </div>
      </div>
    </article>`;
  };
  const showOfferControls = offers.length > 4;
  root.innerHTML = `<div class="store-wallet-bar">
    <span class="store-hero-arc-o" aria-hidden="true"></span>
    <span class="store-hero-arc-b" aria-hidden="true"></span>
    <div class="store-wallet-group">
      <div class="store-wallet-stat">
        <span class="store-coin-icon"><img src="resources/assets/xu.svg" width="24" height="24" alt="" aria-hidden="true"></span>
        <div><small>Available coins</small><strong><span data-coins>${r.balance.toLocaleString('en-US')}</span> coins</strong></div>
      </div>
      <span class="store-stat-sep" aria-hidden="true"></span>
      <div class="store-wallet-stat">
        <div><small>Active vouchers</small><strong>${activeVouchers}</strong></div>
      </div>
      <span class="store-stat-sep" aria-hidden="true"></span>
      <div class="store-wallet-stat">
        <div><small>Ready to claim</small><strong>${claimableCount} of ${offers.length}</strong></div>
      </div>
    </div>
    <a class="btn-outline-link store-earn-btn" href="#/member/games"><span>Earn coins</span>${icon('arrow-right', 15)}</a>
  </div>
  ${
    showOfferControls
      ? `<div class="offer-filter-bar">
          ${offers.length > 8 ? `<div class="smart-search">${icon('search', 15)}<input type="search" data-offer-search aria-label="Search offers" placeholder="Search offers"></div>` : ''}
          <div class="quick-filter-pills" role="tablist" aria-label="Filter offers">
            <button type="button" role="tab" data-offer-kind="all" aria-selected="true">All</button>
            <button type="button" role="tab" data-offer-kind="ticket" aria-selected="false">Attendees</button>
            <button type="button" role="tab" data-offer-kind="host" aria-selected="false">Organizers</button>
            <button type="button" role="tab" data-offer-kind="ready" aria-selected="false">Ready to claim</button>
          </div>
          <span class="offer-count-meta" data-offer-count></span>
        </div>`
      : ''
  }
  <div class="offer-board" data-offer-board></div>
  <div data-offer-pager></div>`;

  let offerKind = 'all';
  let offerQuery = '';
  let offerPage = 1;
  const offerPageSize = 8;
  const boardEl = $('[data-offer-board]', root);
  const offerPagerEl = $('[data-offer-pager]', root);
  const offerCountEl = $('[data-offer-count]', root);

  const paintOffers = () => {
    const q = offerQuery.trim().toLowerCase();
    const filtered = offers.filter((o) => {
      if (offerKind === 'ticket' && o.type === 'HOST_FEE') return false;
      if (offerKind === 'host' && o.type !== 'HOST_FEE') return false;
      if (offerKind === 'ready' && !(o.stock > 0 && o.cost <= r.balance)) return false;
      if (q && !`${o.name || ''} ${o.terms || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / offerPageSize));
    if (offerPage > totalPages) offerPage = totalPages;
    const start = (offerPage - 1) * offerPageSize;
    const slice = filtered.slice(start, start + offerPageSize);

    if (offerCountEl) {
      offerCountEl.textContent =
        q || offerKind !== 'all'
          ? `${total} of ${offers.length} offers`
          : `${offers.length} ${offers.length === 1 ? 'offer' : 'offers'}`;
    }
    boardEl.innerHTML =
      slice.map(renderOfferCard).join('') ||
      empty(
        offers.length ? 'No offers match this filter' : 'No offers available right now',
        offers.length
          ? 'Switch back to All or adjust your search to see other offers.'
          : 'Earn coins in mini-games and check back when new vouchers go live.',
        'gift',
      );
    offerPagerEl.innerHTML =
      total > offerPageSize
        ? `<div class="rw-pager rw-pager-board" aria-label="Offers pagination">
            <div class="rw-pager-info"><span>Showing <strong>${start + 1}–${Math.min(start + offerPageSize, total)}</strong> of <strong>${total}</strong> offers</span></div>
            <div class="rw-pager-nav">
              <button type="button" class="rw-pg-btn" data-offer-page="${offerPage - 1}" ${offerPage <= 1 ? 'disabled' : ''}>${icon('chevron-left', 14)}<span>Prev</span></button>
              <div class="rw-pg-nums">${rwPageSlots(offerPage, totalPages)
                .map((slot) =>
                  slot === '…'
                    ? '<span class="rw-pg-gap" aria-hidden="true">…</span>'
                    : `<button type="button" class="rw-pg-num" data-offer-page="${slot}" aria-current="${slot === offerPage ? 'page' : 'false'}">${slot}</button>`,
                )
                .join('')}</div>
              <button type="button" class="rw-pg-btn" data-offer-page="${offerPage + 1}" ${offerPage >= totalPages ? 'disabled' : ''}><span>Next</span>${icon('chevron-right', 14)}</button>
            </div>
          </div>`
        : '';
    paint();
    boardEl
      .querySelectorAll('[data-do=redeemOffer]')
      .forEach((b) => (b.onclick = () => redeem(offers[b.dataset.id], r.balance)));
    offerPagerEl.querySelectorAll('[data-offer-page]').forEach((b) => {
      b.onclick = () => {
        const next = Number(b.dataset.offerPage);
        if (next >= 1 && next <= totalPages && next !== offerPage) {
          offerPage = next;
          paintOffers();
        }
      };
    });
  };

  root.querySelectorAll('[data-offer-kind]').forEach((b) => {
    b.onclick = () => {
      offerKind = b.dataset.offerKind;
      offerPage = 1;
      root.querySelectorAll('[data-offer-kind]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
      paintOffers();
    };
  });
  const offerSearchEl = $('[data-offer-search]', root);
  if (offerSearchEl) {
    offerSearchEl.oninput = () => {
      offerQuery = offerSearchEl.value;
      offerPage = 1;
      paintOffers();
    };
  }
  paintOffers();
  animateView(root);
  const list = $('#voucher-list');

  const tone = (s) => (s === 'UNUSED' ? 'ok' : s === 'ON_HOLD' ? 'warn' : 'neutral');
  const label = (s) =>
    String(s || '')
      .replaceAll('_', ' ')
      .toLowerCase()
      .replace(/^\w/, (c) => c.toUpperCase());
  const voucherEmptySvg = `<svg viewBox="0 0 88 88" width="76" height="76" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="ve-az" x1="10" y1="16" x2="72" y2="68" gradientUnits="userSpaceOnUse"><stop stop-color="#45B2FA"/><stop offset=".5" stop-color="#1D6DE3"/><stop offset="1" stop-color="#0D3CD6"/></linearGradient>
      <linearGradient id="ve-vm" x1="20" y1="22" x2="78" y2="70" gradientUnits="userSpaceOnUse"><stop stop-color="#FC834B"/><stop offset=".55" stop-color="#FF4E20"/><stop offset="1" stop-color="#C8260B"/></linearGradient>
    </defs>
    <g transform="rotate(-11 42 44)">
      <rect x="14" y="24" width="54" height="34" rx="10" fill="url(#ve-vm)" opacity=".92"/>
      <circle cx="14" cy="41" r="5" fill="#F0F6FF"/><circle cx="68" cy="41" r="5" fill="#F0F6FF"/>
      <line x1="50" y1="27" x2="50" y2="55" stroke="rgba(255,255,255,.45)" stroke-width="1.6" stroke-dasharray="3 3"/>
    </g>
    <g transform="rotate(7 46 48)">
      <rect x="18" y="30" width="56" height="36" rx="11" fill="url(#ve-az)"/>
      <rect x="19" y="31" width="54" height="34" rx="10" stroke="rgba(255,255,255,.42)" stroke-width="1.4"/>
      <circle cx="18" cy="48" r="5.5" fill="#F0F6FF"/><circle cx="74" cy="48" r="5.5" fill="#F0F6FF"/>
      <line x1="54" y1="33" x2="54" y2="63" stroke="rgba(255,255,255,.46)" stroke-width="1.6" stroke-dasharray="3 3"/>
      <path d="M35 42l2.1 4.3 4.7.7-3.4 3.3.8 4.7-4.2-2.2-4.2 2.2.8-4.7-3.4-3.3 4.7-.7L35 42z" fill="#FFE48A"/>
    </g>
  </svg>`;
  let vPage = 1;
  let vPageSize = 10;
  const vSearchEl = $('#voucher-filter [data-voucher-search]');
  const show = (resetPage = false) => {
    if (resetPage) vPage = 1;
    const sel = +($('#voucher-filter select')?.value || 0);
    const q = (vSearchEl?.value || '').trim().toLowerCase();
    const filtered = r.vouchers.filter((v) => {
      if (sel && v.status !== ['', 'UNUSED', 'ON_HOLD', 'USED', 'EXPIRED'][sel]) return false;
      if (q && !`${v.code || ''} ${v.name || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / vPageSize));
    if (vPage > totalPages) vPage = totalPages;
    const start = (vPage - 1) * vPageSize;
    const slice = filtered.slice(start, start + vPageSize);

    const chip = $('#voucher-count-chip');
    if (chip) {
      chip.textContent =
        sel || q
          ? `${total.toLocaleString('en-US')} of ${r.vouchers.length.toLocaleString('en-US')}`
          : `${r.vouchers.length.toLocaleString('en-US')} ${r.vouchers.length === 1 ? 'voucher' : 'vouchers'}`;
    }
    const isFiltered = Boolean(sel || q);
    const emptyMarkup = isFiltered
      ? `<div class="voucher-empty-v6">
          <div class="voucher-empty-pedestal">${voucherEmptySvg}</div>
          <h3>No vouchers match this filter</h3>
          <p>Switch back to All or clear your search to view all redeemed ticket and host fee vouchers.</p>
          <div class="voucher-empty-actions">${btn('Show all vouchers', 'clearVoucherFilter', '', 'primary')}</div>
        </div>`
      : `<div class="voucher-empty-v6">
          <div class="voucher-empty-pedestal">${voucherEmptySvg}</div>
          <h3>No vouchers yet</h3>
          <p>Redeem coins in Available offers to claim ticket discounts or host fee relief vouchers.</p>
          <div class="voucher-empty-actions">
            <button type="button" class="primary voucher-browse-btn" data-do="segTab" data-id="member-store:0"><span>Browse available offers</span>${icon('arrow-right', 15)}</button>
            <a class="btn-outline-link" href="#/member/games">Earn coins</a>
          </div>
        </div>`;

    const pagerHtml =
      total > 10
        ? `<div class="rw-pager" aria-label="Vouchers pagination">
            <div class="rw-pager-info">
              <span>Showing <strong>${(start + 1).toLocaleString('en-US')}–${Math.min(start + vPageSize, total).toLocaleString('en-US')}</strong> of <strong>${total.toLocaleString('en-US')}</strong></span>
              <div class="rw-size-group" role="group" aria-label="Vouchers per page">${[10, 25, 50]
                .map(
                  (sz) =>
                    `<button type="button" data-v-size="${sz}" aria-pressed="${vPageSize === sz}">${sz}</button>`,
                )
                .join('')}</div>
            </div>
            ${
              totalPages > 1
                ? `<div class="rw-pager-nav">
                    <button type="button" class="rw-pg-btn" data-v-page="${vPage - 1}" ${vPage <= 1 ? 'disabled' : ''}>${icon('chevron-left', 14)}<span>Prev</span></button>
                    <div class="rw-pg-nums">${rwPageSlots(vPage, totalPages)
                      .map((slot) =>
                        slot === '…'
                          ? '<span class="rw-pg-gap" aria-hidden="true">…</span>'
                          : `<button type="button" class="rw-pg-num" data-v-page="${slot}" aria-current="${slot === vPage ? 'page' : 'false'}">${slot}</button>`,
                      )
                      .join('')}</div>
                    <button type="button" class="rw-pg-btn" data-v-page="${vPage + 1}" ${vPage >= totalPages ? 'disabled' : ''}><span>Next</span>${icon('chevron-right', 14)}</button>
                  </div>`
                : ''
            }
          </div>`
        : '';

    list.innerHTML =
      table(
        ['Code', 'Offer', 'Use by', 'Status'],
        slice.map((v) => [
          `<div class="cell-expand-wrap"><code class="voucher-code">${esc(v.code.length > 18 ? v.code.slice(0, 14) + '…' : v.code)}</code><button type="button" class="voucher-copy-btn" data-do="copyVoucher" data-id="${esc(v.code)}">${icon('copy', 13)}<span>Copy</span></button></div>`,
          `<strong class="voucher-offer-name">${esc(v.name)}</strong>`,
          `<span class="cell-nowrap">${esc(vnDateLabel(v.expiresAt) || '—')}</span>`,
          `<span class="status-badge" data-tone="${tone(v.status)}">${esc(label(v.status))}</span>`,
        ]),
        emptyMarkup,
      ) + pagerHtml;
    paint();
    list.querySelectorAll('[data-v-page]').forEach((b) => {
      b.onclick = () => {
        const next = Number(b.dataset.vPage);
        if (next >= 1 && next <= totalPages && next !== vPage) {
          vPage = next;
          show(false);
        }
      };
    });
    list.querySelectorAll('[data-v-size]').forEach((b) => {
      b.onclick = () => {
        const sz = Number(b.dataset.vSize);
        if (sz !== vPageSize) {
          vPageSize = sz;
          vPage = 1;
          show(false);
        }
      };
    });
  };
  actions.clearVoucherFilter = () => {
    if (vSearchEl) vSearchEl.value = '';
    const selEl = $('#voucher-filter select');
    if (selEl) {
      selEl.value = '0';
      selEl.dispatchEvent(new Event('change', { bubbles: true }));
    } else {
      show(true);
    }
  };
  if (vSearchEl) vSearchEl.oninput = () => show(true);
  changes.voucherStatus = () => show(true);
  show(true);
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
  const isHost = o.type === 'HOST_FEE';
  const m = String(o.name || '').match(/(\$\d+(?:\.\d+)?|\d+%)/);
  const face = m ? m[1] + ' OFF' : isHost ? 'HOST PERK' : 'TICKET PERK';
  const d = modal(
    'Redeem offer',
    `<div class="redeem-preview-stub is-${isHost ? 'host' : 'ticket'}">
      <span class="coupon-stub-ring" aria-hidden="true"></span>
      <div class="coupon-head"><span class="coupon-role-chip">${isHost ? 'Organizers' : 'Attendees'}</span><span class="coupon-stock">${o.stock} left</span></div>
      <strong class="redeem-preview-face">${esc(face)}</strong>
      <span class="redeem-preview-name">${esc(o.name)}</span>
    </div>
    <p class="redeem-preview-terms">${esc(o.terms)}${win ? ` · ${esc(win)}` : ''}</p>
    <div class="redeem-cost-summary">
      <span>Cost: <strong>${o.cost.toLocaleString('en-US')} coins</strong></span>
      <span>Remaining: <strong class="is-rem">${(balance - o.cost).toLocaleString('en-US')} coins</strong></span>
    </div>
    ${btn('Confirm redemption', 'confirmRedeem', '', `primary redeem-confirm-btn is-${isHost ? 'host' : 'ticket'}`)}
    <p class="feedback" role="status"></p>`,
    'redeem-dialog',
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
  const trackUnlocked = { FREE: 0, PAID: 0 };
  const trackTotal = { FREE: 0, PAID: 0 };
  const rankOrder = ['Bronze', 'Silver', 'Gold', 'Diamond'];
  for (const item of root.querySelectorAll('.milestone')) {
    const branchKey = item.dataset.branch || 'FREE';
    const r = rows.find(
      (row) => row.branch === branchKey && row.tier === item.querySelector('b').textContent,
    );
    const labelEl = $('.ach-progress-text', item) || $('span', item);
    if (r && units(r.count) && units(r.target) && r.target > 0) {
      activeTotal++;
      trackTotal[branchKey] = (trackTotal[branchKey] || 0) + 1;
      const meter = $('progress', item);
      meter.max = r.target;
      meter.value = Math.min(r.target, r.count);
      if (units(r.rewardCoins)) {
        const note = $('.ach-reward-line', item) || $('small', item);
        note.hidden = false;
        note.innerHTML =
          `<span class="ach-rew-pill"><img src="resources/assets/xu.svg" width="13" height="13" alt="" aria-hidden="true">+${r.rewardCoins} coins</span>` +
          (units(r.bonus) ? `<span class="ach-rew-bonus">+${r.bonus}/day game bonus</span>` : '');
      }
      const unlocked = r.earned || r.count >= r.target;
      item.dataset.unlocked = String(unlocked);
      if (unlocked) {
        unlockedTotal++;
        trackUnlocked[branchKey] = (trackUnlocked[branchKey] || 0) + 1;
        if (units(r.bonus)) bestBonus = Math.max(bestBonus, r.bonus);
        if (rankOrder.indexOf(r.tier) > rankOrder.indexOf(highestTier)) highestTier = r.tier;
      }
      labelEl.innerHTML = unlocked
        ? `<em class="ach-badge-ok">${icon('check', 13)}<span>Unlocked</span></em>`
        : `<strong>${r.count}</strong> / ${r.target} events`;
    } else {
      item.dataset.unlocked = 'false';
      labelEl.textContent = 'Not active yet';
    }
  }
  for (const bKey of ['FREE', 'PAID']) {
    const chip = $(`[data-track-count="${bKey}"]`, root);
    if (chip) chip.textContent = `${trackUnlocked[bKey] || 0} / ${trackTotal[bKey] || 4} unlocked`;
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
