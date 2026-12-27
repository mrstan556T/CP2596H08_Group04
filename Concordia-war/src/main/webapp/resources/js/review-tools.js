import { request } from './gateway.js';
import { signedIn, roleHome } from './auth.js';
import { actions, forms, btn, esc, form, modal, area, $, toast } from './ui.js';
import { reviewForm } from './tickets.js';
export function reviews(e) {
  return (
    (e.reviews || [])
      .filter((r) => r.verified && !r.hidden && !r.fraudulent)
      .map((r) => {
        const editable = r.isAuthor && r.canEdit && Date.now() < Date.parse(r.createdAt) + 7 * 86400000;
        return `<article class="review-block"><strong>${esc(r.rating)} / 5 · Verified attendee</strong><p>${esc(r.comment)}</p>${r.reply ? `<p>Host · ${esc(r.reply)}</p>` : ''}
 ${signedIn() && r.id ? (editable ? btn('Edit review', 'editReview', r.id) : '') + (e.isOrganizer && r.canReply && !r.reply ? btn('Reply once', 'replyReview', r.id) : '') + (roleHome()?.startsWith('moderator/') && r.canHide ? btn('Hide with reason', 'hideReview', r.id) : '') : ''}</article>`;
      })
      .join('') || '<p>No verified reviews yet.</p>'
  );
}
export function bindReviews(e) {
  for (const el of document.querySelectorAll('.review-block button')) {
    const r = e.reviews.find((r) => String(r.id) === el.dataset.id);
    if (!r) continue;
    el.onclick = () => {
      const edit = el.dataset.do === 'editReview';
      const d = modal(
        el.textContent,
        edit
          ? reviewForm()
          : form(
              'reviewAction',
              area(el.dataset.do === 'hideReview' ? 'Moderation reason' : 'Public reply', 'message'),
              'Confirm',
            ),
      );
      const f = $('form', d);
      f.dataset.form = 'reviewAction';
      f.review = { id: r.id, version: r.version, action: el.dataset.do };
      if (edit) {
        f.elements.rating.value = r.rating;
        f.elements.comment.value = r.comment;
      }
    };
  }
}
forms.reviewAction = async (f) => {
  const b = $('[type=submit]', f);
  if (b.disabled) return;
  b.disabled = true;
  b.dataset.busy = 'true';
  try {
    const result = await request('reviews.decide', { ...f.review, ...Object.fromEntries(new FormData(f)) });
    if (result.status !== 'RECORDED') throw Error();
    f.closest('dialog').close();
    toast('Review updated.');
    actions.render();
  } catch {
    $('.feedback', f).textContent = 'Change not confirmed. Check review permissions and the edit period.';
  } finally {
    delete b.dataset.busy;
  }
};
export async function privateVenue(eventId, root) {
  if (!root || !signedIn()) return;
  try {
    const r = await request('events.venue', { eventId });
    if (!root.isConnected || String(r.eventId) !== String(eventId) || !r.venue) return;
    const role = roleHome()?.split('/')[0];
    if (
      (role === 'member' && ['VALID_HOLDER', 'HOST'].includes(r.access)) ||
      (role === 'moderator' && r.access === 'ASSIGNED_MODERATOR' && r.auditId)
    )
      root.textContent = r.venue;
  } catch {
    /* Public label remains visible until permission is confirmed. */
  }
}

actions.eventReviews = async (eventId) => {
  const d = modal(
    'Event reviews',
    '<section class="stack" aria-live="polite"><span class="cc-loading-inline">Loading reviews…</span></section>',
  );
  const root = $('section', d);
  try {
    const event = await request('events.reviews', { eventId });
    root.innerHTML = reviews(event);
    bindReviews(event);
  } catch {
    root.textContent = 'Reviews unavailable.';
  }
};
