// File: QtPortalBean.java
// Purpose: Expose portal data to Facelets.
// Created: 2026-12-21
// Author: Group 04
// Version: 1.0
// Copyright (c) 2026 Group 04
// Changes: Initial Jakarta EE migration.

package com.concordia.web;

import com.concordia.ejb.QtPortalService;
import jakarta.ejb.EJB;
import jakarta.enterprise.context.RequestScoped;
import jakarta.inject.Named;

/**
 * Expose portal data to Facelets.
 *
 * @author Group 04
 * @version 1.0
 */
@Named
@RequestScoped
public class QtPortalBean {

    @EJB
    private QtPortalService portalService;

    /**
     * Resolve the title for the current view.
     *
     * @return page title
     */
    public String getPageTitle() {
        return portalService.getPageTitle();
    }
}
