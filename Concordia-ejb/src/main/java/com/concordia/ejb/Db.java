// Db.java | Concordia Group 04 | 2026-12-21 | v1.0
package com.concordia.ejb;

import jakarta.json.*;

import java.io.*;
import java.math.*;
import java.sql.*;
import java.time.*;
import java.util.*;

/** Per-call SQL helpers. Connections participate in the enclosing EJB transaction. */
final class Db {
    private static volatile javax.sql.DataSource verifiedSource;
    private static volatile Boolean azureExtended;

    // Validate the actual database behind the pool once per DataSource before API or scheduled work.
    static Connection azure(javax.sql.DataSource source) throws SQLException {
        Connection connection = source.getConnection();
        if (verifiedSource == source) return connection;
        try (var statement = connection.createStatement();
                var result = statement.executeQuery(
                        "SELECT DB_NAME(), CAST(SERVERPROPERTY('EngineEdition') AS int)")) {
            if (!result.next() || !"concordiaDB".equalsIgnoreCase(result.getString(1))
                    || result.getInt(2) != 5) {
                throw new SQLException("Azure SQL concordiaDB is required.");
            }
            verifiedSource = source;
            return connection;
        } catch (SQLException ex) {
            connection.close();
            throw ex;
        }
    }

    final Connection connection;
    final JsonObject input;
    final int uid;
    final String role;
    static final ZoneId VN = ZoneId.of("Asia/Ho_Chi_Minh");

    Db(Connection c, JsonObject data, int user, String role) {
        connection = c;
        input = data;
        uid = user;
        this.role = role;
    }

    private static void put(JsonObjectBuilder b, String k, Object v) {
        if (v == null) b.addNull(k);
        else if (v instanceof JsonValue j) b.add(k, j);
        else if (v instanceof BigDecimal bd) b.add(k, bd);
        else if (v instanceof Integer n) b.add(k, n);
        else if (v instanceof Long n) b.add(k, n);
        else if (v instanceof Number n) b.add(k, new BigDecimal(n.toString()));
        else if (v instanceof Boolean flag) b.add(k, flag);
        else if (v instanceof Timestamp t)
            b.add(k, t.toLocalDateTime().atOffset(ZoneOffset.UTC).toString());
        else b.add(k, v.toString());
    }

    static JsonObject json(Object... pairs) {
        var b = Json.createObjectBuilder();
        for (int i = 0; i < pairs.length; i += 2) put(b, (String) pairs[i], pairs[i + 1]);
        return b.build();
    }

    static JsonObject status(String value) {
        return json("status", value);
    }

    static JsonObject parse(String s) {
        try (var r = Json.createReader(new StringReader(s))) {
            return r.readObject();
        }
    }

    static void check(boolean condition) {
        if (!condition) throw new IllegalArgumentException();
    }

    static String str(JsonObject o, String k) {
        var v = o.get(k);
        return v instanceof JsonString s
                ? s.getString()
                : v == null || v == JsonValue.NULL ? "" : v.toString();
    }

    String raw(String k) {
        var v = input.get(k);
        return v instanceof JsonString js ? js.getString() : "";
    }

    String s(String k) {
        return str(input, k).strip();
    }

    String required(String k, int limit) {
        String v = s(k);
        check(!v.isEmpty() && v.length() <= limit);
        return v;
    }

    int id(String k) {
        int i = Integer.parseInt(s(k));
        check(i > 0);
        return i;
    }

    int range(String k, int min, int max) {
        int i = Integer.parseInt(s(k));
        check(i >= min && i <= max);
        return i;
    }

    static LocalDateTime utc(String date) {
        return OffsetDateTime.parse(date).withOffsetSameInstant(ZoneOffset.UTC).toLocalDateTime();
    }

    static LocalDateTime now() {
        return LocalDateTime.now(ZoneOffset.UTC).withNano(0);
    }

    void allow(String... roles) {
        if (uid < 1 || !List.of(roles).contains(role)) throw new SecurityException();
    }

    PreparedStatement statement(String sql, Object... params) throws SQLException {
        PreparedStatement st = connection.prepareStatement(sql);
        st.setQueryTimeout(20);
        for (int i = 0; i < params.length; i++) st.setObject(i + 1, params[i]);
        return st;
    }

    int update(String sql, Object... params) throws SQLException {
        try (var st = statement(sql, params)) {
            return st.executeUpdate();
        }
    }

    JsonArray rows(String sql, Object... params) throws SQLException {
        var result = Json.createArrayBuilder();
        try (var st = statement(sql, params);
                var rs = st.executeQuery()) {
            var meta = rs.getMetaData();
            while (rs.next()) {
                var row = Json.createObjectBuilder();
                for (int i = 1; i <= meta.getColumnCount(); i++) {
                    String key = meta.getColumnLabel(i);
                    Object value = rs.getObject(i);
                    if ("bannerUrl".equalsIgnoreCase(key)
                            && !Media.publicPath(value)
                            && !(value instanceof String u
                                    && u.startsWith("https://images.unsplash.com/"))) continue;
                    if ("avatarUrl".equalsIgnoreCase(key) && !Media.publicPath(value)) continue;
                    if (value != null) put(row, key, value);
                }
                result.add(row);
            }
        }
        return result.build();
    }

    JsonObject one(String sql, Object... params) throws SQLException {
        var list = rows(sql, params);
        return list.isEmpty() ? JsonValue.EMPTY_JSON_OBJECT : list.getJsonObject(0);
    }

    void audit(String action, String entity, int target) throws SQLException {
        update(
                "INSERT AuditLogs(ActorID,ActionType,TargetEntity,TargetID)"
                        + " VALUES(NULLIF(?,0),?,?,?)",
                uid,
                action,
                entity,
                target);
    }

    private Boolean extended;

    boolean extended() throws SQLException {
        if (verifiedSource != null && azureExtended != null) return azureExtended;
        if (extended == null) {
            extended =
                    one("SELECT COUNT(*) n FROM sys.tables WHERE schema_id=SCHEMA_ID('dbo') AND"
                            + " name IN"
                            + " ('EventOptions','RegistrationRequests','NotificationPreferences')")
                                    .getInt("n")
                            == 3;
            if (verifiedSource != null && extended) azureExtended = Boolean.TRUE;
        }
        return extended;
    }

    private Boolean hasThemeColor;
    private String contentJsonCol;
    private Boolean hasCoordinates;

    boolean hasThemeColor() throws SQLException {
        if (hasThemeColor == null)
            hasThemeColor =
                    one("SELECT IIF(COL_LENGTH('dbo.Events','ThemeColor') IS NOT NULL,1,0) ok")
                                    .getInt("ok")
                            == 1;
        return hasThemeColor;
    }

    String contentJsonColumn() throws SQLException {
        if (contentJsonCol == null) {
            var r =
                    one(
                            "SELECT CASE"
                                    + " WHEN COL_LENGTH('dbo.Events','LayoutJson') IS NOT NULL THEN 'LayoutJson'"
                                    + " WHEN COL_LENGTH('dbo.Events','ContentJson') IS NOT NULL THEN 'ContentJson'"
                                    + " ELSE '' END col");
            contentJsonCol = r.getString("col", "");
        }
        return contentJsonCol;
    }

    boolean hasContentJson() throws SQLException {
        return !contentJsonColumn().isEmpty();
    }

    boolean hasCoordinates() throws SQLException {
        if (hasCoordinates == null)
            hasCoordinates =
                    one("SELECT IIF(COL_LENGTH('dbo.Events','Latitude') IS NOT NULL AND COL_LENGTH('dbo.Events','Longitude') IS NOT NULL,1,0) ok")
                                    .getInt("ok")
                            == 1;
        return hasCoordinates;
    }

    JsonObject policy() throws SQLException {
        String terms =
                one("SELECT TOP 1 TermsJson terms FROM PolicyVersions WHERE"
                        + " EffectiveAt<=GETUTCDATE() ORDER BY EffectiveAt DESC,VersionID DESC")
                        .getString("terms", "{}");
        return parse(terms);
    }
}
