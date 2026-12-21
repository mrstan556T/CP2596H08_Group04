import { actions, btn, ib, icon, modal, esc, $, paint } from './ui.js';
import { request } from './gateway.js';
import { signedIn, roleHome } from './auth.js';

export async function loadBalance() {
  const el = $('[data-coins],[data-game-balance]');
  const avatar = $('#me summary');
  if (avatar && signedIn()) {
    request('profile.get', {})
      .then((profile) => {
        if (!avatar.isConnected || !profile?.avatarUrl) return;
        const photo = new Image();
        photo.alt = '';
        photo.onload = () => avatar.replaceChildren(photo);
        photo.src = profile.avatarUrl;
      })
      .catch(() => {});
  }
  if (!el) return;
  try {
    const { games, balance, streak, dailyClaimed, dailyCheckinCoins, maxMiniGameRewardPerPlay } =
      await request('rewards.inventory', {});
    if (!el.isConnected) return;
    if (Array.isArray(games))
      document.querySelectorAll('[data-do=showGame]').forEach((b) => {
        const kind = ['LUCKY_WHEEL', 'MILLIONAIRE', 'CROSSWORD'][Number(b.dataset.id)];
        b.disabled = !games.some((g) => g.kind === kind);
        if (b.disabled) b.querySelector('small').textContent = 'Not published yet';
      });
    if ($('[data-checkin-coins]') && Number.isSafeInteger(dailyCheckinCoins) && dailyCheckinCoins >= 0)
      $('[data-checkin-coins]').textContent = dailyCheckinCoins + ' coins';
    if (
      $('[data-base-coins]') &&
      Number.isSafeInteger(maxMiniGameRewardPerPlay) &&
      maxMiniGameRewardPerPlay >= 0
    )
      $('[data-base-coins]').textContent = 'up to ' + maxMiniGameRewardPerPlay + ' base coins';
    if ($('[data-streak]') && Number.isSafeInteger(streak) && streak >= 0)
      $('[data-streak]').textContent = streak + '-day streak';
    if (el.isConnected && dailyClaimed === true && $('[data-do=attendance]')) {
      const button = $('[data-do=attendance]');
      button.disabled = true;
      button.textContent = 'Checked in today';
    }
    if (el.isConnected && Number.isSafeInteger(balance) && balance >= 0) {
      for (const value of document.querySelectorAll('[data-game-balance]'))
        value.textContent = balance.toLocaleString('en-US');
      el.textContent = balance.toLocaleString('en-US', { notation: 'compact' });
    }
  } catch {
    el.parentElement.title = 'Rewards · Balance unavailable';
  }
}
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
