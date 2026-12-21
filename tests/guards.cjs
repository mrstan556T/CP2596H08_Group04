const assert = require('node:assert/strict');
(async () => {
  const { admissionAllowed, scheduleCommitted, changeRefund, refundLimit, releasable, canAppeal } =
    await import('../Concordia-war/src/main/webapp/resources/js/rules.js');
  const t = Date.parse('2030-03-04T08:00:00+07:00'),
    at = (milliseconds) => new Date(t + milliseconds).toISOString();
  const event = {
    status: 'APPROVED',
    checkinOpen: true,
    checkinStart: at(-3600000),
    checkinEnd: at(3600000),
  };
  assert(!admissionAllowed(event, t - 3601000));
  assert(admissionAllowed(event, t - 3600000));
  assert(!admissionAllowed({ ...event, salesRestricted: true }, t));
  assert(admissionAllowed({ ...event, salesRestricted: true, admissionCleared: true }, t));
  assert(!admissionAllowed({ ...event, hostLocked: true, admissionCleared: true }, t));
  for (const flag of ['postponed', 'revoked', 'paused', 'suspended', 'attendanceClosed'])
    assert(!admissionAllowed({ ...event, [flag]: true }, t));
  const edit = {
    status: 'APPROVED',
    scheduleCommitted: true,
    buyerNoticesSaved: true,
    holderNoticesSaved: true,
    emailStatus: 'DELAYED',
  };
  assert(!scheduleCommitted({ ...edit, holderNoticesSaved: false }));
  assert(!admissionAllowed({ ...event, scheduleCommitted: false }, t));
  assert(scheduleCommitted(edit));
  const ticket = {
    isBuyer: true,
    scheduleCommitted: true,
    buyerNoticeSaved: true,
    newStart: at(0),
    remainingPaidCents: 470,
    emailStatus: 'DELAYED',
  };
  assert(changeRefund(ticket, t - 1000));
  assert(!changeRefund(ticket, t));
  assert(!changeRefund({ ...ticket, isBuyer: false }, t - 1000));
  assert(!changeRefund({ ...ticket, firstValidEntry: true }, t - 1000));
  const refund = {
    paidCents: 4700,
    entitlementCents: 4700,
    postedCents: 4230,
    pendingCents: 0,
    source: 'REFUND_RESERVE',
    availableCents: 470,
  };
  assert.equal(refundLimit(refund), 470);
  for (const invalid of [
    { pendingCents: 470 },
    { availableCents: 469 },
    { unknownOutcome: true },
    { source: 'ESCROW', eventId: 'a', sourceEventId: 'b' },
  ])
    assert.equal(refundLimit({ ...refund, ...invalid }), 0);
  const release = {
    verifiedCompletionAt: at(-86400000),
    protectedUntil: at(0),
    status: 'CLEARED',
    clearedCents: 12500,
  };
  assert(!releasable(release, t - 1));
  assert(releasable(release, t));
  for (const k of ['released', 'unresolvedRefund', 'eventRisk', 'appealOpen', 'holdReason', 'unknownOutcome'])
    assert(!releasable({ ...release, [k]: true }, t));
  assert(canAppeal({ canAppeal: true, ruledAt: at(-172799999) }, t));
  assert(!canAppeal({ canAppeal: true, ruledAt: at(-172800000) }, t));
  console.log(
    'UI eligibility checks passed: schedule and notices, buyer deadline, doors, appeals, refund caps, pending, reserve, escrow, release holds',
  );
})();
