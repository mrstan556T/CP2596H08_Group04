// Rewards.java | Concordia Group 04 | 2026-12-21 | v1.0
package com.concordia.ejb;

import static com.concordia.ejb.Db.*;

import jakarta.json.*;

import java.math.BigDecimal;
import java.time.*;
import java.util.*;

/** All coin decisions are serialized on the owning account. */
final class Rewards {
    static final String[] GAMES = {"LUCKY_WHEEL", "MILLIONAIRE", "CROSSWORD"};
    static final String[] TIERS = {"BRONZE", "SILVER", "GOLD", "DIAMOND"};

    static int number(JsonObject o, String field, int fallback) {
        return o.containsKey(field) ? Integer.parseInt(str(o, field)) : fallback;
    }

    static int post(
            Db d,
            LocalDate day,
            String type,
            String key,
            int amount,
            Integer game,
            Integer voucher,
            Integer milestone)
            throws Exception {
        var before =
                d.one(
                        "SELECT CoinBalance balance,CoinDebt debt FROM Users WITH(UPDLOCK) WHERE"
                                + " UserID=?",
                        d.uid);
        int recover = Math.min(Math.max(0, amount), before.getInt("debt"));
        int balance = Math.addExact(before.getInt("balance"), amount - recover);
        check(balance >= 0);
        d.update(
                "UPDATE Users SET CoinBalance=?,CoinDebt-= ? WHERE UserID=?",
                balance,
                recover,
                d.uid);
        d.update(
                """
INSERT CoinLedger(UserID,RefType,RewardKey,Amount,BalanceAfter,Description,LocalDay,GameID,UserVoucherID,AchievementID,DebtDelta)
VALUES(?,?,?,?,?,?,?,?,?,?,?)
""",
                d.uid,
                type,
                key,
                amount - recover,
                balance,
                type,
                day,
                game,
                voucher,
                milestone,
                -recover);
        return amount - recover;
    }

    static JsonArray progress(Db d) throws Exception {
        return d.rows(
                """
SELECT a.AchievementID id,REPLACE(a.BranchType,'_EVENT','') branch,
LEFT(a.Tier,1)+LOWER(SUBSTRING(a.Tier,2,20)) tier, a.CriteriaThreshold target,
a.RewardCoins rewardCoins,a.DailyBonus bonus,
(SELECT COUNT(DISTINCT e.EventID) FROM Events e JOIN Tickets t ON e.EventID=t.EventID
    WHERE t.AttendeeID=? AND t.AdmissionStatus='ADMITTED' AND e.Lifecycle='COMPLETED'
    AND NOT EXISTS(SELECT 1 FROM AuditLogs l WHERE l.TargetEntity='Tickets' AND l.TargetID=t.TicketID AND l.ActionType='FRAUD')
    AND NOT EXISTS(SELECT 1 FROM Tickets o JOIN Events other ON o.EventID=other.EventID WHERE o.AttendeeID=t.AttendeeID
    AND o.EventID<>t.EventID AND o.AdmissionStatus='ADMITTED' AND other.StartDate<e.EndDate AND other.EndDate>e.StartDate
    AND NOT EXISTS(SELECT 1 FROM AuditLogs l WHERE l.TargetEntity='Tickets' AND l.TargetID=o.TicketID AND l.ActionType='FRAUD'))
    AND e.RiskHold=0 AND e.IsSuspended=0 AND e.PricingType+'_EVENT'=a.BranchType) [count],
CONVERT(bit,IIF(EXISTS(SELECT 1 FROM CoinLedger WHERE UserID=? AND AchievementID=a.AchievementID AND RefType='ACHIEVEMENT') AND NOT EXISTS(SELECT 1 FROM CoinLedger r WHERE r.UserID=? AND r.AchievementID=a.AchievementID AND r.RefType='REVERSAL'),1,0)) earned
FROM Achievements a WHERE a.IsActive=1
""",
                d.uid,
                d.uid,
                d.uid);
    }

    static void publish(Db d, int id) throws Exception {
        var game =
                d.one(
                        "SELECT GameType kind FROM MiniGameConfigs WITH(UPDLOCK,HOLDLOCK) WHERE"
                                + " GameID=? AND IsActive=0",
                        id);
        check(!game.isEmpty());
        if ("LUCKY_WHEEL".equals(game.getString("kind")))
            d.update(
                    "UPDATE MiniGameConfigs SET IsActive=0 WHERE GameType='LUCKY_WHEEL' AND"
                            + " EventID IS NULL AND IsActive=1");
        check(d.update("UPDATE MiniGameConfigs SET IsActive=1 WHERE GameID=?", id) == 1);
        d.audit("PUBLISH", "MiniGameConfigs", id);
    }

    static void deactivate(Db d, int id) throws Exception {
        check(
                d.update(
                                "UPDATE MiniGameConfigs SET IsActive=0 WHERE GameID=? AND"
                                        + " IsActive=1",
                                id)
                        == 1);
        d.audit("DEACTIVATE", "MiniGameConfigs", id);
    }

    static JsonValue configure(Db d, String op) throws Exception {
        d.allow("MODERATOR");
        switch (op) {
            case "games.saveWheel":
                ManualGame.validateWheel(d.input.getJsonArray("segments"));
                d.update(
                        "INSERT"
                            + " MiniGameConfigs(CreatedBy,GameType,Title,ContentJson,MaxRewardCoins,IsActive)"
                            + " VALUES(?,'LUCKY_WHEEL','Lucky Wheel',?,10,0)",
                        d.uid,
                        d.input.toString());
                return status("SAVED");
            case "games.generate":
                return Assistant.generate(d);
            case "games.chatGenerate":
                return Assistant.chatGenerate(d);
            case "games.manual":
                return ManualGame.manual(d);
            case "games.updateDraft":
                return ManualGame.updateDraft(d);
            case "games.deleteDraft":
                return ManualGame.deleteDraft(d);
            case "games.publish":
                check("on".equals(d.s("reviewed")));
                var data = Tokens.read(d, "preview", d.s("previewId"));
                publish(d, data.getInt("id"));
                return status("PUBLISHED");
            case "milestones.save":
                int tier = Integer.parseInt(d.s("tier"));
                check(
                        tier >= 0
                                && tier < TIERS.length
                                && d.id("criteriaThreshold") == new int[] {1, 5, 10, 20}[tier]);
                check(Set.of("0", "1").contains(d.s("branch")));
                d.update(
                        """
INSERT Achievements(CreatedBy,Code,Name,Description,Tier,BranchType,CriteriaThreshold,RewardCoins,BadgeIconUrl,IsActive,DailyBonus)
VALUES(?,?,?,?,?,?,?,?,?,0,?)
""",
                        d.uid,
                        d.required("code", 50),
                        d.required("name", 100),
                        d.s("description"),
                        TIERS[tier],
                        d.s("branch").equals("1") ? "PAID_EVENT" : "FREE_EVENT",
                        d.id("criteriaThreshold"),
                        Integer.parseInt(d.s("rewardCoins")),
                        d.s("badgeIconUrl"),
                        new int[] {1, 2, 3, 5}[tier]);
                return status("SAVED");
            case "offers.create":
                var redeemUntilDay = LocalDate.parse(d.s("expiryDate"));
                var expires = redeemUntilDay.plusDays(1).atStartOfDay().minusHours(7);
                var validFromUtc = now();
                if (!d.s("validFrom").isEmpty()) {
                    var startDay = LocalDate.parse(d.s("validFrom"));
                    if (startDay.isAfter(LocalDate.now(VN)))
                        validFromUtc = startDay.atStartOfDay().minusHours(7);
                    check(!startDay.isAfter(redeemUntilDay));
                }
                var discount = new BigDecimal(d.s("discountValue"));
                check(d.id("perUserLimit") <= d.id("stockQuantity") && expires.isAfter(now()));
                boolean host = "1".equals(d.s("voucherType"));
                check(
                        Set.of("0", "1").contains(d.s("voucherType"))
                                && discount.signum() > 0
                                && discount.scale() <= 2
                                && (!host || discount.compareTo(BigDecimal.valueOf(100)) <= 0));
                check(new BigDecimal(d.s("budget")).compareTo(discount) >= 0);
                String usageMode = d.s("usageMode");
                String usageMeta = null;
                if ("1".equals(usageMode)) {
                    int days = d.id("usageValidDays");
                    check(days >= 1 && days <= 365);
                    usageMeta = json("usageDays", days).toString();
                } else if (!d.s("usageExpiryDate").isEmpty()) {
                    var useUntilDay = LocalDate.parse(d.s("usageExpiryDate"));
                    check(!useUntilDay.isBefore(redeemUntilDay));
                    var useExpires = useUntilDay.plusDays(1).atStartOfDay().minusHours(7);
                    usageMeta =
                            json("useExpiresAt", useExpires.toString(), "useDate", useUntilDay.toString())
                                    .toString();
                }
                int offerId =
                        d.one(
                                        """
INSERT RewardItems(CreatedBy,Name,VoucherType,DiscountValue,MinOrderValue,CoinCost,StockQuantity,IsActive,ExpiresAt,MaxDiscount,Budget,PerUserLimit,ValidFrom)
OUTPUT INSERTED.RewardItemID id
VALUES(?,?,?,?,?,?,?,0,?,?,?,?,?)
""",
                                        d.uid,
                                        d.required("name", 120),
                                        host ? "COMMISSION_DISCOUNT" : "TICKET_DISCOUNT",
                                        discount,
                                        new BigDecimal(d.s("minOrderValue")),
                                        d.id("coinCost"),
                                        d.id("stockQuantity"),
                                        expires,
                                        discount,
                                        new BigDecimal(d.s("budget")),
                                        d.id("perUserLimit"),
                                        validFromUtc)
                                .getInt("id");
                if (usageMeta != null)
                    d.update(
                            "INSERT AuditLogs(ActorID,ActionType,TargetEntity,TargetID,Details)"
                                    + " VALUES(NULLIF(?,0),'OFFER_TERMS','RewardItems',?,?)",
                            d.uid,
                            offerId,
                            usageMeta);
                return status("CREATED");
            default:
                throw new IllegalArgumentException();
        }
    }

    static JsonValue handle(Db d, String op) throws Exception {
        if (op.equals("rewards.invalidateAttendance")) {
            d.allow("ADMIN");
            int ticket = d.id("ticketId");
            int holder =
                    d.one(
                                    "SELECT AttendeeID uid FROM Tickets WITH(UPDLOCK) WHERE"
                                            + " TicketID=? AND AdmissionStatus='ADMITTED'",
                                    ticket)
                            .getInt("uid");
            if (!d.one(
                            "SELECT LogID id FROM AuditLogs WHERE TargetEntity='Tickets' AND"
                                    + " ActionType='FRAUD' AND TargetID=?",
                            ticket)
                    .isEmpty()) return status("RECORDED");
            d.update(
                    "INSERT AuditLogs(ActorID,ActionType,TargetEntity,TargetID,Details)"
                            + " VALUES(?,'FRAUD','Tickets',?,?)",
                    d.uid,
                    ticket,
                    d.required("reason", 300));
            d.update(
                    "UPDATE EventReviews SET HiddenReason='Invalid attendance' WHERE TicketID=?",
                    ticket);
            var actor = new Db(d.connection, d.input, holder, "MEMBER");
            Booking.wallet(d, holder);
            for (var tier : progress(actor).getValuesAs(JsonObject.class)) {
                if (!tier.getBoolean("earned") || tier.getInt("count") >= tier.getInt("target"))
                    continue;
                int award = tier.getInt("id");
                var original =
                        d.one(
                                "SELECT Amount-DebtDelta credit FROM CoinLedger WHERE UserID=? AND"
                                        + " RefType='ACHIEVEMENT' AND AchievementID=?",
                                holder,
                                award);
                int amount = original.getInt("credit");
                int balance =
                        d.one("SELECT CoinBalance balance FROM Users WHERE UserID=?", holder)
                                .getInt("balance");
                int take = Math.min(amount, balance);
                d.update(
                        "UPDATE Users SET CoinBalance-=?,CoinDebt+=? WHERE UserID=?",
                        take,
                        amount - take,
                        holder);
                d.update(
                        "INSERT"
                            + " CoinLedger(UserID,RefType,RewardKey,Amount,BalanceAfter,Description,LocalDay,AchievementID,DebtDelta)"
                            + " VALUES(?,'REVERSAL',?,?,?,'Invalid attendance',?,?,?)",
                        holder,
                        "REVERSE:" + award,
                        -take,
                        balance - take,
                        LocalDate.now(VN),
                        award,
                        amount - take);
            }
            return status("RECORDED");
        }
        if (!d.role.equals("MEMBER")) return configure(d, op);
        long receivedAt = System.currentTimeMillis();
        LocalDate day = LocalDate.now(VN);
        var member =
                d.one(
                        "SELECT CoinBalance balance,CoinDebt debt FROM Users WITH(UPDLOCK) WHERE"
                                + " UserID=?",
                        d.uid);
        var policy = d.policy();
        int daily = number(policy, "dailyCheckinCoins", 10),
                cap = number(policy, "maxMiniGameRewardPerPlay", 10);
        var played =
                d.rows(
                        "SELECT RewardKey k FROM CoinLedger WHERE UserID=? AND LocalDay=?",
                        d.uid,
                        day);
        Set<String> keys = new HashSet<>();
        for (var item : played.getValuesAs(JsonObject.class)) keys.add(item.getString("k"));
        if (op.equals("rewards.progress")) return progress(d);
        if (op.equals("rewards.daily")) {
            if (keys.contains("DAILY:" + day)) return status("ALREADY_CLAIMED");
            int earned = post(d, day, "DAILY_CHECKIN", "DAILY:" + day, daily, null, null, null);
            return json("status", "CLAIMED", "coins", earned, "balance", member.getInt("balance") + earned);
        }
        if (op.equals("rewards.inventory")) {
            var dates =
                    d.rows(
                            "SELECT LocalDay dayKey FROM CoinLedger WHERE UserID=? AND"
                                    + " RefType='DAILY_CHECKIN' ORDER BY LocalDay DESC",
                            d.uid);
            int streak = 0;
            LocalDate expected = keys.contains("DAILY:" + day) ? day : day.minusDays(1);
            for (var row : dates.getValuesAs(JsonObject.class)) {
                if (!row.getString("dayKey").equals(expected.toString())) break;
                streak++;
                expected = expected.minusDays(1);
            }
            var playedToday = Json.createArrayBuilder();
            for (String gKind : GAMES) {
                if (keys.contains(gKind + ":" + day)) playedToday.add(gKind);
            }
            int dailyBonus = 0;
            for (var tier : progress(d).getValuesAs(JsonObject.class)) {
                if (tier.getBoolean("earned"))
                    dailyBonus =
                            Math.max(
                                    dailyBonus,
                                    number(
                                            policy,
                                            "tier" + tier.getString("tier") + "BonusCoins",
                                            tier.getInt("bonus")));
            }
            return json(
                    "balance",
                    member.getInt("balance"),
                    "dailyClaimed",
                    keys.contains("DAILY:" + day),
                    "streak",
                    streak,
                    "dailyCheckinCoins",
                    daily,
                    "maxMiniGameRewardPerPlay",
                    cap,
                    "dailyBonus",
                    dailyBonus,
                    "playedToday",
                    playedToday.build(),
                    "wheelSegments",
                    parse(d.one(
                                    "SELECT TOP 1 ContentJson content FROM MiniGameConfigs"
                                            + " WHERE GameType='LUCKY_WHEEL' AND IsActive=1"
                                            + " AND EventID IS NULL ORDER BY GameID DESC")
                            .getString("content", "{}")).getJsonArray("segments"),
                    "games",
                    d.rows(
                            "SELECT DISTINCT GameType kind FROM MiniGameConfigs WHERE IsActive=1"
                                    + " AND EventID IS NULL"),
                    "activeGames",
                    d.rows(
                            """
SELECT GameID id,GameType kind,COALESCE(NULLIF(PromptIdea,''),Title) topic,MaxRewardCoins cap
FROM MiniGameConfigs WHERE IsActive=1 AND EventID IS NULL ORDER BY GameID DESC
"""),
                    "offers",
                    d.rows(
                            """
SELECT r.RewardItemID id,r.Name name,r.CoinCost cost,r.StockQuantity stock,r.ValidFrom validFrom,
r.ExpiresAt expiresAt,r.RewardItemID version,
JSON_VALUE(CASE WHEN ISJSON(u.Details)=1 THEN u.Details END,'$.useDate') useDate,
TRY_CAST(JSON_VALUE(CASE WHEN ISJSON(u.Details)=1 THEN u.Details END,'$.usageDays') AS int) usageDays,
IIF(r.VoucherType='TICKET_DISCOUNT','TICKET','HOST_FEE') type,
CONCAT(r.DiscountValue,IIF(r.VoucherType='TICKET_DISCOUNT',' USD off',' points off'),', minimum USD ',r.MinOrderValue) terms
FROM RewardItems r
OUTER APPLY(SELECT TOP 1 Details FROM AuditLogs WHERE TargetEntity='RewardItems' AND TargetID=r.RewardItemID AND ActionType='OFFER_TERMS' ORDER BY LogID DESC) u
WHERE r.IsActive=1 AND r.ValidFrom<=GETUTCDATE() AND r.ExpiresAt>GETUTCDATE()
AND r.Budget>=r.MaxDiscount AND (SELECT COUNT(*) FROM UserVouchers WHERE UserID=? AND RewardItemID=r.RewardItemID)<r.PerUserLimit
""",
                            d.uid),
                    "vouchers",
                    d.rows(
                            """
SELECT v.UserVoucherID id,v.VoucherCode code,r.Name name,v.ExpiresAt expiresAt,v.ValueAtIssue value,
IIF(r.VoucherType='TICKET_DISCOUNT','TICKET','HOST_FEE') type,
CASE WHEN v.Status='UNUSED' AND v.ExpiresAt<=GETUTCDATE() THEN 'EXPIRED' WHEN v.Status='RESERVED' THEN 'ON_HOLD' ELSE v.Status END status
FROM UserVouchers v JOIN RewardItems r ON r.RewardItemID=v.RewardItemID WHERE v.UserID=?
""",
                            d.uid));
        }
        if (op.equals("rewards.redeem")) {
            String key = "VOUCHER:" + UUID.fromString(d.s("requestId"));
            var prior =
                    d.one(
                            "SELECT v.RewardItemID offer,-l.Amount cost,v.VoucherCode code FROM"
                                    + " CoinLedger l JOIN UserVouchers v ON"
                                    + " l.UserVoucherID=v.UserVoucherID WHERE l.UserID=? AND"
                                    + " l.RewardKey=?",
                            d.uid,
                            key);
            if (!prior.isEmpty()) {
                check(
                        prior.getInt("offer") == d.id("offerId")
                                && prior.getInt("cost") == d.id("expectedCost"));
                return json("status", "REDEEMED", "code", prior.getString("code"));
            }
            check(member.getInt("debt") == 0);
            int cost = d.id("expectedCost"), offer = d.id("offerId");
            if (member.getInt("balance") < cost) return status("INSUFFICIENT_COINS");
            int changed =
                    d.update(
                            """
UPDATE r SET Budget-=MaxDiscount,StockQuantity-=1 FROM RewardItems r
WHERE RewardItemID=? AND IsActive=1 AND ValidFrom<=GETUTCDATE() AND ExpiresAt>GETUTCDATE()
AND StockQuantity>0 AND CoinCost=? AND Budget>=MaxDiscount AND
(SELECT COUNT(*) FROM UserVouchers WHERE UserID=? AND RewardItemID=r.RewardItemID)<PerUserLimit
""",
                            offer,
                            cost,
                            d.uid);
            if (changed == 0) return status("OUT_OF_STOCK");
            LocalDateTime customExpiry = null;
            var metaRow =
                    d.one(
                            "SELECT TOP 1 Details details FROM AuditLogs WHERE"
                                + " TargetEntity='RewardItems' AND TargetID=? AND"
                                + " ActionType='OFFER_TERMS' ORDER BY LogID DESC",
                            offer);
            if (!metaRow.isEmpty() && !str(metaRow, "details").isEmpty()) {
                var meta = parse(metaRow.getString("details"));
                if (meta.containsKey("usageDays")) {
                    int days = meta.getInt("usageDays");
                    if (days >= 1 && days <= 365) customExpiry = now().plusDays(days);
                } else if (meta.containsKey("useExpiresAt")) {
                    customExpiry = LocalDateTime.parse(meta.getString("useExpiresAt"));
                }
            }
            String code = UUID.randomUUID().toString();
            int id =
                    d.one(
                                    """
INSERT UserVouchers(UserID,RewardItemID,VoucherCode,ExpiresAt,ValueAtIssue,AllocatedUSD)
OUTPUT INSERTED.UserVoucherID id SELECT ?,RewardItemID,?,COALESCE(?,ExpiresAt),DiscountValue,MaxDiscount FROM RewardItems WHERE RewardItemID=?
""",
                                    d.uid,
                                    code,
                                    customExpiry,
                                    offer)
                            .getInt("id");
            post(d, day, "VOUCHER_REDEEM", key, -cost, null, id, null);
            return json("status", "REDEEMED", "code", code);
        }
        boolean start = op.equals("games.start");
        boolean answer = op.equals("games.answer"), checkWord = op.equals("games.checkWord");
        check(start || answer || checkWord || op.equals("games.finish"));
        JsonObject ticket = JsonValue.EMPTY_JSON_OBJECT;
        if (!start) {
            try {
                ticket = Tokens.read(d, "game", d.s("roundId"));
            } catch (IllegalArgumentException ex) {
                return status("EXPIRED");
            }
        }
        String requestedKind = start ? switch (d.s("game")) {
            case "WHEEL" -> GAMES[0];
            case "TRIVIA" -> GAMES[1];
            case "CROSSWORD" -> GAMES[2];
            default -> throw new IllegalArgumentException();
        } : "";
        int id = start ? d.s("gameId").isEmpty() ? 0 : d.id("gameId") : ticket.getInt("id");
        var state = JsonValue.EMPTY_JSON_OBJECT;
        if (requestedKind.equals(GAMES[1]) || ticket.containsKey("step")) {
            if (keys.contains(GAMES[1] + ":" + day)) return status("LIMIT_REACHED");
            state = QuizRound.current(d, day, start);
            if (start && !state.isEmpty()) id = state.getInt("id");
        }
        String sql = "SELECT TOP 1 GameID id,GameType kind,ContentJson content,MaxRewardCoins cap"
                + " FROM MiniGameConfigs WHERE IsActive=1 AND EventID IS NULL AND ";
        var row = id > 0 ? d.one(sql + "GameID=?", id)
                         : d.one(sql + "GameType=? ORDER BY GameID DESC", requestedKind);
        if (row.isEmpty()) return status("UNPUBLISHED");
        String kind = row.getString("kind"), key = kind + ":" + day;
        check(!start || kind.equals(requestedKind));
        if (keys.contains(key)) return status("LIMIT_REACHED");
        id = row.getInt("id");
        var content = parse(row.getString("content"));
        var questions = content.getJsonArray("questions");
        var segments = content.getJsonArray("segments");
        int max = Math.min(cap, row.getInt("cap"));
        int index = 0, coins = 0, correct = 0;
        String outcome = "COMPLETE";
        if (kind.equals(GAMES[1])) {
            if (start && state.isEmpty()) {
                return QuizRound.present(d, QuizRound.next(d, id, 0), questions, max, false);
            }
            if (!start && (state.isEmpty() || !ticket.containsKey("step")
                    || ticket.getInt("step") != state.getInt("step") || id != state.getInt("id")))
                return status("STALE");
            boolean timedOut = receivedAt >= state.getJsonNumber("deadline").longValue();
            correct = state.getInt("correct");
            if (!timedOut) {
                if (start || (answer && !d.input.containsKey("choice")))
                    return QuizRound.present(d, state, questions, max, false);
                int choice;
                if (answer) {
                    choice = d.range("choice", 0, 3);
                } else {
                    // Older clients may still finish a one-question deck in a single submission.
                    check(op.equals("games.finish") && questions.size() == 1);
                    var answers = d.input.getJsonArray("answers");
                    check(answers != null && answers.size() == 1);
                    choice = Integer.parseInt(answers.getString(0));
                    check(choice >= 0 && choice < 4);
                }
                if (Integer.toString(choice).equals(str(questions.getJsonObject(correct), "correct"))) {
                    correct++;
                    if (correct < questions.size())
                        return QuizRound.present(d, QuizRound.next(d, id, correct), questions, max, true);
                } else {
                    outcome = "INCORRECT";
                }
            } else {
                outcome = "TIMEOUT";
            }
            d.audit("QUIZ_ENDED", "MiniGameConfigs", id);
            coins = max * correct / questions.size();
        } else if (start) {
            var clean = Json.createArrayBuilder();
            if (questions != null)
                for (var q : questions.getValuesAs(JsonObject.class))
                    clean.add(Json.createObjectBuilder(q).remove("answer").remove("correct"));
            return json(
                    "roundId", Tokens.issue(d, "game", json("id", id)),
                    "questions", clean.build(), "segments", segments, "cap", max);
        } else if (checkWord && kind.equals(GAMES[2])) {
            var word = questions.getJsonObject(d.range("word", 0, questions.size() - 1));
            String value = d.required("value", 25);
            check(value.length() == word.getInt("length"));
            return json("status", "CHECKED", "matches", value.equalsIgnoreCase(str(word, "correct")));
        } else if (!op.equals("games.finish")) {
            throw new IllegalArgumentException();
        } else if (kind.equals(GAMES[0])) {
            int roll = Identity.RANDOM.nextInt(10000);
            while ((roll -= segments.getJsonObject(index).getInt("basisPoints")) >= 0) index++;
            coins = Math.min(max, segments.getJsonObject(index).getInt("coinReward"));
        } else {
            var answers = d.input.getJsonArray("answers");
            check(answers != null && answers.size() == questions.size());
            for (int i = 0; i < answers.size(); i++) {
                var q = questions.getJsonObject(i);
                if (answers.getString(i).equalsIgnoreCase(str(q, "correct"))) correct++;
            }
            coins = max * correct / questions.size();
        }
        int earned = post(d, day, "MINI_GAME", key, coins, id, null, null);
        if (!keys.contains("BONUS:" + day)) {
            int bonus = 0;
            for (var tier : progress(d).getValuesAs(JsonObject.class))
                if (tier.getBoolean("earned"))
                    bonus =
                            Math.max(
                                    bonus,
                                    number(
                                            policy,
                                            "tier" + tier.getString("tier") + "BonusCoins",
                                            tier.getInt("bonus")));
            if (bonus > 0)
                earned += post(d, day, "DAILY_BONUS", "BONUS:" + day, bonus, id, null, null);
        }
        return json(
                "status",
                "FINISHED",
                "coins",
                earned,
                "baseCoins",
                coins,
                "balance",
                member.getInt("balance") + earned,
                "outcome",
                outcome,
                "correctCount",
                correct,
                "total",
                questions == null ? 0 : questions.size(),
                "cap",
                max,
                "segmentIndex",
                index,
                "summary",
                kind.equals(GAMES[0])
                        ? segments.getJsonObject(index).getString("label")
                        : correct + " of " + questions.size() + " correct");
    }
}
