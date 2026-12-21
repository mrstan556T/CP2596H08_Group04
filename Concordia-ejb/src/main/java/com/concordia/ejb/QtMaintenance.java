package com.concordia.ejb;

import static com.concordia.ejb.Db.*;

import jakarta.annotation.Resource;
import jakarta.ejb.*;
import jakarta.json.*;

import javax.sql.DataSource;

/** Explicit opt-in for operators. Mail is sent only after committing a short queue lease. */
@Singleton
@Lock(LockType.READ)
public class QtMaintenance {
    @Resource(lookup = "jdbc/ConcordiaDB")
    private DataSource source;

    @Resource private SessionContext context;

    @Schedule(hour = "*", minute = "*", second = "0", persistent = false)
    @TransactionAttribute(TransactionAttributeType.NOT_SUPPORTED)
    public void run() {
        if (!Boolean.getBoolean("concordia.maintenance.enabled")) return;
        var service = context.getBusinessObject(QtMaintenance.class);
        service.sweep();
        if (!Boolean.getBoolean("concordia.mail.enabled")) return;
        for (int n = 0; n < 10; n++) {
            var message = service.lease();
            if (message.isEmpty()) break;
            boolean delivered = false;
            try {
                Identity.deliver(
                        message.getString("address"),
                        "Concordia account and event update",
                        message.getString("body"));
                delivered = true;
            } catch (Exception ignored) {
                /* Never log addresses, message text or credentials. */
            }
            service.finish(message.getInt("id"), message.getInt("attempt"), delivered);
        }
    }

    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public void sweep() {
        try (var c = source.getConnection()) {
            sweep(new Db(c, JsonValue.EMPTY_JSON_OBJECT, 0, "SYSTEM"));
        } catch (Exception failure) {
            context.setRollbackOnly();
            throw new EJBException("Maintenance transaction failed.");
        }
    }

    static void sweep(Db d) throws Exception {
        d.update(
                "UPDATE Events SET Lifecycle='ONGOING' WHERE Lifecycle='UPCOMING' AND"
                    + " ReviewStatus='APPROVED' AND IsSuspended=0 AND StartDate<=SYSUTCDATETIME()"
                    + " AND EndDate>SYSUTCDATETIME()");
        d.update(
                "UPDATE Bookings SET Status='VOID' WHERE Status='INVITING' AND"
                        + " (InviteUntil<=SYSUTCDATETIME() OR EXISTS(SELECT 1 FROM Tickets t WHERE"
                        + " t.BookingID=Bookings.BookingID AND AdmissionStatus='DECLINED'))");
        d.update(
                "UPDATE t SET AdmissionStatus='VOID' FROM Tickets t JOIN Bookings b ON"
                        + " t.BookingID=b.BookingID WHERE b.Status='VOID' AND t.AdmissionStatus IN"
                        + " ('INVITED','ACCEPTED')");
        for (var row :
                d.rows(
                                """
SELECT TOP 20 EventID id,HostID host FROM Events WITH(UPDLOCK) WHERE Lifecycle='POSTPONED'
AND ResumeBy<=SYSUTCDATETIME() AND IsSuspended=0 ORDER BY EventID
""")
                        .getValuesAs(JsonObject.class)) {
            int id = row.getInt("id");
            var system = new Db(d.connection, JsonValue.EMPTY_JSON_OBJECT, 0, "SYSTEM");
            EventChanges.cancel(
                    system, id, EventChanges.lock(d, id), false, "Postponement expired");
        }
        d.update(
                """
UPDATE v SET Status='EXPIRED' FROM UserVouchers v WHERE Status='UNUSED' AND ExpiresAt<=SYSUTCDATETIME()
""");
        for (var row :
                d.rows(
                                """
SELECT TOP 200 v.UserVoucherID id,v.RewardItemID reward,
v.AllocatedUSD-COALESCE((SELECT SUM(t.HostRelief) FROM Tickets t WHERE t.EventID=e.EventID),0) unused
FROM UserVouchers v WITH(UPDLOCK) LEFT JOIN Events e ON v.UserVoucherID=e.AppliedHostVoucherID
WHERE v.AllocatedUSD>0 AND (v.Status='EXPIRED' OR (v.Status='USED' AND e.Lifecycle IN ('CANCELLED','COMPLETED')))
ORDER BY v.UserVoucherID
""")
                        .getValuesAs(JsonObject.class)) {
            var amount = Booking.money(row, "unused");
            if (amount.signum() > 0)
                d.update(
                        "UPDATE RewardItems SET Budget+=? WHERE RewardItemID=?",
                        amount,
                        row.getInt("reward"));
            d.update(
                    "UPDATE UserVouchers SET AllocatedUSD=0 WHERE UserVoucherID=?",
                    row.getInt("id"));
        }
        FavoriteAlerts.due(d, 0, 0);
    }

    static JsonObject lease(Db d) throws Exception {
        return d.one(
                """
;WITH nextNotice AS (SELECT TOP 1 * FROM Notifications WITH(UPDLOCK)
WHERE Channel IN ('EMAIL','SECURITY_EMAIL') AND SentAt IS NULL AND Attempts<8
AND DueAt<=SYSUTCDATETIME() AND (LeaseUntil IS NULL OR LeaseUntil<SYSUTCDATETIME())
ORDER BY DueAt,NoticeID)
UPDATE n SET Attempts+=1,LeaseUntil=DATEADD(minute,2,SYSUTCDATETIME())
OUTPUT inserted.NoticeID id,inserted.Attempts attempt,
  IIF(inserted.Channel='SECURITY_EMAIL',inserted.Message,u.Email) [address],
  IIF(inserted.Channel='SECURITY_EMAIL','Your Concordia contact details changed. Contact support if unexpected.',inserted.Message) body
FROM nextNotice n JOIN Users u ON u.UserID=n.UserID
""");
    }

    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public JsonObject lease() {
        try (var c = source.getConnection()) {
            return lease(new Db(c, JsonValue.EMPTY_JSON_OBJECT, 0, "SYSTEM"));
        } catch (Exception e) {
            context.setRollbackOnly();
            throw new EJBException("Unable to claim notification.");
        }
    }

    static void finish(Db d, int id, int attempt, boolean success) throws Exception {
        d.update(
                """
UPDATE Notifications SET LeaseUntil=NULL,SentAt=IIF(?=1,SYSUTCDATETIME(),NULL),
  LastError=IIF(?=1,NULL,'Delivery failed'),DueAt=DATEADD(minute,Attempts,SYSUTCDATETIME())
WHERE NoticeID=? AND Attempts=? AND SentAt IS NULL AND LeaseUntil IS NOT NULL
""",
                success ? 1 : 0,
                success ? 1 : 0,
                id,
                attempt);
    }

    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public void finish(int id, int attempt, boolean success) {
        try (var c = source.getConnection()) {
            finish(new Db(c, JsonValue.EMPTY_JSON_OBJECT, 0, "SYSTEM"), id, attempt, success);
        } catch (Exception e) {
            context.setRollbackOnly();
            throw new EJBException("Unable to record notification delivery.");
        }
    }
}
