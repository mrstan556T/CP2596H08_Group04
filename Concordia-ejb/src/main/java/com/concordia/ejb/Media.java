// Media.java | Concordia Group 04 | 2026-12-21 | v1.0
package com.concordia.ejb;

import java.net.*;
import java.net.http.*;
import java.time.Duration;
import java.util.*;

/** Use a private Azure container. A container SAS never reaches the browser. */
public final class Media {
    private static HttpRequest.Builder blob(String path) throws Exception {
        Db.check(path.matches("(media|private)/[0-9a-f-]{36}[.](jpeg|png|webp)"));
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
                byte[] bytes = stream.readNBytes(3145729);
                Db.check(bytes.length <= 3145728);
                return bytes;
            }
        }
    }

    static String evidence(String value) throws Exception {
        return save(value, true);
    }

    static String save(String value) throws Exception {
        return save(value, false);
    }

    private static String save(String value, boolean evidence) throws Exception {
        if (value.isBlank()) return null;
        byte[] data = Base64.getDecoder().decode(value.substring(value.indexOf(',') + 1));
        Db.check(data.length > 12 && data.length <= 3145728);
        String ext;
        if (data[0] == -1 && data[1] == -40 && data[2] == -1) ext = "jpeg";
        else if (data[0] == -119 && data[1] == 80 && data[2] == 78 && data[3] == 71) ext = "png";
        else if (new String(data, 0, 4).equals("RIFF") && new String(data, 8, 4).equals("WEBP"))
            ext = "webp";
        else throw new IllegalArgumentException();
        String path = (evidence ? "private/" : "media/") + UUID.randomUUID() + "." + ext;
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
            if (client.send(request, HttpResponse.BodyHandlers.discarding()).statusCode() != 201)
                throw new Unavailable("Could not store this image.");
        }
    }
}
