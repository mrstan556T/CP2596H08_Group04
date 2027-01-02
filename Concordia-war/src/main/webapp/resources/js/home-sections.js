import { actions, btn, ib, icon, modal, esc, $, paint } from './ui.js';
import { request } from './gateway.js';
import { signedIn, roleHome } from './auth.js';
import { updateGamesHub } from './game-art.js';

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
  const page = el.closest('.page-games');
  if (page) updateGamesHub(page, data);
  if (Number.isSafeInteger(data.balance) && data.balance >= 0 && !el.closest('.mg-wallet')?.querySelector('.mg-flying-coin')) {
    el.textContent = data.balance.toLocaleString('en-US');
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
