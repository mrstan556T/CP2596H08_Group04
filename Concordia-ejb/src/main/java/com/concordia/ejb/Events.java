// Events.java | Concordia Group 04 | 2026-12-21 | v1.0
package com.concordia.ejb;

import static com.concordia.ejb.Db.*;

import jakarta.json.*;

import java.math.*;
import java.sql.SQLException;
import java.util.*;

/** Public event projections and authorized publication transitions. */
final class Events {
    private static volatile Boolean mediaAssetsTablePresent;
    static final String FIELDS =
            """
SELECT CONVERT(varchar,e.EventID) id, CONVERT(varchar,e.CategoryID) categoryId,
  CONVERT(bit,IIF(e.AdmissionPaused=0 AND e.IsSuspended=0 AND e.RiskHold=0 AND e.Lifecycle IN ('UPCOMING','ONGOING'),1,0)) checkinOpen,
  CONVERT(bit,IIF(NOT EXISTS(SELECT 1 FROM Tickets x JOIN AuditLogs l ON x.TicketID=l.TargetID AND l.TargetEntity='Tickets' AND l.ActionType='ADMIT' WHERE x.EventID=e.EventID) AND e.StartDate>GETUTCDATE() AND e.Lifecycle='UPCOMING',1,0)) canCancel,
  (SELECT TOP 1 Details FROM AuditLogs WHERE TargetEntity='Events' AND TargetID=e.EventID AND ActionType='TICKET_TERMS' ORDER BY LogID DESC) terms,
  e.Title title,e.Description description,e.StartDate startDate,e.EndDate endDate,
  e.SalesOpenAt saleStart,e.SalesCloseAt saleEnd,e.CheckInOpensAt checkinStart,
  e.CheckInClosesAt checkinEnd,e.HideVenue hideVenue,e.MaxCapacity maxCapacity,
  e.TicketPrice ticketPrice,e.PricingType pricingType,'USD' currency,
  e.BannerUrl bannerUrl,e.RevisionNo version,u.FullName host,u.FullName organizer,e.CreatedAt submittedAt,e.Lifecycle lifecycle,
  (SELECT CategoryName FROM EventCategories WHERE CategoryID=e.CategoryID) category,
  CONVERT(bit,IIF(e.Lifecycle='COMPLETED',1,0)) attendanceClosed,
  t.n registrationCount,e.MaxCapacity-t.n remainingSeats,
  CONVERT(bit,IIF(e.SalesOpenAt<=GETUTCDATE() AND e.SalesCloseAt>GETUTCDATE()
    AND u.AccountStatus='ACTIVE' AND e.SalesPaused=0 AND e.IsSuspended=0 AND e.Lifecycle='UPCOMING',1,0)) registrationOpen,
  CASE WHEN e.HideVenue=0 OR e.HostID=? THEN e.Venue END venue,
  CASE WHEN e.IsSuspended=1 THEN 'REMOVED' WHEN e.Lifecycle='CANCELLED' THEN 'CANCELLED'
   WHEN e.Lifecycle='POSTPONED' THEN 'POSTPONED'
   WHEN e.ReviewStatus='PENDING' THEN 'PENDING_REVIEW'
   WHEN e.ReviewStatus='REVISION' THEN 'CHANGES_REQUESTED'
   ELSE e.ReviewStatus END status
""";
    static final String FROM =
            """
             FROM Events e JOIN Users u ON e.HostID=u.UserID
             CROSS APPLY (SELECT COUNT(*) n FROM Tickets WHERE EventID=e.EventID
                AND AdmissionStatus IN ('VALID','ADMITTED','NO_SHOW')) t
            """;
    static final String CATEGORIES =
            "SELECT CONVERT(varchar,CategoryID) id, CategoryName name, IsActive active FROM"
                    + " EventCategories ORDER BY CategoryName";

    static String fields(Db d) throws SQLException {
        String col = d.contentJsonColumn();
        return FIELDS
                + (d.hasThemeColor() ? ",e.ThemeColor themeColor " : ",'#111111' themeColor ")
                + (!col.isEmpty() ? ",e." + col + " contentJson " : ",'[]' contentJson ")
                + (d.hasCoordinates()
                        ? ",e.Latitude venueLat,e.Longitude venueLng "
                        : ",NULL venueLat,NULL venueLng ");
    }

    static JsonObject options(Db d, JsonObject row) throws Exception {
        if (!d.extended() || row.isEmpty()) return row;
        var o =
                d.one(
                        "SELECT WaitlistEnabled waitlistEnabled,RequiresApproval"
                                + " requiresApproval,Terms terms FROM EventOptions WHERE EventID=?",
                        row.getString("id"));
        var b = Json.createObjectBuilder(row);
        o.forEach(b::add);
        return b.build();
    }

    static JsonObject catalog(Db d) throws Exception {
        String extra =
                d.extended()
                        ? ",o.WaitlistEnabled waitlistEnabled,o.RequiresApproval"
                                + " requiresApproval,o.Terms optionTerms,r.Status requestStatus "
                        : "";
        String joins =
                d.extended()
                        ? " LEFT JOIN EventOptions o ON e.EventID=o.EventID LEFT JOIN"
                                + " RegistrationRequests r ON e.EventID=r.EventID AND r.UserID=? "
                        : "";
        Object[] args =
                d.extended()
                        ? new Object[] {d.uid, d.uid, d.uid, d.uid}
                        : new Object[] {d.uid, d.uid, d.uid};
        var published =
                d.rows(
                        fields(d)
                                + extra
                                + ",CONVERT(bit,IIF(e.HostID=?,1,0))"
                                + " isOrganizer,CONVERT(bit,IIF(EXISTS(SELECT 1 FROM Tickets WHERE"
                                + " AttendeeID=? AND EventID=e.EventID AND AdmissionStatus IN"
                                + " ('VALID','ADMITTED')),1,0)) registered "
                                + FROM
                                + joins
                                + " WHERE e.ReviewStatus='APPROVED' AND e.Lifecycle IN"
                                + " ('UPCOMING','ONGOING') AND e.IsSuspended=0 AND"
                                + " e.EndDate>GETUTCDATE() ORDER BY e.StartDate",
                        args);
        var result = Json.createArrayBuilder();
        for (var row : published.getValuesAs(JsonObject.class)) {
            result.add(
                    Json.createObjectBuilder(row)
                            .add("terms", row.getString("optionTerms", row.getString("terms", "")))
                            .remove("optionTerms"));
        }
        var events = result.build();
        return json(
                "extended",
                d.extended(),
                "events",
                events,
                "categories",
                d.rows(CATEGORIES),
                "favorites",
                d.uid == 0 ? JsonValue.EMPTY_JSON_ARRAY : FavoriteAlerts.favorites(d));
    }

    static JsonValue handle(Db d, String op, JsonObject user) throws Exception {
        if (op.equals("events.reviews")) {
            int event = d.id("eventId");
            var reviews =
                    d.rows(
                            """
SELECT r.ReviewID id,r.Rating rating,r.Comment comment,r.CreatedAt createdAt,
    r.HostReply reply,CONVERT(bit,1) verified,CONVERT(bit,IIF(r.AttendeeID=?,1,0)) isAuthor,
    CONVERT(bit,IIF(r.CreatedAt>DATEADD(day,-7,GETUTCDATE()),1,0)) canEdit,
    CONVERT(bit,IIF(e.HostID=?,1,0)) canReply,CONVERT(bit,?) canHide
FROM EventReviews r JOIN Events e ON r.EventID=e.EventID JOIN Tickets t ON r.TicketID=t.TicketID
WHERE r.HiddenReason IS NULL AND e.ReviewStatus='APPROVED' AND e.IsSuspended=0
AND e.EventID=? AND t.AdmissionStatus='ADMITTED' AND e.Lifecycle='COMPLETED'
ORDER BY r.CreatedAt DESC
""",
                            d.uid,
                            d.uid,
                            d.role.equals("MODERATOR"),
                            event);
            return json(
                    "reviews",
                    reviews,
                    "isOrganizer",
                    !reviews.isEmpty() && reviews.getJsonObject(0).getBoolean("canReply"));
        }
        if (op.startsWith("categories.")) {
            d.allow("MODERATOR");
            int id = d.s("id").isEmpty() ? 0 : d.id("id");
            switch (op) {
                case "categories.save" -> {
                    String name = d.required("name", 80);
                    if (id == 0)
                        id =
                                d.one(
                                                "INSERT EventCategories(CategoryName) OUTPUT"
                                                        + " INSERTED.CategoryID id VALUES(?)",
                                                name)
                                        .getInt("id");
                    else
                        check(
                                d.update(
                                                "UPDATE EventCategories SET CategoryName=? WHERE"
                                                        + " CategoryID=?",
                                                name,
                                                id)
                                        == 1);
                }
                case "categories.active" ->
                        check(
                                d.update(
                                                "UPDATE EventCategories SET IsActive=? WHERE"
                                                        + " CategoryID=?",
                                                d.input.getBoolean("active"),
                                                id)
                                        == 1);
                case "categories.assign" -> {
                    check(
                            d.update(
                                            "UPDATE Events SET CategoryID=?,RevisionNo=RevisionNo+1"
                                                    + " WHERE EventID=? AND EXISTS(SELECT 1 FROM"
                                                    + " EventCategories WHERE CategoryID=? AND"
                                                    + " IsActive=1)",
                                            id,
                                            d.id("eventId"),
                                            id)
                                    == 1);
                    d.audit(op, "Events", d.id("eventId"));
                }
                default -> throw new IllegalArgumentException();
            }
            d.audit(op, "EventCategories", id);
            return catalog(d);
        }
        if (op.equals("events.venue")) {
            int id = d.id("eventId");
            if ("MODERATOR".equals(d.role))
                d.update(
                        "UPDATE Events SET ModeratedBy=? WHERE EventID=? AND ModeratedBy IS NULL"
                                + " AND ReviewStatus='PENDING' AND HostID<>?",
                        d.uid,
                        id,
                        d.uid);
            var event =
                    d.one(
                            "SELECT Venue venue, CASE WHEN HostID=? THEN 'HOST' WHEN ModeratedBy=?"
                                + " THEN 'ASSIGNED_MODERATOR' ELSE 'VALID_HOLDER' END permission"
                                + " FROM Events WHERE EventID=? AND (HostID=? OR ModeratedBy=? OR"
                                + " EXISTS(SELECT 1 FROM Tickets WHERE EventID=? AND AttendeeID=?"
                                + " AND AdmissionStatus IN ('VALID','ADMITTED')))",
                            d.uid,
                            d.uid,
                            id,
                            d.uid,
                            d.uid,
                            id,
                            d.uid);
            check(!event.isEmpty());
            var log =
                    d.one(
                            "INSERT AuditLogs(ActorID,ActionType,TargetEntity,TargetID) OUTPUT"
                                    + " INSERTED.LogID id VALUES(?,'VENUE','Events',?)",
                            d.uid,
                            id);
            return json(
                    "access",
                    event.getString("permission"),
                    "venue",
                    event.getString("venue"),
                    "auditId",
                    log.getInt("id"),
                    "eventId",
                    d.s("eventId"));
        }
        if (op.startsWith("moderation.")) {
            d.allow("MODERATOR");
            if (op.equals("moderation.list")) {
                var result = Json.createArrayBuilder();
                for (var event :
                        d.rows(
                                        fields(d)
                                                + ",e.PendingEdit proposal,e.AdmissionPaused"
                                                + " paused,e.ModerationNote reason,CONVERT(bit,1)"
                                                + " assigned "
                                                + FROM
                                                + " WHERE e.ModeratedBy IS NULL OR e.ModeratedBy=?"
                                                + " ORDER BY e.CreatedAt DESC",
                                        d.uid,
                                        d.uid)
                                .getValuesAs(JsonObject.class)) {
                    var item = Json.createObjectBuilder(event).remove("proposal");
                    if (event.containsKey("proposal")) {
                        var change = parse(event.getString("proposal"));
                        item.add("approved", Json.createObjectBuilder(event).remove("proposal"))
                                .add("status", "PENDING_REVIEW")
                                .add("scheduleChange", true);
                        change.forEach(
                                (k, v) -> {
                                    if (!k.equals("venue") || !event.getBoolean("hideVenue"))
                                        item.add(k, v);
                                });
                    }
                    var actions = Json.createArrayBuilder();
                    if (event.getString("status").equals("APPROVED")
                            && !event.getBoolean("attendanceClosed")) {
                        actions.add("POSTPONE").add("CANCEL");
                        if (event.getBoolean("paused")) actions.add("CLEAR_ADMISSION");
                    }
                    if (event.getString("status").equals("POSTPONED")) actions.add("CANCEL");
                    result.add(item.add("actions", actions));
                }
                return result.build();
            }
            check(op.equals("moderation.decide"));
            int id = d.id("eventId");
            var current = EventChanges.lock(d, id);
            d.required("reason", 300);
            if (current.containsKey("proposal")
                    || Set.of("REMOVE", "POSTPONE", "CANCEL", "CLEAR_ADMISSION")
                            .contains(d.s("decision"))) return EventChanges.decide(d, id, current);
            String next =
                    switch (d.s("decision")) {
                        case "APPROVE" -> "APPROVED";
                        case "REQUEST_CHANGES" -> "REVISION";
                        case "REJECT" -> "REJECTED";
                        default -> throw new IllegalArgumentException();
                    };
            check(
                    d.update(
                                    """
UPDATE Events SET ReviewStatus=?, ModeratedBy=?, ModerationNote=?, RevisionNo=RevisionNo+1
WHERE EventID=? AND RevisionNo=? AND ReviewStatus='PENDING' AND Lifecycle='UPCOMING' AND IsSuspended=0
  AND (ModeratedBy IS NULL OR ModeratedBy=?) AND HostID<>? AND StartDate>GETUTCDATE()
  AND (PricingType='FREE' OR EXISTS(SELECT 1 FROM Users WHERE UserID=HostID AND HostVerificationStatus='VERIFIED' AND AccountStatus='ACTIVE'))
""",
                                    next,
                                    d.uid,
                                    d.s("reason"),
                                    id,
                                    d.id("version"),
                                    d.uid,
                                    d.uid)
                            == 1);
            if (!next.equals("REVISION")) {
                d.update(
                        "UPDATE v SET Status=?,UsedAt=CASE WHEN ?='APPROVED' THEN GETUTCDATE() END"
                                + " FROM UserVouchers v JOIN Events e ON"
                                + " e.AppliedHostVoucherID=v.UserVoucherID WHERE e.EventID=? AND"
                                + " v.Status='RESERVED'",
                        next.equals("APPROVED") ? "USED" : "UNUSED",
                        next,
                        id);
                if (next.equals("REJECTED"))
                    d.update("UPDATE Events SET AppliedHostVoucherID=NULL WHERE EventID=?", id);
            }
            d.audit(next, "Events", id);
            return json(
                    "id",
                    d.s("eventId"),
                    "status",
                    next.equals("REVISION") ? "CHANGES_REQUESTED" : next);
        }
        d.allow("MEMBER");
        if ("RESTRICTED".equals(user.getString("state"))
                && !Set.of("hosting.list", "hosting.guests", "hosting.requests").contains(op))
            throw new SecurityException();
        if (op.startsWith("hosting.requests")) {
            check(d.extended());
            int event = d.id("eventId");
            var hosted =
                    d.one(
                            "SELECT EventID id,MaxCapacity-(SELECT COUNT(*) FROM Tickets WHERE"
                                + " EventID=? AND AdmissionStatus IN"
                                + " ('VALID','ADMITTED','NO_SHOW')) seats FROM Events WITH(UPDLOCK)"
                                + " WHERE EventID=? AND HostID=? AND IsSuspended=0 AND"
                                + " SalesCloseAt>GETUTCDATE()",
                            event,
                            event,
                            d.uid);
            check(!hosted.isEmpty());
            if (op.equals("hosting.requests"))
                return d.rows(
                        "SELECT r.RequestID id,u.FullName name,r.Status status FROM"
                            + " RegistrationRequests r JOIN Users u ON r.UserID=u.UserID WHERE"
                            + " r.EventID=? AND r.Status IN ('PENDING_APPROVAL','WAITLISTED') ORDER"
                            + " BY r.RequestID",
                        event);
            check(op.equals("hosting.requests.decide"));
            int id = d.id("id");
            boolean offer = d.input.getBoolean("approve");
            if (offer) check(hosted.getInt("seats") > 0);
            var r =
                    d.one(
                            "UPDATE RegistrationRequests SET Status=?,DecidedAt=GETUTCDATE() OUTPUT"
                                + " inserted.UserID uid WHERE RequestID=? AND EventID=? AND Status"
                                + " IN ('PENDING_APPROVAL','WAITLISTED')",
                            offer ? "OFFERED" : "DECLINED",
                            id,
                            event);
            d.update(
                    "INSERT Notifications(UserID,EventID,DeliveryKey,Message,DueAt,Channel)"
                            + " VALUES(?,?,?,?,GETUTCDATE(),'IN_APP')",
                    r.getInt("uid"),
                    event,
                    "request:" + id,
                    offer
                            ? "Request approved. Complete checkout before sales close. No seat is"
                                    + " reserved."
                            : "Your registration request was declined.");
            d.audit(op, "RegistrationRequests", id);
            return status("RECORDED");
        }
        if (op.equals("hosting.list"))
            return d.rows(
                    fields(d)
                            + ",CONVERT(bit,IIF(e.HostID=?,0,1)) isHelper,CASE WHEN e.HostID=? THEN"
                            + " e.ModerationNote END note"
                            + (d.extended()
                                    ? ",(SELECT COUNT(*) FROM RegistrationRequests r WHERE"
                                            + " r.EventID=e.EventID AND r.Status IN"
                                            + " ('PENDING_APPROVAL','WAITLISTED')) requests "
                                    : "")
                            + FROM
                            + " WHERE e.HostID=? OR EXISTS(SELECT 1 FROM EventStaff g WHERE"
                            + " g.EventID=e.EventID AND g.HelperID=? AND g.RevokedAt IS NULL AND"
                            + " g.ExpiresAt>GETUTCDATE()) ORDER BY e.CreatedAt DESC",
                    d.uid,
                    d.uid,
                    d.uid,
                    d.uid,
                    d.uid);
        if (op.equals("hosting.revision"))
            return options(
                    d,
                    d.one(
                            fields(d)
                                    + FROM
                                    + " WHERE e.HostID=? AND e.EventID=? AND"
                                    + " e.ReviewStatus IN ('REVISION','REJECTED')",
                            d.uid,
                            d.uid,
                            d.id("eventId")));
        if (op.equals("hosting.guests")) {
            int id = d.id("eventId");
            return d.rows(
                    """
SELECT t.TicketID id,u.FullName displayName,t.AdmissionStatus status,CONVERT(varchar,t.TicketID) ticketLabel
FROM Tickets t JOIN Events e ON t.EventID=e.EventID JOIN Users u ON t.AttendeeID=u.UserID
WHERE t.EventID=? AND t.AdmissionStatus IN ('VALID','ADMITTED','NO_SHOW')
AND (e.HostID=? OR EXISTS(SELECT 1 FROM EventStaff g WHERE g.EventID=t.EventID AND g.HelperID=? AND g.RevokedAt IS NULL AND g.ExpiresAt>GETUTCDATE()))
""",
                    id,
                    d.uid,
                    d.uid);
        }
        if (Set.of("hosting.helperAccess", "hosting.closeAttendance", "hosting.undoEntry")
                .contains(op)) {
            int id = d.id("eventId");
            check(
                    !d.one(
                                    "SELECT EventID id FROM Events WITH(UPDLOCK) WHERE EventID=?"
                                        + " AND HostID=? AND ReviewStatus='APPROVED' AND Lifecycle"
                                        + " IN ('UPCOMING','ONGOING') AND IsSuspended=0 AND"
                                        + " RevisionNo=?",
                                    id,
                                    d.uid,
                                    d.id("version"))
                            .isEmpty());
            if (op.equals("hosting.closeAttendance")) {
                int hours = Rewards.number(d.policy(), "escrowHoldHours", 24);
                check(
                        d.update(
                                        "UPDATE Events SET"
                                            + " Lifecycle='COMPLETED',CompletedAt=GETUTCDATE(),ClaimDeadline=DATEADD(hour,?,GETUTCDATE()),RevisionNo=RevisionNo+1"
                                            + " WHERE EventID=? AND RiskHold=0 AND"
                                            + " EndDate<=GETUTCDATE() AND"
                                            + " EndDate>DATEADD(minute,-30,GETUTCDATE())",
                                        hours,
                                        id)
                                == 1);
                Records.finalizeAttendance(d, id);
                d.audit(op, "Events", id);
                return status("CLOSED");
            }
            if (op.equals("hosting.undoEntry")) {
                int ticket = d.id("ticketId");
                check(
                        d.update(
                                        "UPDATE t SET"
                                            + " AdmissionStatus='VALID',CheckedInAt=NULL,CheckedBy=NULL"
                                            + " FROM Tickets t JOIN Events e ON e.EventID=t.EventID"
                                            + " WHERE t.EventID=? AND t.TicketID=? AND"
                                            + " t.AdmissionStatus='ADMITTED' AND"
                                            + " e.EndDate>DATEADD(minute,-30,GETUTCDATE())",
                                        id,
                                        ticket)
                                == 1);
                d.update(
                        "INSERT AuditLogs(ActorID,ActionType,TargetEntity,TargetID,Details)"
                                + " VALUES(?,'UNDO_ADMISSION','Tickets',?,?)",
                        d.uid,
                        ticket,
                        d.required("reason", 500));
                return status("UNDONE");
            }
            boolean grant = d.s("permission").equals("Grant");
            check(grant || d.s("permission").equals("Revoke"));
            int helper =
                    d.one(
                                    "SELECT UserID id FROM Users WHERE Email=? AND Role='MEMBER'"
                                        + " AND EmailVerifiedAt IS NOT NULL AND UserID<>? AND (?=0"
                                        + " OR AccountStatus='ACTIVE')",
                                    d.required("email", 100),
                                    d.uid,
                                    grant ? 1 : 0)
                            .getInt("id");
            if (grant) {
                check(
                        !d.one(
                                        "SELECT EventID id FROM Events WHERE EventID=? AND"
                                                + " EndDate>GETUTCDATE()",
                                        id)
                                .isEmpty());
                if (d.update(
                                "UPDATE EventStaff SET RevokedAt=NULL,ExpiresAt=(SELECT EndDate"
                                        + " FROM Events WHERE EventID=?) WHERE EventID=? AND"
                                        + " HelperID=?",
                                id,
                                id,
                                helper)
                        == 0)
                    d.update(
                            "INSERT EventStaff(EventID,HelperID,ExpiresAt) SELECT EventID,?,EndDate"
                                    + " FROM Events WHERE EventID=?",
                            helper,
                            id);
            } else
                check(
                        d.update(
                                        "UPDATE EventStaff SET RevokedAt=GETUTCDATE() WHERE"
                                                + " EventID=? AND HelperID=? AND RevokedAt IS NULL",
                                        id,
                                        helper)
                                == 1);
            d.update(
                    "INSERT AuditLogs(ActorID,ActionType,TargetEntity,TargetID,Details)"
                            + " VALUES(?,?,'Events',?,?)",
                    d.uid,
                    grant ? "GRANT_HELPER" : "REVOKE_HELPER",
                    id,
                    "Helper " + helper);
            return status(grant ? "GRANTED" : "REVOKED");
        }
        if (op.equals("hosting.verifyPaid")) {
            check(
                    d.update(
                                    "UPDATE Users SET HostVerificationStatus='PENDING' WHERE"
                                            + " UserID=? AND AccountStatus='ACTIVE' AND"
                                            + " HostVerificationStatus IN"
                                            + " ('NONE','REJECTED','REVOKED')",
                                    d.uid)
                            == 1);
            d.update(
                    "INSERT AuditLogs(ActorID,ActionType,TargetEntity,TargetID,Details)"
                            + " VALUES(?,'HOST_REQUEST','Users',?,?)",
                    d.uid,
                    d.uid,
                    d.required("evidence", 300));
            return status("PENDING");
        }
        if (op.equals("hosting.cancel") || op.equals("hosting.proposeChange")) {
            check("ACTIVE".equals(user.getString("state")));
            if (op.equals("hosting.proposeChange")) return EventChanges.propose(d);
            int id = d.id("eventId");
            return EventChanges.decide(d, id, EventChanges.lock(d, id));
        }
        check(op.equals("events.submit") || op.equals("events.resubmit"));
        check(user.getString("state").equals("ACTIVE"));
        var e = new Db(d.connection, parse(d.s("event")), d.uid, d.role);
        String submission = d.s("submissionId");
        if (!submission.isEmpty()) {
            check(submission.matches("[0-9-]{7,60}"));
            d.one("SELECT UserID id FROM Users WITH(UPDLOCK,HOLDLOCK) WHERE UserID=?", d.uid);
            var prior =
                    d.one(
                            "SELECT TargetID id FROM AuditLogs WHERE ActorID=? AND ActionType=? AND"
                                    + " TargetEntity='Events' AND Details=?",
                            d.uid,
                            op,
                            submission);
            if (!prior.isEmpty())
                return json(
                        "id",
                        prior.getInt("id"),
                        "status",
                        e.s("pricingType").equals("PAID") ? "PENDING_REVIEW" : "PUBLISHED");
        }
        int category = e.id("categoryId");
        check(
                !d.one(
                                "SELECT CategoryID id FROM EventCategories WITH(HOLDLOCK) WHERE"
                                        + " CategoryID=? AND IsActive=1",
                                category)
                        .isEmpty());
        boolean paid = e.s("pricingType").equals("PAID");
        var price = new BigDecimal(e.s("ticketPrice")).setScale(2, RoundingMode.UNNECESSARY);
        check(paid ? price.signum() > 0 : price.signum() == 0);
        if (paid)
            check(
                    !d.one(
                                    "SELECT UserID id FROM Users WHERE UserID=? AND"
                                            + " HostVerificationStatus='VERIFIED'",
                                    d.uid)
                            .isEmpty());
        check(
                d.extended()
                        || !e.input.getBoolean("waitlistEnabled")
                                && !e.input.getBoolean("requiresApproval"));
        var start = utc(e.s("startDate"));
        var end = utc(e.s("endDate"));
        var open = e.s("saleStart").isEmpty() ? now() : utc(e.s("saleStart"));
        var close = e.s("saleEnd").isEmpty() ? start : utc(e.s("saleEnd"));
        var doors = e.s("checkinStart").isEmpty() ? start.minusHours(1) : utc(e.s("checkinStart"));
        var last = e.s("checkinEnd").isEmpty() ? end : utc(e.s("checkinEnd"));
        check(
                start.isAfter(now())
                        && end.isAfter(start)
                        && close.isAfter(now())
                        && !open.isAfter(close)
                        && !close.isAfter(end)
                        && !doors.isAfter(last)
                        && !last.isAfter(end));
        var policy =
                d.one(
                        "SELECT TOP 1 VersionID id,TermsJson terms FROM PolicyVersions WHERE"
                                + " EffectiveAt<=GETUTCDATE() ORDER BY EffectiveAt DESC");
        String fee = str(parse(policy.getString("terms", "{}")), "defaultCommission");
        boolean flagged =
                !d.one(
                                "SELECT UserID id FROM Users WHERE UserID=? AND"
                                    + " (WithdrawalBlocked=1 OR EXISTS(SELECT 1 FROM Events WHERE"
                                    + " HostID=? AND RiskHold=1))",
                                d.uid,
                                d.uid)
                        .isEmpty();
        String state = paid || flagged ? "PENDING" : "APPROVED";
        var args =
                new ArrayList<Object>(
                        Arrays.asList(
                                category,
                                e.required("title", 150),
                                e.required("description", 12000),
                                null, // Only a successful Blob upload can replace the banner.
                                e.required("venue", 200),
                                e.input.getBoolean("hideVenue"),
                                start,
                                end,
                                e.range("maxCapacity", 1, 100000),
                                paid ? "PAID" : "FREE",
                                price,
                                new BigDecimal(fee.isEmpty() ? "10" : fee),
                                state,
                                open,
                                close,
                                doors,
                                last,
                                d.uid));
        int id;
        if (op.endsWith(".submit")) {
            args.add(policy.containsKey("id") ? policy.getInt("id") : null);
            id =
                    d.one(
                                    """
INSERT Events(CategoryID,Title,Description,BannerUrl,Venue,HideVenue,StartDate,EndDate,MaxCapacity,
  PricingType,TicketPrice,BaseRate,ReviewStatus,SalesOpenAt,SalesCloseAt,CheckInOpensAt,CheckInClosesAt,
  HostID,VersionID,Lifecycle,TimeZoneID) OUTPUT INSERTED.EventID id
VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'UPCOMING','Asia/Ho_Chi_Minh')
""",
                                    args.toArray())
                            .getInt("id");
        } else {
            id = e.id("revisionId");
            args.remove(11); // Retain the original commission and policy on revision.
            args.add(id);
            args.add(e.id("version"));
            args.add(e.s("pricingType"));
            check(
                    d.update(
                                    """
UPDATE Events SET CategoryID=?,Title=?,Description=?,BannerUrl=COALESCE(?,BannerUrl),Venue=?,HideVenue=?,
  StartDate=?,EndDate=?,MaxCapacity=?,PricingType=?,TicketPrice=?,ReviewStatus=?,SalesOpenAt=?,
  SalesCloseAt=?,CheckInOpensAt=?,CheckInClosesAt=?,RevisionNo=RevisionNo+1
WHERE HostID=? AND EventID=? AND RevisionNo=? AND Lifecycle='UPCOMING' AND ReviewStatus IN ('REVISION','REJECTED') AND IsSuspended=0 AND (AppliedHostVoucherID IS NULL OR ?='PAID')
""",
                                    args.toArray())
                            == 1);
        }
        String terms = e.s("terms");
        check(terms.length() <= 1500);
        if (d.extended()) {
            if (d.update(
                            "UPDATE EventOptions SET WaitlistEnabled=?,RequiresApproval=?,Terms=?"
                                    + " WHERE EventID=?",
                            e.input.getBoolean("waitlistEnabled"),
                            e.input.getBoolean("requiresApproval"),
                            terms,
                            id)
                    == 0)
                d.update(
                        "INSERT EventOptions(EventID,WaitlistEnabled,RequiresApproval,Terms)"
                                + " VALUES(?,?,?,?)",
                        id,
                        e.input.getBoolean("waitlistEnabled"),
                        e.input.getBoolean("requiresApproval"),
                        terms);
        }
        d.update(
                "INSERT AuditLogs(ActorID,ActionType,TargetEntity,TargetID,Details)"
                        + " VALUES(?,'TICKET_TERMS','Events',?,?)",
                d.uid,
                id,
                terms);
        if (!e.s("userVoucherId").isEmpty()) {
            check(paid);
            int voucher = e.id("userVoucherId");
            check(
                    d.update(
                                    """
UPDATE v SET Status='RESERVED' FROM UserVouchers v JOIN RewardItems r ON r.RewardItemID=v.RewardItemID
WHERE v.UserID=? AND v.UserVoucherID=? AND v.Status='UNUSED' AND v.ExpiresAt>GETUTCDATE()
AND r.VoucherType='COMMISSION_DISCOUNT' AND r.MinOrderValue<=?
""",
                                    d.uid,
                                    voucher,
                                    price)
                            == 1);
            check(
                    d.update(
                                    "UPDATE Events SET AppliedHostVoucherID=? WHERE EventID=? AND"
                                            + " AppliedHostVoucherID IS NULL",
                                    voucher,
                                    id)
                            == 1);
        }
        d.update(
                "INSERT AuditLogs(ActorID,ActionType,TargetEntity,TargetID,Details)"
                        + " VALUES(?,?,'Events',?,?)",
                d.uid,
                op,
                id,
                submission);
        // Resolve the event ID and validate the revision before writing a new immutable blob.
        String rawTheme = e.s("themeColor");
        String themeColor = rawTheme.matches("^#[0-9a-fA-F]{6}$") ? rawTheme : "#111111";
        if (d.hasThemeColor()) {
            d.update(
                    "UPDATE Events SET ThemeColor=? WHERE EventID=? AND HostID=?",
                    themeColor,
                    id,
                    d.uid);
        }
        String contentCol = d.contentJsonColumn();
        if (!contentCol.isEmpty() && e.input.containsKey("contentBlocks")) {
            var rawBlocks = e.input.get("contentBlocks");
            String contentJson =
                    rawBlocks instanceof JsonArray arr ? arr.toString() : "[]";
            d.update(
                    "UPDATE Events SET " + contentCol + "=? WHERE EventID=? AND HostID=?",
                    contentJson,
                    id,
                    d.uid);
        } else if (contentCol.isEmpty()) {
            System.getLogger("Concordia")
                    .log(
                            System.Logger.Level.WARNING,
                            "Events.LayoutJson/ContentJson column missing; CMS blocks not"
                                    + " persisted.");
        }
        if (d.hasCoordinates()
                && e.input.containsKey("venueLat")
                && e.input.containsKey("venueLng")) {
            var latVal = e.input.get("venueLat");
            var lngVal = e.input.get("venueLng");
            if (latVal instanceof JsonNumber ln && lngVal instanceof JsonNumber gn) {
                double lat = ln.doubleValue();
                double lng = gn.doubleValue();
                if (Double.isFinite(lat)
                        && Double.isFinite(lng)
                        && lat >= -90
                        && lat <= 90
                        && lng >= -180
                        && lng <= 180) {
                    d.update(
                            "UPDATE Events SET Latitude=?,Longitude=? WHERE EventID=? AND HostID=?",
                            BigDecimal.valueOf(lat).setScale(6, RoundingMode.HALF_UP),
                            BigDecimal.valueOf(lng).setScale(6, RoundingMode.HALF_UP),
                            id,
                            d.uid);
                }
            }
        }
        String banner = Media.banner(d.s("bannerFile"), id);
        if (banner == null) {
            var rawBannerUrl = e.input.get("bannerUrl");
            String extUrl =
                    rawBannerUrl instanceof JsonString js ? js.getString().strip() : "";
            if (extUrl.startsWith("https://") && extUrl.length() <= 500) {
                banner = extUrl;
            }
        }
        System.getLogger("Concordia")
                .log(
                        System.Logger.Level.INFO,
                        "Event {0} banner saved: {1}",
                        id,
                        banner == null ? "NONE" : (banner.startsWith("https://") ? "URL" : "BLOB"));
        if (banner != null) {
            check(
                    d.update(
                                    "UPDATE Events SET BannerUrl=? WHERE EventID=? AND HostID=?",
                                    banner,
                                    id,
                                    d.uid)
                            == 1);
            if (Boolean.TRUE.equals(mediaAssetsTablePresent)
                    || !d.one(
                                    "SELECT 1 present WHERE OBJECT_ID(N'dbo.EventMediaAssets',"
                                            + " N'U') IS NOT NULL")
                            .isEmpty()) {
                mediaAssetsTablePresent = Boolean.TRUE;
                d.update(
                        "INSERT dbo.EventMediaAssets(EventID,UploadedBy,UsageType,FileUrl)"
                                + " VALUES(?,?,'BANNER',?)",
                        id,
                        d.uid,
                        banner);
            }
        }
        return json("id", id, "status", state.equals("PENDING") ? "PENDING_REVIEW" : "PUBLISHED");
    }
}
