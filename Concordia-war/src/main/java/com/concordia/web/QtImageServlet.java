// QtImageServlet.java | Concordia Group 04 | 2026-12-21 | v1.0
package com.concordia.web;

import com.concordia.ejb.Media;

import jakarta.servlet.annotation.WebServlet;
import jakarta.servlet.http.*;

import java.io.IOException;

/** Serve public image uploads with an explicit MIME type. */
@WebServlet("/media/*")
public class QtImageServlet extends HttpServlet {
    @Override
    protected void doGet(HttpServletRequest req, HttpServletResponse res) throws IOException {
        String path = req.getPathInfo();
        if (path == null || !path.startsWith("/") || !Media.publicName(path.substring(1))) {
            res.sendError(404);
            return;
        }
        byte[] file;
        try {
            file = Media.publicImage(path.substring(1));
        } catch (Exception ex) {
            res.sendError(404);
            return;
        }
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setContentType("image/" + path.substring(path.lastIndexOf('.') + 1));
        res.setContentLength(file.length);
        res.setHeader("Cache-Control", "public, max-age=3600");
        res.getOutputStream().write(file);
    }
}
