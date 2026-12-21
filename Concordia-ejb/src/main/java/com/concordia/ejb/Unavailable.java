// Unavailable.java | Concordia Group 04 | 2026-12-21 | v1.0
package com.concordia.ejb;

/** Public, non-sensitive explanation for an unavailable integration. */
class Unavailable extends RuntimeException {
    Unavailable(String message) {
        super(message);
    }
}
