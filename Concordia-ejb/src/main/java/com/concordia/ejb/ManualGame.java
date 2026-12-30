// ManualGame.java | Concordia Group 04 | 2026-12-21 | v1.0
package com.concordia.ejb;

import static com.concordia.ejb.Db.*;

import jakarta.json.*;

import java.util.*;

/** Validate manually authored and edited question sets before moderator publication. */
final class ManualGame {
    static void validateWheel(JsonArray segments) {
        check(segments != null && !segments.isEmpty());
        int total = 0;
        for (var s : segments.getValuesAs(JsonObject.class)) {
            int odds = s.getInt("basisPoints"), reward = s.getInt("coinReward");
            check(
                    !s.getString("label").isBlank()
                            && odds > 0
                            && odds <= 10000
                            && reward >= 0
                            && reward <= 10);
            total = Math.addExact(total, odds);
        }
        check(total == 10000);
    }

    static JsonArray validateQuestions(boolean quiz, JsonArray questions) {
        check(questions != null && !questions.isEmpty() && questions.size() <= 20);
        var clean = Json.createArrayBuilder();
        Map<Integer, Character> letters = new HashMap<>();
        for (var q : questions.getValuesAs(JsonObject.class)) {
            String text = q.getString("prompt").trim();
            check(!text.isBlank() && text.length() <= 300);
            if (quiz) {
                var options = q.getJsonArray("choices");
                int n = q.getInt("correct");
                check(options != null && options.size() == 4 && n >= 0 && n < 4);
                var trimmed = Json.createArrayBuilder();
                Set<String> seen = new HashSet<>();
                for (var s : options.getValuesAs(JsonString.class)) {
                    String opt = s.getString().trim();
                    check(!opt.isBlank() && opt.length() <= 200 && seen.add(opt));
                    trimmed.add(opt);
                }
                var built = trimmed.build();
                clean.add(
                        json(
                                "prompt",
                                text,
                                "choices",
                                built,
                                "options",
                                built,
                                "correct",
                                n,
                                "answer",
                                built.getString(n)));
            } else {
                int x = q.getInt("column"), y = q.getInt("row");
                String word = q.getString("correct").trim().toUpperCase(Locale.ROOT),
                        dir = q.getString("direction").trim().toUpperCase(Locale.ROOT);
                check(
                        x >= 0
                                && y >= 0
                                && word.matches("[A-Z]{2,25}")
                                && Set.of("DOWN", "ACROSS").contains(dir));
                clean.add(
                        json(
                                "prompt",
                                text,
                                "row",
                                y,
                                "column",
                                x,
                                "direction",
                                dir,
                                "length",
                                word.length(),
                                "correct",
                                word,
                                "answer",
                                word));
                for (char letter : word.toCharArray()) {
                    check(x < 30 && y < 30);
                    Character prev = letters.put(y * 30 + x, letter);
                    check(prev == null || prev == letter);
                    if (dir.equals("DOWN")) y++;
                    else x++;
                }
            }
        }
        return clean.build();
    }

    static JsonObject manual(Db d) throws Exception {
        d.allow("MODERATOR");
        boolean quiz = "0".equals(d.s("gameType"));
        check(quiz || "1".equals(d.s("gameType")));
        int cap = Integer.parseInt(d.s("maxRewardCoins"));
        check(cap >= 0 && cap <= 10);
        String topic = d.required("title", 100);
        var items = validateQuestions(quiz, d.input.getJsonArray("questions"));
        int id =
                d.one(
                                """
INSERT MiniGameConfigs(CreatedBy,GameType,Title,PromptIdea,ContentJson,MaxRewardCoins,IsActive)
OUTPUT INSERTED.GameID id VALUES(?,?,?,?,?,?,0)
""",
                                d.uid,
                                quiz ? "MILLIONAIRE" : "CROSSWORD",
                                quiz ? "Millionaire" : "Crossword",
                                topic,
                                json("questions", items).toString(),
                                cap)
                        .getInt("id");
        return json(
                "id",
                id,
                "gameType",
                quiz ? "0" : "1",
                "title",
                topic,
                "maxRewardCoins",
                cap,
                "questions",
                items,
                "previewId",
                Tokens.issue(d, "preview", json("id", id)));
    }

    static JsonObject updateDraft(Db d) throws Exception {
        d.allow("MODERATOR");
        int id =
                !d.s("previewId").isEmpty()
                        ? Tokens.read(d, "preview", d.s("previewId")).getInt("id")
                        : d.id("gameId");
        var draft =
                d.one(
                        """
SELECT GameID id,GameType kind FROM MiniGameConfigs WITH(UPDLOCK,HOLDLOCK)
WHERE GameID=? AND IsActive=0
AND NOT EXISTS(SELECT 1 FROM CoinLedger WHERE GameID=MiniGameConfigs.GameID)
AND NOT EXISTS(SELECT 1 FROM AuditLogs WHERE TargetEntity='MiniGameConfigs' AND TargetID=MiniGameConfigs.GameID AND ActionType='PUBLISH')
""",
                        id);
        if (draft.isEmpty())
            throw new Unavailable("Draft not found or locked after publication.");
        String kind = draft.getString("kind");
        boolean quiz = "MILLIONAIRE".equals(kind);
        check(quiz || "CROSSWORD".equals(kind));
        if (!d.s("gameType").isEmpty()) check(d.s("gameType").equals(quiz ? "0" : "1"));
        int cap = Integer.parseInt(d.s("maxRewardCoins"));
        check(cap >= 0 && cap <= 10);
        String topic = d.required("title", 100);
        var items = validateQuestions(quiz, d.input.getJsonArray("questions"));
        check(
                d.update(
                                "UPDATE MiniGameConfigs SET"
                                    + " PromptIdea=?,ContentJson=?,MaxRewardCoins=? WHERE GameID=?"
                                    + " AND IsActive=0",
                                topic,
                                json("questions", items).toString(),
                                cap,
                                id)
                        == 1);
        d.audit("EDIT_DRAFT", "MiniGameConfigs", id);
        return json(
                "id",
                id,
                "status",
                "SAVED",
                "gameType",
                quiz ? "0" : "1",
                "title",
                topic,
                "maxRewardCoins",
                cap,
                "questions",
                items,
                "previewId",
                Tokens.issue(d, "preview", json("id", id)));
    }

    static JsonObject deleteDraft(Db d) throws Exception {
        d.allow("MODERATOR");
        int id =
                !d.s("previewId").isEmpty()
                        ? Tokens.read(d, "preview", d.s("previewId")).getInt("id")
                        : d.id("gameId");
        var draft =
                d.one(
                        """
SELECT GameID id,GameType kind,COALESCE(NULLIF(PromptIdea,''),Title) topic
FROM MiniGameConfigs WITH(UPDLOCK,HOLDLOCK)
WHERE GameID=? AND IsActive=0
AND NOT EXISTS(SELECT 1 FROM CoinLedger WHERE GameID=MiniGameConfigs.GameID)
AND NOT EXISTS(SELECT 1 FROM AuditLogs WHERE TargetEntity='MiniGameConfigs' AND TargetID=MiniGameConfigs.GameID AND ActionType='PUBLISH')
""",
                        id);
        if (draft.isEmpty())
            throw new Unavailable("Draft not found or cannot be deleted after publication.");
        check(d.update("DELETE FROM MiniGameConfigs WHERE GameID=? AND IsActive=0", id) == 1);
        String reason = d.s("reason");
        String details =
                draft.getString("kind", "")
                        + ": "
                        + draft.getString("topic", "")
                        + (reason.isEmpty() ? "" : " · " + reason);
        if (details.length() > 300) details = details.substring(0, 300);
        d.update(
                "INSERT AuditLogs(ActorID,ActionType,TargetEntity,TargetID,Details)"
                        + " VALUES(?,'DELETE_DRAFT','MiniGameConfigs',?,?)",
                d.uid,
                id,
                details);
        return json("id", id, "status", "DELETED");
    }
}
