// ManualGame.java | Concordia Group 04 | 2026-12-21 | v1.0
package com.concordia.ejb;

import static com.concordia.ejb.Db.*;

import jakarta.json.*;

import java.util.*;

/** Validate a manually authored question set before moderator publication. */
final class ManualGame {
    static JsonObject manual(Db d) throws Exception {
        d.allow("MODERATOR");
        boolean quiz = "0".equals(d.s("gameType"));
        check(quiz || "1".equals(d.s("gameType")));
        int cap = Integer.parseInt(d.s("maxRewardCoins"));
        check(cap >= 0 && cap <= 10);
        String topic = d.required("title", 100);
        var questions = d.input.getJsonArray("questions");
        check(!questions.isEmpty() && questions.size() <= 20);
        var clean = Json.createArrayBuilder();
        Map<Integer, Character> letters = new HashMap<>();
        for (var q : questions.getValuesAs(JsonObject.class)) {
            String text = q.getString("prompt");
            check(!text.isBlank());
            if (quiz) {
                var options = q.getJsonArray("choices");
                int n = q.getInt("correct");
                check(
                        options != null
                                && options.size() == 4
                                && n >= 0
                                && n < options.size()
                                && new HashSet<>(options).size() == 4);
                for (var s : options.getValuesAs(JsonString.class)) check(!s.getString().isBlank());
                clean.add(
                        json(
                                "prompt",
                                text,
                                "choices",
                                options,
                                "options",
                                options,
                                "correct",
                                n,
                                "answer",
                                options.getString(n)));
            } else {
                int x = q.getInt("column"), y = q.getInt("row");
                String word = q.getString("correct"), dir = q.getString("direction");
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
        var items = clean.build();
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
        return json("questions", items, "previewId", Tokens.issue(d, "preview", json("id", id)));
    }
}
