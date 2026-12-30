// QtApplication.java | Concordia Group 04 | 2026-12-21 | v1.0
package com.concordia.ejb;

import static com.concordia.ejb.Db.*;

import jakarta.annotation.Resource;
import jakarta.ejb.*;
import jakarta.json.*;

import java.sql.SQLException;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

import javax.sql.DataSource;

/** JTA boundary. No client-supplied user ID or role is trusted. */
@Stateless
public class QtApplication {
    private record CachedUser(JsonObject user, long expiresAt) {}
    private static final ConcurrentHashMap<String, CachedUser> USER_CACHE =
            new ConcurrentHashMap<>();
    private static final Set<String> READ_OPS =
            Set.of(
                    "auth.session",
                    "catalog.list",
                    "profile.get",
                    "wallet.summary",
                    "records.list",
                    "notifications.list",
                    "notifications.preferences",
                    "rewards.inventory",
                    "tickets.list",
                    "support.list",
                    "hosting.events",
                    "hosting.attendees",
                    "moderation.events",
                    "policies.get",
                    "maps.config");

    @Resource(lookup = "jdbc/ConcordiaDB")
    private DataSource source;

    @Resource private SessionContext context;

    public JsonValue execute(String op, JsonObject data, int id, String stamp) {
        boolean ai =
                Set.of(
                                "assistant.publicAsk",
                                "assistant.ask",
                                "assistant.eventWizard",
                                "events.describe",
                                "games.generate",
                                "games.chatGenerate")
                        .contains(op);
        try (var c = Db.azure(source)) {
            var anon = new Db(c, data, 0, "");
            JsonObject u = JsonValue.EMPTY_JSON_OBJECT;
            if (id != 0 && stamp != null && !stamp.isEmpty()) {
                String cacheKey = id + ":" + stamp;
                long now = System.currentTimeMillis();
                var hit = READ_OPS.contains(op) ? USER_CACHE.get(cacheKey) : null;
                if (hit != null && hit.expiresAt() > now) {
                    u = hit.user();
                } else {
                    var loaded =
                            anon.one(
                                    "SELECT " + Identity.FIELDS + " FROM Users WHERE UserID=?", id);
                    if (Identity.usable(loaded) && Identity.stamp(loaded).equals(stamp)) {
                        u = loaded;
                        USER_CACHE.put(cacheKey, new CachedUser(loaded, now + 5000L));
                    } else {
                        USER_CACHE.remove(cacheKey);
                    }
                }
            }
            if (!READ_OPS.contains(op)) USER_CACHE.clear();
            var db = u.isEmpty() ? anon : new Db(c, data, id, Identity.role(u));
            if (op.startsWith("auth.")) return Identity.auth(db, op, u);
            if (op.equals("catalog.list")) return Events.catalog(db);

            if (op.equals("assistant.publicAsk")) return Assistant.ask(anon, op);
            if (u.isEmpty()) return json("code", 401, "error", "Sign in to continue.");

            if (op.equals("assistant.eventWizard")) return EventAiBuilder.handle(data, op);
            if (op.equals("assistant.ask") || op.equals("events.describe"))
                return Assistant.ask(db, op);
            if (op.equals("maps.config")) {
                var cfg = Identity.config();
                String key = cfg.getProperty("GOOGLE_MAPS_API_KEY", "").strip();
                return json("configured", !key.isEmpty(), "apiKey", key, "region", "VN");
            }
            if (op.equals("games.generate") || op.equals("games.chatGenerate"))
                db.allow("MODERATOR");
            if (op.equals("settlement.confirm")) return Finance.batch(db);
            if (op.startsWith("categories.")
                    || op.startsWith("events.")
                    || op.startsWith("hosting.")
                    || op.startsWith("moderation.")) return Events.handle(db, op, u);
            if (op.startsWith("registration.")
                    || op.startsWith("tickets.")
                    || op.startsWith("wallet.")) return Booking.handle(db, op, u);
            if (op.startsWith("rewards.")
                    || op.startsWith("games.")
                    || op.startsWith("milestones.")
                    || op.startsWith("offers.")) return Rewards.handle(db, op);
            return Accounts.handle(db, op, u);
        } catch (Exception ex) {
            context.setRollbackOnly();
            if (op.equals("assistant.eventWizard") && ex instanceof Unavailable)
                return json("code", 503, "error", ex.getMessage());
            if (ai && ex instanceof Unavailable)
                return json("code", 503, "error", "AI is unavailable. You can continue manually.");
            if (ex instanceof Unavailable) return json("code", 409, "error", ex.getMessage());
            if (ex instanceof SecurityException)
                return json("code", 403, "error", "Access denied.");
            if (ex instanceof SQLException s) {
                System.getLogger("Concordia")
                        .log(
                                System.Logger.Level.WARNING,
                                "SQL {0} in {1}",
                                s.getErrorCode(),
                                op.replaceAll("[^a-zA-Z.]", ""));
                return json("code", 409, "error", "The database could not confirm this request.");
            }
            return json("code", 400, "error", "Check your details and try again.");
        }
    }
}
