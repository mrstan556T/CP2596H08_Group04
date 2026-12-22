package com.concordia.ejb;

import java.net.URI;
import java.nio.file.*;
import java.util.Arrays;

public class BlobRoundTrip {
    public static void main(String[] args) {
        try {
            String file = java.util.UUID.randomUUID() + ".jpeg";
            for (String prefix : java.util.List.of("", "events/12/", "avatars/25/"))
                if (!Media.publicName(prefix + file)) throw new AssertionError();
            for (String prefix :
                    java.util.List.of(
                            "private/",
                            "evidence/1/",
                            "../private/",
                            "events/0/",
                            "events/1/../",
                            "avatars//",
                            "events/1/%2e%2e/"))
                if (Media.publicName(prefix + file)) throw new AssertionError();
            var config = new java.util.Properties();
            config.setProperty(
                    "AZURE_BLOB_CONTAINER_URL",
                    "https://concordiaimage.blob.core.windows.net/concordia-image?test=only");
            config.setProperty("AZURE_BLOB_SAS", "?test=only");
            if (!"test=only".equals(Media.location(config, "media/test.jpeg").getRawQuery()))
                throw new AssertionError();
            config.setProperty("AZURE_BLOB_SAS", "?test=other");
            try {
                Media.location(config, "media/test.jpeg");
                throw new AssertionError();
            } catch (Unavailable expected) {
                // Conflicting values must fail before the HTTP request.
            }
            URI target = URI.create(System.getenv("ISOLATED_BLOB_URL"));
            if (!"127.0.0.1".equals(target.getHost())
                    || !"http".equals(target.getScheme())
                    || !target.getPath().startsWith("/localqa/qa-")) throw new SecurityException();
            byte[] data =
                    Files.readAllBytes(
                            Path.of("Concordia-war/src/main/webapp/resources/assets/2.jpg"));
            Media.upload(Media.request(target), "jpeg", data);
            if (!Arrays.equals(data, Media.download(Media.request(target))))
                throw new IllegalStateException();
            System.out.println("CHECK Private Azurite blob round trip OK");
        } catch (Exception e) {
            System.err.println("FAIL " + e.getClass().getSimpleName());
            System.exit(1);
        }
    }
}
