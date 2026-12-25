// Media.java | Concordia Group 04 | 2026-12-21 | v1.0
package com.concordia.ejb;

import java.net.*;
import java.net.http.*;
import java.time.Duration;
import java.util.*;

/** Use a private Azure container. A container SAS never reaches the browser. */
public final class Media {
    private static final String FILE =
            "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](jpeg|png|webp)";

    // Keep existing flat media URLs readable. Never accept a private path on the public route.
    public static boolean publicName(String name) {
        return name != null && name.matches("(?:(?:events|avatars)/[1-9][0-9]{0,9}/)?" + FILE);
    }

    static boolean publicPath(Object value) {
        return value instanceof String path && path.startsWith("media/")
                && publicName(path.substring(6));
    }

    private static HttpRequest.Builder blob(String path) throws Exception {
        Db.check(
                publicPath(path)
                        || path.matches("private/(?:evidence/[1-9][0-9]{0,9}/)?" + FILE));
        var config = Identity.config();
        return request(location(config, path));
    }

    static URI location(Properties config, String path) throws Unavailable {
        String container =
                config.getProperty("AZURE_BLOB_CONTAINER_URL", "").strip().replaceFirst("/$", "");
        String token = config.getProperty("AZURE_BLOB_SAS", "").strip();
        if (token.startsWith("?")) token = token.substring(1);
        int query = container.indexOf('?');
        if (query >= 0) {
            String embedded = container.substring(query + 1);
            if (token.isEmpty()) token = embedded;
            else if (!embedded.equals(token))
                throw new Unavailable("Conflicting storage credentials.");
            container = container.substring(0, query).replaceFirst("/$", "");
        }
        if (!container.matches(
                        "https://[a-z0-9]{3,24}[.]blob[.]core[.]windows[.]net/[a-z0-9-]{3,63}")
                || token.isBlank()) throw new Unavailable("Image storage has not been configured.");
        try {
            return URI.create(container + "/" + path + "?" + token);
        } catch (IllegalArgumentException invalid) {
            throw new Unavailable("Invalid storage configuration.");
        }
    }

    static HttpRequest.Builder request(URI uri) {
        return HttpRequest.newBuilder(uri)
                .timeout(Duration.ofSeconds(20))
                .header("x-ms-version", "2023-11-03");
    }

    private static HttpClient client() throws Exception {
        return HttpClient.newBuilder()
                .sslContext(Tls.context())
                .connectTimeout(Duration.ofSeconds(8))
                .build();
    }

    public static byte[] publicImage(String name) throws Exception {
        return read("media/" + name);
    }

    static byte[] read(String path) throws Exception {
        return download(blob(path));
    }

    static byte[] download(HttpRequest.Builder builder) throws Exception {
        var request = builder.GET().build();
        try (var client = client()) {
            var response = client.send(request, HttpResponse.BodyHandlers.ofInputStream());
            try (var stream = response.body()) {
                Db.check(response.statusCode() == 200);
                byte[] bytes = stream.readNBytes(10485761);
                Db.check(bytes.length <= 10485760);
                return bytes;
            }
        }
    }

    static String evidence(String value, int userId) throws Exception {
        return save(value, "private/evidence/", userId);
    }

    static String avatar(String value, int userId) throws Exception {
        return save(value, "media/avatars/", userId);
    }

    static String banner(String value, int eventId) throws Exception {
        return save(value, "media/events/", eventId);
    }

    private static String save(String value, String folder, int owner) throws Exception {
        if (value.isBlank()) return null;
        Db.check(owner > 0);
        byte[] data = Base64.getDecoder().decode(value.substring(value.indexOf(',') + 1));
        Db.check(data.length > 12 && data.length <= 10485760);
        String ext;
        if (data[0] == -1 && data[1] == -40 && data[2] == -1) ext = "jpeg";
        else if (data[0] == -119 && data[1] == 80 && data[2] == 78 && data[3] == 71) ext = "png";
        else if (new String(data, 0, 4).equals("RIFF") && new String(data, 8, 4).equals("WEBP"))
            ext = "webp";
        else throw new IllegalArgumentException();
        String path = folder + owner + "/" + UUID.randomUUID() + "." + ext;
        upload(blob(path), ext, data);
        return path;
    }

    static void upload(HttpRequest.Builder builder, String ext, byte[] data) throws Exception {
        var request =
                builder.header("x-ms-blob-type", "BlockBlob")
                        .header("Content-Type", "image/" + ext)
                        .header("If-None-Match", "*")
                        .PUT(HttpRequest.BodyPublishers.ofByteArray(data))
                        .build();
        try (var client = client()) {
            var response = client.send(request, HttpResponse.BodyHandlers.discarding());
            if (response.statusCode() != 201) {
                // Never log the request URI, SAS or response body.
                String code =
                        response.headers()
                                .firstValue("x-ms-error-code")
                                .filter(v -> v.matches("[A-Za-z0-9]{1,64}"))
                                .orElse("unknown");
                System.getLogger("Concordia")
                        .log(
                                System.Logger.Level.WARNING,
                                "Blob upload failed, HTTP {0}, Azure code {1}",
                                response.statusCode(),
                                code);
                throw new Unavailable("Could not store this image.");
            }
        } catch (java.io.IOException failure) {
            throw new Unavailable("Image storage is unreachable. Try again.");
        }
    }
}
