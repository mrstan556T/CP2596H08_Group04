// Tls.java | Concordia Group 04 | 2026-12-21 | v1.1
package com.concordia.ejb;

import java.net.http.HttpClient;
import java.nio.file.*;
import java.security.KeyStore;
import java.time.Duration;

import javax.net.ssl.*;

/** Trust the public CAs from the JDK and reuse TLS/HTTP connection pools across requests. */
final class Tls {
    private static volatile SSLContext cachedContext;
    private static volatile HttpClient sharedClient;

    static SSLContext context() throws Exception {
        SSLContext ssl = cachedContext;
        if (ssl != null) return ssl;
        synchronized (Tls.class) {
            if (cachedContext != null) return cachedContext;
            var store =
                    KeyStore.getInstance(
                            Path.of(System.getProperty("java.home"), "lib", "security", "cacerts")
                                    .toFile(),
                            "changeit".toCharArray());
            var tm = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
            tm.init(store);
            ssl = SSLContext.getInstance("TLS");
            ssl.init(null, tm.getTrustManagers(), null);
            cachedContext = ssl;
            return ssl;
        }
    }

    static HttpClient httpClient() throws Exception {
        HttpClient client = sharedClient;
        if (client != null) return client;
        synchronized (Tls.class) {
            if (sharedClient != null) return sharedClient;
            sharedClient =
                    HttpClient.newBuilder()
                            .sslContext(context())
                            .connectTimeout(Duration.ofSeconds(8))
                            .build();
            return sharedClient;
        }
    }
}
