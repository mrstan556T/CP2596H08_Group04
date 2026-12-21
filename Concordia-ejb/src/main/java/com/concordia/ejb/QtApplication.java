// QtApplication.java | Concordia Group 04 | 2026-12-21 | v1.0
package com.concordia.ejb;

import static com.concordia.ejb.Db.*;

import jakarta.annotation.Resource;
import jakarta.ejb.*;
import jakarta.json.*;

import java.sql.SQLException;

import javax.sql.DataSource;

/** JTA boundary. No client-supplied user ID or role is trusted. */
@Stateless
public class QtApplication {
    @Resource(lookup = "jdbc/ConcordiaDB")
    private DataSource source;

    @Resource private SessionContext context;

    public JsonValue execute(String op, JsonObject data, int id, String stamp) {
        if ("assistant.publicAsk".equals(op)
                || "assistant.ask".equals(op)
                || "events.describe".equals(op)
                || "games.generate".equals(op))
            return json("code", 503, "error", "AI assistance is paused. Continue manually.");
        try (var c = source.getConnection()) {
            var anon = new Db(c, data, 0, "");
            var u =
                    id == 0
                            ? JsonValue.EMPTY_JSON_OBJECT
                            : anon.one(
                                    "SELECT " + Identity.FIELDS + " FROM Users WHERE UserID=?", id);
            if (!Identity.usable(u) || !Identity.stamp(u).equals(stamp))
                u = JsonValue.EMPTY_JSON_OBJECT;
            var db = u.isEmpty() ? anon : new Db(c, data, id, Identity.role(u));
            if (op.startsWith("auth.")) return Identity.auth(db, op, u);
            if (op.equals("catalog.list")) return Events.catalog(db);

            if (u.isEmpty()) return json("code", 401, "error", "Sign in to continue.");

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
