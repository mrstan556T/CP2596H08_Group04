// UI eligibility only. The server must independently lock, authorize and recheck.
export function admissionAllowed(e, now = Date.now()) {
  return (
    !!e &&
    e.scheduleCommitted !== false &&
    e.buyerNoticesSaved !== false &&
    e.holderNoticesSaved !== false &&
    ['APPROVED', 'PUBLISHED', 'UPCOMING', 'ONGOING'].includes(e.status) &&
    e.checkinOpen === true &&
    !e.postponed &&
    !e.revoked &&
    !e.hostLocked &&
    (!e.salesRestricted || e.admissionCleared === true) &&
    !e.suspended &&
    !e.paused &&
    !e.attendanceClosed &&
    (!e.checkinStart || Date.parse(e.checkinStart) <= now) &&
    (!e.checkinEnd || now < Date.parse(e.checkinEnd))
  );
}
export function scheduleCommitted(r) {
  return (
    r?.status === 'APPROVED' &&
    r.scheduleCommitted === true &&
    r.buyerNoticesSaved === true &&
    r.holderNoticesSaved === true
  );
}
export function changeRefund(t, now = Date.now()) {
  return (
    t.isBuyer === true &&
    t.scheduleCommitted === true &&
    t.buyerNoticeSaved === true &&
    !t.firstValidEntry &&
    !t.verifiedAttendance &&
    !t.openClaim &&
    now < Date.parse(t.newStart) &&
    t.remainingPaidCents > 0
  );
}
const cents = (n) => Number.isSafeInteger(n) && n >= 0;
export function refundLimit(r) {
  if (
    ![r.paidCents, r.postedCents, r.pendingCents, r.entitlementCents].every(cents) ||
    r.holdReason ||
    r.unknownOutcome ||
    r.pendingCents > 0 ||
    (r.source === 'ESCROW' && (!r.eventId || r.eventId !== r.sourceEventId))
  )
    return 0;
  const rest = Math.min(r.paidCents, r.entitlementCents) - r.postedCents - r.pendingCents;
  return rest > 0 &&
    ['ESCROW', 'REFUND_RESERVE'].includes(r.source) &&
    cents(r.availableCents) &&
    r.availableCents >= rest
    ? rest
    : 0;
}
export function releasable(r, now = Date.now()) {
  return (
    !!r.verifiedCompletionAt &&
    Date.parse(r.verifiedCompletionAt) <= now &&
    Date.parse(r.protectedUntil) <= now &&
    Date.parse(r.protectedUntil) >= Date.parse(r.verifiedCompletionAt) &&
    r.status === 'CLEARED' &&
    cents(r.clearedCents) &&
    r.clearedCents > 0 &&
    !r.released &&
    !r.holdReason &&
    !r.unresolvedRefund &&
    !r.appealOpen &&
    !r.eventRisk &&
    !r.unknownOutcome
  );
}
export function canAppeal(r, now = Date.now()) {
  const at = Date.parse(r.ruledAt);
  return r.canAppeal === true && !r.appealed && at <= now && now < at + 48 * 3600000;
}
const usdFmt = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
export const usd = (c) => (cents(c) ? usdFmt.format(c / 100) : 'Unavailable');
