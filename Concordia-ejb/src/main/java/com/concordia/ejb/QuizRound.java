package com.concordia.ejb;

import static com.concordia.ejb.Db.*;

import jakarta.json.*;
import java.time.*;

/** Called under Rewards' account lock. Only the current question can be answered. */
final class QuizRound {
    static final int QUESTION_MS = 20_000;
    static final int REVEAL_MS = 550;

    // The audit contains only the step number and deadline, never answers or round credentials.
    // Keep the last step across refreshes, alternate topics, concurrent tabs and server restarts.
    static JsonObject current(Db d, LocalDate day, boolean starting) throws Exception {
        var midnight = day.atStartOfDay(VN).withZoneSameInstant(ZoneOffset.UTC).toLocalDateTime();
        var row =
                d.one(
                        """
SELECT TOP 1 l.LogID step, l.TargetID id, l.Details details, l.ActionType action, g.IsActive active
FROM AuditLogs l JOIN MiniGameConfigs g ON g.GameID=l.TargetID
WHERE l.ActorID=? AND l.TargetEntity='MiniGameConfigs'
AND l.ActionType IN ('QUIZ_QUESTION','QUIZ_ENDED') AND l.CreatedAt>=?
ORDER BY l.LogID DESC
""",
                        d.uid,
                        starting ? midnight : midnight.minusMinutes(10));
        if (row.isEmpty() || !row.getBoolean("active") || row.getString("action").equals("QUIZ_ENDED"))
            return JsonValue.EMPTY_JSON_OBJECT;
        return Json.createObjectBuilder(parse(row.getString("details")))
                .add("step", row.getInt("step"))
                .add("id", row.getInt("id"))
                .build();
    }

    static JsonObject next(Db d, int id, int correct) throws Exception {
        long deadline = System.currentTimeMillis() + QUESTION_MS + (correct == 0 ? 0 : REVEAL_MS);
        var state = json("correct", correct, "deadline", deadline);
        int step =
                d.one(
                                """
INSERT AuditLogs(ActorID,ActionType,TargetEntity,TargetID,Details)
OUTPUT INSERTED.LogID step VALUES(?,'QUIZ_QUESTION','MiniGameConfigs',?,?)
""",
                                d.uid,
                                id,
                                state.toString())
                        .getInt("step");
        return Json.createObjectBuilder(state).add("id", id).add("step", step).build();
    }

    static JsonObject present(Db d, JsonObject state, JsonArray questions, int max, boolean advanced)
            throws Exception {
        int id = state.getInt("id"), correct = state.getInt("correct");
        var q = questions.getJsonObject(correct);
        long remaining = state.getJsonNumber("deadline").longValue() - System.currentTimeMillis();
        return json(
                "status", advanced ? "NEXT" : "QUESTION",
                "gameId", id,
                "roundId", Tokens.issue(d, "game", json("id", id, "step", state.getInt("step"))),
                "questions", Json.createArrayBuilder()
                        .add(Json.createObjectBuilder(q).remove("answer").remove("correct")).build(),
                "correctCount", correct,
                "total", questions.size(),
                "cap", max,
                "durationMs", QUESTION_MS,
                "revealMs", advanced ? REVEAL_MS : 0,
                "remainingMs", Math.max(0, remaining));
    }
}
