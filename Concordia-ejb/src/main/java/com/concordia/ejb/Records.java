// Records.java | Concordia Group 04 | 2026-12-21 | v1.0
package com.concordia.ejb;

import static com.concordia.ejb.Db.*;

import jakarta.json.*;

import java.util.*;

/** Only explicit server-owned view definitions can return administrative data. */
final class Records {
    static JsonObject table(Db d, String headings, JsonArray data) throws Exception {
        var columns = Json.createArrayBuilder();
        var rows = Json.createArrayBuilder();
        String[] fields = headings.split("[|]");
        for (String col : fields) columns.add(col);
        for (var item : data.getValuesAs(JsonObject.class)) {
            var cells = Json.createArrayBuilder();
            for (int i = 0; i < fields.length; i++) cells.add(str(item, "c" + i));
            var actions = Json.createArrayBuilder();
            for (String a : str(item, "choices").split(",")) if (!a.isBlank()) actions.add(a);
            rows.add(
                    Json.createObjectBuilder(item)
                            .add("cells", cells)
                            .add("actions", actions)
                            .add("version", item.getString("status", "CURRENT")));
        }
        return json("columns", columns.build(), "rows", rows.build());
    }

    static JsonObject handle(Db d, String op) throws Exception {
        String v = d.s("view");
        if (Set.of(
                        "members",
                        "moderators",
                        "policyHistory",
                        "audit",
                        "escrow",
                        "refunds",
                        "withdrawals",
                        "referrals")
                .contains(v)) d.allow("ADMIN");
        else if (Set.of("attendance", "cases", "games", "milestones", "offers").contains(v))
            d.allow("MODERATOR");
        else if (Set.of("ledger", "coins").contains(v)) d.allow("MEMBER");
        else check(v.equals("report"));
        if (op.equals("records.decide")) return decide(d, v);
        return switch (v) {
            case "members", "moderators" ->
                    table(
                            d,
                            "Name|Email|Account|Paid hosting",
                            d.rows(
                                    """
SELECT UserID id,FullName c0,Email c1,AccountStatus c2,HostVerificationStatus c3,
CONCAT(AccountStatus,':',HostVerificationStatus) status,
CASE WHEN AccountStatus='LOCKED' OR AccountStatus='RESTRICTED' THEN 'RESTORE'
WHEN AccountStatus<>'ACTIVE' THEN ''
WHEN Role='MODERATOR' THEN 'SUSPEND'
WHEN HostVerificationStatus='PENDING' THEN 'VERIFY_HOST,REJECT_HOST,FREEZE_SALES,SUSPEND'
WHEN HostVerificationStatus='VERIFIED' THEN 'REVOKE_HOST,FREEZE_SALES,SUSPEND'
ELSE 'FREEZE_SALES,SUSPEND' END choices,
(SELECT TOP 1 Details FROM AuditLogs WHERE ActorID=UserID AND ActionType='HOST_REQUEST' ORDER BY LogID DESC) details
FROM Users WHERE Role=? ORDER BY UserID DESC
""",
                                    v.equals("members") ? "MEMBER" : "MODERATOR"));
            case "coins" ->
                    table(
                            d,
                            "Time (UTC)|Activity|Change|Balance",
                            d.rows(
                                    "SELECT CreatedAt c0,RefType c1,Amount c2,BalanceAfter c3 FROM"
                                            + " CoinLedger WHERE UserID=? ORDER BY CoinTxID DESC",
                                    d.uid));
            case "ledger" ->
                    table(
                            d,
                            "Time (UTC)|Account|Activity|USD|Balance",
                            d.rows(
                                    "SELECT CreatedAt c0,BucketType c1,TxType c2,Amount"
                                            + " c3,BalanceAfter c4 FROM MoneyLedger WHERE UserID=?"
                                            + " ORDER BY MoneyTxID DESC",
                                    d.uid));
            case "policyHistory" ->
                    table(
                            d,
                            "Version|Approved by|Created (UTC)|Effective (UTC)|Fee %|Floor %|Hold"
                                    + " (hours)|Reason",
                            d.rows(
                                    """
SELECT p.VersionID c0,COALESCE(u.FullName,CAST(p.ApprovedBy AS varchar(20))) c1,p.CreatedAt c2,p.EffectiveAt c3,
JSON_VALUE(p.TermsJson,'$.defaultCommission') c4,JSON_VALUE(p.TermsJson,'$.minCommissionFloor') c5,
JSON_VALUE(p.TermsJson,'$.escrowHoldHours') c6,JSON_VALUE(p.TermsJson,'$.reason') c7
FROM PolicyVersions p LEFT JOIN Users u ON u.UserID=p.ApprovedBy ORDER BY p.VersionID DESC
"""));
            case "audit" ->
                    table(
                            d,
                            "Time (UTC)|Actor|Action|Record|ID|Reason",
                            d.rows(
                                    """
SELECT TOP 500 a.CreatedAt c0,COALESCE(u.FullName,'System') c1,a.ActionType c2,a.TargetEntity c3,a.TargetID c4,
 CASE WHEN a.TargetEntity IN ('members','moderators','withdrawals','refunds','escrow') THEN a.Details
 WHEN a.ActionType='SETTLEMENT_BATCH' THEN JSON_VALUE(CASE WHEN ISJSON(a.Details)=1 THEN a.Details END,'$.reason')
 WHEN a.ActionType IN ('EXPORT','RESERVE_FUND') THEN a.Details END c5
FROM AuditLogs a LEFT JOIN Users u ON u.UserID=a.ActorID WHERE a.ActionType LIKE ?
AND (NULLIF(?,'') IS NULL OR a.CreatedAt>=DATEADD(hour,-7,CAST(NULLIF(?,'') AS datetime2)))
AND (NULLIF(?,'') IS NULL OR a.CreatedAt<DATEADD(hour,17,CAST(NULLIF(?,'') AS datetime2)))
ORDER BY a.LogID DESC
""",
                                    "%" + d.s("actionType") + "%",
                                    d.s("from"),
                                    d.s("from"),
                                    d.s("to"),
                                    d.s("to")));
            case "games" ->
                    table(
                            d,
                            "Game|Title|Coin cap|Status",
                            d.rows(
                                    """
SELECT GameID id,GameType c0,COALESCE(NULLIF(PromptIdea,''),Title) c1,MaxRewardCoins c2,IIF(IsActive=1,'Published','Inactive') c3,
GameType kind,COALESCE(NULLIF(PromptIdea,''),Title) topic,MaxRewardCoins cap,
IIF(IsActive=1,'ACTIVE','DRAFT') status,CONVERT(bit,ISJSON(ContentJson)) validated,
CONVERT(bit,IIF(IsActive=0 AND NOT EXISTS(SELECT 1 FROM CoinLedger WHERE GameID=MiniGameConfigs.GameID) AND NOT EXISTS(SELECT 1 FROM AuditLogs WHERE TargetEntity='MiniGameConfigs' AND TargetID=MiniGameConfigs.GameID AND ActionType='PUBLISH'),1,0)) editable,
IIF(IsActive=1,'DEACTIVATE',IIF(NOT EXISTS(SELECT 1 FROM CoinLedger WHERE GameID=MiniGameConfigs.GameID) AND NOT EXISTS(SELECT 1 FROM AuditLogs WHERE TargetEntity='MiniGameConfigs' AND TargetID=MiniGameConfigs.GameID AND ActionType='PUBLISH'),'PUBLISH,DELETE_DRAFT','PUBLISH')) choices,ContentJson details
FROM MiniGameConfigs ORDER BY GameID DESC
"""));
            case "offers" ->
                    table(
                            d,
                            "Name|Cost|Stock|Budget|Status",
                            d.rows(
                                    """
SELECT r.RewardItemID id,r.Name c0,r.CoinCost c1,r.StockQuantity c2,r.Budget c3,IIF(r.IsActive=1,'Published','Inactive') c4,
IIF(r.IsActive=1,'ACTIVE','DRAFT') status,r.StockQuantity stock,r.Budget budget,r.ExpiresAt expiresAt,
IIF(r.IsActive=1,'ARCHIVE','PUBLISH') choices,
CONCAT(r.VoucherType,' ',r.DiscountValue,' · Redeem ',CONVERT(varchar(10),DATEADD(hour,7,r.ValidFrom),120),' to ',CONVERT(varchar(10),DATEADD(minute,-1,DATEADD(hour,7,r.ExpiresAt)),120),
 CASE
  WHEN ISJSON(u.Details)=1 AND JSON_VALUE(u.Details,'$.usageDays') IS NOT NULL THEN CONCAT(' · Use within ',JSON_VALUE(u.Details,'$.usageDays'),' days after redemption')
  WHEN ISJSON(u.Details)=1 AND JSON_VALUE(u.Details,'$.useDate') IS NOT NULL THEN CONCAT(' · Use until ',JSON_VALUE(u.Details,'$.useDate'))
  ELSE CONCAT(' · Use until ',CONVERT(varchar(10),DATEADD(minute,-1,DATEADD(hour,7,r.ExpiresAt)),120))
 END) details
FROM RewardItems r
OUTER APPLY(SELECT TOP 1 Details FROM AuditLogs WHERE TargetEntity='RewardItems' AND TargetID=r.RewardItemID AND ActionType='OFFER_TERMS' ORDER BY LogID DESC) u
ORDER BY r.RewardItemID DESC
"""));
            case "milestones" ->
                    table(
                            d,
                            "Branch|Tier|Visits|Coins|Status",
                            d.rows(
                                    """
SELECT AchievementID id,BranchType c0,Tier c1,CriteriaThreshold c2,RewardCoins c3,IIF(IsActive=1,'Published','Draft') c4,
IIF(IsActive=1,'ACTIVE','DRAFT') status,CAST(1 AS BIT) validated,IIF(IsActive=0,'PUBLISH','') choices,Description details FROM Achievements
"""));
            case "attendance" ->
                    table(
                            d,
                            "Event|End (UTC)|Checked in",
                            d.rows(
                                    """
SELECT e.EventID id,e.Title c0,e.EndDate c1,(SELECT COUNT(*) FROM Tickets WHERE EventID=e.EventID AND AdmissionStatus='ADMITTED') c2,
e.EndDate endDate,CAST(1 AS BIT) assigned,'REFERRED' status,'VERIFY_ATTENDANCE,REQUEST_EVIDENCE' choices
FROM Events e WHERE e.Lifecycle IN ('UPCOMING','ONGOING') AND e.ReviewStatus='APPROVED'
AND e.IsSuspended=0 AND e.EndDate<=DATEADD(minute,-30,GETUTCDATE()) AND (e.ModeratedBy=? OR e.ModeratedBy IS NULL)
""",
                                    d.uid));
            case "cases", "referrals" ->
                    table(
                            d,
                            "Event|Case|Status|Opened",
                            d.rows(
                                    """
SELECT d.DisputeID id,CONVERT(bit,IIF(d.EvidenceUrl IS NOT NULL,1,0)) hasEvidence,
CONVERT(bit,IIF(EXISTS(SELECT 1 FROM AuditLogs WHERE TargetID=d.DisputeID AND TargetEntity='Disputes' AND ActionType='APPEAL_EVIDENCE'),1,0)) hasAppealEvidence,e.Title c0,d.DisputeType c1,d.Status c2,d.CreatedAt c3,d.Status status,
CONCAT(d.Reason,' ',d.ResolutionNote,' ',d.AppealReason) details,
CASE WHEN d.Status='APPEALED' THEN 'UPHOLD,OVERTURN' WHEN d.Status='ESCALATED' THEN 'APPROVE,REJECT'
WHEN d.DisputeType='PAID_REFUND' THEN 'ESCALATE' ELSE 'VERIFY,RECORD_VIOLATION,ESCALATE' END choices
FROM Disputes d JOIN Events e ON d.EventID=e.EventID WHERE
"""
                                            + (v.equals("cases")
                                                    ? "d.Status IN ('OPEN','NEEDS_EVIDENCE')"
                                                    : "d.Status IN ('APPEALED','ESCALATED')")));
            case "withdrawals" ->
                    table(
                            d,
                            "Request|Organizer|Destination|USD|Status|Reference",
                            d.rows(
                                    """
SELECT p.PayoutID id,p.PayoutID c0,u.FullName c1,p.DemoDestination c2,p.Amount c3,p.Status c4,
COALESCE(p.TransactionRef,'—') c5,p.Status status,
CASE WHEN p.Status='PENDING' THEN 'APPROVE,REJECT,MARK_UNKNOWN'
 WHEN p.Status='PROCESSING' THEN 'CONFIRM_PAID,CONFIRM_FAILED' ELSE '' END choices,
 p.ReviewNote details FROM PayoutRequests p JOIN Users u ON u.UserID=p.HostID ORDER BY p.PayoutID DESC
"""));
            case "escrow", "refunds" -> Finance.list(d, v);
            case "report" -> Reports.read(d);
            default -> throw new IllegalArgumentException();
        };
    }

    static JsonObject decide(Db d, String view) throws Exception {
        int id = d.id("id");
        String action = d.s("decision"), reason = d.required("reason", 500);
        switch (view) {
            case "members":
            case "moderators":
                var state =
                        d.one(
                                "SELECT AccountStatus s,HostVerificationStatus h FROM Users"
                                        + " WITH(UPDLOCK) WHERE UserID=? AND Role=?",
                                id,
                                view.equals("members") ? "MEMBER" : "MODERATOR");
                check(d.s("version").equals(state.getString("s") + ":" + state.getString("h")));
                if (Set.of("VERIFY_HOST", "REJECT_HOST", "REVOKE_HOST").contains(action)) {
                    check(view.equals("members") && state.getString("s").equals("ACTIVE"));
                    String val =
                            switch (action) {
                                case "VERIFY_HOST" -> "VERIFIED";
                                case "REJECT_HOST" -> "REJECTED";
                                default -> "REVOKED";
                            };
                    check(
                            d.update(
                                            "UPDATE Users SET"
                                                + " HostVerificationStatus=?,HostVerifiedAt=IIF(?='VERIFIED',GETUTCDATE(),NULL),FlagReason=?"
                                                + " WHERE UserID=? AND HostVerificationStatus=?",
                                            val,
                                            val,
                                            reason,
                                            id,
                                            val.equals("REVOKED") ? "VERIFIED" : "PENDING")
                                    == 1);
                } else {
                    if (view.equals("moderators")) check(!"FREEZE_SALES".equals(action));
                    String next =
                            switch (action) {
                                case "SUSPEND" -> "LOCKED";
                                case "RESTORE" -> "ACTIVE";
                                case "FREEZE_SALES" -> "RESTRICTED";
                                default -> throw new IllegalArgumentException();
                            };
                    check(
                            next.equals("ACTIVE")
                                    ? Set.of("LOCKED", "RESTRICTED").contains(state.getString("s"))
                                    : state.getString("s").equals("ACTIVE"));
                    d.update(
                            "UPDATE Users SET AccountStatus=?,WithdrawalBlocked=?,FlagReason=?"
                                    + " WHERE UserID=?",
                            next,
                            !next.equals("ACTIVE"),
                            reason,
                            id);
                }
                if (action.equals("SUSPEND") && view.equals("moderators")) {
                    d.update(
                            "UPDATE Disputes SET AssignedTo=NULL WHERE AssignedTo=? AND Status IN"
                                    + " ('OPEN','NEEDS_EVIDENCE')",
                            id);
                    d.update(
                            "UPDATE Events SET ModeratedBy=NULL WHERE ModeratedBy=? AND Lifecycle"
                                    + " NOT IN ('COMPLETED','CANCELLED')",
                            id);
                }
                if (Set.of("FREEZE_SALES", "SUSPEND", "REVOKE_HOST").contains(action)) {
                    d.update(
                            "UPDATE Events SET AdmissionPaused=1 WHERE HostID=? AND Lifecycle IN"
                                    + " ('UPCOMING','ONGOING')",
                            id);
                    d.update(
                            "UPDATE EventStaff SET RevokedAt=GETUTCDATE() WHERE HelperID=? AND"
                                    + " RevokedAt IS NULL",
                            id);
                    d.update(
                            "UPDATE AuthChallenges SET ConsumedAt=SYSUTCDATETIME() WHERE UserID=?"
                                    + " AND ConsumedAt IS NULL",
                            id);
                }
                if (action.equals("RESTORE") || action.equals("VERIFY_HOST"))
                    d.update(
                            "UPDATE Events SET AdmissionPaused=0 WHERE HostID=? AND Lifecycle IN"
                                    + " ('UPCOMING','ONGOING') AND RiskHold=0 AND IsSuspended=0 AND"
                                    + " (PricingType='FREE' OR EXISTS(SELECT 1 FROM Users WHERE"
                                    + " UserID=HostID AND HostVerificationStatus='VERIFIED'))",
                            id);
                if (Set.of("SUSPEND", "RESTORE", "FREEZE_SALES").contains(action)) {
                    String notice =
                            switch (action) {
                                case "SUSPEND" ->
                                        "Your Concordia account has been locked by Platform"
                                                + " Management. Reason: "
                                                + reason;
                                case "FREEZE_SALES" ->
                                        "Your Concordia sales and withdrawals have been restricted."
                                                + " Reason: "
                                                + reason;
                                default ->
                                        "Your Concordia account has been restored and is now"
                                                + " active. Note: "
                                                + reason;
                            };
                    d.update(
                            "INSERT Notifications(UserID,Channel,Message,DeliveryKey,DueAt)"
                                    + " VALUES(?,'IN_APP',?,CONVERT(varchar(36),NEWID()),SYSUTCDATETIME())",
                            id,
                            notice);
                    var target = d.one("SELECT Email email FROM Users WHERE UserID=?", id);
                    String targetEmail = str(target, "email");
                    if (!targetEmail.isBlank() && !targetEmail.endsWith("@invalid.invalid")) {
                        try {
                            Identity.deliver(
                                    targetEmail,
                                    action.equals("SUSPEND")
                                            ? "Your Concordia account has been locked"
                                            : action.equals("FREEZE_SALES")
                                                    ? "Your Concordia account has been restricted"
                                                    : "Your Concordia account has been restored",
                                    notice);
                        } catch (Exception ignored) {
                            // Keep account status update even if SMTP is temporarily unavailable.
                        }
                    }
                }
                break;
            case "attendance":
                if (action.equals("REQUEST_EVIDENCE")) {
                    check(
                            d.update(
                                            """
UPDATE Events SET ModeratedBy=?,ModerationNote=? WHERE EventID=? AND (ModeratedBy IS NULL OR ModeratedBy=?)
AND Lifecycle IN ('UPCOMING','ONGOING') AND EndDate<=DATEADD(minute,-30,SYSUTCDATETIME())
""",
                                            d.uid,
                                            d.required("reason", 300),
                                            id,
                                            d.uid)
                                    == 1);
                    d.update(
                            "INSERT Notifications(UserID,EventID,Channel,Message,DeliveryKey,DueAt)"
                                + " SELECT"
                                + " HostID,EventID,'IN_APP',?,CONVERT(varchar(36),NEWID()),SYSUTCDATETIME()"
                                + " FROM Events WHERE EventID=?",
                            "Attendance evidence requested. " + reason,
                            id);
                    break;
                }
                check(action.equals("VERIFY_ATTENDANCE"));
                int hours = Rewards.number(d.policy(), "escrowHoldHours", 24);
                check(
                        d.update(
                                        """
UPDATE Events SET CompletedAt=GETUTCDATE(),ClaimDeadline=DATEADD(hour,?,GETUTCDATE()),Lifecycle='COMPLETED',ModeratedBy=?
WHERE EventID=? AND IsSuspended=0 AND RiskHold=0 AND ReviewStatus='APPROVED'
AND (ModeratedBy=? OR ModeratedBy IS NULL) AND Lifecycle IN ('UPCOMING','ONGOING') AND EndDate<=DATEADD(minute,-30,GETUTCDATE())
""",
                                        hours,
                                        d.uid,
                                        id,
                                        d.uid)
                                == 1);
                finalizeAttendance(d, id);
                break;
            case "milestones":
                check(action.equals("PUBLISH"));
                check(
                        d.update(
                                        "UPDATE Achievements SET IsActive=1 WHERE AchievementID=?"
                                                + " AND IsActive=0",
                                        id)
                                == 1);
                break;
            case "games":
                if (action.equals("DEACTIVATE")) {
                    Rewards.deactivate(d, id);
                    break;
                }
                if (action.equals("DELETE_DRAFT")) {
                    ManualGame.deleteDraft(
                            new Db(
                                    d.connection,
                                    json("gameId", id, "reason", reason),
                                    d.uid,
                                    d.role));
                    break;
                }
                var gameDraft =
                        d.one(
                                "SELECT GameID id,GameType kind,ContentJson content,MaxRewardCoins"
                                    + " cap FROM MiniGameConfigs WITH(UPDLOCK,HOLDLOCK) WHERE"
                                    + " GameID=? AND IsActive=0",
                                id);
                check(action.equals("PUBLISH") && !gameDraft.isEmpty());
                var parsed = parse(gameDraft.getString("content"));
                String gKind = gameDraft.getString("kind");
                if ("LUCKY_WHEEL".equals(gKind))
                    ManualGame.validateWheel(parsed.getJsonArray("segments"));
                else {
                    check(Set.of("MILLIONAIRE", "CROSSWORD").contains(gKind));
                    int gCap = gameDraft.getInt("cap");
                    check(gCap >= 0 && gCap <= 10);
                    ManualGame.validateQuestions(
                            "MILLIONAIRE".equals(gKind), parsed.getJsonArray("questions"));
                }
                Rewards.publish(d, id);
                break;
            case "offers":
                boolean publish = action.equals("PUBLISH");
                check(publish || action.equals("ARCHIVE"));
                check(
                        d.update(
                                        "UPDATE RewardItems SET IsActive=? WHERE RewardItemID=? AND"
                                            + " IsActive=? AND (?=0 OR (StockQuantity>0 AND"
                                            + " Budget>=MaxDiscount AND ExpiresAt>GETUTCDATE()))",
                                        publish,
                                        id,
                                        !publish,
                                        publish)
                                == 1);
                break;
            case "cases":
            case "referrals":
                var item =
                        d.one(
                                "SELECT DisputeType kind,Status stage,AssignedTo assigned FROM"
                                        + " Disputes WITH(UPDLOCK) WHERE DisputeID=?",
                                id);
                if (view.equals("cases"))
                    d.update(
                            "UPDATE Disputes SET AssignedTo=? WHERE DisputeID=? AND AssignedTo IS"
                                    + " NULL",
                            d.uid,
                            id);
                boolean refund = item.getString("kind").equals("PAID_REFUND");
                String stage = item.getString("stage");
                check(stage.equals(d.s("version")));
                String next;
                if (view.equals("cases")) {
                    check(item.getInt("assigned", d.uid) == d.uid);
                    check(Set.of("OPEN", "NEEDS_EVIDENCE").contains(stage));
                    check(
                            action.equals("ESCALATE")
                                    || !refund
                                            && Set.of("VERIFY", "RECORD_VIOLATION")
                                                    .contains(action));
                    next = action.equals("ESCALATE") ? "ESCALATED" : "RULED";
                } else {
                    check(
                            stage.equals("APPEALED")
                                    ? Set.of("UPHOLD", "OVERTURN").contains(action)
                                    : stage.equals("ESCALATED")
                                            && Set.of("APPROVE", "REJECT").contains(action));
                    next =
                            Set.of("APPROVE", "OVERTURN").contains(action)
                                    ? refund ? "RESOLVED_REFUND" : "RESOLVED_PENALTY"
                                    : "REJECTED";
                }
                d.update(
                        """
UPDATE Disputes SET Status=?,ResolutionNote=?,ResolvedBy=?,ResolvedAt=GETUTCDATE(),
AppealDeadline=IIF(? IN ('REJECTED','RULED') AND AppealedAt IS NULL,DATEADD(hour,48,GETUTCDATE()),NULL)
WHERE DisputeID=?
""",
                        next,
                        reason,
                        d.uid,
                        next,
                        id);
                break;
            case "withdrawals":
                check(
                        !d.one(
                                        "SELECT PayoutID id FROM PayoutRequests WITH(UPDLOCK) WHERE"
                                                + " PayoutID=? AND Status=?",
                                        id,
                                        d.required("version", 24))
                                .isEmpty());
                if (d.s("version").equals("PROCESSING"))
                    check(Set.of("CONFIRM_PAID", "CONFIRM_FAILED").contains(action));
                Finance.decide(d, view, id, action);
                break;
            case "refunds":
            case "escrow":
                Finance.decide(d, view, id, action);
                break;
            default:
                throw new SecurityException();
        }
        d.update(
                "INSERT AuditLogs(ActorID,ActionType,TargetEntity,TargetID,Details)"
                        + " VALUES(?,?,?,?,?)",
                d.uid,
                action,
                view,
                id,
                reason);
        return json("id", id, "status", "RECORDED");
    }

    static void finalizeAttendance(Db d, int id) throws Exception {
        d.update(
                "UPDATE EventStaff SET RevokedAt=GETUTCDATE() WHERE EventID=? AND RevokedAt IS"
                        + " NULL",
                id);
        d.update(
                "UPDATE Tickets SET AdmissionStatus='NO_SHOW' WHERE EventID=? AND"
                        + " AdmissionStatus='VALID'",
                id);
        for (var person :
                d.rows(
                                "SELECT AttendeeID uid FROM Tickets WHERE EventID=? AND"
                                        + " AdmissionStatus='ADMITTED' ORDER BY AttendeeID",
                                id)
                        .getValuesAs(JsonObject.class)) {
            var member = new Db(d.connection, d.input, person.getInt("uid"), "MEMBER");
            Booking.wallet(member, member.uid);
            for (var t : Rewards.progress(member).getValuesAs(JsonObject.class)) {
                if (!t.getBoolean("earned")
                        && t.getInt("count") >= t.getInt("target")
                        && d.one(
                                        "SELECT CoinTxID id FROM CoinLedger WHERE UserID=? AND"
                                                + " AchievementID=?",
                                        member.uid,
                                        t.getInt("id"))
                                .isEmpty())
                    Rewards.post(
                            member,
                            java.time.LocalDate.now(VN),
                            "ACHIEVEMENT",
                            "TIER:" + t.getInt("id"),
                            t.getInt("rewardCoins"),
                            null,
                            null,
                            t.getInt("id"));
            }
        }
    }
}
