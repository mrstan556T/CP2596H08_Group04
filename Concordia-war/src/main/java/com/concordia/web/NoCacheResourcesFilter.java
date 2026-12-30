// NoCacheResourcesFilter.java | Concordia Group 04 | 2026-12-29 | v1.0
package com.concordia.web;

import jakarta.servlet.*;
import jakarta.servlet.annotation.WebFilter;
import jakarta.servlet.http.HttpServletResponse;

import java.io.IOException;

/** Prevent browsers from serving stale ES modules or stylesheets after redeployment. */
@WebFilter(urlPatterns = {"/resources/js/*", "/resources/css/*"})
public class NoCacheResourcesFilter implements Filter {
    @Override
    public void doFilter(ServletRequest request, ServletResponse response, FilterChain chain)
            throws IOException, ServletException {
        if (response instanceof HttpServletResponse res) {
            res.setHeader("Cache-Control", "no-cache, must-revalidate");
            res.setHeader("Pragma", "no-cache");
        }
        chain.doFilter(request, response);
    }
}
