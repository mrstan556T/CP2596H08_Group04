// Accounts.java | Concordia Group 04 | 2026-12-21 | v1.0
package com.concordia.ejb;

import static com.concordia.ejb.Db.*;

import jakarta.json.*;

import java.nio.charset.StandardCharsets;
import java.util.*;

/** Account changes, saved items, notification settings and member cases. */
final class Accounts {
    static JsonArray closureBlockers(Db d) throws Exception {
        var list = Json.createArrayBuilder();
        var u =
                d.one(
                        "SELECT Role role,WalletAvailable avail,WalletEscrow escrow,"
                                + "WalletPendingPayout pending,CoinDebt debt FROM Users WHERE"
                                + " UserID=?",
                        d.uid);
        if (u.isEmpty() || !"MEMBER".equals(u.getString("role", ""))) {
            list.add("Only Member accounts can be closed here.");
            return list.build();
        }
        var avail = Booking.money(u, "avail");
        if (avail.signum() > 0)
            list.add(
                    "Wallet still has $"
                            + avail.toPlainString()
                            + " available. Withdraw or use it to $0.00 first.");
        var escrow = Booking.money(u, "escrow");
        if (escrow.signum() > 0)
            list.add(
                    "You still have $"
                            + escrow.toPlainString()
                            + " held in Escrow awaiting release.");
        var pending = Booking.money(u, "pending");
        if (pending.signum() > 0)
            list.add(
                    "You have $"
                            + pending.toPlainString()
                            + " in pending payouts awaiting reconciliation.");
        if (u.getInt("debt", 0) > 0)
            list.add("You have an outstanding coin balance adjustment to resolve.");
        if (!d.one(
                        "SELECT TOP 1 1 x FROM MoneyOperations m JOIN Tickets t ON"
                                + " t.TicketID=m.TicketID JOIN Bookings b ON"
                                + " b.BookingID=t.BookingID WHERE b.BuyerID=? AND"
                                + " m.Status='PENDING'",
                        d.uid)
                .isEmpty()) list.add("You have a pending ticket refund being processed.");
        if (!d.one(
                        "SELECT TOP 1 1 x FROM Tickets t JOIN Events e ON e.EventID=t.EventID JOIN"
                            + " Bookings b ON b.BookingID=t.BookingID WHERE (t.AttendeeID=? OR"
                            + " b.BuyerID=?) AND t.AdmissionStatus<>'VOID' AND"
                            + " (e.Lifecycle<>'COMPLETED' OR e.ClaimDeadline>GETUTCDATE())",
                        d.uid,
                        d.uid)
                .isEmpty())
            list.add("You have active or recently completed tickets still in the claim window.");
        if (!d.one(
                        "SELECT TOP 1 1 x FROM Events WHERE HostID=? AND Lifecycle NOT IN"
                                + " ('CANCELLED','COMPLETED')",
                        d.uid)
                .isEmpty())
            list.add("You have active hosted events. Cancel or complete them first.");
        if (!d.one(
                        "SELECT TOP 1 1 x FROM Disputes WHERE (ReporterID=? OR TargetUserID=?) AND"
                            + " (AppealDeadline>SYSUTCDATETIME() OR Status NOT IN"
                            + " ('RULED','RESOLVED_REFUND','RESOLVED_PENALTY','REJECTED') OR"
                            + " (Status='RESOLVED_REFUND' AND EXISTS(SELECT 1 FROM Tickets t WHERE"
                            + " t.TicketID=Disputes.TicketID AND t.RefundAmount<t.ActualPaid)))",
                        d.uid,
                        d.uid)
                .isEmpty())
            list.add("You have open support cases or active appeal windows.");
        return list.build();
    }

    static boolean clear(Db d) throws Exception {
        return d.one(
                        """
SELECT UserID id FROM Users WITH(UPDLOCK,HOLDLOCK)
WHERE UserID=? AND Role='MEMBER' AND WalletAvailable=0 AND WalletEscrow=0
AND WalletPendingPayout=0 AND CoinDebt=0
AND NOT EXISTS(SELECT 1 FROM MoneyOperations m JOIN Tickets t ON t.TicketID=m.TicketID JOIN Bookings b ON b.BookingID=t.BookingID WHERE b.BuyerID=Users.UserID AND m.Status='PENDING')
AND NOT EXISTS(SELECT 1 FROM Disputes x WHERE (x.ReporterID=Users.UserID OR x.TargetUserID=Users.UserID) AND x.AppealDeadline>SYSUTCDATETIME())
AND NOT EXISTS(SELECT 1 FROM Tickets t JOIN Events e ON e.EventID=t.EventID
  JOIN Bookings b ON b.BookingID=t.BookingID
  WHERE (t.AttendeeID=? OR b.BuyerID=?) AND t.AdmissionStatus<>'VOID'
    AND (e.Lifecycle<>'COMPLETED' OR e.ClaimDeadline>GETUTCDATE()))
AND NOT EXISTS(SELECT 1 FROM Events WHERE HostID=? AND Lifecycle NOT IN ('CANCELLED','COMPLETED'))
AND NOT EXISTS(SELECT 1 FROM Disputes WHERE (ReporterID=? OR TargetUserID=?)
  AND (Status NOT IN ('RULED','RESOLVED_REFUND','RESOLVED_PENALTY','REJECTED') OR (Status='RESOLVED_REFUND' AND EXISTS(SELECT 1 FROM Tickets t WHERE t.TicketID=Disputes.TicketID AND t.RefundAmount<t.ActualPaid))))
""",
                        d.uid,
                        d.uid,
                        d.uid,
                        d.uid,
                        d.uid,
                        d.uid)
                .containsKey("id");
    }

    static JsonObject payload(Db d) {
        return parse(
                new String(
                        Base64.getUrlDecoder().decode(d.s("challengeId").split("[.]")[1]),
                        StandardCharsets.UTF_8));
    }

    static JsonValue handle(Db d, String op, JsonObject user) throws Exception {
        int uid = d.uid;
        switch (op) {
            case "support.evidence":
                d.allow("MODERATOR", "ADMIN");
                boolean appeal = d.input.getBoolean("appeal", false);
                String file =
                        d.one(
                                        """
SELECT CASE WHEN ?=1 THEN (SELECT TOP 1 Details FROM AuditLogs WHERE ActionType='APPEAL_EVIDENCE' AND TargetEntity='Disputes' AND TargetID=d.DisputeID ORDER BY LogID DESC) ELSE d.EvidenceUrl END path
FROM Disputes d WHERE d.DisputeID=? AND ((?='ADMIN' AND d.Status IN ('ESCALATED','APPEALED')) OR (?='MODERATOR' AND d.Status IN ('OPEN','NEEDS_EVIDENCE')))
""",
                                        appeal ? 1 : 0,
                                        d.id("id"),
                                        d.role,
                                        d.role)
                                .getString("path");
                check(file.startsWith("private/"));
                var bytes = Media.read(file);
                d.audit("VIEW_EVIDENCE", "Disputes", d.id("id"));
                return json(
                        "image",
                        "data:image/"
                                + file.substring(file.lastIndexOf('.') + 1)
                                + ";base64,"
                                + Base64.getEncoder().encodeToString(bytes));
            case "reserve.quote":
            case "reserve.fund":
                return Finance.reserve(d, op);
            case "reports.authorizeExport":
                if ("roster".equals(d.s("view"))) {
                    d.allow("MEMBER");
                    int eventId = d.id("eventId");
                    int audit =
                            d.one(
                                            "INSERT"
                                                + " AuditLogs(ActorID,ActionType,TargetEntity,TargetID)"
                                                + " OUTPUT INSERTED.LogID id SELECT ?,"
                                                + " 'EXPORT_ROSTER','Events',EventID FROM Events"
                                                + " WHERE EventID=? AND HostID=?",
                                            uid,
                                            eventId,
                                            uid)
                                    .getInt("id");
                    return json("auditId", audit, "scope", "MINIMAL_ROSTER");
                }
                d.allow("ADMIN", "MODERATOR");
                var report = Reports.read(d);
                check(report.getString("reportId").equals(d.required("reportId", 100)));
                var log =
                        d.one(
                                "INSERT AuditLogs(ActorID,ActionType,TargetEntity,Details) OUTPUT"
                                        + " INSERTED.LogID id VALUES(?,'EXPORT','Reports',?)",
                                uid,
                                report.getString("reportId"));
                return json("auditId", log.getInt("id"), "scope", "AGGREGATE");
            case "accounts.invite":
                d.allow("ADMIN");
                String address = d.required("email", 100).toLowerCase(Locale.ROOT);
                String modUsername = d.s("username");
                check(
                        address.matches("[a-zA-Z0-9._+-]+@[a-zA-Z0-9.-]+[.][a-zA-Z]+")
                                && modUsername.matches("[a-zA-Z0-9_.-]{3,50}"));
                if (!d.one(
                                "SELECT TOP 1 UserID id FROM Users WHERE Email=? OR Username=?",
                                address,
                                modUsername)
                        .isEmpty())
                    throw new Unavailable("An account with this email or username already exists.");
                String tempPassword =
                        "Mod-"
                                + UUID.randomUUID().toString().replace("-", "").substring(0, 6)
                                + "9a";
                int staff =
                        d.one(
                                        "INSERT"
                                            + " Users(Username,Email,FullName,Role,PasswordHash,AccountStatus)"
                                            + " OUTPUT INSERTED.UserID id"
                                            + " VALUES(?,?,?,'MODERATOR',?,'PENDING')",
                                        modUsername,
                                        address,
                                        d.required("fullName", 100),
                                        Identity.password(tempPassword, null))
                                .getInt("id");
                Identity.mailInvite(address, modUsername, tempPassword);
                d.audit("INVITE", "Users", staff);
                return json(
                        "status",
                        "INVITED",
                        "email",
                        address,
                        "username",
                        modUsername,
                        "tempPassword",
                        tempPassword);
            case "reviews.decide":
                check(d.s("comment").length() <= 500);
                int rid = d.id("id");
                int count =
                        switch (d.s("action")) {
                            case "editReview" -> {
                                d.allow("MEMBER");
                                yield d.update(
                                        "UPDATE EventReviews SET"
                                            + " Rating=?,Comment=?,EditedAt=GETUTCDATE() WHERE"
                                            + " ReviewID=? AND AttendeeID=? AND"
                                            + " CreatedAt>DATEADD(day,-7,GETUTCDATE()) AND"
                                            + " HiddenReason IS NULL",
                                        d.range("rating", 1, 5),
                                        d.s("comment"),
                                        rid,
                                        uid);
                            }
                            case "replyReview" -> {
                                d.allow("MEMBER");
                                yield d.update(
                                        "UPDATE r SET HostReply=? FROM EventReviews r JOIN"
                                            + " Events e ON e.EventID=r.EventID WHERE"
                                            + " r.ReviewID=? AND e.HostID=? AND r.HostReply IS"
                                            + " NULL",
                                        d.required("message", 500),
                                        rid,
                                        uid);
                            }
                            case "hideReview" -> {
                                d.allow("MODERATOR");
                                yield d.update(
                                        "UPDATE EventReviews SET HiddenReason=? WHERE ReviewID=?",
                                        d.required("message", 300),
                                        rid);
                            }
                            default -> 0;
                        };
                check(count == 1);
                d.audit(d.s("action"), "EventReviews", rid);
                return status("RECORDED");
            case "records.list":
            case "records.decide":
                return Records.handle(d, op);
            case "profile.get":
                return d.one(
                        """
SELECT Username username,FullName fullName,AvatarUrl avatarUrl,Email email,Phone phone,
AccountStatus accountStatus,CONVERT(bit,IIF(HostVerificationStatus='VERIFIED',1,0)) paidHostVerified,
NULLIF(HostVerificationStatus,'NONE') paidHostStatus, UserID version,
CASE WHEN HostVerificationStatus IN ('REJECTED','REVOKED') THEN
 (SELECT TOP 1 Details FROM AuditLogs WHERE TargetEntity='members' AND TargetID=Users.UserID AND ActionType IN ('REJECT_HOST','REVOKE_HOST') ORDER BY LogID DESC) END paidHostReason,
CONVERT(bit,IIF(AccountStatus<>'ACTIVE',1,0)) salesRestricted,
CONVERT(bit,IIF(AccountStatus='RESTRICTED',1,0)) restricted FROM Users WHERE UserID=?
""",
                        uid);
            case "profile.update":
                String newName = d.required("fullName", 100);
                String newUsername = d.s("username");
                check(newUsername.matches("[a-zA-Z0-9_.-]{3,50}"));
                if (!d.one(
                                "SELECT TOP 1 UserID id FROM Users WHERE Username=? AND UserID<>?",
                                newUsername,
                                uid)
                        .isEmpty())
                    throw new Unavailable("That username is already taken.");
                d.update(
                        "UPDATE Users SET FullName=?,Username=?,AvatarUrl=COALESCE(?,AvatarUrl)"
                                + " WHERE UserID=?",
                        newName,
                        newUsername,
                        Media.avatar(d.s("avatarFile"), uid),
                        uid);
                return status("SAVED");
            case "profile.passwordChallenge":
                if (!Identity.matches(d.raw("currentPassword"), user.getString("hash")))
                    throw new Unavailable("Current password is incorrect.");
                return Identity.send(
                        d,
                        user,
                        "PASSWORD",
                        user.getString("email"),
                        json("hash", Identity.password(d.raw("newPassword"), null)).toString());
            case "profile.contactChallenge":
                if (!Identity.matches(d.raw("currentPassword"), user.getString("hash")))
                    throw new Unavailable("Current password is incorrect.");
                String email =
                        d.s("email").isBlank()
                                ? user.getString("email")
                                : d.required("email", 100).toLowerCase(Locale.ROOT);
                String phoneVal = d.s("phone");
                if (!phoneVal.matches("[+0-9 ]{8,20}"))
                    throw new Unavailable("Phone number must be 8–20 digits (optional + and spaces).");
                check(email.matches("[^\\s@,;<>]+@[^\\s@,;<>]+\\.[a-zA-Z]{2,}"));
                return Identity.send(
                        d,
                        user,
                        "CONTACT",
                        email,
                        json("email", email, "phone", phoneVal).toString());
            case "profile.closureCheck":
                var blockers = closureBlockers(d);
                boolean ok = blockers.isEmpty() && clear(d);
                return json(
                        "eligible",
                        ok,
                        "reasons",
                        blockers,
                        "reason",
                        blockers.isEmpty()
                                ? (ok ? "" : "Resolve all outstanding obligations first.")
                                : blockers.getString(0));
            case "profile.closureChallenge":
                check(clear(d));
                return Identity.send(d, user, "CLOSE", user.getString("email"), "");
            case "profile.close":
            case "profile.contactConfirm":
            case "profile.passwordConfirm":
                String purpose =
                        op.endsWith("close")
                                ? "CLOSE"
                                : op.contains("contact") ? "CONTACT" : "PASSWORD";
                var verified = Identity.verify(d, purpose);
                if (verified == null) return status("INVALID");
                check(verified.getInt("id") == uid);
                if (purpose.equals("PASSWORD"))
                    d.update(
                            "UPDATE Users SET PasswordHash=? WHERE UserID=?",
                            payload(d).getString("hash"),
                            uid);
                if (purpose.equals("CONTACT")) {
                    var fields = payload(d);
                    if (!fields.getString("email").equalsIgnoreCase(user.getString("email"))) {
                        d.update(
                                "INSERT Notifications(UserID,DeliveryKey,Channel,Message,DueAt)"
                                        + " VALUES(?,?,'SECURITY_EMAIL',?,SYSUTCDATETIME())",
                                uid,
                                "contact:" + UUID.randomUUID(),
                                user.getString("email"));
                    }
                    d.update(
                            "UPDATE Users SET Email=?,Phone=COALESCE(NULLIF(?,''),Phone) WHERE"
                                    + " UserID=?",
                            fields.getString("email"),
                            fields.getString("phone"),
                            uid);
                }
                if (purpose.equals("CLOSE")) {
                    check(clear(d));
                    String handle = "closed-" + UUID.randomUUID();
                    d.update(
                            "UPDATE Users SET"
                                + " AccountStatus='CLOSED',Username=?,Email=?,FullName='Closed"
                                + " account',PasswordHash='!',AvatarUrl=NULL,Phone=NULL,ClosureRequestedAt=GETUTCDATE()"
                                + " WHERE UserID=?",
                            handle,
                            handle + "@invalid.invalid",
                            uid);
                }
                d.update(
                        "UPDATE AuthChallenges SET ConsumedAt=GETUTCDATE() WHERE UserID=? AND"
                                + " ConsumedAt IS NULL",
                        uid);
                d.audit(purpose, "Users", uid);
                return status(purpose.equals("CLOSE") ? "CLOSED" : "UPDATED");
            case "notifications.list":
                FavoriteAlerts.due(d, uid, 0);
                return d.rows(
                        """
SELECT TOP 100 COALESCE(e.Title,'Concordia') title,n.EventID eventId,n.Message message,n.DueAt createdAt,t.TicketID invitationId,CASE WHEN t.AdmissionStatus='INVITED' AND b.InviteUntil>GETUTCDATE() THEN 'PENDING' ELSE t.AdmissionStatus END status
FROM Notifications n LEFT JOIN Events e ON n.EventID=e.EventID
LEFT JOIN Tickets t ON n.DeliveryKey=CONCAT('invite:',t.TicketID) AND t.AttendeeID=n.UserID
LEFT JOIN Bookings b ON t.BookingID=b.BookingID
WHERE n.UserID=? AND n.Channel='IN_APP' AND n.DueAt<=SYSUTCDATETIME() ORDER BY n.DueAt DESC,n.NoticeID DESC
""",
                        uid);
            case "notifications.preferences":
            case "notifications.preferences.save":
                return FavoriteAlerts.preferences(d, op.endsWith(".save"));
            case "favorites.save":
            case "favorites.note":
                d.allow("MEMBER");
                int event = d.id("id");
                if (op.endsWith("note")) {
                    check(d.s("group").length() <= 60 && d.s("note").length() <= 500);
                    check(
                            d.update(
                                            "UPDATE FavoriteEvents SET"
                                                + " CollectionTag=?,PrivateNote=? WHERE EventID=?"
                                                + " AND UserID=? AND RemovedAt IS NULL",
                                            d.s("group").isEmpty() ? "General" : d.s("group"),
                                            d.s("note"),
                                            event,
                                            uid)
                                    == 1);
                } else if (d.input.getBoolean("saved")) {
                    check(
                            !d.one(
                                            "SELECT EventID id FROM Events WHERE EventID=? AND"
                                                    + " ReviewStatus='APPROVED' AND IsSuspended=0",
                                            event)
                                    .isEmpty());
                    if (d.update(
                                    "UPDATE FavoriteEvents WITH(UPDLOCK,HOLDLOCK) SET"
                                            + " RemovedAt=NULL WHERE EventID=? AND UserID=?",
                                    event,
                                    uid)
                            == 0)
                        d.update("INSERT FavoriteEvents(UserID,EventID) VALUES(?,?)", uid, event);
                } else
                    d.update(
                            "UPDATE FavoriteEvents SET RemovedAt=GETUTCDATE() WHERE EventID=? AND"
                                    + " UserID=?",
                            event,
                            uid);
                return FavoriteAlerts.favorites(d);
            case "policies.get":
            case "policies.save":
                d.allow("ADMIN");
                var prev =
                        d.one(
                                "SELECT TOP 1 VersionID id,TermsJson terms FROM PolicyVersions"
                                        + " WITH(UPDLOCK,HOLDLOCK) ORDER BY VersionID DESC");
                if (op.endsWith("get"))
                    return Json.createObjectBuilder(parse(prev.getString("terms", "{}")))
                            .add("version", prev.getInt("id", 0))
                            .remove("reason")
                            .remove("effectiveAt")
                            .build();
                check(prev.getInt("id", 0) == Integer.parseInt(d.s("version")));
                double min = Double.parseDouble(d.s("minCommissionFloor")),
                        fee = Double.parseDouble(d.s("defaultCommission"));
                check(fee >= min && min >= 0 && fee <= 100);
                double last = 100;
                for (String k : List.of("refundEarlyPct", "refundStandardPct", "refundLatePct")) {
                    double rate = Double.parseDouble(d.s(k));
                    check(rate >= 0 && rate <= last);
                    last = rate;
                }
                for (String k :
                        List.of(
                                "escrowHoldHours",
                                "maxMiniGameRewardPerPlay",
                                "dailyCheckinCoins",
                                "tierBronzeBonusCoins",
                                "tierSilverBonusCoins",
                                "tierGoldBonusCoins",
                                "tierDiamondBonusCoins")) {
                    int value = Integer.parseInt(d.s(k));
                    check(
                            value >= 0
                                    && value <= 100000
                                    && (!k.startsWith("maxMini") || value <= 10));
                }
                var date = utc(d.s("effectiveAt"));
                check(date.isAfter(now()));
                d.required("reason", 1000);
                var terms = Json.createObjectBuilder();
                for (String field :
                        List.of(
                                "minCommissionFloor",
                                "defaultCommission",
                                "refundEarlyPct",
                                "refundStandardPct",
                                "refundLatePct",
                                "escrowHoldHours",
                                "maxMiniGameRewardPerPlay",
                                "dailyCheckinCoins",
                                "tierBronzeBonusCoins",
                                "tierSilverBonusCoins",
                                "tierGoldBonusCoins",
                                "tierDiamondBonusCoins")) {
                    var number = new java.math.BigDecimal(d.s(field));
                    check(number.scale() <= 2 && number.scale() >= 0);
                    terms.add(field, number);
                }
                terms.add("reason", d.required("reason", 1000));
                int version =
                        d.one(
                                        "INSERT"
                                            + " PolicyVersions(ApprovedBy,TermsJson,CreatedAt,EffectiveAt)"
                                            + " OUTPUT inserted.VersionID id"
                                            + " VALUES(?,?,SYSUTCDATETIME(),?)",
                                        uid,
                                        terms.build().toString(),
                                        date)
                                .getInt("id");
                d.audit(op, "PolicyVersions", version);
                return status("SAVED");
            case "support.list":
                d.allow("MEMBER");
                return d.rows(
                        "SELECT d.DisputeID id,e.Title title,d.DisputeType type,d.Status"
                            + " status,d.ResolutionNote outcome,d.AppealDeadline"
                            + " appealDeadline,d.AppealedAt appealedAt,d.ResolvedAt ruledAt,"
                            + " CONVERT(bit,IIF(d.Status IN ('RULED','REJECTED') AND d.AppealedAt"
                            + " IS NULL AND d.AppealDeadline>GETUTCDATE(),1,0)) canAppeal FROM"
                            + " Disputes d JOIN Events e ON e.EventID=d.EventID WHERE ReporterID=?"
                            + " ORDER BY DisputeID DESC",
                        uid);
            case "support.targets":
                d.allow("MEMBER");
                if ("SERVICE_REPORT".equals(d.s("type")))
                    return d.rows(
                            "SELECT t.TicketID id,e.Title label FROM Tickets t JOIN Events e ON"
                                + " t.EventID=e.EventID WHERE t.AttendeeID=? AND t.AdmissionStatus"
                                + " IN ('VALID','ADMITTED','NO_SHOW')",
                            uid);
                if ("EVENT_REPORT".equals(d.s("type")))
                    return d.rows(
                            "SELECT EventID id,Title label FROM Events WHERE"
                                    + " ReviewStatus='APPROVED' AND HostID<>?",
                            uid);
                if ("ATTENDEE_REPORT".equals(d.s("type")))
                    return d.rows(
                            "SELECT TicketID id,CONCAT(e.Title,' - ',u.FullName) label FROM Tickets"
                                    + " t JOIN Events e ON e.EventID=t.EventID JOIN Users u ON"
                                    + " t.AttendeeID=u.UserID WHERE e.HostID=? AND"
                                    + " AdmissionStatus='ADMITTED'",
                            uid);
                check("REFUND".equals(d.s("type")));
                return d.rows(
                        """
SELECT t.TicketID id,e.Title label,CAST(1 AS BIT) isBuyer,CAST(1 AS BIT) canRefund,
    CONVERT(bit,IIF(e.ClaimDeadline<=SYSUTCDATETIME() OR t.ReleasedNet>0,1,0)) exceptionReview
FROM Tickets t JOIN Bookings b ON t.BookingID=b.BookingID JOIN Events e ON e.EventID=t.EventID
WHERE b.BuyerID=? AND b.Status='CONFIRMED' AND t.ActualPaid>t.RefundAmount
AND NOT EXISTS(SELECT 1 FROM Disputes x WHERE x.TicketID=t.TicketID AND x.DisputeType='PAID_REFUND')
AND NOT EXISTS(SELECT 1 FROM MoneyOperations WHERE TicketID=t.TicketID AND Status='PENDING')
""",
                        uid);
            case "support.create":
                d.allow("MEMBER");
                int target = d.id("target");
                String type = d.s("supportType");
                check(
                        Set.of("EVENT_REPORT", "ATTENDEE_REPORT", "SERVICE_REPORT", "REFUND")
                                .contains(type));
                String reasonText = d.required("reason", 500);
                String evidence = Media.evidence(d.s("evidenceFile"), uid);
                d.one("SELECT UserID id FROM Users WITH(UPDLOCK) WHERE UserID=?", uid);
                var created =
                        switch (type) {
                            case "EVENT_REPORT" ->
                                    d.one(
                                            "INSERT"
                                                + " Disputes(EventID,ReporterID,DisputeType,Reason,Status,HoldScope,EvidenceUrl)"
                                                + " OUTPUT INSERTED.DisputeID id"
                                                + " SELECT"
                                                + " EventID,?,'EVENT_REPORT',?,'OPEN','NONE',? FROM"
                                                + " Events WHERE EventID=? AND"
                                                + " ReviewStatus='APPROVED' AND HostID<>?",
                                            uid,
                                            reasonText,
                                            evidence,
                                            target,
                                            uid);
                            case "ATTENDEE_REPORT" ->
                                    d.one(
                                            "INSERT"
                                                + " Disputes(EventID,TicketID,ReporterID,TargetUserID,DisputeType,Reason,Status,HoldScope,EvidenceUrl)"
                                                + " OUTPUT INSERTED.DisputeID id"
                                                + " SELECT"
                                                + " e.EventID,t.TicketID,?,t.AttendeeID,'HOST_REPORT_ATTENDEE',?,'OPEN','NONE',?"
                                                + " FROM Tickets t JOIN Events e ON"
                                                + " e.EventID=t.EventID WHERE t.TicketID=? AND"
                                                + " e.HostID=? AND t.AdmissionStatus='ADMITTED'",
                                            uid,
                                            reasonText,
                                            evidence,
                                            target,
                                            uid);
                            case "SERVICE_REPORT" ->
                                    d.one(
                                            """
    INSERT Disputes(EventID,TicketID,ReporterID,DisputeType,Reason,Status,HoldScope,EvidenceUrl)
    OUTPUT INSERTED.DisputeID id
    SELECT EventID,TicketID,?,'SERVICE_REPORT',?,'OPEN','NONE',? FROM Tickets
    WHERE TicketID=? AND AttendeeID=? AND AdmissionStatus IN ('VALID','ADMITTED','NO_SHOW')
""",
                                            uid,
                                            reasonText,
                                            evidence,
                                            target,
                                            uid);
                            case "REFUND" ->
                                    d.one(
                                            """
INSERT Disputes(EventID,TicketID,ReporterID,DisputeType,Reason,Status,HoldScope,EvidenceUrl)
OUTPUT INSERTED.DisputeID id
SELECT t.EventID,t.TicketID,?,'PAID_REFUND',?,
   IIF(e.ClaimDeadline<=SYSUTCDATETIME() OR t.ReleasedNet>0,'ESCALATED','OPEN'),'TICKET',?
FROM Tickets t WITH(UPDLOCK,HOLDLOCK) JOIN Bookings b ON t.BookingID=b.BookingID JOIN Events e ON t.EventID=e.EventID
WHERE t.TicketID=? AND b.BuyerID=? AND b.Status='CONFIRMED' AND t.ActualPaid>t.RefundAmount
AND NOT EXISTS(SELECT 1 FROM MoneyOperations WHERE TicketID=t.TicketID AND Status='PENDING')
AND NOT EXISTS(SELECT 1 FROM Disputes x WHERE x.TicketID=t.TicketID AND x.DisputeType='PAID_REFUND')
""",
                                            uid,
                                            reasonText,
                                            evidence,
                                            target,
                                            uid);
                            default -> JsonValue.EMPTY_JSON_OBJECT;
                        };
                check(!created.isEmpty());
                return created;
            case "support.appeal":
                d.allow("MEMBER");
                check(
                        d.update(
                                        "UPDATE Disputes SET"
                                            + " AppealedAt=GETUTCDATE(),AppealReason=?,Status='APPEALED'"
                                            + " WHERE DisputeID=? AND ReporterID=? AND AppealedAt"
                                            + " IS NULL AND AppealDeadline>GETUTCDATE() AND Status"
                                            + " IN ('RULED','REJECTED')",
                                        d.required("reason", 500),
                                        d.id("caseId"),
                                        uid)
                                == 1);
                String extra = Media.evidence(d.s("evidenceFile"), uid);
                if (extra != null)
                    d.update(
                            "INSERT AuditLogs(ActorID,ActionType,TargetEntity,TargetID,Details)"
                                    + " VALUES(?,'APPEAL_EVIDENCE','Disputes',?,?)",
                            uid,
                            d.id("caseId"),
                            extra);
                return json("id", d.id("caseId"), "status", "APPEALED");
            case "reviews.submit":
                d.allow("MEMBER");
                check(d.s("comment").length() <= 500);
                check(
                        d.update(
                                        """
INSERT EventReviews(EventID,AttendeeID,TicketID,Rating,Comment)
SELECT t.EventID,t.AttendeeID,t.TicketID,?,? FROM Tickets t JOIN Events e ON t.EventID=e.EventID
WHERE t.TicketID=? AND t.AttendeeID=? AND t.AdmissionStatus='ADMITTED' AND e.Lifecycle='COMPLETED' AND NOT EXISTS(SELECT 1 FROM AuditLogs WHERE ActionType='FRAUD' AND TargetEntity='Tickets' AND TargetID=t.TicketID)
""",
                                        d.range("rating", 1, 5),
                                        d.s("comment"),
                                        d.id("ticketId"),
                                        uid)
                                == 1);
                return status("CREATED");
            default:
                throw new Unavailable("This operation is not available.");
        }
    }
}
