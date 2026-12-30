import { actions, btn, ib, icon, modal, esc, $, paint } from './ui.js';
import { request } from './gateway.js';
import { signedIn, roleHome } from './auth.js';

let cachedProfile = null;
let profileRequest = null;
let cachedRewards = null;
let rewardsRequest = null;

document.addEventListener('sessionchange', () => {
  cachedProfile = null;
  profileRequest = null;
  cachedRewards = null;
  rewardsRequest = null;
});
document.addEventListener('profilechange', () => {
  cachedProfile = null;
  profileRequest = null;
  loadBalance();
});
document.addEventListener('rewardschange', () => {
  cachedRewards = null;
  rewardsRequest = null;
});

export const peekProfile = () => cachedProfile;
export function getCachedProfile(force = false) {
  if (!force && cachedProfile) return Promise.resolve(cachedProfile);
  if (force) {
    cachedProfile = null;
    profileRequest = null;
  }
  profileRequest ??= request('profile.get', {})
    .then((profile) => {
      cachedProfile = profile;
      return profile;
    })
    .finally(() => {
      profileRequest = null;
    });
  return profileRequest;
}

export const peekRewards = () => cachedRewards;
export function getCachedRewards(force = false) {
  if (!force && cachedRewards) return Promise.resolve(cachedRewards);
  if (force) {
    cachedRewards = null;
    rewardsRequest = null;
  }
  rewardsRequest ??= request('rewards.inventory', {})
    .then((data) => {
      cachedRewards = data;
      return data;
    })
    .finally(() => {
      rewardsRequest = null;
    });
  return rewardsRequest;
}

function applyAvatar(avatar, profile) {
  const head = $('#menu-user-head');
  if (head && profile) {
    head.innerHTML = `<strong>${esc(profile.fullName || profile.username || 'Member')}</strong><small>${profile.username ? '@' + esc(profile.username) : esc(profile.email || '')}</small>`;
  }
  if (!avatar?.isConnected || !profile?.avatarUrl) return;
  const current = avatar.querySelector('img');
  if (current && current.getAttribute('src') === profile.avatarUrl) return;
  const photo = new Image();
  photo.alt = '';
  photo.src = profile.avatarUrl;
  if (photo.complete && photo.naturalWidth > 0) {
    avatar.replaceChildren(photo);
  } else {
    photo.onload = () => {
      if (avatar.isConnected) avatar.replaceChildren(photo);
    };
  }
}

function applyRewardsBanner(el, data) {
  if (!el?.isConnected || !data) return;
  const { games, playedToday, dailyBonus, balance, streak, dailyClaimed, dailyCheckinCoins, maxMiniGameRewardPerPlay, offers } = data;
  const playedSet = new Set(Array.isArray(playedToday) ? playedToday : []);
  if (Array.isArray(games)) {
    let liveCount = 0;
    let doneCount = 0;
    document.querySelectorAll('[data-do=showGame]').forEach((b) => {
      const kind = ['LUCKY_WHEEL', 'MILLIONAIRE', 'CROSSWORD'][Number(b.dataset.id)];
      const live = games.some((g) => g.kind === kind);
      const done = playedSet.has(kind);
      if (live) liveCount++;
      if (live && done) doneCount++;
      b.disabled = !live;
      b.dataset.played = String(done);
      const small = b.querySelector('small');
      const badge = b.querySelector('[data-game-badge]');
      if (!live) {
        if (small) small.textContent = 'Not published yet';
        if (badge) {
          badge.textContent = 'Unavailable';
          badge.dataset.state = 'off';
        }
      } else if (done) {
        if (small) small.textContent = 'Played today · Resets at midnight';
        if (badge) {
          badge.textContent = 'Played today';
          badge.dataset.state = 'done';
        }
      } else if (badge) {
        badge.textContent = 'Ready';
        badge.dataset.state = 'ready';
      }
    });
    const summaryEl = $('[data-played-summary]');
    if (summaryEl)
      summaryEl.textContent = liveCount ? `${doneCount} / ${liveCount} played today` : 'No games available';
  }
  const goalBox = $('[data-next-goal]');
  if (goalBox && Number.isSafeInteger(balance) && Array.isArray(offers) && offers.length) {
    const active = offers.filter((o) => o.stock > 0 && Number.isSafeInteger(o.cost) && o.cost > 0);
    const nextLocked = active.filter((o) => o.cost > balance).sort((a, b) => a.cost - b.cost)[0];
    const readyCount = active.filter((o) => o.cost <= balance).length;
    if (nextLocked) {
      const need = nextLocked.cost - balance;
      const pct = Math.min(100, Math.round((balance / nextLocked.cost) * 100));
      goalBox.innerHTML = `<div class="rewards-goal-meta"><span>Next goal: <strong>${esc(nextLocked.name)}</strong></span><small>${need} ${need === 1 ? 'coin' : 'coins'} away${readyCount ? ` · ${readyCount} ready now` : ''}</small></div><div class="occ-bar"><i style="width:${pct}%"></i></div>`;
    } else if (readyCount) {
      goalBox.innerHTML = `<span class="rewards-goal-text"><strong>${readyCount} ${readyCount === 1 ? 'voucher' : 'vouchers'} ready to claim</strong> with your balance.</span>`;
    }
  }
  if ($('[data-checkin-coins]') && Number.isSafeInteger(dailyCheckinCoins) && dailyCheckinCoins >= 0)
    $('[data-checkin-coins]').textContent = dailyCheckinCoins + ' coins';
  if (
    $('[data-base-coins]') &&
    Number.isSafeInteger(maxMiniGameRewardPerPlay) &&
    maxMiniGameRewardPerPlay >= 0
  )
    $('[data-base-coins]').textContent =
      'up to ' +
      maxMiniGameRewardPerPlay +
      ' base coins' +
      (Number.isSafeInteger(dailyBonus) && dailyBonus > 0 ? ` (+${dailyBonus} tier bonus)` : '');
  if ($('[data-streak]') && Number.isSafeInteger(streak) && streak >= 0) {
    $('[data-streak]').textContent = streak + '-day streak';
    const dots = $('[data-streak-dots]');
    if (dots) {
      dots.innerHTML = Array.from(
        { length: 7 },
        (_, i) => `<i class="${i < Math.min(7, streak) ? 'lit' : ''}" title="Day ${i + 1}"></i>`,
      ).join('');
    }
  }
  const bonusPill = $('[data-tier-bonus-pill]');
  if (bonusPill && Number.isSafeInteger(dailyBonus) && dailyBonus > 0) {
    bonusPill.hidden = false;
    bonusPill.textContent = `+${dailyBonus}/day bonus`;
  }
  const checkin = $('.rewards-bento [data-do=attendance]');
  if (checkin) {
    checkin.disabled = dailyClaimed === true;
    checkin.textContent = dailyClaimed ? 'Checked in today' : 'Check in today';
  }
  if (el.isConnected && Number.isSafeInteger(balance) && balance >= 0) {
    for (const value of document.querySelectorAll('[data-game-balance]'))
      value.textContent = balance.toLocaleString('en-US');
    if (el.matches('[data-coins]')) el.textContent = balance.toLocaleString('en-US');
  }
}

export async function loadBalance() {
  const el = $('[data-coins],[data-game-balance]');
  const avatar = $('#me summary, a#me');
  if (avatar && signedIn()) {
    if (cachedProfile) {
      applyAvatar(avatar, cachedProfile);
    } else {
      getCachedProfile()
        .then((profile) => applyAvatar(avatar, profile))
        .catch(() => null);
    }
  }
  if (!el) return;
  const banner = el.closest('.rewards-bento');
  const error = $('.rewards-unavailable');
  if (error) error.hidden = true;
  banner?.setAttribute('aria-busy', 'true');
  try {
    const data = cachedRewards || await getCachedRewards();
    if (banner && (!Array.isArray(data?.games) || !Number.isSafeInteger(data?.balance))) throw new Error();
    applyRewardsBanner(el, data);
  } catch {
    if (!el.isConnected) return;
    if (error) {
      error.hidden = false;
      for (const badge of document.querySelectorAll('[data-game-badge], [data-played-summary]'))
        badge.textContent = 'Unavailable';
    }
  } finally {
    banner?.setAttribute('aria-busy', 'false');
  }
}
actions.retryBalance = () => {
  cachedRewards = null;
  return loadBalance();
};
const help = {
  fees: [
    'Organizer guide & fees',
    'Create a draft, set capacity and admission, then send it for review. You can track the decision in Hosting.',
    'The default platform fee is 10%. Eligible host vouchers can reduce it to a minimum of 5% before buyer discounts. Check the terms locked at submission.',
  ],
  refunds: [
    'Refunds & complaints',
    'Before admission, buyers can cancel eligible tickets in My tickets. Default refunds are 100% at least 48 hours before the start, 90% from 24 to under 48 hours and 50% under 24 hours. Voluntary cancellation closes at the start. Check the terms on your order. For a service dispute, open My cases. Only the buyer can claim a refund.',
    'For external events, contact the organizer through the original listing.',
  ],
  terms: [
    'Terms of use',
    'Official terms have not been published yet. For external listings, review the organizer’s terms before registering.',
  ],
};
actions.helpTopic = (id) => {
  const [title, ...copy] = help[id];
  modal(
    title,
    copy.map((p) => '<p>' + p + '</p>').join('') +
      (id === 'refunds' ? '<a href="#/member/disputes">Contact support</a>' : ''),
  );
};
document.addEventListener('rewardschange', loadBalance);
