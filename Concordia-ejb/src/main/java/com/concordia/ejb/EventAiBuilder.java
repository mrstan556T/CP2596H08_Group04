// EventAiBuilder.java | Concordia Group 04 | 2026-12-28 | v1.0
package com.concordia.ejb;

import static com.concordia.ejb.Db.*;

import jakarta.json.*;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.*;

/**
 * Isolated Gemini + Unsplash Event Builder for the Create Event CMS.
 * Uses EVENT_AI_* keys exclusively so it never shares quota with Assistant.java.
 */
final class EventAiBuilder {
    private static final int MAX_MESSAGES = 16;
    private static final int MAX_MSG_CHARS = 1200;
    private static final int MAX_BLOCKS = 5;
    private static final int MAX_ELEMENTS_PER_BLOCK = 10;
    private static final String[] FALLBACK_COVERS = {
        "resources/assets/2.jpg",
        "resources/assets/0.jpg",
        "resources/assets/1.jpg",
        "resources/assets/3.jpg",
        "resources/assets/4.jpg",
    };

    private static final DateTimeFormatter LOCAL_FMT =
            DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm").withZone(ZoneOffset.ofHours(7));

    static JsonObject handle(JsonObject input, String op) throws Exception {
        if (!"assistant.eventWizard".equals(op)) throw new Unavailable("Unknown AI operation.");
        var cfg = Identity.config();
        String apiKey = cfg.getProperty("EVENT_AI_GEMINI_API_KEY", "").strip();
        String model = cfg.getProperty("EVENT_AI_GEMINI_MODEL", "gemini-2.5-flash").strip();
        String unsplashKey = cfg.getProperty("EVENT_AI_UNSPLASH_ACCESS_KEY", "").strip();

        if (apiKey.isBlank() || !model.matches("[a-zA-Z0-9.-]+")) {
            throw new Unavailable(
                    "Event AI is not configured yet. Set EVENT_AI_GEMINI_API_KEY and"
                            + " EVENT_AI_GEMINI_MODEL in config/services.local.properties.");
        }

        String mode = "chat".equals(optString(input, "mode", "generate")) ? "chat" : "generate";
        var messages = new ArrayList<>(readMessages(input));
        if (messages.isEmpty()) throw new Unavailable("Tell the AI what event you want to create.");

        String categoriesList = readCategoriesText(input);
        String nowVn = LOCAL_FMT.format(Instant.now());

        if ("chat".equals(mode)) {
            return runChatTurn(apiKey, model, messages, categoriesList, nowVn);
        }
        // Gemini requires the last turn to be from "user" when generating the draft
        if ("assistant".equals(messages.get(messages.size() - 1).getKey())) {
            messages.add(
                    Map.entry(
                            "user",
                            "Generate the complete event draft and CMS blocks JSON now based on"
                                    + " our conversation above."));
        }
        return runGenerateDraft(apiKey, model, unsplashKey, messages, categoriesList, nowVn);
    }

    private static JsonObject runChatTurn(
            String apiKey,
            String model,
            List<Map.Entry<String, String>> messages,
            String categoriesList,
            String nowVn)
            throws Exception {
        String systemPrompt =
                "You are Concordia's friendly Event Creation Assistant. Current Vietnam time"
                    + " (GMT+7): "
                        + nowVn
                        + ".\n"
                        + "Available event categories: "
                        + categoriesList
                        + ".\n"
                        + "Help the user gather required details to build an event page:\n"
                        + "- title (event name or theme)\n"
                        + "- category (pick from available categories)\n"
                        + "- startDate and endDate (date & time in GMT+7)\n"
                        + "- venue (specific place or city)\n"
                        + "- maxCapacity (number of guests)\n"
                        + "- pricingType (FREE or PAID, and ticketPrice in USD if PAID)\n"
                        + "Reply in the SAME language the user writes (Vietnamese if Vietnamese,"
                        + " English if English). Keep replies concise, warm, and bulleted when"
                        + " asking for missing items. Ask ONLY for details that are still missing."
                        + " If the user has given enough details to build a good draft (or says to"
                        + " proceed/decide automatically), set ready=true and tell them to click"
                        + " Generate draft.\n"
                        + "Return strictly valid JSON with shape:\n"
                        + "{\"ready\": boolean, \"reply\": string, \"missing\": [string],"
                        + " \"summary\": string}";
        String raw = callGemini(apiKey, model, systemPrompt, messages, true);
        JsonObject parsed;
        try {
            parsed = parse(raw);
        } catch (Exception ex) {
            return json(
                    "ready",
                    false,
                    "reply",
                    raw.length() > 800 ? raw.substring(0, 800) : raw,
                    "missing",
                    JsonValue.EMPTY_JSON_ARRAY);
        }
        return json(
                "ready",
                parsed.getBoolean("ready", false),
                "reply",
                optString(parsed, "reply", "Please share a few more details for your event."),
                "missing",
                parsed.containsKey("missing") && parsed.get("missing") instanceof JsonArray
                        ? parsed.getJsonArray("missing")
                        : JsonValue.EMPTY_JSON_ARRAY);
    }

    private static JsonObject runGenerateDraft(
            String apiKey,
            String model,
            String unsplashKey,
            List<Map.Entry<String, String>> messages,
            String categoriesList,
            String nowVn)
            throws Exception {
        String systemPrompt =
                "You are an expert Event Page Designer for Concordia. Current Vietnam time"
                    + " (GMT+7): "
                        + nowVn
                        + ".\n"
                        + "Available event categories (use EXACT id when matching): "
                        + categoriesList
                        + ".\n"
                        + "From the conversation, generate a COMPLETE, compelling event draft plus"
                        + " 3 to 4 visually diverse CMS canvas blocks to attract attendees.\n"
                        + "If any detail was not specified by the user (like exact end time,"
                        + " capacity, or terms), choose sensible realistic defaults in GMT+7 in the"
                        + " future.\n"
                        + "Write all event copy (title, description, terms, block headings/texts)"
                        + " in the SAME language the user used in the conversation.\n"
                        + "All imageQuery values MUST be concise ENGLISH stock-photo search terms"
                        + " (3-6 words, e.g. \"sunrise marathon runners park\"). NEVER write URLs.\n"
                        + "For CMS blocks, use percentage coordinates (0 to 100) relative to each"
                        + " block:\n"
                        + "- Block types: always \"canvas\".\n"
                        + "- Vary bg_color across blocks (e.g. \"#ffffff\", \"#f4f4f5\","
                        + " \"#111111\") with high-contrast text color (\"#111111\" on light,"
                        + " \"#ffffff\" on dark).\n"
                        + "- height in px between 360 and 560.\n"
                        + "- Elements: \"heading\", \"text\", or \"image\".\n"
                        + "- Keep elements well-spaced with margins (x >= 5, x + width <= 95, y >="
                        + " 8, no overlapping text/images).\n"
                        + "- Good block ideas: (1) Overview + photo split, (2) Schedule / Agenda"
                        + " highlights, (3) What's included / Why join + photo, (4) Tips / FAQ /"
                        + " Call to action.\n"
                        + "Return strictly valid JSON with shape:\n"
                        + "{\n"
                        + "  \"event\": {\n"
                        + "    \"title\": string,\n"
                        + "    \"categoryId\": string,\n"
                        + "    \"themeColor\": \"#rrggbb\",\n"
                        + "    \"startDate\": \"YYYY-MM-DDTHH:mm\",\n"
                        + "    \"endDate\": \"YYYY-MM-DDTHH:mm\",\n"
                        + "    \"venue\": string,\n"
                        + "    \"description\": string (concise 1-2 sentences),\n"
                        + "    \"pricingType\": 0 or 1 (0=Free, 1=Paid),\n"
                        + "    \"ticketPrice\": number (0 if Free),\n"
                        + "    \"maxCapacity\": integer,\n"
                        + "    \"terms\": string,\n"
                        + "    \"bannerQuery\": string (English photo search query)\n"
                        + "  },\n"
                        + "  \"blocks\": [\n"
                        + "    {\n"
                        + "      \"bg_color\": \"#rrggbb\",\n"
                        + "      \"height\": integer,\n"
                        + "      \"elements\": [\n"
                        + "        {\"type\":\"heading\",\"content\":string,\"x\":num,\"y\":num,\"width\":num,\"fontSize\":24..44,\"color\":\"#rrggbb\",\"fontWeight\":\"700\"|\"800\",\"textAlign\":\"left\"|\"center\"},\n"
                        + "        {\"type\":\"text\",\"content\":string,\"x\":num,\"y\":num,\"width\":num,\"fontSize\":14..18,\"color\":\"#rrggbb\",\"fontWeight\":\"400\",\"textAlign\":\"left\"|\"center\"},\n"
                        + "        {\"type\":\"image\",\"imageQuery\":string,\"x\":num,\"y\":num,\"width\":num,\"height\":num,\"objectFit\":\"cover\",\"borderRadius\":8..16}\n"
                        + "      ]\n"
                        + "    }\n"
                        + "  ]\n"
                        + "}";

        String raw = callGemini(apiKey, model, systemPrompt, messages, true);
        JsonObject parsed;
        try {
            parsed = parse(raw);
        } catch (Exception ex) {
            throw new Unavailable("AI returned an invalid draft format. Please try again.");
        }

        JsonObject rawEvent =
                parsed.containsKey("event") && parsed.get("event") instanceof JsonObject
                        ? parsed.getJsonObject("event")
                        : JsonValue.EMPTY_JSON_OBJECT;
        if (rawEvent.isEmpty())
            throw new Unavailable("AI did not include event details. Please try again.");

        Set<String> usedUrls = new HashSet<>();
        int fallbackIdx = 0;

        String bannerQuery = optString(rawEvent, "bannerQuery", "community live event stage");
        String bannerUrl = resolvePhoto(unsplashKey, bannerQuery, usedUrls, fallbackIdx++);

        var ev = Json.createObjectBuilder();
        ev.add("title", clampStr(optString(rawEvent, "title", "New Event"), 150));
        ev.add("categoryId", optString(rawEvent, "categoryId", ""));
        ev.add("themeColor", sanitizeHex(optString(rawEvent, "themeColor", "#111111"), "#111111"));
        String[] dates =
                sanitizeEventWindow(
                        optString(rawEvent, "startDate", ""),
                        optString(rawEvent, "endDate", ""));
        ev.add("startDate", dates[0]);
        ev.add("endDate", dates[1]);
        ev.add("saleStart", dates[2]);
        ev.add("saleEnd", dates[3]);
        ev.add("checkinStart", dates[4]);
        ev.add("checkinEnd", dates[5]);
        ev.add("venue", clampStr(optString(rawEvent, "venue", "Can Tho City"), 200));
        ev.add("description", clampStr(optString(rawEvent, "description", ""), 600));
        int pricing = optInt(rawEvent, "pricingType", 0) == 1 ? 1 : 0;
        ev.add("pricingType", pricing);
        double price = pricing == 1 ? Math.max(1.0, optDouble(rawEvent, "ticketPrice", 5.0)) : 0.0;
        ev.add("ticketPrice", price);
        ev.add("maxCapacity", Math.max(1, Math.min(100000, optInt(rawEvent, "maxCapacity", 100))));
        ev.add("terms", clampStr(optString(rawEvent, "terms", ""), 1500));
        ev.add("coverUrl", bannerUrl);

        var blocksOut = Json.createArrayBuilder();
        JsonArray rawBlocks =
                parsed.containsKey("blocks") && parsed.get("blocks") instanceof JsonArray
                        ? parsed.getJsonArray("blocks")
                        : JsonValue.EMPTY_JSON_ARRAY;
        int bCount = Math.min(MAX_BLOCKS, rawBlocks.size());
        for (int i = 0; i < bCount; i++) {
            if (!(rawBlocks.get(i) instanceof JsonObject rb)) continue;
            String bg = sanitizeHex(optString(rb, "bg_color", "#ffffff"), "#ffffff");
            int height = Math.max(300, Math.min(900, optInt(rb, "height", 440)));
            var elsOut = Json.createArrayBuilder();
            JsonArray rawEls =
                    rb.containsKey("elements") && rb.get("elements") instanceof JsonArray
                            ? rb.getJsonArray("elements")
                            : JsonValue.EMPTY_JSON_ARRAY;
            int eCount = Math.min(MAX_ELEMENTS_PER_BLOCK, rawEls.size());
            for (int j = 0; j < eCount; j++) {
                if (!(rawEls.get(j) instanceof JsonObject re)) continue;
                String type = optString(re, "type", "");
                if (!Set.of("heading", "text", "image").contains(type)) continue;
                String id = "ai_" + i + "_" + j + "_" + (System.nanoTime() & 0xffffL);
                if ("image".equals(type)) {
                    String q = optString(re, "imageQuery", bannerQuery);
                    String src = resolvePhoto(unsplashKey, q, usedUrls, fallbackIdx++);
                    double w = clamp(optDouble(re, "width", 40), 12, 92);
                    double h = clamp(optDouble(re, "height", 62), 16, 88);
                    double x = clamp(optDouble(re, "x", 54), 2, 98 - w);
                    double y = clamp(optDouble(re, "y", 14), 4, 96 - h);
                    elsOut.add(
                            Json.createObjectBuilder()
                                    .add("id", id)
                                    .add("type", "image")
                                    .add("src", src)
                                    .add("x", round2(x))
                                    .add("y", round2(y))
                                    .add("width", round2(w))
                                    .add("height", round2(h))
                                    .add("objectFit", "cover")
                                    .add(
                                            "borderRadius",
                                            Math.max(
                                                    0,
                                                    Math.min(
                                                            32, optInt(re, "borderRadius", 12)))));
                } else {
                    boolean heading = "heading".equals(type);
                    String content = clampStr(optString(re, "content", ""), heading ? 220 : 1800);
                    if (content.isBlank()) continue;
                    double w = clamp(optDouble(re, "width", heading ? 46 : 44), 16, 92);
                    double x = clamp(optDouble(re, "x", 5), 2, 98 - w);
                    double y = clamp(optDouble(re, "y", heading ? 12 : 30), 4, 90);
                    int fs =
                            Math.max(
                                    heading ? 20 : 13,
                                    Math.min(heading ? 48 : 22, optInt(re, "fontSize", heading ? 32 : 16)));
                    String defaultInk = isDarkHex(bg) ? "#ffffff" : "#111111";
                    String color = sanitizeHex(optString(re, "color", defaultInk), defaultInk);
                    String align = optString(re, "textAlign", "left");
                    if (!Set.of("left", "center", "right").contains(align)) align = "left";
                    elsOut.add(
                            Json.createObjectBuilder()
                                    .add("id", id)
                                    .add("type", type)
                                    .add("content", content)
                                    .add("x", round2(x))
                                    .add("y", round2(y))
                                    .add("width", round2(w))
                                    .add("fontSize", fs)
                                    .add("color", color)
                                    .add("fontWeight", heading ? "800" : "400")
                                    .add("fontStyle", "normal")
                                    .add("textAlign", align));
                }
            }
            blocksOut.add(
                    Json.createObjectBuilder()
                            .add("id", "aiblk_" + i + "_" + (System.nanoTime() & 0xffffL))
                            .add("block_type", "canvas")
                            .add("bg_color", bg)
                            .add("height", height)
                            .add("elements", elsOut.build()));
        }

        return Json.createObjectBuilder()
                .add("event", ev.build())
                .add("blocks", blocksOut.build())
                .add("photosFromUnsplash", !unsplashKey.isBlank())
                .build();
    }

    private static String callGemini(
            String apiKey,
            String model,
            String systemPrompt,
            List<Map.Entry<String, String>> messages,
            boolean structured)
            throws Exception {
        // Automatic fallback on temporary capacity spikes (HTTP 503 / 429)
        List<String> candidates = new ArrayList<>();
        candidates.add(model);
        for (String alt : List.of("gemini-3.1-flash-lite", "gemini-2.5-flash-lite", "gemini-2.5-flash")) {
            if (!candidates.contains(alt)) candidates.add(alt);
        }
        Unavailable lastError = null;
        for (String m : candidates) {
            try {
                return callGeminiOnce(apiKey, m, systemPrompt, messages, structured);
            } catch (Unavailable ex) {
                lastError = ex;
                String msg = ex.getMessage() == null ? "" : ex.getMessage();
                if (!msg.contains("HTTP 503") && !msg.contains("HTTP 429")) {
                    throw ex;
                }
            }
        }
        throw lastError != null ? lastError : new Unavailable("Event AI is temporarily unavailable.");
    }

    private static String callGeminiOnce(
            String apiKey,
            String model,
            String systemPrompt,
            List<Map.Entry<String, String>> messages,
            boolean structured)
            throws Exception {
        var contents = Json.createArrayBuilder();
        // Ensure strictly alternating user/model turns so Gemini never returns HTTP 400 on retries
        String prevRole = "";
        StringBuilder mergedText = new StringBuilder();
        for (var m : messages) {
            String role = "assistant".equals(m.getKey()) ? "model" : "user";
            if (!prevRole.isEmpty() && !role.equals(prevRole)) {
                contents.add(
                        Json.createObjectBuilder()
                                .add("role", prevRole)
                                .add(
                                        "parts",
                                        Json.createArrayBuilder()
                                                .add(
                                                        Json.createObjectBuilder()
                                                                .add("text", mergedText.toString()))
                                                .build()));
                mergedText.setLength(0);
            }
            if (mergedText.length() > 0) mergedText.append("\n");
            mergedText.append(m.getValue());
            prevRole = role;
        }
        if (!prevRole.isEmpty()) {
            contents.add(
                    Json.createObjectBuilder()
                            .add("role", prevRole)
                            .add(
                                    "parts",
                                    Json.createArrayBuilder()
                                            .add(
                                                    Json.createObjectBuilder()
                                                            .add("text", mergedText.toString()))
                                            .build()));
        }
        var body =
                Json.createObjectBuilder()
                        .add("contents", contents.build())
                        .add(
                                "system_instruction",
                                Json.createObjectBuilder()
                                        .add(
                                                "parts",
                                                Json.createArrayBuilder()
                                                        .add(
                                                                Json.createObjectBuilder()
                                                                        .add("text", systemPrompt))
                                                        .build()))
                        .add(
                                "generationConfig",
                                Json.createObjectBuilder()
                                        .add(
                                                "responseMimeType",
                                                structured ? "application/json" : "text/plain")
                                        .add("temperature", 0.7))
                        .build();

        var req =
                HttpRequest.newBuilder(
                                URI.create(
                                        "https://generativelanguage.googleapis.com/v1beta/models/"
                                                + model
                                                + ":generateContent"))
                        .timeout(Duration.ofSeconds(35))
                        .header("x-goog-api-key", apiKey)
                        .header("Content-Type", "application/json")
                        .POST(HttpRequest.BodyPublishers.ofString(body.toString()))
                        .build();
        var res = Tls.httpClient().send(req, HttpResponse.BodyHandlers.ofString());
        if (res.statusCode() != 200) {
            String detail = "";
            try {
                var errObj = parse(res.body()).getJsonObject("error");
                if (errObj != null) {
                    String status = optString(errObj, "status", "");
                    String msg = optString(errObj, "message", "");
                    detail = (status.isEmpty() ? "" : status + ": ") + clampStr(msg, 220);
                }
            } catch (Exception ignored) {}
            System.getLogger("Concordia")
                    .log(
                            System.Logger.Level.WARNING,
                            "EventAI Gemini HTTP {0} (model={1}) {2}",
                            res.statusCode(),
                            model,
                            detail);
            throw new Unavailable(
                    "Event AI request failed (HTTP "
                            + res.statusCode()
                            + ", model="
                            + model
                            + ")"
                            + (detail.isEmpty() ? "." : ": " + detail));
        }
        var parsed = parse(res.body());
        var candidates = parsed.getJsonArray("candidates");
        if (candidates == null || candidates.isEmpty())
            throw new Unavailable("AI returned no response.");
        var parts = candidates.getJsonObject(0).getJsonObject("content").getJsonArray("parts");
        if (parts == null || parts.isEmpty() || !parts.getJsonObject(0).containsKey("text"))
            throw new Unavailable("AI returned empty content.");
        return parts.getJsonObject(0).getString("text").strip();
    }

    private static String resolvePhoto(
            String unsplashKey, String query, Set<String> usedUrls, int fallbackIndex) {
        String fallback = FALLBACK_COVERS[fallbackIndex % FALLBACK_COVERS.length];
        if (unsplashKey == null || unsplashKey.isBlank()) return fallback;
        try {
            String q = URLEncoder.encode(clampStr(query, 80), StandardCharsets.UTF_8);
            var req =
                    HttpRequest.newBuilder(
                                    URI.create(
                                            "https://api.unsplash.com/search/photos?query="
                                                    + q
                                                    + "&per_page=5&orientation=landscape"))
                            .timeout(Duration.ofSeconds(10))
                            .header("Authorization", "Client-ID " + unsplashKey)
                            .header("Accept-Version", "v1")
                            .GET()
                            .build();
            var res = Tls.httpClient().send(req, HttpResponse.BodyHandlers.ofString());
            if (res.statusCode() != 200) {
                System.getLogger("Concordia")
                        .log(System.Logger.Level.WARNING, "EventAI Unsplash HTTP {0}", res.statusCode());
                return fallback;
            }
            var parsed = parse(res.body());
            var results = parsed.getJsonArray("results");
            if (results == null || results.isEmpty()) return fallback;
            for (var item : results) {
                if (!(item instanceof JsonObject o)) continue;
                var urls = o.getJsonObject("urls");
                if (urls == null) continue;
                String candidate =
                        urls.containsKey("regular")
                                ? urls.getString("regular")
                                : urls.getString("small", "");
                if (candidate.startsWith("https://") && usedUrls.add(candidate)) {
                    return candidate;
                }
            }
            return fallback;
        } catch (Exception ex) {
            System.getLogger("Concordia")
                    .log(System.Logger.Level.WARNING, "EventAI Unsplash error");
            return fallback;
        }
    }

    private static List<Map.Entry<String, String>> readMessages(JsonObject data) {
        var list = new ArrayList<Map.Entry<String, String>>();
        var raw = data.get("messages");
        if (!(raw instanceof JsonArray arr)) return list;
        int limit = Math.min(MAX_MESSAGES, arr.size());
        for (int i = 0; i < limit; i++) {
            if (!(arr.get(i) instanceof JsonObject o)) continue;
            String role = "assistant".equals(optString(o, "role", "user")) ? "assistant" : "user";
            String text = clampStr(optString(o, "text", "").strip(), MAX_MSG_CHARS);
            if (!text.isEmpty()) list.add(Map.entry(role, text));
        }
        return list;
    }

    private static String readCategoriesText(JsonObject data) {
        var raw = data.get("categories");
        if (!(raw instanceof JsonArray arr) || arr.isEmpty()) return "General";
        var sb = new StringBuilder();
        for (var v : arr) {
            if (!(v instanceof JsonObject o)) continue;
            String id = optString(o, "id", "").strip();
            String name = optString(o, "name", "").strip();
            if (id.isEmpty() || name.isEmpty()) continue;
            if (sb.length() > 0) sb.append(", ");
            sb.append(name).append(" (id=").append(id).append(')');
        }
        return sb.length() > 0 ? sb.toString() : "General";
    }

    private static String optString(JsonObject o, String key, String fallback) {
        if (!o.containsKey(key) || o.isNull(key)) return fallback;
        var v = o.get(key);
        return v instanceof JsonString s ? s.getString() : v.toString();
    }

    private static int optInt(JsonObject o, String key, int fallback) {
        try {
            if (!o.containsKey(key) || o.isNull(key)) return fallback;
            var v = o.get(key);
            if (v instanceof JsonNumber n) return n.intValue();
            if (v instanceof JsonString s) return Integer.parseInt(s.getString().trim());
        } catch (Exception ignored) {}
        return fallback;
    }

    private static double optDouble(JsonObject o, String key, double fallback) {
        try {
            if (!o.containsKey(key) || o.isNull(key)) return fallback;
            var v = o.get(key);
            if (v instanceof JsonNumber n) return n.doubleValue();
            if (v instanceof JsonString s) return Double.parseDouble(s.getString().trim());
        } catch (Exception ignored) {}
        return fallback;
    }

    private static String sanitizeHex(String val, String fallback) {
        String s = val == null ? "" : val.trim();
        if (s.matches("^#[0-9a-fA-F]{6}$")) return s;
        if (s.matches("^#[0-9a-fA-F]{3}$")) {
            return "#" + s.charAt(1) + s.charAt(1) + s.charAt(2) + s.charAt(2) + s.charAt(3) + s.charAt(3);
        }
        return fallback;
    }

    private static boolean isDarkHex(String hex) {
        String clean = sanitizeHex(hex, "#ffffff").substring(1);
        int r = Integer.parseInt(clean.substring(0, 2), 16);
        int g = Integer.parseInt(clean.substring(2, 4), 16);
        int b = Integer.parseInt(clean.substring(4, 6), 16);
        return (r * 299 + g * 587 + b * 114) / 1000 < 128;
    }

    private static String[] sanitizeEventWindow(String rawStart, String rawEnd) {
        var zone = ZoneOffset.ofHours(7);
        var now = Instant.now().atOffset(zone).toLocalDateTime();
        var minStart = now.plusHours(1).withSecond(0).withNano(0);
        java.time.LocalDateTime start = parseLocalDateTime(rawStart);
        java.time.LocalDateTime end = parseLocalDateTime(rawEnd);
        Duration span =
                (start != null && end != null && end.isAfter(start))
                        ? Duration.between(start, end)
                        : Duration.ofHours(3);
        if (span.toMinutes() < 30 || span.toDays() > 30) span = Duration.ofHours(3);
        if (start == null) {
            start = now.plusDays(7).withHour(14).withMinute(0).withSecond(0).withNano(0);
        } else {
            while (!start.isAfter(minStart)) {
                start = start.plusYears(1);
            }
        }
        end = start.plus(span);
        var saleStart = now.withSecond(0).withNano(0);
        var saleEnd = start;
        var checkinStart = start.minusHours(1);
        if (checkinStart.isBefore(saleStart)) checkinStart = saleStart;
        var checkinEnd = end;
        var fmt = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm");
        return new String[] {
            start.format(fmt),
            end.format(fmt),
            saleStart.format(fmt),
            saleEnd.format(fmt),
            checkinStart.format(fmt),
            checkinEnd.format(fmt)
        };
    }

    private static java.time.LocalDateTime parseLocalDateTime(String raw) {
        String s = raw == null ? "" : raw.trim();
        if (s.length() >= 16 && s.substring(0, 16).matches("^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}$")) {
            try {
                return java.time.LocalDateTime.parse(s.substring(0, 16));
            } catch (Exception ignored) {
                return null;
            }
        }
        return null;
    }

    private static String clampStr(String s, int max) {
        if (s == null) return "";
        return s.length() > max ? s.substring(0, max) : s;
    }

    private static double clamp(double val, double min, double max) {
        if (!Double.isFinite(val)) return min;
        return Math.max(min, Math.min(max, val));
    }

    private static double round2(double val) {
        return Math.round(val * 100.0) / 100.0;
    }
}
