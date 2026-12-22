package com.concordia.ejb;

import static com.concordia.ejb.Booking.*;
import static com.concordia.ejb.Db.*;
import static com.concordia.ejb.Finance.*;

import jakarta.json.*;

import java.math.*;
import java.util.UUID;

/** Reserve outstanding liability and post a balanced refund in the caller's transaction. */
final class Refunds {
    static final String FUNDED = "WAITING_FOR_FUNDS";
    static final String OBLIGATIONS =
            """
CROSS APPLY (SELECT COALESCE(SUM(CASE WHEN BucketType='ESCROW' THEN Amount ELSE 0 END),0) held,
    COALESCE(SUM(CASE WHEN BucketType='PLATFORM' THEN Amount ELSE 0 END),0) fees,
    COALESCE(SUM(CASE WHEN TxType='REFUND' AND BucketType='AVAILABLE' THEN EarningsDelta ELSE 0 END),0) restored
    FROM MoneyLedger WHERE TicketID=t.TicketID) f
CROSS APPLY (SELECT COALESCE(SUM(Amount),0) pending,
    COALESCE(MAX(IIF(LastError='WAITING_FOR_FUNDS',0,1)),0) uncertain
    FROM MoneyOperations WHERE TicketID=t.TicketID AND Status='PENDING' AND OperationType='REFUND') p
""";

    static JsonObject load(Db d, int id) throws Exception {
        var row =
                d.one(
                        """
SELECT t.ActualPaid paid,t.RefundAmount posted,t.EarningsUsed earnings,t.EventID eventId,
e.HostID host,b.BuyerID buyer,f.held held,f.fees fees,f.restored restored,p.pending pending,p.uncertain uncertain
FROM Tickets t WITH(UPDLOCK,HOLDLOCK) JOIN Events e ON t.EventID=e.EventID JOIN Bookings b ON b.BookingID=t.BookingID
"""
                                + OBLIGATIONS
                                + " WHERE t.TicketID=?",
                        id);
        check(!row.isEmpty());
        return row;
    }

    static BigDecimal due(JsonObject row) {
        return money(row, "paid")
                .subtract(money(row, "posted"))
                .subtract(money(row, "pending"))
                .max(ZERO);
    }

    static void voidUnused(Db d, int id) throws Exception {
        var released =
                d.one(
                        """
UPDATE Tickets SET AdmissionStatus='VOID',RevokedAt=SYSUTCDATETIME()
OUTPUT deleted.EventID eventId,deleted.AdmissionStatus previousStatus
WHERE TicketID=? AND AdmissionStatus IN ('VALID','ACCEPTED','INVITED')
""",
                        id);
        if ("VALID".equals(released.getString("previousStatus", "")))
            FavoriteAlerts.reopened(d, released.getInt("eventId"), 0, "ticket:" + id);
    }

    static String request(Db d, int id, BigDecimal limit, String reason) throws Exception {
        var row = load(d, id);
        var amount = due(row).min(limit);
        if (amount.signum() <= 0) return money(row, "pending").signum() > 0 ? "PENDING" : "CLOSED";
        String op = UUID.randomUUID().toString();
        d.update(
                """
INSERT MoneyOperations(OperationID,RequestKey,OperationType,RequestHash,CreatedAt,Amount,ActorID,TicketID,Status,Reason,LastError)
VALUES(?,NEWID(),'REFUND',?,SYSUTCDATETIME(),?,NULLIF(?,0),?,'PENDING',?,?)
""",
                op,
                Identity.digest(id + "|" + amount + "|" + reason),
                amount,
                d.uid,
                id,
                reason,
                FUNDED);
        if (row.getInt("uncertain") == 0
                && money(row, "pending").signum() == 0
                && post(d, id, op, amount, row, reason)) return "POSTED";
        d.update(
                """
INSERT Notifications(UserID,EventID,DeliveryKey,Message,DueAt,Channel)
SELECT UserID,?,CONCAT('refund:',?,':',UserID),?,SYSUTCDATETIME(),'IN_APP'
FROM Users WHERE UserID=? OR (Role='PLATFORM_MANAGEMENT' AND AccountStatus='ACTIVE')
""",
                row.getInt("eventId"),
                op,
                "Refund of USD "
                        + amount
                        + " pending. Management must reconcile earlier payments or fund the"
                        + " reserve.",
                row.getInt("buyer"));
        return "PENDING";
    }

    static boolean post(Db d, int id, String op, BigDecimal amount, JsonObject row, String reason)
            throws Exception {
        int buyer = row.getInt("buyer"), host = row.getInt("host");
        var platform = balance(d, "PLATFORM");
        var reserve = balance(d, "REFUND_RESERVE");
        var ownFee = money(row, "fees").min(platform).max(ZERO);
        var escrow = money(row, "held").max(ZERO);
        var fees =
                ownFee.min(reason.equals("VOLUNTARY") ? amount : amount.subtract(escrow).max(ZERO));
        var held = escrow.min(amount.subtract(fees));
        var rest = amount.subtract(fees).subtract(held);
        if (rest.compareTo(reserve) > 0) return false;
        var cumulative = money(row, "posted").add(amount);
        var earned =
                money(row, "earnings")
                        .multiply(cumulative)
                        .divide(money(row, "paid"), 2, RoundingMode.DOWN)
                        .subtract(money(row, "restored"));
        check(earned.signum() >= 0 && earned.compareTo(amount) <= 0);
        check(
                d.update(
                                "UPDATE MoneyOperations SET"
                                    + " Status='POSTED',PostedAt=SYSUTCDATETIME(),LastError=NULL"
                                    + " WHERE OperationID=? AND Status='PENDING' AND LastError=?",
                                op,
                                FUNDED)
                        == 1);
        if (held.signum() > 0) {
            check(
                    d.update(
                                    "UPDATE Users SET WalletEscrow-= ? WHERE UserID=? AND"
                                            + " WalletEscrow>=?",
                                    held,
                                    host,
                                    held)
                            == 1);
            ledger(
                    d,
                    op,
                    host,
                    id,
                    "ESCROW",
                    "REFUND",
                    held.negate(),
                    money(wallet(d, host), "escrow"),
                    ZERO);
        }
        if (fees.signum() > 0)
            ledger(
                    d,
                    op,
                    null,
                    id,
                    "PLATFORM",
                    "REFUND",
                    fees.negate(),
                    platform.subtract(fees),
                    ZERO);
        if (rest.signum() > 0)
            ledger(
                    d,
                    op,
                    null,
                    id,
                    "REFUND_RESERVE",
                    "REFUND",
                    rest.negate(),
                    reserve.subtract(rest),
                    ZERO);
        d.update(
                "UPDATE Users SET WalletAvailable+=?,Withdrawable+=? WHERE UserID=?",
                amount,
                earned,
                buyer);
        ledger(
                d,
                op,
                buyer,
                id,
                "AVAILABLE",
                "REFUND",
                amount,
                money(wallet(d, buyer), "available"),
                earned);
        d.update("UPDATE Tickets SET RefundAmount=? WHERE TicketID=?", cumulative, id);
        d.update(
                "INSERT Notifications(UserID,EventID,DeliveryKey,Message,DueAt,Channel)"
                        + " VALUES(?,?,?, ?,SYSUTCDATETIME(),'IN_APP')",
                buyer,
                row.getInt("eventId"),
                "paid:" + op,
                "Refund of USD " + amount + " posted to your wallet. Receipt " + op);
        return true;
    }

    static void approve(Db d, int id, String action) throws Exception {
        d.allow("ADMIN");
        var r = load(d, id);
        if ("POST".equals(action)) {
            check(
                    !d.one(
                                    "SELECT DisputeID id FROM Disputes WHERE TicketID=? AND"
                                            + " Status='RESOLVED_REFUND'",
                                    id)
                            .isEmpty());
            check(due(r).signum() > 0 && cents(due(r)) == Long.parseLong(d.s("amountCents")));
            voidUnused(d, id);
            request(d, id, due(r), "APPROVED_CLAIM");
            return;
        }
        if ("RECONCILE".equals(action) && r.getInt("uncertain") != 0) {
            // A retry must never turn an unknown transfer into a second credit.
            check("NOT_POSTED".equals(d.s("confirmedOutcome")));
            String reference = key(d.s("operationId"));
            check(
                    d.update(
                                    """
UPDATE MoneyOperations SET LastError='WAITING_FOR_FUNDS' WHERE OperationID=? AND TicketID=?
AND Status='PENDING' AND OperationType='REFUND' AND ISNULL(LastError,'')<>'WAITING_FOR_FUNDS'
AND NOT EXISTS(SELECT 1 FROM MoneyLedger WHERE OperationID=?)
""",
                                    reference,
                                    id,
                                    reference)
                            == 1);
            r = load(d, id);
            if (r.getInt("uncertain") != 0) return;
        }
        check("RECONCILE".equals(action) && r.getInt("uncertain") == 0);
        var pending =
                d.rows(
                        "SELECT OperationID op,Amount amount,Reason reason FROM MoneyOperations"
                            + " WITH(UPDLOCK) WHERE TicketID=? AND OperationType='REFUND' AND"
                            + " Status='PENDING' AND LastError=? ORDER BY CreatedAt,OperationID",
                        id,
                        FUNDED);
        check(!pending.isEmpty());
        for (var item : pending.getValuesAs(JsonObject.class)) {
            String op = item.getString("op");
            d.update("UPDATE MoneyOperations SET RetryCount+=1 WHERE OperationID=?", op);
            if (!post(d, id, op, money(item, "amount"), load(d, id), item.getString("reason")))
                break;
        }
    }

    static JsonObject queue(Db d) throws Exception {
        return Records.table(
                d,
                "Event|Ticket|Paid USD|Refunded USD|Pending USD|Funding",
                d.rows(
                        """
SELECT e.Title c0,t.TicketID c1,t.ActualPaid c2,t.RefundAmount c3,p.pending c4,
CASE WHEN p.uncertain=1 THEN 'Reconciliation required' WHEN funds.available<t.ActualPaid-t.RefundAmount THEN 'Insufficient funds' ELSE 'Ready' END c5,
t.TicketID id,t.EventID eventId,t.EventID sourceEventId,CAST(t.ActualPaid*100 AS bigint) paidCents,
CAST(t.ActualPaid*100 AS bigint) entitlementCents,CAST(t.RefundAmount*100 AS bigint) postedCents,
CAST(p.pending*100 AS bigint) pendingCents,CONVERT(bit,p.uncertain) unknownOutcome,
CAST(funds.available*100 AS bigint) availableCents,IIF(f.held>0,'ESCROW','REFUND_RESERVE') source,
(SELECT TOP 1 CONVERT(varchar(36),m.OperationID) FROM MoneyOperations m
 WHERE m.TicketID=t.TicketID AND m.Status='PENDING' AND m.OperationType='REFUND'
 AND ISNULL(m.LastError,'')<>'WAITING_FOR_FUNDS' ORDER BY m.CreatedAt,m.OperationID) operationId,
 CASE WHEN p.pending>0 THEN 'RECONCILE' ELSE 'POST' END choices
FROM Events e JOIN Tickets t ON t.EventID=e.EventID
"""
                                + OBLIGATIONS
                                + """
CROSS APPLY (SELECT f.held+IIF(f.fees>?, ?, f.fees)+? available) funds
WHERE t.ActualPaid>t.RefundAmount AND (p.pending>0 OR EXISTS(SELECT 1 FROM Disputes x WHERE x.TicketID=t.TicketID AND x.Status='RESOLVED_REFUND'))
""",
                        balance(d, "PLATFORM"),
                        balance(d, "PLATFORM"),
                        balance(d, "REFUND_RESERVE")));
    }
}
