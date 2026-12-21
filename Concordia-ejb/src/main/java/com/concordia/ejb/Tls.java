// Tls.java | Concordia Group 04 | 2026-12-21 | v1.0
package com.concordia.ejb;

import java.nio.file.*;
import java.security.KeyStore;

import javax.net.ssl.*;

/** Trust the public CAs from the JDK without changing the domain's TLS settings. */
final class Tls {
    static SSLContext context() throws Exception {
        var store =
                KeyStore.getInstance(
                        Path.of(System.getProperty("java.home"), "lib", "security", "cacerts")
                                .toFile(),
                        "changeit".toCharArray());
        var tm = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
        tm.init(store);
        var ssl = SSLContext.getInstance("TLS");
        ssl.init(null, tm.getTrustManagers(), null);
        return ssl;
    }
}
