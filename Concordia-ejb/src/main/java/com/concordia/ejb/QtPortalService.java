// File: QtPortalService.java
// Purpose: Provide the public portal identity.
// Created: 2026-12-21
// Author: Group 04
// Version: 1.0
// Copyright (c) 2026 Group 04
// Changes: Initial Jakarta EE migration.

package com.concordia.ejb;

import jakarta.ejb.Stateless;

/**
 * Provide the public portal identity.
 *
 * @author Group 04
 * @version 1.0
 */
@Stateless
public class QtPortalService {

    /**
     * Get the title shared by the web view and readiness check.
     *
     * @return public application title
     */
    public String getPageTitle() {
        return "Concordia — Events in Can Tho";
    }
}
