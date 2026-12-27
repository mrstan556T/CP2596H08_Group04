package com.concordia.ejb;

import static com.concordia.ejb.Db.*;

import jakarta.json.*;

import java.util.*;

/** Event lock precedes ticket locks. All recipients and the revision commit together. */
final class EventChanges {
    static JsonObject lock(Db d, int id) throws Exception {
        var row =
                d.one(
                        """
SELECT HostID owner,ReviewStatus review,Lifecycle stage,PendingEdit proposal,RevisionNo rev,
  ModeratedBy moderator,IsSuspended suspended,StartDate startDate,MaxCapacity capacity,
  CONVERT(bit,IIF(StartDate>SYSUTCDATETIME(),1,0)) future,
  CONVERT(bit,IIF(ResumeBy<=SYSUTCDATETIME(),1,0)) expired,
  CONVERT(bit,IIF(EXISTS(SELECT 1 FROM AuditLogs l JOIN Tickets t ON l.TargetID=t.TicketID
    WHERE l.TargetEntity='Tickets' AND l.ActionType='ADMIT' AND t.EventID=e.EventID)
    OR EXISTS(SELECT 1 FROM Tickets WHERE EventID=e.EventID AND CheckedInAt IS NOT NULL),1,0)) entered
FROM Events e WITH(UPDLOCK,HOLDLOCK) WHERE EventID=?
""",
                        id);
        check(!row.isEmpty());
        return row;
    }

    static void notices(Db d, int id, int revision, String message) throws Exception {
        d.update(
                """
INSERT Notifications(UserID,EventID,Channel,DeliveryKey,Message,DueAt,SentAt)
SELECT DISTINCT u.uid,t.EventID,c.kind,CONCAT('schedule:',t.EventID,':',?,':',u.uid,':',c.kind),?,SYSUTCDATETIME(),IIF(c.kind='IN_APP',SYSUTCDATETIME(),NULL)
FROM Tickets t JOIN Bookings b ON t.BookingID=b.BookingID
CROSS APPLY (VALUES (b.BuyerID),(t.AttendeeID)) u(uid)
CROSS JOIN (VALUES ('IN_APP'),('EMAIL')) c(kind)
WHERE t.EventID=? AND b.Status='CONFIRMED' AND (t.AdmissionStatus IN ('VALID','ADMITTED','NO_SHOW') OR t.ActualPaid>t.RefundAmount)
""",
                revision,
                message,
                id);
    }

    static JsonObject propose(Db d) throws Exception {
        d.allow("MEMBER");
        int id = d.id("eventId");
        var e = lock(d, id);
        check(
                e.getInt("owner") == d.uid
                        && e.getInt("rev") == d.id("version")
                        && e.getString("review").equals("APPROVED")
                        && !e.containsKey("proposal")
                        && !e.getBoolean("suspended")
                        && !e.getBoolean("entered")
                        && !e.getBoolean("expired")
                        && (e.getString("stage").equals("POSTPONED")
                                || e.getBoolean("future")
                                        && e.getString("stage").equals("UPCOMING")));
        var start = utc(d.s("startDate"));
        var end = utc(d.s("endDate"));
        var open = utc(d.s("checkinStart"));
        var close = utc(d.s("checkinEnd"));
        int capacity = d.range("maxCapacity", 1, 100000);
        check(
                start.isAfter(now())
                        && end.isAfter(start)
                        && open.isBefore(close)
                        && !close.isAfter(end)
                        && capacity
                                >= d.one(
                                                "SELECT COUNT(*) n FROM Tickets WHERE EventID=? AND"
                                                    + " AdmissionStatus IN ('VALID','ADMITTED')",
                                                id)
                                        .getInt("n"));
        String proposal =
                json(
                                "startDate",
                                d.s("startDate"),
                                "endDate",
                                d.s("endDate"),
                                "checkinStart",
                                d.s("checkinStart"),
                                "checkinEnd",
                                d.s("checkinEnd"),
                                "venue",
                                d.required("venue", 200),
                                "maxCapacity",
                                capacity)
                        .toString();
        d.update(
                "UPDATE Events SET PendingEdit=?,SalesPaused=1,RevisionNo+=1 WHERE EventID=?",
                proposal,
                id);
        d.audit("PROPOSE_CHANGE", "Events", id);
        return json(
                "id", d.s("eventId"), "status", "PENDING_REVIEW", "version", e.getInt("rev") + 1);
    }

    static JsonObject decide(Db d, int id, JsonObject e) throws Exception {
        String decision = d.s("decision");
        boolean host = decision.isEmpty() && "MEMBER".equals(d.role);
        if (host)
            check(e.getInt("owner") == d.uid && e.getBoolean("future") && !e.getBoolean("entered"));
        else {
            d.allow("MODERATOR");
            check(e.getInt("owner") != d.uid && e.getInt("moderator", d.uid) == d.uid);
        }
        int rev = d.id("version");
        check(
                e.getInt("rev") == rev
                        && !e.getBoolean("suspended")
                        && Set.of("UPCOMING", "ONGOING", "POSTPONED")
                                .contains(e.getString("stage")));
        String reason = d.required("reason", 300);
        if (host || decision.equals("CANCEL") || decision.equals("REMOVE")) {
            check(host || e.getString("review").equals("APPROVED"));
            return cancel(d, id, e, decision.equals("REMOVE"), reason);
        }
        check(e.getString("review").equals("APPROVED"));
        if (decision.equals("POSTPONE")) {
            check(
                    e.getBoolean("future")
                            && !e.getBoolean("entered")
                            && e.getString("stage").equals("UPCOMING"));
            d.update(
                    "UPDATE Events SET"
                        + " Lifecycle='POSTPONED',PendingEdit=NULL,ResumeBy=DATEADD(day,14,SYSUTCDATETIME()),SalesPaused=1,AdmissionPaused=1,ModeratedBy=?,ModerationNote=?,RevisionNo+=1"
                        + " WHERE EventID=?",
                    d.uid,
                    reason,
                    id);
            notices(
                    d,
                    id,
                    rev + 1,
                    "Event postponed. Admission is paused. Buyers can request a refund.");
            d.audit(decision, "Events", id);
            return json("id", "" + id, "status", "POSTPONED");
        }
        if (decision.equals("CLEAR_ADMISSION")) {
            check(
                    d.update(
                                    """
UPDATE Events SET AdmissionPaused=0,ModerationNote=?,ModeratedBy=?,RevisionNo+=1
WHERE EventID=? AND Lifecycle IN ('UPCOMING','ONGOING') AND RiskHold=0 AND AdmissionPaused=1
AND EXISTS(SELECT 1 FROM Users WHERE UserID=HostID AND AccountStatus='RESTRICTED')
""",
                                    reason,
                                    d.uid,
                                    id)
                            == 1);
            d.audit(decision, "Events", id);
            return json("id", "" + id, "status", "ADMISSION_CLEARED");
        }
        check(e.containsKey("proposal") && !e.getBoolean("expired"));
        if (!decision.equals("APPROVE")) {
            check(Set.of("REJECT", "REQUEST_CHANGES").contains(decision));
            d.update(
                    "UPDATE Events SET PendingEdit=NULL,SalesPaused=IIF(Lifecycle='POSTPONED' OR"
                        + " RiskHold=1 OR IsSuspended=1 OR EXISTS(SELECT 1 FROM Users WHERE"
                        + " UserID=HostID AND"
                        + " AccountStatus<>'ACTIVE'),1,0),ModeratedBy=?,ModerationNote=?,RevisionNo+=1"
                        + " WHERE EventID=?",
                    d.uid,
                    reason,
                    id);
            d.audit("REJECT_EDIT", "Events", id);
            return json(
                    "id",
                    "" + id,
                    "status",
                    decision.equals("REJECT") ? "REJECTED" : "CHANGES_REQUESTED");
        }
        var edit = parse(e.getString("proposal"));
        var start = utc(edit.getString("startDate"));
        check(!e.getBoolean("entered") && start.isAfter(now()));
        check(
                d.update(
                                """
UPDATE Events SET StartDate=?,EndDate=?,CheckInOpensAt=?,CheckInClosesAt=?,Venue=?,MaxCapacity=?,SalesCloseAt=?,
    SalesOpenAt=IIF(SalesOpenAt>=?,SYSUTCDATETIME(),SalesOpenAt),ModeratedBy=?,ModerationNote=?,
    PendingEdit=NULL,ResumeBy=NULL,Lifecycle='UPCOMING',SalesPaused=0,AdmissionPaused=0,RevisionNo+=1
WHERE EventID=? AND RiskHold=0 AND IsSuspended=0 AND EXISTS(SELECT 1 FROM Users WHERE UserID=HostID AND AccountStatus='ACTIVE'
  AND (PricingType='FREE' OR HostVerificationStatus='VERIFIED'))
""",
                                start,
                                utc(edit.getString("endDate")),
                                utc(edit.getString("checkinStart")),
                                utc(edit.getString("checkinEnd")),
                                edit.getString("venue"),
                                edit.getInt("maxCapacity"),
                                start,
                                start,
                                d.uid,
                                reason,
                                id)
                        == 1);
        if (edit.getInt("maxCapacity") > e.getInt("capacity"))
            FavoriteAlerts.reopened(d, id, e.getInt("capacity"), "revision:" + (rev + 1));
        notices(
                d,
                id,
                rev + 1,
                "Event schedule or venue changed. Check your ticket. Buyers can claim an"
                        + " outstanding refund before the new start or first admission.");
        d.update(
                "UPDATE Tickets SET ChangeRefundUntil=? WHERE EventID=? AND"
                        + " ActualPaid>RefundAmount",
                start,
                id);
        d.update(
                "UPDATE EventStaff SET ExpiresAt=? WHERE EventID=? AND RevokedAt IS NULL",
                utc(edit.getString("endDate")),
                id);
        d.update("UPDATE Bookings SET Status='VOID' WHERE EventID=? AND Status='INVITING'", id);
        d.audit("APPROVE_EDIT", "Events", id);
        return json(
                "id",
                "" + id,
                "status",
                "APPROVED",
                "scheduleCommitted",
                true,
                "buyerNoticesSaved",
                true,
                "holderNoticesSaved",
                true);
    }

    static JsonObject cancel(Db d, int id, JsonObject e, boolean remove, String reason)
            throws Exception {
        int rev = e.getInt("rev") + 1;
        d.update(
                """
UPDATE Events SET Lifecycle='CANCELLED',IsSuspended=IIF(?=1,1,IsSuspended),SalesPaused=1,AdmissionPaused=1,
 PendingEdit=NULL,ResumeBy=NULL,RevisionNo=?,ModerationNote=? WHERE EventID=?
""",
                remove ? 1 : 0,
                rev,
                reason,
                id);
        notices(
                d,
                id,
                rev,
                remove
                        ? "Event removed. Check your wallet for refunds."
                        : "Event cancelled. Check your wallet for refunds.");
        d.update(
                "UPDATE EventStaff SET RevokedAt=SYSUTCDATETIME() WHERE EventID=? AND RevokedAt IS"
                        + " NULL",
                id);
        d.update("UPDATE Bookings SET Status='VOID' WHERE EventID=? AND Status='INVITING'", id);
        d.update(
                "UPDATE v SET Status='UNUSED' FROM UserVouchers v JOIN Events e ON"
                        + " e.AppliedHostVoucherID=v.UserVoucherID WHERE e.EventID=? AND"
                        + " v.Status='RESERVED'",
                id);
        d.update(
                "UPDATE Events SET AppliedHostVoucherID=NULL WHERE EventID=? AND"
                        + " ReviewStatus<>'APPROVED'",
                id);
        for (var t :
                d.rows(
                                "SELECT TicketID id,ActualPaid paid FROM Tickets WITH(UPDLOCK)"
                                        + " WHERE EventID=? ORDER BY TicketID",
                                id)
                        .getValuesAs(JsonObject.class)) {
            int ticket = t.getInt("id");
            Refunds.voidUnused(d, ticket);
            if (Booking.money(t, "paid").signum() > 0)
                Refunds.request(d, ticket, Booking.money(t, "paid"), "CANCELLATION");
        }
        d.audit(remove ? "REMOVE" : "CANCEL", "Events", id);
        return json("id", "" + id, "status", remove ? "REMOVED" : "CANCELLED");
    }
}
