// Tokens.java | Concordia Group 04 | 2026-12-21 | v1.0
package com.concordia.ejb;

import static com.concordia.ejb.Db.*;

import jakarta.json.*;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;

import javax.crypto.*;

/** Short-lived server-authenticated quotes. Restarting the application expires them. */
final class Tokens {
    private static final byte[] KEY = new byte[32];

    static {
        Identity.RANDOM.nextBytes(KEY);
    }

    private static byte[] mac(String value) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new javax.crypto.spec.SecretKeySpec(KEY, "HmacSHA256"));
        return mac.doFinal(value.getBytes(StandardCharsets.UTF_8));
    }

    static String issue(Db d, String name, JsonObject body) throws Exception {
        String base =
                Identity.B64.encodeToString(
                        json(
                                        "user",
                                        d.uid,
                                        "name",
                                        name,
                                        "body",
                                        body,
                                        "expires",
                                        System.currentTimeMillis() + 600000)
                                .toString()
                                .getBytes(StandardCharsets.UTF_8));
        return base + "." + Identity.B64.encodeToString(mac(base));
    }

    static JsonObject read(Db d, String name, String token) throws Exception {
        String[] parts = token.split("[.]");
        check(parts.length == 2 && token.length() < 5000);
        var decoder = Base64.getUrlDecoder();
        check(MessageDigest.isEqual(decoder.decode(parts[1]), mac(parts[0])));
        var data = parse(new String(decoder.decode(parts[0]), StandardCharsets.UTF_8));
        check(
                data.getInt("user") == d.uid
                        && name.equals(data.getString("name"))
                        && data.getJsonNumber("expires").longValue() > System.currentTimeMillis());
        return data.getJsonObject("body");
    }
}
