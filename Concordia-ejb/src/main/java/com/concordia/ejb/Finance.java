// Finance.java | Concordia Group 04 | 2026-12-21 | v1.0
package com.concordia.ejb;

import static com.concordia.ejb.Booking.*;
import static com.concordia.ejb.Db.*;

import jakarta.json.*;

import java.math.BigDecimal;
import java.util.UUID;

/** Recheck balances and ticket holds inside the posting transaction. */
final class Finance {
    static final BigDecimal ZERO = BigDecimal.ZERO;
    static final String ELIGIBLE =
            """
e.Lifecycle='COMPLETED' AND e.ClaimDeadline<=GETUTCDATE() AND e.CompletedAt IS NOT NULL
AND e.RiskHold=0 AND e.IsSuspended=0 AND t.ReleasedNet=0 AND
NOT EXISTS (SELECT 1 FROM Disputes x WITH(HOLDLOCK) WHERE x.EventID=e.EventID AND
    (x.TicketID=t.TicketID OR x.HoldScope='EVENT') AND
    (x.Status NOT IN ('REJECTED','RULED','RESOLVED_PENALTY') OR x.AppealDeadline>GETUTCDATE()))
AND NOT EXISTS (SELECT 1 FROM MoneyOperations m WITH(HOLDLOCK) WHERE m.TicketID=t.TicketID AND m.Status='PENDING')
""";
    static final String FUNDS =
            """
CROSS APPLY (SELECT COALESCE(SUM(Amount),0) held FROM MoneyLedger WHERE TicketID=t.TicketID AND BucketType='ESCROW') f
""";

    static BigDecimal balance(Db d, String bucket) throws Exception {
        return money(
                d.one(
                        "SELECT COALESCE(SUM(Amount),0) amount FROM MoneyLedger"
                                + " WITH(UPDLOCK,HOLDLOCK) WHERE BucketType=?",
                        bucket),
                "amount");
    }

    // Keep reversible ticket fees unavailable until that ticket clears.
    static BigDecimal spendableFees(Db d) throws Exception {
        BigDecimal total = balance(d, "PLATFORM");
        var locked =
                d.one(
                        """
SELECT COALESCE(SUM(m.Amount),0) funds FROM MoneyLedger m JOIN Tickets t ON m.TicketID=t.TicketID
JOIN Events e ON e.EventID=t.EventID WHERE m.BucketType='PLATFORM' AND
 (e.ClaimDeadline IS NULL OR e.ClaimDeadline>SYSUTCDATETIME() OR e.RiskHold=1 OR t.ReleasedNet=0 OR
 EXISTS(SELECT 1 FROM Disputes x WHERE x.TicketID=t.TicketID AND (x.Status NOT IN ('REJECTED','RULED','RESOLVED_PENALTY') OR x.AppealDeadline>SYSUTCDATETIME())))
""");
        return total.subtract(money(locked, "funds")).max(ZERO);
    }

    static JsonObject reserve(Db d, String op) throws Exception {
        d.allow("ADMIN");
        var available = spendableFees(d);
        if (op.equals("reserve.quote")) {
            int units = d.id("amountCents");
            if (units > cents(available)) return status("INSUFFICIENT_FUNDS");
            return json(
                    "amountCents",
                    units,
                    "availableCents",
                    cents(available),
                    "quoteId",
                    Tokens.issue(
                            d,
                            "reserve",
                            json("amount", units, "reason", d.required("reason", 250))));
        }
        var quote = Tokens.read(d, "reserve", d.s("quoteId"));
        String request = key(d.s("requestKey"));
        var previous =
                d.one(
                        """
SELECT m.ActorID actor,m.Amount amount,m.Reason reason,l.LogID auditId
FROM MoneyOperations m JOIN AuditLogs l ON l.ActionType='RESERVE_FUND' AND l.ActorID=m.ActorID
AND LEFT(l.Details,36)=CONVERT(varchar(36),m.OperationID)
WHERE m.RequestKey=? AND m.OperationType='RESERVE_FUND'
""",
                        request);
        if (!previous.isEmpty()) {
            check(
                    previous.getInt("actor") == d.uid
                            && cents(money(previous, "amount")) == quote.getInt("amount")
                            && previous.getString("reason").equals(quote.getString("reason")));
            return json("status", "POSTED", "auditId", previous.getInt("auditId"));
        }
        var amount = BigDecimal.valueOf(quote.getInt("amount"), 2);
        check(available.compareTo(amount) >= 0);
        var tx = operation(d, request, "RESERVE_FUND", amount, null);
        d.update(
                "UPDATE MoneyOperations SET Reason=? WHERE OperationID=?",
                quote.getString("reason"),
                tx);
        ledger(
                d,
                tx,
                null,
                null,
                "PLATFORM",
                "RESERVE_FUND",
                amount.negate(),
                balance(d, "PLATFORM").subtract(amount),
                ZERO);
        ledger(
                d,
                tx,
                null,
                null,
                "REFUND_RESERVE",
                "RESERVE_FUND",
                amount,
                balance(d, "REFUND_RESERVE").add(amount),
                ZERO);
        var log =
                d.one(
                        "INSERT AuditLogs(ActorID,ActionType,TargetEntity,Details) OUTPUT"
                                + " INSERTED.LogID id VALUES(?,'RESERVE_FUND','MoneyOperations',?)",
                        d.uid,
                        tx + " " + quote.getString("reason"));
        return json("status", "POSTED", "auditId", log.getInt("id"));
    }

    static JsonObject list(Db d, String view) throws Exception {
        if (view.equals("escrow"))
            return Records.table(
                    d,
                    "Event|Ticket|Held USD",
                    d.rows(
                            """
SELECT e.Title c0,t.TicketID c1,f.held c2,t.TicketID id,e.CompletedAt verifiedCompletionAt,
e.ClaimDeadline protectedUntil,CAST(f.held*100 AS bigint) clearedCents,'CLEARED' status,'RELEASE' choices
FROM Events e JOIN Tickets t ON e.EventID=t.EventID
"""
                                    + FUNDS
                                    + " WHERE f.held>0 AND "
                                    + ELIGIBLE));
        return Refunds.queue(d);
    }

    static void decide(Db d, String view, int id, String action) throws Exception {
        d.allow("ADMIN");
        if (view.equals("withdrawals")) {
            if (action.equals("MARK_UNKNOWN")) {
                check(
                        d.update(
                                        "UPDATE PayoutRequests SET Status='PROCESSING',ReviewNote=?"
                                                + " WHERE PayoutID=? AND Status='PENDING'",
                                        d.required("reason", 300),
                                        id)
                                == 1);
                return;
            }
            finishPayout(d, id, action, false);
            return;
        }
        if (view.equals("refunds")) {
            Refunds.approve(d, id, action);
            return;
        }
        check(view.equals("escrow") && action.equals("RELEASE"));
        var ticket =
                d.one(
                        """
                        SELECT f.held held,e.HostID host FROM Tickets t WITH(UPDLOCK,HOLDLOCK)
                        JOIN Events e ON t.EventID=e.EventID
                        """
                                + FUNDS
                                + " WHERE t.TicketID=? AND "
                                + ELIGIBLE,
                        id);
        var amount = money(ticket, "held");
        check(amount.signum() > 0 && cents(amount) == Long.parseLong(d.s("amountCents")));
        int host = ticket.getInt("host");
        var tx = operation(d, UUID.randomUUID().toString(), "ESCROW_RELEASE", amount, id);
        check(
                d.update(
                                "UPDATE Users SET WalletAvailable+=?,Withdrawable+=?,WalletEscrow-="
                                        + " ? WHERE UserID=? AND WalletEscrow>=?",
                                amount,
                                amount,
                                amount,
                                host,
                                amount)
                        == 1);
        var w = wallet(d, host);
        ledger(
                d,
                tx,
                host,
                id,
                "ESCROW",
                "ESCROW_RELEASE",
                amount.negate(),
                money(w, "escrow"),
                ZERO);
        ledger(
                d,
                tx,
                host,
                id,
                "AVAILABLE",
                "ESCROW_RELEASE",
                amount,
                money(w, "available"),
                amount);
        d.update("UPDATE Tickets SET ReleasedNet=? WHERE TicketID=?", amount, id);
    }

    static void finishPayout(Db d, int id, String action, boolean automatic) throws Exception {
        boolean accept = action.equals("APPROVE");
        check(accept || action.equals("REJECT"));
        var p =
                d.one(
                        "SELECT HostID host,Amount amount,Status stage FROM PayoutRequests"
                                + " WITH(UPDLOCK) WHERE PayoutID=? AND Status IN"
                                + " ('PENDING','PROCESSING')",
                        id);
        check(!p.isEmpty());
        if (automatic) check(p.getInt("host") == d.uid && accept);
        else {
            d.allow("ADMIN");
            if ("PROCESSING".equals(p.getString("stage")))
                check(d.s("confirmedOutcome").equals(accept ? "PAID" : "FAILED"));
        }
        var amount = money(p, "amount");
        int uid = p.getInt("host");
        var w = wallet(d, uid);
        check(!accept || !w.getBoolean("blocked"));
        String kind = accept ? "PAYOUT_PAID" : "PAYOUT_REJECT";
        var tx = operation(d, UUID.randomUUID().toString(), kind, amount, null);
        d.update(
                "UPDATE PayoutRequests SET"
                        + " Status=?,ReviewedBy=?,ProcessedAt=GETUTCDATE(),TransactionRef=? WHERE"
                        + " PayoutID=?",
                accept ? "PAID" : "PROCESSING".equals(p.getString("stage")) ? "FAILED" : "REJECTED",
                automatic ? null : d.uid,
                tx,
                id);
        d.update(
                "UPDATE Users SET WalletPendingPayout-=?, WalletAvailable+=?, Withdrawable+=?"
                        + " WHERE UserID=?",
                amount,
                accept ? ZERO : amount,
                accept ? ZERO : amount,
                uid);
        ledger(
                d,
                tx,
                uid,
                null,
                "PENDING_PAYOUT",
                kind,
                amount.negate(),
                money(w, "pending").subtract(amount),
                ZERO);
        if (accept)
            ledger(
                    d,
                    tx,
                    null,
                    null,
                    "CLEARING",
                    kind,
                    amount,
                    balance(d, "CLEARING").add(amount),
                    ZERO);
        else
            ledger(
                    d,
                    tx,
                    uid,
                    null,
                    "AVAILABLE",
                    kind,
                    amount,
                    money(w, "available").add(amount),
                    amount);
    }
}
