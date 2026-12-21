// File: QtHealthServlet.java
// Purpose: Check the web and EJB modules.
// Created: 2026-12-21
// Author: Group 04
// Version: 1.0
// Copyright (c) 2026 Group 04
// Changes: Initial Jakarta EE migration.

package com.concordia.web;

import com.concordia.ejb.QtPortalService;
import jakarta.ejb.EJB;
import jakarta.json.Json;
import jakarta.servlet.annotation.WebServlet;
import jakarta.servlet.http.HttpServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;

/**
 * Check the web and EJB modules.
 *
 * @author Group 04
 * @version 1.0
 */
@WebServlet("/api/health")
public class QtHealthServlet extends HttpServlet {

    private static final long serialVersionUID = 1L;

    @EJB
    private QtPortalService portalService;

    /**
     * Check the local EJB without opening a database connection.
     *
     * @param request incoming request
     * @param response JSON response
     * @throws IOException if sending the response fails
     */
    @Override
    protected void doGet(HttpServletRequest request,
            HttpServletResponse response) throws IOException {
        response.setContentType("application/json;charset=UTF-8");
        response.setHeader("Cache-Control", "no-store");
        response.getWriter().print(Json.createObjectBuilder()
                .add("application", portalService.getPageTitle())
                .add("status", "UP")
                .build());
    }
}
