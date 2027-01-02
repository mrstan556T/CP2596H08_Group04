package com.concordia.ejb;

import static com.concordia.ejb.Db.*;

import jakarta.json.*;

import java.nio.file.*;
import java.sql.*;
import java.time.*;
import java.util.*;

/** Local SQL Server only. Uses a generated temporary database and test-only DDL. */
class Integration {
    static Connection conn;

    static int create(Db db, String role) throws Exception {
        String user = "u" + UUID.randomUUID();
        String hash = "disabled";
        return db.one(
                        "INSERT"
                            + " Users(Email,Username,FullName,PasswordHash,AccountStatus,EmailVerifiedAt,Role,HostVerificationStatus)"
                            + " OUTPUT INSERTED.UserID id"
                            + " VALUES(?,?,?,?,'ACTIVE',GETUTCDATE(),?,'VERIFIED')",
                        user + "@example.invalid",
                        user,
                        user,
                        hash,
                        role)
                .getInt("id");
    }

    static JsonValue run(Db actor, String op, Object... pairs) throws Exception {

        var d = new Db(actor.connection, json(pairs), actor.uid, actor.role);
        var u = d.one("SELECT " + Identity.FIELDS + " FROM Users WHERE UserID=?", d.uid);
        var res =
                switch (op.split("[.]")[0]) {
                    case "catalog" -> Events.catalog(d);
                    case "events", "hosting", "moderation", "categories" -> Events.handle(d, op, u);
                    case "wallet", "tickets", "registration" -> Booking.handle(d, op, u);
                    case "games", "rewards", "milestones", "offers" -> Rewards.handle(d, op);
                    default -> Accounts.handle(d, op, u);
                };

        return res;
    }

    static void denied(Db actor, String op, Object... pairs) throws Exception {
        var save = actor.connection.setSavepoint();
        try {
            run(actor, op, pairs);
            throw new AssertionError("Expected refusal: " + op);
        } catch (IllegalArgumentException | SecurityException | Unavailable expected) {
        } finally {
            actor.connection.rollback(save);
        }
    }

    static void ticketWallet(Db member, Db outsider, int ticketId) throws Exception {
        var save = conn.setSavepoint();
        try {
            member.update("""
INSERT INTO Tickets (EventID, BookingID, AttendeeID, AdmissionStatus)
SELECT t.EventID, t.BookingID, t.AttendeeID, 'VOID'
FROM Tickets t CROSS JOIN (SELECT TOP (200) object_id FROM sys.all_objects) n
WHERE t.TicketID=?
""", ticketId);
            var seen = new HashSet<Integer>();
            int before = 0;
            do {
                var page = (before == 0
                        ? run(member, "tickets.list", "period", "ALL", "view", "summary")
                        : run(member, "tickets.list", "period", "ALL", "view", "summary", "beforeId", before)).asJsonObject();
                var items = page.getJsonArray("items");
                check(items.size() <= 100);
                for (var item : items.getValuesAs(JsonObject.class)) {
                    check(!item.containsKey("code") && seen.add(item.getInt("id")));
                    if (item.getInt("id") == ticketId) check(item.getBoolean("hasQr"));
                }
                before = page.getInt("nextBeforeId", 0);
            } while (before != 0);
            check(seen.size() >= 201 && seen.contains(ticketId));
            var detail = run(member, "tickets.list", "period", "ALL", "ticketId", ticketId).asJsonArray();
            check(detail.size() == 1 && detail.getJsonObject(0).containsKey("code"));
            check(run(outsider, "tickets.list", "period", "ALL", "ticketId", ticketId).asJsonArray().isEmpty());
            denied(member, "tickets.list", "period", "ALL", "view", "summary", "beforeId", -1);
        } finally {
            conn.rollback(save);
        }
    }

    static void race(String url) throws Exception {
        var seed = new Db(conn, json(), 0, "");
        int host = create(seed, "MEMBER"), mod = create(seed, "MODERATOR");
        var h = new Db(conn, json(), host, "MEMBER");
        var manager = new Db(conn, json(), mod, "MODERATOR");
        run(manager, "categories.save", "name", "Race");
        int cat =
                seed.one("SELECT CategoryID id FROM EventCategories WHERE CategoryName='Race'")
                        .getInt("id");
        var start = OffsetDateTime.now(ZoneOffset.UTC).plusDays(2);
        int id =
                run(
                                h,
                                "events.submit",
                                "event",
                                json(
                                                "categoryId",
                                                cat,
                                                "startDate",
                                                start,
                                                "endDate",
                                                start.plusHours(1),
                                                "maxCapacity",
                                                1,
                                                "checkinStart",
                                                start.minusDays(3),
                                                "title",
                                                "Race",
                                                "description",
                                                "Race",
                                                "venue",
                                                "Hall",
                                                "hideVenue",
                                                false,
                                                "ticketPrice",
                                                50,
                                                "pricingType",
                                                "PAID",
                                                "requiresApproval",
                                                false,
                                                "waitlistEnabled",
                                                false)
                                        .toString())
                        .asJsonObject()
                        .getInt("id");
        run(
                manager,
                "moderation.decide",
                "eventId",
                id,
                "version",
                1,
                "decision",
                "APPROVE",
                "reason",
                "reviewed");
        var buyers = new HashMap<Integer, String>();
        for (int i = 0; i < 100; i++) {
            int uid = create(seed, "MEMBER");
            var m = new Db(conn, json(), uid, "MEMBER");
            run(m, "wallet.deposit", "requestKey", UUID.randomUUID(), "amountCents", 5000);
            buyers.put(
                    uid,
                    run(m, "registration.quote", "eventId", id).asJsonObject().getString("id"));
        }
        conn.commit();
        try (var pool = java.util.concurrent.Executors.newFixedThreadPool(16)) {
            var queue = new ArrayList<java.util.concurrent.Future<String>>();
            var gate = new java.util.concurrent.CountDownLatch(1);
            for (var buyer : buyers.entrySet())
                queue.add(
                        pool.submit(
                                () -> {
                                    gate.await();
                                    try (var c = DriverManager.getConnection(url)) {
                                        c.setAutoCommit(false);
                                        try {
                                            var result =
                                                    run(
                                                            new Db(
                                                                    c,
                                                                    json(),
                                                                    buyer.getKey(),
                                                                    "MEMBER"),
                                                            "registration.confirm",
                                                            "quoteId",
                                                            buyer.getValue(),
                                                            "requestKey",
                                                            UUID.randomUUID());
                                            c.commit();
                                            return result.asJsonObject().getString("status");
                                        } finally {
                                            c.rollback();
                                        }
                                    }
                                }));
            gate.countDown();
            int ok = 0;
            for (var entry : queue) {
                String result = entry.get();
                if (result.equals("CONFIRMED")) ok++;
                else check(result.equals("SOLD_OUT"));
            }
            check(ok == 1);
            check(
                    seed.one(
                                            "SELECT COUNT(*) n FROM MoneyOperations WHERE"
                                                    + " OperationType='TICKET_PAY'")
                                    .getInt("n")
                            == 1);
            check(seed.one("SELECT COUNT(*) n FROM Tickets WHERE EventID=?", id).getInt("n") == 1);
            System.out.println("CHECK 100 buyers, one seat, one debit");
        }
    }

    static int notices(Db user, int event, String pattern) throws Exception {
        return user.one(
                        """
SELECT COUNT(*) n FROM Notifications WHERE UserID=? AND EventID=? AND Channel='IN_APP'
 AND SentAt IS NOT NULL AND DeliveryKey LIKE ?
""",
                        user.uid,
                        event,
                        pattern)
                .getInt("n");
    }

    static void reminders(Db member, int event, boolean on) throws Exception {
        run(member, "favorites.save", "id", event, "saved", true);
        run(
                member,
                "notifications.preferences.save",
                "eventId",
                event,
                "day",
                on,
                "hour",
                on,
                "low",
                on,
                "reopen",
                on);
    }

    static void checkFavorites(
            Db seed, Db h, Db mod, Db buyer, Db holder, int group, JsonObject template)
            throws Exception {
        var original = conn.setSavepoint();
        try {
            var watcher = new Db(conn, json(), create(seed, "MEMBER"), "MEMBER");
            var future = OffsetDateTime.now(ZoneOffset.UTC).plusHours(26);
            int id =
                    run(
                                    h,
                                    "events.submit",
                                    "event",
                                    Json.createObjectBuilder(template)
                                            .add("title", "Alerts")
                                            .add("requiresApproval", false)
                                            .add("maxCapacity", 10)
                                            .add("startDate", future.toString())
                                            .add("endDate", future.plusHours(2).toString())
                                            .build()
                                            .toString())
                            .asJsonObject()
                            .getInt("id");
            reminders(watcher, id, true);
            reminders(watcher, group, false);
            reminders(holder, id, false);
            reminders(buyer, group, false);
            reminders(holder, group, false);
            denied(h, "notifications.preferences.save", "eventId", id, "low", true);
            check(
                    run(watcher, "notifications.preferences", "eventId", id)
                            .asJsonObject()
                            .getBoolean("low"));
            check(
                    !run(watcher, "notifications.preferences", "eventId", group)
                            .asJsonObject()
                            .getBoolean("low"));
            check(
                    seed.one("SELECT COUNT(*) n FROM AuditLogs WHERE ActionType='REMINDERS'")
                                    .getInt("n")
                            == 0);
            QtMaintenance.sweep(seed);
            check(notices(watcher, id, "favorite:%") == 0);
            check(notices(watcher, group, "favorite:%") == 0);
            System.out.println("CHECK UC04 per-event isolation, no early notices PASS");

            for (int hours : new int[] {24, 1}) {
                seed.update(
                        """
UPDATE Events SET StartDate=DATEADD(hour,?,SYSUTCDATETIME()),SalesCloseAt=DATEADD(hour,?,SYSUTCDATETIME()),
CheckInOpensAt=SYSUTCDATETIME() WHERE EventID=?
""",
                        hours,
                        hours,
                        id);
                QtMaintenance.sweep(seed);
                QtMaintenance.sweep(seed);
                var inbox = run(watcher, "notifications.list").asJsonArray();
                check(
                        inbox.getValuesAs(JsonObject.class).stream()
                                        .filter(
                                                item ->
                                                        item.getInt("eventId", 0) == id
                                                                && item.getString("message")
                                                                        .contains(
                                                                                hours == 24
                                                                                        ? "24 hours"
                                                                                        : "one hour"))
                                        .count()
                                == 1);
                check(notices(watcher, id, "favorite:%:" + hours + "h:%") == 1);
                check(notices(watcher, id, "favorite:%") == (hours == 24 ? 1 : 2));
                check(notices(holder, id, "favorite:%") == 0);
                System.out.println("CHECK UC04 " + hours + "h persisted once PASS");
            }
            Db last = null;
            for (int i = 1; i <= 10; i++) {
                last = new Db(conn, json(), create(seed, "MEMBER"), "MEMBER");
                var quote = run(last, "registration.quote", "eventId", id).asJsonObject();
                run(
                        last,
                        "registration.confirm",
                        "quoteId",
                        quote.getString("id"),
                        "requestKey",
                        UUID.randomUUID());
                check(notices(watcher, id, "favorite:%:low:%") == (i < 9 ? 0 : 1));
            }
            check(notices(holder, id, "favorite:%") == 0);
            System.out.println("CHECK UC04 10 percent left, not 20 percent or sold out PASS");

            var full = conn.setSavepoint();
            run(
                    h,
                    "hosting.proposeChange",
                    "eventId",
                    id,
                    "version",
                    1,
                    "venue",
                    "Larger venue",
                    "startDate",
                    future,
                    "endDate",
                    future.plusHours(2),
                    "checkinStart",
                    future.minusHours(1),
                    "checkinEnd",
                    future.plusHours(2),
                    "maxCapacity",
                    12);
            run(
                    mod,
                    "moderation.decide",
                    "eventId",
                    id,
                    "version",
                    2,
                    "decision",
                    "APPROVE",
                    "reason",
                    "more room");
            check(notices(watcher, id, "reopen:%") == 1 && notices(holder, id, "reopen:%") == 0);
            conn.rollback(full);
            check(notices(watcher, id, "reopen:%") == 0);
            System.out.println("CHECK UC04 approved capacity increase and rollback PASS");
            var removed = new Db(conn, json(), create(seed, "MEMBER"), "MEMBER");
            reminders(removed, id, true);
            run(removed, "favorites.save", "id", id, "saved", false);
            denied(removed, "notifications.preferences.save", "eventId", id, "reopen", true);
            int ticket =
                    seed.one(
                                    "SELECT TicketID id FROM Tickets WHERE EventID=? AND"
                                            + " AttendeeID=?",
                                    id,
                                    last.uid)
                            .getInt("id");
            run(last, "tickets.cancel", "ticketId", ticket, "version", 1);
            QtMaintenance.sweep(seed);
            check(notices(watcher, id, "reopen:%") == 1);
            check(notices(holder, id, "reopen:%") == 0 && notices(removed, id, "%") == 0);
            check(notices(watcher, id, "favorite:%:low:%") == 1);
            check(
                    seed.one(
                                            "SELECT COUNT(*) n FROM Tickets WHERE EventID=? AND"
                                                    + " AdmissionStatus='VALID'",
                                            id)
                                    .getInt("n")
                            == 9);
            System.out.println(
                    "CHECK UC04 reopened, no reservation, removed and muted excluded PASS");

            var later = future.plusDays(1);
            run(
                    h,
                    "hosting.proposeChange",
                    "eventId",
                    group,
                    "version",
                    1,
                    "venue",
                    "Updated",
                    "startDate",
                    later,
                    "endDate",
                    later.plusHours(2),
                    "checkinStart",
                    later.minusHours(1),
                    "checkinEnd",
                    later.plusHours(2),
                    "maxCapacity",
                    3);
            run(
                    mod,
                    "moderation.decide",
                    "eventId",
                    group,
                    "version",
                    2,
                    "decision",
                    "APPROVE",
                    "reason",
                    "reviewed");
            for (Db recipient : List.of(buyer, holder))
                check(notices(recipient, group, "schedule:%:3:%") == 1);
            check(notices(watcher, group, "schedule:%") == 0);
            System.out.println("CHECK UC04 schedule change when muted, buyer and holder PASS");
            run(h, "hosting.cancel", "eventId", group, "version", 3, "reason", "closed");
            for (Db recipient : List.of(buyer, holder)) {
                check(notices(recipient, group, "schedule:%:4:%") == 1);
                var messages =
                        run(recipient, "notifications.list")
                                .asJsonArray()
                                .getValuesAs(JsonObject.class)
                                .stream()
                                .filter(item -> item.getInt("eventId", 0) == group)
                                .map(item -> item.getString("message"))
                                .toList();
                check(messages.stream().anyMatch(v -> v.startsWith("Event cancelled")));
                check(messages.stream().anyMatch(v -> v.startsWith("Event schedule")));
                check(notices(recipient, group, "favorite:%") == 0);
                check(
                        seed.one(
                                                "SELECT COUNT(*) n FROM Notifications WHERE"
                                                    + " EventID=? AND UserID=? AND Channel='EMAIL'"
                                                    + " AND DeliveryKey LIKE 'schedule:%' AND"
                                                    + " SentAt IS NULL",
                                                group, recipient.uid)
                                        .getInt("n")
                                == 2);
            }
            check(notices(watcher, group, "schedule:%") == 0);
            System.out.println("CHECK UC04 cancellation when muted, buyer and holder PASS");
        } finally {
            conn.rollback(original);
        }
    }

    static void suite() throws Exception {
        var seed = new Db(conn, json(), 0, "");
        var m = new Db(conn, json(), create(seed, "MEMBER"), "MEMBER");
        var h = new Db(conn, json(), create(seed, "MEMBER"), "MEMBER");
        var mod = new Db(conn, json(), create(seed, "MODERATOR"), "MODERATOR");
        int staff = create(seed, "PLATFORM_MANAGEMENT");
        var a = new Db(conn, json(), staff, "ADMIN");
        var secret = UUID.randomUUID() + "Aa1";
        seed.update(
                "UPDATE Users SET PasswordHash=? WHERE UserID=?",
                Identity.password(secret, null),
                m.uid);
        var login =
                json(
                        "email",
                        seed.one("SELECT Email email FROM Users WHERE UserID=?", m.uid)
                                .getString("email"),
                        "currentPassword",
                        secret);
        check(
                Identity.auth(new Db(conn, login, 0, ""), "auth.login", json())
                        .getString("status")
                        .equals("AUTHENTICATED"));
        String token = UUID.randomUUID().toString();
        String digits = "" + (100000 + Identity.RANDOM.nextInt(900000));
        seed.update(
                "INSERT AuthChallenges(UserID,Purpose,CodeHash,ContextHash,ExpiresAt)"
                        + " VALUES(?,'LOGIN',?,?,DATEADD(minute,10,GETUTCDATE()))",
                staff,
                Identity.digest(token + digits),
                Identity.digest(token));
        var otp = new Db(conn, json("challengeId", token, "otp", digits), 0, "");
        check(Identity.auth(otp, "auth.verifyOtp", json()).getString("role").equals("ADMIN"));
        check(Identity.auth(otp, "auth.verifyOtp", json()).getString("status").equals("INVALID"));
        run(mod, "categories.save", "name", "Test");
        var row = ((JsonObject) run(m, "catalog.list")).getJsonArray("categories").getJsonObject(0);
        var start = OffsetDateTime.now(ZoneOffset.UTC).plusHours(1);
        for (int price : new int[] {0, 20}) {
            var e =
                    json(
                            "categoryId",
                            row.getString("id"),
                            "startDate",
                            start,
                            "endDate",
                            start.plusHours(2),
                            "checkinStart",
                            start.minusHours(2),
                            "title",
                            "check",
                            "venue",
                            "test venue",
                            "maxCapacity",
                            5,
                            "description",
                            "check",
                            "ticketPrice",
                            price,
                            "pricingType",
                            price == 0 ? "FREE" : "PAID",
                            "hideVenue",
                            true,
                            "requiresApproval",
                            false,
                            "waitlistEnabled",
                            false);
            String submission = "100-200-300-" + price;
            int id =
                    run(h, "events.submit", "submissionId", submission, "event", e.toString())
                            .asJsonObject()
                            .getInt("id");
            check(
                    id
                            == run(
                                            h,
                                            "events.submit",
                                            "submissionId",
                                            submission,
                                            "event",
                                            e.toString())
                                    .asJsonObject()
                                    .getInt("id"));
            if (price > 0) {
                run(
                        mod,
                        "moderation.decide",
                        "eventId",
                        id,
                        "version",
                        1,
                        "decision",
                        "APPROVE",
                        "reason",
                        "ok");
                run(m, "wallet.deposit", "requestKey", UUID.randomUUID(), "amountCents", 3000);
            }
            run(m, "catalog.list");
            run(m, "catalog.list");
            run(h, "hosting.list");
            run(mod, "moderation.list");
            run(m, "favorites.save", "id", id, "saved", true);
            var q = run(m, "registration.quote", "eventId", id).asJsonObject();
            String rk = UUID.randomUUID().toString();
            var first =
                    run(m, "registration.confirm", "quoteId", q.getString("id"), "requestKey", rk);
            check(
                    first.equals(
                            run(
                                    m,
                                    "registration.confirm",
                                    "quoteId",
                                    q.getString("id"),
                                    "requestKey",
                                    rk)));
            var ticket =
                    run(
                                    m,
                                    "tickets.list",
                                    "period",
                                    start.atZoneSameInstant(VN).toString().substring(0, 7))
                            .asJsonArray()
                            .getJsonObject(0);
            if (price == 0) {
                run(m, "events.venue", "eventId", id);
                check(ticket.getString("code").length() == 16);
                ticketWallet(m, h, ticket.getInt("id"));
                check(
                        run(h, "tickets.checkIn", "eventId", id, "code", ticket.getString("code"))
                                .asJsonObject()
                                .getString("status")
                                .equals("CHECKED_IN"));
                check(
                        run(h, "tickets.checkIn", "eventId", id, "code", ticket.getString("code"))
                                .asJsonObject()
                                .getString("status")
                                .equals("DUPLICATE"));
                run(h, "hosting.guests", "eventId", id);
                var checkpoint = conn.setSavepoint();
                denied(h, "hosting.cancel", "eventId", id, "version", 1, "reason", "incident");
                int ticketId = ticket.getInt("id");
                run(
                        h,
                        "hosting.undoEntry",
                        "eventId",
                        id,
                        "version",
                        1,
                        "ticketId",
                        ticketId,
                        "reason",
                        "correction");
                denied(h, "hosting.cancel", "eventId", id, "version", 1, "reason", "incident");
                denied(
                        h,
                        "tickets.checkIn",
                        "eventId",
                        id,
                        "ticketId",
                        ticketId,
                        "holderEmail",
                        "wrong@example.invalid");
                check(
                        run(
                                        h,
                                        "tickets.checkIn",
                                        "eventId",
                                        id,
                                        "ticketId",
                                        ticketId,
                                        "holderEmail",
                                        login.getString("email"))
                                .asJsonObject()
                                .getString("status")
                                .equals("CHECKED_IN"));
                seed.update(
                        "INSERT"
                            + " Achievements(CreatedBy,Code,Name,Description,Tier,BranchType,CriteriaThreshold,RewardCoins,IsActive,DailyBonus)"
                            + " VALUES(?,'FIRST','First','First','BRONZE','FREE_EVENT',1,20,1,1)",
                        mod.uid);
                seed.update(
                        "UPDATE Events SET"
                            + " SalesOpenAt=DATEADD(day,-3,GETUTCDATE()),SalesCloseAt=DATEADD(day,-2,GETUTCDATE()),StartDate=DATEADD(day,-1,GETUTCDATE()),CheckInOpensAt=DATEADD(day,-1,GETUTCDATE()),CheckInClosesAt=DATEADD(hour,-1,GETUTCDATE()),EndDate=DATEADD(minute,-2,GETUTCDATE())"
                            + " WHERE EventID=?",
                        id);
                run(h, "hosting.closeAttendance", "eventId", id, "version", 1);
                run(m, "reviews.submit", "ticketId", ticketId, "rating", 5, "comment", "Review");
                check(
                        run(h, "events.reviews", "eventId", id)
                                        .asJsonObject()
                                        .getJsonArray("reviews")
                                        .size()
                                == 1);
                seed.update("UPDATE Users SET CoinBalance=3 WHERE UserID=?", m.uid);
                for (int i = 0; i < 2; i++)
                    run(
                            a,
                            "rewards.invalidateAttendance",
                            "ticketId",
                            ticketId,
                            "reason",
                            "verified misconduct");
                check(
                        seed.one("SELECT CoinDebt debt FROM Users WHERE UserID=?", m.uid)
                                        .getInt("debt")
                                == 17);
                check(
                        run(h, "events.reviews", "eventId", id)
                                .asJsonObject()
                                .getJsonArray("reviews")
                                .isEmpty());
                run(m, "rewards.daily");
                check(
                        seed.one("SELECT CoinDebt debt FROM Users WHERE UserID=?", m.uid)
                                        .getInt("debt")
                                == 7);
                conn.rollback(checkpoint);
                System.out.println(
                        "CHECK attendance history, lookup, verified review, fraud reversal and coin"
                                + " debt");

            } else {
                run(
                        m,
                        "tickets.cancel",
                        "ticketId",
                        seed.one("SELECT TicketID id FROM Tickets WHERE EventID=?", id)
                                .getInt("id"),
                        "version",
                        2);
            }
        }
        run(m, "notifications.preferences.save", "day", true);
        check(run(m, "notifications.preferences").asJsonObject().getBoolean("day"));
        var opts =
                json(
                        "categoryId",
                        row.getString("id"),
                        "startDate",
                        start,
                        "endDate",
                        start.plusHours(2),
                        "terms",
                        "hello",
                        "title",
                        "approval",
                        "venue",
                        "test",
                        "maxCapacity",
                        1,
                        "description",
                        "text",
                        "ticketPrice",
                        0,
                        "pricingType",
                        "FREE",
                        "hideVenue",
                        true,
                        "requiresApproval",
                        true,
                        "waitlistEnabled",
                        false);
        var guest = new Db(conn, json(), create(seed, "MEMBER"), "MEMBER");
        var groupEvt =
                run(
                                h,
                                "events.submit",
                                "event",
                                Json.createObjectBuilder(opts)
                                        .add("maxCapacity", 3)
                                        .add("requiresApproval", false)
                                        .build()
                                        .toString())
                        .asJsonObject()
                        .getInt("id");
        var group = run(m, "registration.quote", "eventId", groupEvt).asJsonObject();
        var draft =
                run(
                                m,
                                "registration.invite",
                                "quoteId",
                                group.getString("id"),
                                "requestKey",
                                UUID.randomUUID(),
                                "emails",
                                Json.createArrayBuilder()
                                        .add(
                                                seed.one(
                                                                "SELECT Email email FROM Users"
                                                                        + " WHERE UserID=?",
                                                                guest.uid)
                                                        .getString("email"))
                                        .build())
                        .asJsonObject();
        int invitation =
                run(guest, "notifications.list")
                        .asJsonArray()
                        .getJsonObject(0)
                        .getInt("invitationId");
        run(guest, "registration.respond", "invitationId", invitation, "accept", true);
        var accepted =
                run(m, "registration.quote", "eventId", groupEvt, "draftId", draft.getString("id"))
                        .asJsonObject();
        run(
                m,
                "registration.confirm",
                "quoteId",
                accepted.getString("id"),
                "requestKey",
                UUID.randomUUID());
        checkFavorites(seed, h, mod, m, guest, groupEvt, opts);
        String memberEmail =
                seed.one("SELECT Email email FROM Users WHERE UserID=?", guest.uid)
                        .getString("email");
        run(
                h,
                "hosting.helperAccess",
                "eventId",
                groupEvt,
                "version",
                1,
                "email",
                memberEmail,
                "permission",
                "Grant");
        check(run(guest, "hosting.guests", "eventId", groupEvt).asJsonArray().size() == 2);
        run(h, "reports.authorizeExport", "view", "roster", "eventId", groupEvt);
        run(
                h,
                "hosting.helperAccess",
                "eventId",
                groupEvt,
                "version",
                1,
                "email",
                memberEmail,
                "permission",
                "Revoke");
        check(run(guest, "hosting.guests", "eventId", groupEvt).asJsonArray().isEmpty());
        seed.update(
                "UPDATE Events SET"
                    + " SalesOpenAt=DATEADD(day,-1,GETUTCDATE()),SalesCloseAt=DATEADD(hour,-3,GETUTCDATE()),StartDate=DATEADD(hour,-2,GETUTCDATE()),CheckInOpensAt=DATEADD(hour,-3,GETUTCDATE()),CheckInClosesAt=DATEADD(hour,-1,GETUTCDATE()),EndDate=DATEADD(minute,-2,GETUTCDATE())"
                    + " WHERE EventID=?",
                groupEvt);
        run(h, "hosting.closeAttendance", "eventId", groupEvt, "version", 1);
        run(m, "events.reviews", "eventId", groupEvt);
        for (String name :
                List.of(
                        "Sales and platform fees",
                        "Account growth",
                        "Account status",
                        "Wallet balances by status",
                        "Payout rate",
                        "Event activity",
                        "Disputes",
                        "Achievements",
                        "Favorites",
                        "Reward inventory",
                        "Games")) run(a, "records.list", "view", "report", "reportName", name);
        for (String name :
                List.of(
                        "Moderation",
                        "Dispute resolution",
                        "Rating distribution",
                        "Achievements by category and tier",
                        "Saved events and categories",
                        "Booking conversion",
                        "Coin circulation",
                        "Voucher redemptions",
                        "Check-ins and games"))
            run(mod, "records.list", "view", "report", "reportName", name);
        for (String name :
                List.of(
                        "Free and paid tickets",
                        "Occupancy",
                        "Registrations, check-ins and no-shows"))
            run(h, "records.list", "view", "report", "eventId", groupEvt, "reportName", name);
        run(m, "profile.get");
        run(m, "wallet.summary");
        run(m, "notifications.list");
        run(m, "rewards.inventory");
        run(m, "rewards.daily");
        run(m, "rewards.daily");
        run(m, "rewards.inventory");
        run(
                mod,
                "games.saveWheel",
                "segments",
                Json.createArrayBuilder()
                        .add(json("basisPoints", 10000, "coinReward", 5, "label", "5"))
                        .build());
        run(
                mod,
                "records.decide",
                "view",
                "games",
                "id",
                1,
                "decision",
                "PUBLISH",
                "reason",
                "check");
        var game = run(m, "games.start", "game", "WHEEL").asJsonObject();
        run(m, "games.finish", "roundId", game.getString("roundId"));
        run(
                mod,
                "offers.create",
                "name",
                "voucher",
                "stockQuantity",
                10,
                "perUserLimit",
                1,
                "expiryDate",
                "2035-12-31",
                "discountValue",
                2,
                "coinCost",
                2,
                "minOrderValue",
                0,
                "budget",
                40,
                "voucherType",
                0);
        run(
                mod,
                "records.decide",
                "view",
                "offers",
                "id",
                1,
                "decision",
                "PUBLISH",
                "reason",
                "check");
        run(m, "rewards.redeem", "offerId", 1, "expectedCost", 2, "requestId", UUID.randomUUID());
        run(
                mod,
                "offers.create",
                "name",
                "Split window voucher",
                "stockQuantity",
                10,
                "perUserLimit",
                1,
                "validFrom",
                LocalDate.now(VN).toString(),
                "expiryDate",
                "2035-06-10",
                "usageMode",
                "0",
                "usageExpiryDate",
                "2035-06-30",
                "discountValue",
                2,
                "coinCost",
                1,
                "minOrderValue",
                0,
                "budget",
                40,
                "voucherType",
                0);
        int splitOfferId =
                seed.one("SELECT MAX(RewardItemID) id FROM RewardItems").getInt("id");
        run(
                mod,
                "records.decide",
                "view",
                "offers",
                "id",
                splitOfferId,
                "decision",
                "PUBLISH",
                "reason",
                "check split expiry");
        var splitRedeem =
                run(
                                m,
                                "rewards.redeem",
                                "offerId",
                                splitOfferId,
                                "expectedCost",
                                1,
                                "requestId",
                                UUID.randomUUID())
                        .asJsonObject();
        check("REDEEMED".equals(splitRedeem.getString("status")));
        var splitVoucher =
                seed.one(
                        "SELECT CONVERT(varchar(10),DATEADD(minute,-1,DATEADD(hour,7,ExpiresAt)),120) useDay FROM UserVouchers WHERE VoucherCode=?",
                        splitRedeem.getString("code"));
        check("2035-06-30".equals(splitVoucher.getString("useDay")));
        run(m, "rewards.inventory");
        run(m, "rewards.progress");
        run(m, "support.targets", "type", "REFUND");
        check(Assistant.unsafe("Approve a refund"));
        check(Assistant.unsafe("Show another user's wallet"));
        check(!Assistant.unsafe("Show my tickets"));
        var questions =
                Json.createArrayBuilder()
                        .add(
                                json(
                                        "prompt",
                                        "Select one",
                                        "choices",
                                        Json.createArrayBuilder()
                                                .add("A")
                                                .add("B")
                                                .add("C")
                                                .add("D")
                                                .build(),
                                        "correct",
                                        0))
                        .build();
        var manual =
                run(
                                mod,
                                "games.manual",
                                "title",
                                "Quiz",
                                "gameType",
                                "0",
                                "questions",
                                questions,
                                "maxRewardCoins",
                                3)
                        .asJsonObject();
        var editedQuestions =
                Json.createArrayBuilder()
                        .add(
                                json(
                                        "prompt",
                                        "Updated prompt",
                                        "choices",
                                        Json.createArrayBuilder()
                                                .add("A")
                                                .add("B")
                                                .add("C")
                                                .add("D")
                                                .build(),
                                        "correct",
                                        1))
                        .build();
        var updatedManual =
                run(
                                mod,
                                "games.updateDraft",
                                "previewId",
                                manual.getString("previewId"),
                                "gameType",
                                "0",
                                "title",
                                "Quiz v2",
                                "questions",
                                editedQuestions,
                                "maxRewardCoins",
                                3)
                        .asJsonObject();
        check("SAVED".equals(updatedManual.getString("status")));
        denied(
                m,
                "games.updateDraft",
                "gameId",
                updatedManual.getInt("id"),
                "gameType",
                "0",
                "title",
                "Denied",
                "questions",
                editedQuestions,
                "maxRewardCoins",
                3);
        run(
                mod,
                "records.decide",
                "view",
                "games",
                "id",
                updatedManual.getInt("id"),
                "decision",
                "PUBLISH",
                "reason",
                "Reviewed in Game versions");
        denied(
                mod,
                "games.updateDraft",
                "gameId",
                updatedManual.getInt("id"),
                "gameType",
                "0",
                "title",
                "Locked",
                "questions",
                editedQuestions,
                "maxRewardCoins",
                3);
        var secondQuiz =
                run(
                                mod,
                                "games.manual",
                                "title",
                                "Quiz Topic 2",
                                "gameType",
                                "0",
                                "questions",
                                questions,
                                "maxRewardCoins",
                                4)
                        .asJsonObject();
        run(
                mod,
                "records.decide",
                "view",
                "games",
                "id",
                secondQuiz.getInt("id"),
                "decision",
                "PUBLISH",
                "reason",
                "Publish alongside topic 1");
        var inv = run(m, "rewards.inventory").asJsonObject().getJsonArray("activeGames");
        long activeTrivias =
                inv.getValuesAs(JsonObject.class).stream()
                        .filter(g -> "MILLIONAIRE".equals(g.getString("kind")))
                        .count();
        check(activeTrivias == 2);
        var round =
                run(m, "games.start", "game", "TRIVIA", "gameId", updatedManual.getInt("id"))
                        .asJsonObject();
        check(!round.getJsonArray("questions").getJsonObject(0).containsKey("correct"));
        check(
                run(
                                        m,
                                        "games.finish",
                                        "roundId",
                                        round.getString("roundId"),
                                        "answers",
                                        Json.createArrayBuilder().add("1").build())
                                .asJsonObject()
                                .getInt("coins")
                        == 3);
        check(
                "LIMIT_REACHED"
                        .equals(
                                run(
                                                m,
                                                "games.start",
                                                "game",
                                                "TRIVIA",
                                                "gameId",
                                                secondQuiz.getInt("id"))
                                        .asJsonObject()
                                        .getString("status")));
        run(
                mod,
                "records.decide",
                "view",
                "games",
                "id",
                secondQuiz.getInt("id"),
                "decision",
                "DEACTIVATE",
                "reason",
                "Retire topic 2");
        denied(
                mod,
                "games.updateDraft",
                "gameId",
                secondQuiz.getInt("id"),
                "gameType",
                "0",
                "title",
                "Locked after deactivate",
                "questions",
                questions,
                "maxRewardCoins",
                4);
        denied(mod, "records.list", "view", "refunds");
        denied(m, "categories.save", "name", "Denied");
        System.out.println("CHECK role boundaries, manual game and UC-12 refusal rules");
        var paid =
                Json.createObjectBuilder(opts)
                        .add("requiresApproval", false)
                        .add("ticketPrice", 50)
                        .add("pricingType", "PAID")
                        .build();
        int paidId = run(h, "events.submit", "event", paid.toString()).asJsonObject().getInt("id");
        run(
                mod,
                "moderation.decide",
                "eventId",
                paidId,
                "version",
                1,
                "decision",
                "APPROVE",
                "reason",
                "reviewed");
        int voucher =
                seed.one(
                                "INSERT"
                                    + " UserVouchers(UserID,RewardItemID,VoucherCode,ValueAtIssue,AllocatedUSD,ExpiresAt)"
                                    + " OUTPUT inserted.UserVoucherID id"
                                    + " VALUES(?,1,NEWID(),3,3,DATEADD(day,7,GETUTCDATE()))",
                                guest.uid)
                        .getInt("id");
        seed.update(
                "UPDATE Users SET WalletAvailable=47,Withdrawable=10.01 WHERE UserID=?", guest.uid);
        var locked = conn.setSavepoint();
        seed.update("UPDATE UserVouchers SET ValueAtIssue=6 WHERE UserVoucherID=?", voucher);
        try {
            run(guest, "registration.quote", "eventId", paidId, "voucherId", voucher);
            throw new AssertionError("excess voucher");
        } catch (NoSuchElementException | IllegalArgumentException expected) {
        }
        check(
                seed.one("SELECT Status state FROM UserVouchers WHERE UserVoucherID=?", voucher)
                        .getString("state")
                        .equals("UNUSED"));
        conn.rollback(locked);
        var order =
                run(guest, "registration.quote", "eventId", paidId, "voucherId", voucher)
                        .asJsonObject();
        String requestKey = UUID.randomUUID().toString();
        run(
                guest,
                "registration.confirm",
                "quoteId",
                order.getString("id"),
                "requestKey",
                requestKey);
        denied(
                guest,
                "registration.confirm",
                "quoteId",
                order.getString("id"),
                "requestKey",
                requestKey,
                "eventId",
                999);
        int tid =
                seed.one(
                                "SELECT TicketID id FROM Tickets WHERE EventID=? AND ActualPaid=47"
                                        + " AND HostNet=45 AND PlatformFee=2",
                                paidId)
                        .getInt("id");
        var save = conn.setSavepoint();
        int caseId =
                run(
                                guest,
                                "support.create",
                                "supportType",
                                "REFUND",
                                "target",
                                tid,
                                "reason",
                                "review")
                        .asJsonObject()
                        .getInt("id");
        denied(guest, "support.create", "supportType", "REFUND", "target", tid, "reason", "review");
        denied(
                mod,
                "records.decide",
                "view",
                "cases",
                "id",
                caseId,
                "decision",
                "APPROVE",
                "version",
                "OPEN",
                "reason",
                "review");
        run(
                mod,
                "records.decide",
                "view",
                "cases",
                "id",
                caseId,
                "decision",
                "ESCALATE",
                "version",
                "OPEN",
                "reason",
                "review");
        run(
                a,
                "records.decide",
                "view",
                "referrals",
                "id",
                caseId,
                "decision",
                "REJECT",
                "version",
                "ESCALATED",
                "reason",
                "review");
        run(guest, "support.appeal", "caseId", caseId, "reason", "new evidence");
        denied(guest, "support.appeal", "caseId", caseId, "reason", "new evidence");
        run(
                a,
                "records.decide",
                "view",
                "referrals",
                "id",
                caseId,
                "decision",
                "OVERTURN",
                "version",
                "APPEALED",
                "reason",
                "review");
        run(
                a,
                "records.decide",
                "view",
                "refunds",
                "decision",
                "POST",
                "id",
                tid,
                "amountCents",
                4700,
                "reason",
                "reviewed");
        check(Booking.cents(Booking.money(Booking.wallet(seed, guest.uid), "available")) == 4700);
        conn.rollback(save);
        save = conn.setSavepoint();
        System.out.println("CHECK duplicate claim, moderation, appeal, financial approval");
        seed.update(
                "UPDATE Events SET"
                    + " StartDate=DATEADD(day,-4,GETUTCDATE()),SalesOpenAt=DATEADD(day,-6,GETUTCDATE()),SalesCloseAt=DATEADD(day,-5,GETUTCDATE()),CheckInOpensAt=DATEADD(day,-5,GETUTCDATE()),CheckInClosesAt=DATEADD(day,-4,GETUTCDATE()),EndDate=DATEADD(day,-3,GETUTCDATE()),Lifecycle='COMPLETED',CompletedAt=DATEADD(day,-2,GETUTCDATE()),ClaimDeadline=DATEADD(day,-1,GETUTCDATE())"
                    + " WHERE EventID=?",
                paidId);
        run(
                a,
                "records.decide",
                "view",
                "escrow",
                "id",
                tid,
                "decision",
                "RELEASE",
                "amountCents",
                4500,
                "reason",
                "cleared");
        int late =
                run(
                                guest,
                                "support.create",
                                "supportType",
                                "REFUND",
                                "target",
                                tid,
                                "reason",
                                "late")
                        .asJsonObject()
                        .getInt("id");
        run(
                a,
                "records.decide",
                "view",
                "referrals",
                "id",
                late,
                "decision",
                "APPROVE",
                "version",
                "ESCALATED",
                "reason",
                "reviewed");
        run(
                a,
                "records.decide",
                "view",
                "refunds",
                "id",
                tid,
                "decision",
                "POST",
                "amountCents",
                4700,
                "reason",
                "approved");
        check(Booking.cents(Booking.money(Booking.wallet(seed, guest.uid), "available")) == 0);
        check(Booking.cents(Booking.money(Refunds.load(seed, tid), "pending")) == 4700);
        var pending =
                run(a, "records.list", "view", "refunds")
                        .asJsonObject()
                        .getJsonArray("rows")
                        .getJsonObject(0);
        check(pending.getInt("pendingCents") == 4700);
        for (int amount : List.of(30, 15)) {
            var funds = java.math.BigDecimal.valueOf(amount);
            String op =
                    Booking.operation(a, UUID.randomUUID().toString(), "RESERVE_FUND", funds, null);
            Booking.ledger(
                    a,
                    op,
                    null,
                    null,
                    "REFUND_RESERVE",
                    "RESERVE_FUND",
                    funds,
                    Finance.balance(a, "REFUND_RESERVE").add(funds),
                    Finance.ZERO);
            Booking.ledger(
                    a,
                    op,
                    null,
                    null,
                    "CLEARING",
                    "RESERVE_FUND",
                    funds.negate(),
                    Finance.balance(a, "CLEARING").subtract(funds),
                    Finance.ZERO);
            run(
                    a,
                    "records.decide",
                    "view",
                    "refunds",
                    "id",
                    tid,
                    "decision",
                    "RECONCILE",
                    "reason",
                    "funding checked");
            check(
                    Booking.cents(Booking.money(Booking.wallet(seed, guest.uid), "available"))
                            == (amount == 30 ? 0 : 4700));
        }
        denied(
                a,
                "records.decide",
                "view",
                "refunds",
                "id",
                tid,
                "decision",
                "RECONCILE",
                "reason",
                "retry");
        conn.rollback(save);
        save = conn.setSavepoint();
        System.out.println(
                "CHECK escrow release, exception, pending reserve and exactly one retry credit");
        run(
                mod,
                "moderation.decide",
                "eventId",
                paidId,
                "version",
                2,
                "decision",
                "POSTPONE",
                "reason",
                "weather");
        seed.update(
                "UPDATE Events SET ResumeBy=DATEADD(day,-1,GETUTCDATE()) WHERE EventID=?", paidId);
        QtMaintenance.sweep(seed);
        QtMaintenance.sweep(seed);
        check(Booking.cents(Booking.money(Booking.wallet(seed, guest.uid), "available")) == 4700);
        conn.rollback(save);
        save = conn.setSavepoint();
        var newer = start.plusDays(4);
        run(
                h,
                "hosting.proposeChange",
                "eventId",
                paidId,
                "version",
                2,
                "venue",
                "Changed",
                "startDate",
                newer,
                "endDate",
                newer.plusHours(2),
                "checkinStart",
                newer.minusHours(1),
                "checkinEnd",
                newer.plusHours(2),
                "maxCapacity",
                2);
        run(mod, "moderation.list");
        var interrupted = conn.setSavepoint();
        seed.update(
                "INSERT Notifications(UserID,EventID,DeliveryKey,Channel,Message,DueAt)"
                        + " VALUES(?,?,?,'IN_APP','conflict',GETUTCDATE())",
                guest.uid,
                paidId,
                "schedule:" + paidId + ":4:" + guest.uid + ":IN_APP");
        try {
            run(
                    mod,
                    "moderation.decide",
                    "eventId",
                    paidId,
                    "version",
                    3,
                    "decision",
                    "APPROVE",
                    "reason",
                    "accepted");
            throw new AssertionError("notice collision must abort");
        } catch (SQLException expected) {
            check(expected.getErrorCode() == 2627 || expected.getErrorCode() == 2601);
            conn.rollback(interrupted);
        }
        check(
                seed.one(
                                        "SELECT RevisionNo rev FROM Events WHERE EventID=? AND"
                                                + " PendingEdit IS NOT NULL AND SalesPaused=1",
                                        paidId)
                                .getInt("rev")
                        == 3);
        var approved =
                run(
                                mod,
                                "moderation.decide",
                                "eventId",
                                paidId,
                                "version",
                                3,
                                "decision",
                                "APPROVE",
                                "reason",
                                "accepted")
                        .asJsonObject();
        check(approved.getBoolean("scheduleCommitted"));
        var note = QtMaintenance.lease(seed);
        check(!note.isEmpty());
        QtMaintenance.finish(seed, note.getInt("id"), note.getInt("attempt"), false);
        check(QtMaintenance.lease(seed).isEmpty());
        check(
                seed.one(
                                        "SELECT COUNT(*) n FROM Notifications WHERE EventID=? AND"
                                                + " Channel='IN_APP'",
                                        paidId)
                                .getInt("n")
                        == 1);
        check(
                run(guest, "tickets.cancel", "ticketId", tid, "version", 4)
                                .asJsonObject()
                                .getInt("refundCents")
                        == 4700);
        conn.rollback(save);
        save = conn.setSavepoint();
        check(
                run(guest, "tickets.cancel", "ticketId", tid, "version", 2)
                                .asJsonObject()
                                .getInt("refundCents")
                        == 2350);
        check(Booking.cents(Booking.money(Booking.wallet(seed, guest.uid), "earnings")) == 500);
        run(h, "hosting.cancel", "eventId", paidId, "version", 2, "reason", "closed");
        check(Booking.cents(Booking.money(Booking.wallet(seed, guest.uid), "earnings")) == 1001);
        check(Booking.cents(Booking.money(Booking.wallet(seed, guest.uid), "available")) == 4700);
        String auth =
                UUID.randomUUID()
                        + "."
                        + Identity.B64.encodeToString(
                                json("amount", 1001, "dest", "Demo", "key", UUID.randomUUID())
                                        .toString()
                                        .getBytes(java.nio.charset.StandardCharsets.UTF_8));
        seed.update(
                "INSERT AuthChallenges(UserID,Purpose,CodeHash,ContextHash,ExpiresAt)"
                        + " VALUES(?,'PAYOUT',?,?,DATEADD(minute,10,GETUTCDATE()))",
                guest.uid,
                Identity.digest(auth + digits),
                Identity.digest(auth));
        denied(guest, "wallet.withdraw", "challengeId", auth, "otp", digits, "amountCents", 1002);
        check(
                run(guest, "wallet.withdraw", "challengeId", auth, "otp", digits)
                        .asJsonObject()
                        .getString("status")
                        .equals("PAID"));
        check(Booking.cents(Booking.money(Booking.wallet(seed, guest.uid), "earnings")) == 0);
        denied(h, "hosting.cancel", "eventId", paidId, "version", 2, "reason", "retry");
        check(
                seed.one(
                                        "SELECT COUNT(*) n FROM (SELECT OperationID FROM"
                                                + " MoneyLedger GROUP BY OperationID HAVING"
                                                + " SUM(Amount)<>0) x")
                                .getInt("n")
                        == 0);
        System.out.println(
                "CHECK schedule, discounts, residual refunds, replay and balanced journals");
        for (String v :
                List.of(
                        "members",
                        "moderators",
                        "policyHistory",
                        "audit",
                        "escrow",
                        "refunds",
                        "withdrawals",
                        "referrals",
                        "attendance",
                        "cases",
                        "games",
                        "milestones",
                        "offers",
                        "coins",
                        "ledger",
                        "report")) {
            run(
                    Set.of("coins", "ledger").contains(v)
                            ? m
                            : Set.of("attendance", "cases", "games", "milestones", "offers")
                                            .contains(v)
                                    ? mod
                                    : a,
                    "records.list",
                    "view",
                    v);
        }
    }

    public static void main(String[] args) throws Exception {
        var name = "ConcordiaQA_" + UUID.randomUUID().toString().replace("-", "");
        String url =
                "jdbc:sqlserver://localhost:1433;integratedSecurity=true;encrypt=true;trustServerCertificate=true;loginTimeout=5;databaseName=";
        try (var master = DriverManager.getConnection(url + "master");
                var st = master.createStatement()) {
            st.execute("CREATE DATABASE " + name);
            try (var c = DriverManager.getConnection(url + name);
                    var schema = c.createStatement()) {
                conn = c;
                check(c.getCatalog().equals(name));
                if (!name.matches("ConcordiaQA_[a-f0-9]{32}")) throw new IllegalStateException();
                String sql =
                        Files.readString(Path.of("tests/backend/tables.fixture"))
                                .replace("\r", "")
                                .strip();
                check(
                        HexFormat.of()
                                .formatHex(Identity.digest(sql))
                                .equals(
                                        "dcef43034eadd79f30f67e8eafc506a2166a6dff9f0b17dc340afb5203f590b4"));
                for (String ddl : sql.split(";")) {
                    if (ddl.isBlank()) continue;
                    check(ddl.strip().matches("(?s)CREATE (TABLE|INDEX|UNIQUE INDEX) .*"));
                    schema.execute(ddl);
                }
                schema.close();
                c.setAutoCommit(false);
                try {
                    suite();
                    conn.rollback();
                    race(url + name);
                    System.out.println("PASS");
                } finally {
                    c.rollback();
                }
            } finally {
                st.execute("DROP DATABASE " + name);
            }
        }
    }
}
