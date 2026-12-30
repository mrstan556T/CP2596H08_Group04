// Identity.java | Concordia Group 04 | 2026-12-21 | v1.0
package com.concordia.ejb;

import static com.concordia.ejb.Db.*;

import jakarta.json.*;
import jakarta.mail.*;
import jakarta.mail.internet.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.*;
import java.util.*;

import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;

/** Password verification, session revocation and single-use mail challenges. */
final class Identity {
    static final SecureRandom RANDOM = new SecureRandom();
    static final Base64.Encoder B64 = Base64.getUrlEncoder().withoutPadding();
    static final String FIELDS =
            "UserID id,Role role,Email email,AccountStatus state,PasswordHash hash, EmailVerifiedAt"
                + " verified, (SELECT COALESCE(MAX(LogID),0) FROM AuditLogs WHERE TargetEntity IN"
                + " ('members','moderators','Users') AND TargetID=Users.UserID AND ActionType IN"
                + " ('SUSPEND','FREEZE_SALES','RESTORE','REVOKE_SESSIONS')) generation";

    static byte[] digest(String text) throws Exception {
        return MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8));
    }

    static String stamp(JsonObject user) throws Exception {
        return B64.encodeToString(
                digest(
                        user.getString("hash")
                                + user.getString("role")
                                + user.getString("email")
                                + ":"
                                + str(user, "generation")));
    }

    static String password(String raw, String old) throws Exception {
        if (raw == null || raw.length() > 128)
            throw new Unavailable("Password must be 8–128 characters.");
        var salt = new byte[16];
        if (old == null) {
            if (raw.length() < 8
                    || !raw.matches(".*[A-Z].*")
                    || !raw.matches(".*[a-z].*")
                    || !raw.matches(".*[0-9].*"))
                throw new Unavailable(
                        "Password must be 8–128 characters and include uppercase, lowercase, and a"
                                + " number.");
            RANDOM.nextBytes(salt);
        } else salt = Base64.getUrlDecoder().decode(old.split(":")[1]);
        var spec = new PBEKeySpec(raw.toCharArray(), salt, 600000, 256);
        try {
            byte[] key =
                    SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256")
                            .generateSecret(spec)
                            .getEncoded();
            return "pbkdf2-sha256-600000:"
                    + B64.encodeToString(salt)
                    + ":"
                    + B64.encodeToString(key);
        } finally {
            spec.clearPassword();
        }
    }

    static boolean matches(String raw, String hash) throws Exception {
        if (raw == null || raw.isEmpty() || hash == null || !hash.startsWith("pbkdf2-sha256-600000:"))
            return false;
        String[] parts = hash.split(":");
        if (parts.length != 3) return false;
        return MessageDigest.isEqual(
                password(raw, hash).getBytes(StandardCharsets.UTF_8),
                hash.getBytes(StandardCharsets.UTF_8));
    }

    private static volatile Path cachedConfigPath;
    private static volatile java.nio.file.attribute.FileTime cachedConfigMtime;
    private static volatile Properties cachedConfig;

    static Properties config() throws Exception {
        String path = System.getenv("CONCORDIA_SERVICES");
        if (path == null) {
            Path pointer =
                    Path.of(
                            System.getProperty("com.sun.aas.instanceRoot", "."),
                            "config",
                            "concordia-services.path");
            if (!Files.isRegularFile(pointer)) return new Properties();
            path = Files.readString(pointer).strip();
        }
        Path file = Path.of(path);
        if (!Files.isRegularFile(file)) return new Properties();
        var mtime = Files.getLastModifiedTime(file);
        if (cachedConfig != null
                && file.equals(cachedConfigPath)
                && mtime.equals(cachedConfigMtime)) return cachedConfig;
        synchronized (Identity.class) {
            if (cachedConfig != null
                    && file.equals(cachedConfigPath)
                    && mtime.equals(cachedConfigMtime)) return cachedConfig;
            var p = new Properties();
            try (var reader = Files.newBufferedReader(file)) {
                p.load(reader);
            }
            cachedConfigPath = file;
            cachedConfigMtime = mtime;
            cachedConfig = p;
            return p;
        }
    }

    static void mailInvite(String to, String username, String tempPassword) throws Exception {
        deliver(
                to,
                "Your Concordia Moderator invitation",
                "You have been invited as a Concordia Moderator.\n\n"
                        + "Username: "
                        + username
                        + "\nEmail: "
                        + to
                        + "\nTemporary password: "
                        + tempPassword
                        + "\n\nSign in on Concordia with these details and enter the 6-digit"
                        + " verification code sent to your email to activate your account.");
    }

    static void mail(String to, String code) throws Exception {
        deliver(
                to,
                "Your Concordia verification code",
                code == null
                        ? "You have been invited as a Concordia Moderator. Use Forgot password on"
                                + " the shared sign-in screen with this email to activate your"
                                + " account."
                        : "Your code is "
                                + code
                                + ". It expires in 10 minutes. Never share it. If you did not"
                                + " request this, ignore this email.");
    }

    static void deliver(String to, String subject, String body) throws Exception {
        var settings = config();
        var address = settings.getProperty("GMAIL_ADDRESS", "");
        var key = settings.getProperty("GMAIL_APP_PASSWORD", "").replace(" ", "");
        if (address.isBlank() || key.isEmpty())
            throw new Unavailable("Email verification is not configured.");
        var p = new Properties();
        p.setProperty("mail.smtp.auth", "true");
        p.setProperty("mail.smtp.starttls.enable", "true");
        p.setProperty("mail.smtp.starttls.required", "true");
        p.setProperty("mail.smtp.ssl.checkserveridentity", "true");
        p.setProperty("mail.smtp.connectiontimeout", "8000");
        p.setProperty("mail.smtp.timeout", "10000");
        p.setProperty("mail.smtp.writetimeout", "10000");
        var sf = (javax.net.ssl.SSLSocketFactory) Tls.context().getSocketFactory();
        p.put("mail.smtp.ssl.socketFactory", sf);
        Session session = Session.getInstance(p);
        var msg = new MimeMessage(session);
        msg.setFrom(new InternetAddress(address, true));
        msg.setRecipient(Message.RecipientType.TO, new InternetAddress(to, true));
        msg.setSubject(subject);
        msg.setText(body, "UTF-8");
        try (var transport = session.getTransport("smtp")) {
            transport.connect("smtp.gmail.com", 587, address, key);
            transport.sendMessage(msg, msg.getAllRecipients());
        } catch (MessagingException e) {
            throw new Unavailable("Could not deliver email. Please try later.");
        }
    }

    static String role(JsonObject u) {
        return "PLATFORM_MANAGEMENT".equals(u.getString("role")) ? "ADMIN" : u.getString("role");
    }

    static boolean invited(JsonObject u) {
        return "PENDING".equals(u.getString("state", ""))
                && "MODERATOR".equals(u.getString("role", ""));
    }

    static boolean usable(JsonObject u) {
        return u.containsKey("verified")
                && Set.of("ACTIVE", "RESTRICTED").contains(u.getString("state"));
    }

    static JsonObject session(JsonObject u, boolean fresh) throws Exception {
        if (!usable(u)) return status("ANONYMOUS");
        var res = json("status", "AUTHENTICATED", "userId", u.getInt("id"), "role", role(u));
        return fresh ? Json.createObjectBuilder(res).add("_stamp", stamp(u)).build() : res;
    }

    static JsonObject send(
            Db db, JsonObject user, String purpose, String destination, String payload)
            throws Exception {
        String token =
                UUID.randomUUID()
                        + "."
                        + B64.encodeToString(payload.getBytes(StandardCharsets.UTF_8));
        if (!user.isEmpty()) {
            int id = user.getInt("id");
            int recent =
                    db.one(
                                    "SELECT COUNT(*) n FROM AuthChallenges WITH(UPDLOCK,HOLDLOCK)"
                                            + " WHERE UserID=? AND"
                                            + " ExpiresAt>DATEADD(second,540,GETUTCDATE())",
                                    id)
                            .getInt("n");
            if (recent > 0) throw new Unavailable("Wait a minute before requesting another code.");
            String code = String.valueOf(100000 + RANDOM.nextInt(900000));
            db.update(
                    "UPDATE AuthChallenges SET ConsumedAt=GETUTCDATE() WHERE UserID=? AND Purpose=?"
                            + " AND ConsumedAt IS NULL",
                    id,
                    purpose);
            db.update(
                    "INSERT AuthChallenges(UserID,Purpose,CodeHash,ContextHash,ExpiresAt)"
                            + " VALUES(?,?,?,?,DATEADD(minute,10,GETUTCDATE()))",
                    id,
                    purpose,
                    digest(token + code),
                    digest(token));
            mail(destination, code);
        }
        return json("status", "OTP_REQUIRED", "challengeId", token);
    }

    static JsonObject verify(Db db, String purpose) throws Exception {
        String token = db.required("challengeId", 1500);
        var row =
                db.one(
                        "SELECT ChallengeID id,UserID uid,Purpose kind FROM AuthChallenges"
                                + " WITH(UPDLOCK) WHERE ContextHash=? AND ConsumedAt IS NULL AND"
                                + " Attempts<5 AND ExpiresAt>GETUTCDATE()",
                        digest(token));
        if (row.isEmpty() || !purpose.equals(row.getString("kind"))) return null;
        try (var st =
                        db.statement(
                                "SELECT CodeHash FROM AuthChallenges WHERE ChallengeID=?",
                                row.getInt("id"));
                var rs = st.executeQuery()) {
            check(rs.next());
            if (!MessageDigest.isEqual(rs.getBytes(1), digest(token + db.required("otp", 6)))) {
                rs.close();
                db.update(
                        "UPDATE AuthChallenges SET Attempts=Attempts+1 WHERE ChallengeID=?",
                        row.getInt("id"));
                return null;
            }
        }
        db.update(
                "UPDATE AuthChallenges SET ConsumedAt=GETUTCDATE() WHERE ChallengeID=?",
                row.getInt("id"));
        return db.one("SELECT " + FIELDS + " FROM Users WHERE UserID=?", row.getInt("uid"));
    }

    static JsonObject auth(Db db, String op, JsonObject current) throws Exception {
        if (op.equals("auth.session")) return session(current, false);
        if (op.equals("auth.verifyOtp") || op.equals("auth.resetConfirm")) {
            boolean reset = op.equals("auth.resetConfirm");
            var user = verify(db, reset ? "RESET" : "LOGIN");
            if (user == null) return status("INVALID");
            int id = user.getInt("id");
            if (reset) {
                check(usable(user) || invited(user));
                db.update(
                        "UPDATE Users SET"
                            + " PasswordHash=?,AccountStatus=IIF(AccountStatus='PENDING','ACTIVE',AccountStatus),EmailVerifiedAt=COALESCE(EmailVerifiedAt,GETUTCDATE())"
                            + " WHERE UserID=?",
                        password(db.raw("newPassword"), null),
                        id);
                db.update(
                        "UPDATE AuthChallenges SET ConsumedAt=GETUTCDATE() WHERE UserID=? AND"
                                + " ConsumedAt IS NULL",
                        id);
                db.update(
                        "INSERT AuditLogs(ActorID,ActionType,TargetEntity,TargetID)"
                                + " VALUES(?,'RECOVERY','Users',?)",
                        id,
                        id);
                return status("UPDATED");
            }
            if ("PENDING".equals(user.getString("state"))) {
                db.update(
                        "UPDATE Users SET EmailVerifiedAt=GETUTCDATE(),AccountStatus='ACTIVE' WHERE"
                                + " UserID=?",
                        id);
                user = db.one("SELECT " + FIELDS + " FROM Users WHERE UserID=?", id);
            }
            return session(user, true);
        }
        String email = db.required("email", 100).toLowerCase(Locale.ROOT);
        if (op.equals("auth.register")) {
            String username = db.required("username", 50);
            check(
                    username.matches("[a-zA-Z0-9_.-]{3,50}")
                            && email.matches("[^\\s@,;<>]+@[^\\s@,;<>]+\\.[a-zA-Z]{2,}"));
            if (!db.one(
                            "SELECT TOP 1 UserID id FROM Users WHERE Email=? OR Username=?",
                            email,
                            username)
                    .isEmpty())
                throw new Unavailable(
                        "An account with this email or username already exists.");
            db.update(
                    "INSERT Users(Email,Username,FullName,PasswordHash,AccountStatus)"
                            + " VALUES(?,?,?,?,'PENDING')",
                    email,
                    username,
                    username,
                    password(db.raw("password"), null));
            var user = db.one("SELECT " + FIELDS + " FROM Users WHERE Email=?", email);
            return send(db, user, "LOGIN", email, "");
        }
        var user =
                db.one(
                        "SELECT "
                                + FIELDS
                                + " FROM Users WHERE "
                                + (email.contains("@") ? "Email" : "Username")
                                + "=?",
                        email);
        if (op.equals("auth.resetRequest")) {
            // Never send a reset to an arbitrary destination or expose account existence.
            if (!email.matches("[^\\s@,;<>]+@[^\\s@,;<>]+[.][a-zA-Z]{2,}"))
                return status("INVALID");
            if ((!usable(user) && !invited(user))
                    || !email.contains("@")
                    || (!user.isEmpty() && role(user).equals("ADMIN")))
                user = JsonValue.EMPTY_JSON_OBJECT;
            return send(db, user, "RESET", user.getString("email", email), "");
        }
        check(op.equals("auth.login"));
        if (user.isEmpty() || !matches(db.raw("currentPassword"), user.getString("hash")))
            return status("INVALID");
        String st = user.getString("state", "");
        if ("LOCKED".equals(st)) {
            var flag = db.one("SELECT FlagReason reason FROM Users WHERE UserID=?", user.getInt("id"));
            return json("status", "LOCKED", "reason", str(flag, "reason"));
        }
        if ("CLOSED".equals(st)) return status("CLOSED");
        if (st.equals("PENDING")
                || usable(user) && !role(user).equals("MEMBER"))
            return send(db, user, "LOGIN", user.getString("email"), "");
        return session(user, true);
    }
}
