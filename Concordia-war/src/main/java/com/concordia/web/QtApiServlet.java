// QtApiServlet.java | Concordia Group 04 | 2026-12-21 | v1.0
package com.concordia.web;

import com.concordia.ejb.QtApplication;

import jakarta.ejb.EJB;
import jakarta.json.*;
import jakarta.servlet.annotation.WebServlet;
import jakarta.servlet.http.*;

import java.io.IOException;

/** Same-origin JSON gateway. Identity is held exclusively in the HTTP session. */
@WebServlet("/api/v1")
public class QtApiServlet extends HttpServlet {
    @EJB private QtApplication application;

    // Short-lived per-node limit. Do not use untrusted forwarded headers for client identity.
    private final java.util.Map<String, Integer> attempts = new java.util.HashMap<>();
    private long window;

    private synchronized boolean permitted(String client, String op) {
        long minute = System.currentTimeMillis() / 60000;
        if (window != minute) {
            attempts.clear();
            window = minute;
        }
        if (attempts.size() >= 10000) return false;
        int limit =
                switch (op) {
                    case "auth.register", "auth.resetRequest" -> 5;
                    case "assistant.publicAsk", "assistant.ask", "events.describe" -> 10;
                    default -> 30;
                };
        return attempts.merge(client + ":" + limit, 1, Integer::sum) <= limit;
    }

    private static boolean isJsonContentType(String contentType) {
        if (contentType == null) return false;
        String lower = contentType.trim().toLowerCase(java.util.Locale.ROOT);
        return lower.equals("application/json") || lower.startsWith("application/json;");
    }

    @Override
    protected void doPost(HttpServletRequest req, HttpServletResponse res) throws IOException {
        res.setContentType("application/json;charset=UTF-8");
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("X-Content-Type-Options", "nosniff");
        if (!"1".equals(req.getHeader("X-Concordia"))
                || !isJsonContentType(req.getContentType())
                || "cross-site".equals(req.getHeader("Sec-Fetch-Site"))) {
            res.sendError(403);
            return;
        }
        if (req.getContentLengthLong() < 1 || req.getContentLengthLong() > 15000000) {
            res.sendError(413);
            return;
        }
        try (var r = Json.createReader(req.getInputStream())) {
            var body = r.readObject();
            var op = body.getString("operation");
            if (!op.matches("[a-zA-Z]+(?:[.][a-zA-Z]+){1,2}")
                    || !(body.get("data") instanceof JsonObject))
                throw new IllegalArgumentException();
            if ((op.startsWith("auth.") && !op.equals("auth.session") && !op.equals("auth.logout")
                            || op.startsWith("assistant.")
                            || op.equals("events.describe"))
                    && !permitted(req.getRemoteAddr(), op)) {
                res.setStatus(429);
                res.getWriter()
                        .write(
                                Json.createObjectBuilder()
                                        .add("error", "Please wait a minute before trying again.")
                                        .build()
                                        .toString());
                return;
            }
            var session = req.getSession(false);
            int uid =
                    session == null
                            ? 0
                            : (Integer) session.getAttribute("uid") == null
                                    ? 0
                                    : (Integer) session.getAttribute("uid");
            if (op.equals("auth.logout")) {
                if (session != null) session.invalidate();
                res.getWriter().write("{\"status\":\"SIGNED_OUT\"}");
                return;
            }
            var result =
                    application.execute(
                            op,
                            body.getJsonObject("data"),
                            uid,
                            session == null ? null : (String) session.getAttribute("stamp"));
            if (result instanceof JsonObject o && o.containsKey("_stamp")) {
                if (session != null) session.invalidate();
                session = req.getSession(true);
                session.setMaxInactiveInterval(1800);
                session.setAttribute("uid", o.getInt("userId"));
                session.setAttribute("stamp", o.getString("_stamp"));
                result = Json.createObjectBuilder(o).remove("_stamp").build();
            }
            if (result instanceof JsonObject o && o.containsKey("error")) {
                res.setStatus(o.getInt("code", 400));
            }
            res.getWriter().write(result.toString());
        } catch (Exception e) {
            res.setStatus(400);
            res.getWriter().write("{\"error\":\"Unable to process this request.\"}");
        }
    }
}
