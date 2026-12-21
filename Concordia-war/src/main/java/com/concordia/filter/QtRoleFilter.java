// File: QtRoleFilter.java
// Purpose: Guard role-specific API namespaces.
// Created: 2026-12-21
// Author: Group 04
// Version: 1.0
// Copyright (c) 2026 Group 04
// Changes: Initial Jakarta EE migration.

package com.concordia.filter;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.annotation.WebFilter;
import jakarta.servlet.http.HttpFilter;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;

/**
 * Guard role-specific API namespaces.
 *
 * @author Group 04
 * @version 1.0
 */
@WebFilter("/api/*")
public class QtRoleFilter extends HttpFilter {

    private static final long serialVersionUID = 1L;

    /**
     * Only public health and explicitly assigned roles are allowed.
     *
     * @param request container-authenticated request
     * @param response outgoing response
     * @param chain remaining filters
     * @throws IOException if the response cannot be written
     * @throws ServletException if the next component fails
     */
    @Override
    protected void doFilter(HttpServletRequest request,
            HttpServletResponse response, FilterChain chain)
            throws IOException, ServletException {
        String path = request.getServletPath();
        if (request.getPathInfo() != null) {
            path += request.getPathInfo();
        }
        if ("/api/health".equals(path) || "/api/v1".equals(path)) {
            chain.doFilter(request, response);
            return;
        }
        if (request.getUserPrincipal() == null) {
            response.sendError(HttpServletResponse.SC_UNAUTHORIZED);
            return;
        }
        String[] parts = path.split("/", 4);
        String role = switch (parts.length > 2 ? parts[2] : "") {
            case "member" -> "MEMBER";
            case "moderator" -> "MODERATOR";
            case "admin" -> "ADMIN";
            default -> "";
        };
        if (role.isEmpty() || !request.isUserInRole(role)) {
            response.sendError(HttpServletResponse.SC_FORBIDDEN);
            return;
        }
        chain.doFilter(request, response);
    }
}
