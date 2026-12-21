> Historical design review. For current setup and API behavior, see [Integration](INTEGRATION.md) and the [README](../README.md).

# Concordia frontend review · 20 December 2026

## Review basis

Reviewed Forms 01, 02A, 02B, 03, 06–12 and H08. Forms 04 and 05 were excluded at the team's request. Forms 02B and 10 go through AC-38. Update Form 11's 35-test mapping and Form 12's AC-35 cutoff to cover AC-36 (financial authority), AC-37 (concurrent refunds) and AC-38 (reserve shortage). Keep formal results pending until integration tests are run. No source document was edited.

This is a frontend coverage map. Each row identifies the visible controls and the server work required to establish acceptance. The browser cannot authorize financial actions, prove delivery or resolve concurrent writes.

| Criteria | User-facing workflow | Integration checks still required |
| --- | --- | --- |
| 01, 02, 20 | UC-01/02/17 · Shared login, registration, OTP, recovery, account restrictions and closure | Verify identity, rate limits, one-use codes, revocation, sales freezes and obligations |
| 03, 04, 21, 33 | UC-03/04/07/19 · Discovery, saved notes, locations, notifications and preferences | Filter private data before serialization, audit assigned access, sync notes and guarantee critical delivery to both parties |
| 05, 06, 19, 24, 35 | UC-07/13/16/17/19 · Member host studio, revisions, category retirement, staff review and policy versions | Enforce paid verification, flags, locked terms, independent holds and assignment |
| 07, 18, 26, 27 | UC-05/06/08/13 · Invitations, holder consent, checkout, waitlist and individual ticket cancellation | Recheck consent, prices, stock, capacity and payment atomically |
| 08, 25, 28 | UC-08 · Door window, QR and manual admission, helper access | Verify server clock, holder eligibility, revocation and single admission online |
| 09, 22, 23, 29, 30, 37 | UC-05/06/14 · Wallet, buyer cancellation, credit and pending amounts | Preserve integer-cent allocation and funding source, serialize competing claims and enforce original ticket caps |
| 10, 31, 34, 36, 38 | UC-06/10/14/18 · Moderator evidence and referral, Management decisions, reserve funding, settlements | Enforce authority, refund priority, shortfall holds, exactly-once postings, recoverable batches and audit trail |
| 11, 12 | UC-09/10/14 · Verified review, reporting, evidence and appeal | Check attendance, claimant, deadline, active case uniqueness and evidence permissions |
| 13, 14, 15, 32 | UC-11/15 · Free and paid milestones, daily streak, three games, voucher stock and publishing | Enforce Vietnam-day uniqueness even at zero, single highest bonus, debt, reversals, stock and campaign budget |
| 16 | UC-12 · Public schedule search, connected read-only assistance and manual event entry | Scope retrieval to session, reject unauthorized requests and transactions, test outage fallback |
| 17 | UC-16 · Management fee floor, effective date, refund bands and reward limits | Version policies and compute fee relief before buyer discounts without changing locked terms |

## Frontend adapter additions

- `rewards.inventory` can return `dailyClaimed`, `streak`, `dailyCheckinCoins` and `maxMiniGameRewardPerPlay`. The disconnected Member preview uses 10 coins per check-in and a 10-coin base ceiling. Practice rounds never credit a second reward. The server must own scoring and daily limits.
- `games.generate` returns a preview ID and prompts with answers for Moderator review. `games.publish` includes confirmation. Revalidate the draft, answer keys, role and version on the server. Members should never receive answer keys before grading.
- `assistant.ask` (authenticated) and `assistant.publicAsk` (public catalog only) take {question, history} and return {answer} as plain text. History contains at most five completed question/answer pairs. Treat all client history as untrusted. Never accept a role or user ID from the chat. Keep provider keys on the server. The local guide works without a model. Chrome on-device prompts are used only when the model is already available. Derive scope from the authenticated session. Do not grant the assistant write tools.
- `policies.get/save` includes refundEarlyPct, refundStandardPct, refundLatePct, dailyCheckinCoins, maxMiniGameRewardPerPlay and tier bonus fields. Send the current version and a future effective timestamp in Vietnam time. Check these proposed field names against the eventual JSF service.
- `reserve.quote` takes amountCents and reason. Return quoteId, amountCents and availableCents or INSUFFICIENT_FUNDS. Bind the quote to the authorized operator, amount and reason. `reserve.fund` takes quoteId and requestKey. Recheck funds atomically and return POSTED with auditId. This operation must not post a refund or release escrow.

