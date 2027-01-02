// Booking.java | Concordia Group 04 | 2026-12-21 | v1.0
package com.concordia.ejb;

import static com.concordia.ejb.Db.*;

import jakarta.json.*;

import java.math.*;
import java.time.*;
import java.util.*;

/** Atomic, named registration, simulated USD funds and admission. */
final class Booking {
    static BigDecimal money(JsonObject o, String name) {
        return o.getJsonNumber(name).bigDecimalValue().setScale(2, RoundingMode.UNNECESSARY);
    }

    static long cents(BigDecimal x) {
        return x.movePointRight(2).longValueExact();
    }

    static String key(String value) {
        return UUID.fromString(value).toString();
    }

    static String operation(Db d, String key, String type, BigDecimal amount, Integer ticket)
            throws Exception {
        String id = UUID.randomUUID().toString();
        d.update(
                """
INSERT MoneyOperations(OperationID,RequestKey,OperationType,RequestHash,CreatedAt,PostedAt,Amount,ActorID,TicketID,Status)
VALUES(?,?,?,?,SYSUTCDATETIME(),SYSUTCDATETIME(),?,?,?,'POSTED')
""",
                id,
                key,
                type,
                Identity.digest(d.uid + "|" + type + "|" + amount + "|" + ticket),
                amount,
                d.uid,
                ticket);
        return id;
    }

    static void ledger(
            Db d,
            String op,
            Integer uid,
            Integer ticket,
            String bucket,
            String kind,
            BigDecimal change,
            BigDecimal balance,
            BigDecimal earnings)
            throws Exception {
        d.update(
                """
INSERT MoneyLedger(OperationID,UserID,TicketID,BucketType,TxType,Amount,BalanceAfter,EarningsDelta,Description)
VALUES(?,?,?,?,?,?,?,?,?)
""",
                op,
                uid,
                ticket,
                bucket,
                kind,
                change,
                balance,
                earnings,
                kind);
    }

    static JsonObject wallet(Db d, int uid) throws Exception {
        return d.one(
                "SELECT WalletAvailable available,WalletEscrow escrow,WalletPendingPayout"
                        + " pending,Withdrawable earnings,WithdrawalBlocked blocked FROM Users"
                        + " WITH(UPDLOCK) WHERE UserID=?",
                uid);
    }

    static JsonValue handle(Db d, String op, JsonObject u) throws Exception {
        d.allow("MEMBER");
        if (op.startsWith("wallet.")) {
            var w = wallet(d, d.uid);
            var earn = money(w, "earnings");
            if (op.equals("wallet.summary"))
                return json(
                        "depositEligible",
                        u.getString("state").equals("ACTIVE"),
                        "availableCents",
                        cents(money(w, "available")),
                        "escrowCents",
                        cents(money(w, "escrow")),
                        "topUpCents",
                        cents(money(w, "available").subtract(earn)),
                        "settledCents",
                        cents(earn),
                        "pendingCents",
                        cents(money(w, "pending")),
                        "withdrawalEligible",
                        !w.getBoolean("blocked") && u.getString("state").equals("ACTIVE"));
            boolean deposit = op.equals("wallet.deposit");
            check(u.getString("state").equals("ACTIVE"));
            if (op.equals("wallet.withdraw")) {
                var account = Identity.verify(d, "PAYOUT");
                if (account == null) return status("INVALID");
                check(account.getInt("id") == d.uid && !w.getBoolean("blocked"));
                var p = Accounts.payload(d);
                check(
                        (d.s("amountCents").isEmpty() || d.id("amountCents") == p.getInt("amount"))
                                && (d.s("destination").isEmpty()
                                        || d.s("destination").equals(p.getString("dest")))
                                && (d.s("requestKey").isEmpty()
                                        || d.s("requestKey").equals(p.getString("key"))));
                var amount = BigDecimal.valueOf(p.getInt("amount"), 2);
                var avail = money(w, "available");
                check(avail.compareTo(amount) >= 0);
                var earnDeduct = amount.min(earn);
                d.update(
                        "INSERT PayoutRequests(HostID,Amount,Status,RequestKey,DemoDestination)"
                                + " VALUES(?,?,'PENDING',?,?)",
                        d.uid,
                        amount,
                        p.getString("key"),
                        p.getString("dest"));
                check(
                        d.update(
                                        "UPDATE Users SET"
                                            + " WalletAvailable-=?,Withdrawable-=?,WalletPendingPayout+=?"
                                            + " WHERE UserID=? AND WalletAvailable>=? AND"
                                            + " Withdrawable>=?",
                                        amount,
                                        earnDeduct,
                                        amount,
                                        d.uid,
                                        amount,
                                        earnDeduct)
                                == 1);
                var tx = operation(d, p.getString("key"), "PAYOUT_LOCK", amount, null);
                ledger(
                        d,
                        tx,
                        d.uid,
                        null,
                        "AVAILABLE",
                        "PAYOUT_LOCK",
                        amount.negate(),
                        avail.subtract(amount),
                        earnDeduct.negate());
                ledger(
                        d,
                        tx,
                        d.uid,
                        null,
                        "PENDING_PAYOUT",
                        "PAYOUT_LOCK",
                        amount,
                        money(w, "pending").add(amount),
                        BigDecimal.ZERO);
                var payout =
                        d.one(
                                "SELECT PayoutID id FROM PayoutRequests WHERE RequestKey=? AND"
                                        + " HostID=?",
                                p.getString("key"),
                                d.uid);
                if (!d.one(
                                "SELECT UserID id FROM Users WHERE UserID=? AND (EXISTS(SELECT 1"
                                    + " FROM Events WHERE HostID=? AND RiskHold=1) OR EXISTS(SELECT"
                                    + " 1 FROM Disputes WHERE TargetUserID=Users.UserID AND Status"
                                    + " IN ('OPEN','APPEALED','ESCALATED')))",
                                d.uid,
                                d.uid)
                        .isEmpty()) return status("PENDING");
                Finance.finishPayout(d, payout.getInt("id"), "APPROVE", true);
                return status("PAID");
            }
            int units = d.id("amountCents");
            check(units <= 10000000);
            var amount = BigDecimal.valueOf(units, 2);
            String k = key(d.s("requestKey"));
            if (!deposit) {
                var avail = money(w, "available");
                check(
                        op.equals("wallet.withdrawChallenge")
                                && !w.getBoolean("blocked")
                                && avail.compareTo(amount) >= 0);
                String dest = d.required("destination", 64);
                check(dest.matches("[A-Za-z0-9 _-]{1,64}"));
                return Identity.send(
                        d,
                        u,
                        "PAYOUT",
                        u.getString("email"),
                        json("amount", units, "key", k, "dest", dest).toString());
            }
            if (!d.one(
                            "SELECT OperationID id FROM MoneyOperations WHERE RequestKey=? AND"
                                    + " ActorID=? AND Amount=? AND OperationType='TOP_UP'",
                            k,
                            d.uid,
                            amount)
                    .isEmpty()) return status("POSTED");
            var tx = operation(d, k, "TOP_UP", amount, null);
            d.update("UPDATE Users SET WalletAvailable+=? WHERE UserID=?", amount, d.uid);
            ledger(
                    d,
                    tx,
                    d.uid,
                    null,
                    "AVAILABLE",
                    "TOP_UP",
                    amount,
                    money(w, "available").add(amount),
                    BigDecimal.ZERO);
            var clearing =
                    money(
                            d.one(
                                    "SELECT COALESCE(SUM(Amount),0) balance FROM MoneyLedger"
                                        + " WITH(UPDLOCK,HOLDLOCK) WHERE BucketType='CLEARING'"),
                            "balance");
            ledger(
                    d,
                    tx,
                    null,
                    null,
                    "CLEARING",
                    "TOP_UP",
                    amount.negate(),
                    clearing.subtract(amount),
                    BigDecimal.ZERO);
            return status("POSTED");
        }
        if (op.equals("tickets.list")) {
            String period = d.s("period");
            boolean all = "ALL".equals(period);
            boolean upcoming = "UPCOMING".equals(period);
            check(all || upcoming || period.matches("[0-9]{4}-[0-9]{2}(-[0-9]{2})?"));
            String upcomingFilter =
                    "(e.EndDate>=GETUTCDATE() OR t.AdmissionStatus IN ('VALID','PENDING_PAYMENT','OFFERED','INVITED'))";
            if ("summary".equals(d.s("view"))) {
                check(all && !d.input.containsKey("ticketId"));
                // Paging by immutable ID keeps new purchases from shifting the next batch.
                // Only a separate, owner-checked detail request needs the admission code.
                int before = d.input.containsKey("beforeId") ? d.id("beforeId") : 0;
                var items = d.rows(
                        """
SELECT TOP (101) t.TicketID id, t.EventID eventId, e.Title title, e.StartDate startDate, e.EndDate endDate,
 e.Lifecycle eventStatus, t.AdmissionStatus status,
 CONVERT(bit,IIF(%s,1,0)) upcoming,
 IIF(t.AttendeeID=? AND t.AdmissionStatus IN ('VALID','ADMITTED'),e.Venue,NULL) venue,
 CONVERT(bit,IIF(t.AttendeeID=?,1,0)) isHolder, CONVERT(bit,IIF(b.BuyerID=?,1,0)) isBuyer,
 CONVERT(bit,IIF(t.AttendeeID=? AND t.AdmissionStatus='VALID' AND t.QRCode IS NOT NULL
   AND e.Lifecycle NOT IN ('CANCELLED','CANCELED','POSTPONED'),1,0)) hasQr,
 CONVERT(bit,IIF(t.AttendeeID=? AND t.AdmissionStatus='ADMITTED' AND e.Lifecycle='COMPLETED'
   AND NOT EXISTS(SELECT 1 FROM EventReviews r WHERE r.TicketID=t.TicketID),1,0)) canReview
FROM Tickets t JOIN Events e ON t.EventID=e.EventID JOIN Bookings b ON b.BookingID=t.BookingID
WHERE (t.AttendeeID=? OR b.BuyerID=?) AND (?=0 OR t.TicketID<?)
ORDER BY t.TicketID DESC
""".formatted(upcomingFilter),
                        d.uid, d.uid, d.uid, d.uid, d.uid, d.uid, d.uid, before, before);
                if (items.size() <= 100) return json("items", items);
                return json("items", Json.createArrayBuilder(items.subList(0, 100)).build(),
                        "nextBeforeId", items.getJsonObject(99).getInt("id"));
            }
            boolean detail = d.input.containsKey("ticketId");
            check(!detail || all);
            String filter =
                    detail ? "t.TicketID=?" : all
                            ? "1=1"
                            : upcoming
                                    ? upcomingFilter
                                    : "CONVERT(varchar(10),DATEADD(hour,7,e.StartDate),23) LIKE ?";
            String order = all ? "ORDER BY e.StartDate DESC" : "ORDER BY e.StartDate ASC";
            String sql =
                    """
SELECT TOP 100 t.TicketID id,t.EventID eventId,e.Title title,e.StartDate startDate,e.EndDate endDate,
CASE WHEN b.BuyerID=? THEN (SELECT COALESCE(SUM(m.Amount),0)*100 FROM MoneyOperations m WHERE m.TicketID=t.TicketID AND m.Status='PENDING' AND m.OperationType='REFUND') END pendingCents,
CASE WHEN b.BuyerID=? THEN (t.ActualPaid-t.RefundAmount)*100 END remainingPaidCents,
t.ChangeRefundUntil newStart,CONVERT(bit,IIF(t.ChangeRefundUntil IS NULL,0,1)) scheduleCommitted,
CONVERT(bit,IIF(t.ChangeRefundUntil IS NULL,0,1)) buyerNoticeSaved,
 e.Lifecycle eventStatus,t.AdmissionStatus status,e.RevisionNo version,
 IIF(t.AttendeeID=? AND t.AdmissionStatus IN ('VALID','ADMITTED'),e.Venue,NULL) venue,
 IIF(t.AttendeeID=? AND t.AdmissionStatus='VALID',t.QRCode,NULL) code,
 CONVERT(bit,IIF(t.AttendeeID=?,1,0)) isHolder,CONVERT(bit,IIF(b.BuyerID=?,1,0)) isBuyer,
 CONVERT(bit,IIF(t.AdmissionStatus='VALID' AND b.BuyerID=? AND (e.StartDate>GETUTCDATE() OR e.Lifecycle='POSTPONED'),1,0)) canCancel,
 CONVERT(bit,IIF(t.AdmissionStatus='ADMITTED' AND e.Lifecycle='COMPLETED'
   AND NOT EXISTS(SELECT 1 FROM EventReviews r WHERE r.TicketID=t.TicketID),1,0)) canReview
FROM Tickets t JOIN Events e ON t.EventID=e.EventID JOIN Bookings b ON b.BookingID=t.BookingID
WHERE (t.AttendeeID=? OR b.BuyerID=?) AND %s
%s
"""
                            .formatted(filter, order);
            if (!detail && (all || upcoming)) {
                return d.rows(sql, d.uid, d.uid, d.uid, d.uid, d.uid, d.uid, d.uid, d.uid, d.uid);
            }
            return d.rows(
                    sql,
                    d.uid,
                    d.uid,
                    d.uid,
                    d.uid,
                    d.uid,
                    d.uid,
                    d.uid,
                    d.uid,
                    d.uid,
                    detail ? d.id("ticketId") : period + "%");
        }
        if (op.equals("tickets.checkIn")) {
            int event = d.id("eventId");
            d.one("SELECT EventID id FROM Events WITH(UPDLOCK) WHERE EventID=?", event);
            boolean lookup = d.s("code").isEmpty();
            String criterion =
                    lookup ? "t.TicketID=?" : "t.QRCode COLLATE Latin1_General_100_BIN2=?";
            var row =
                    d.one(
                            """
SELECT t.TicketID id,t.AttendeeID holder,t.AdmissionStatus state,e.Lifecycle lifecycle,
CONVERT(bit,IIF(SYSUTCDATETIME()>=e.CheckInOpensAt AND SYSUTCDATETIME()<e.CheckInClosesAt,1,0)) inWindow
FROM Tickets t WITH(UPDLOCK) JOIN Events e ON t.EventID=e.EventID
WHERE e.EventID=? AND %s AND e.AdmissionPaused=0 AND e.IsSuspended=0 AND e.RiskHold=0
AND EXISTS(SELECT 1 FROM Users WHERE UserID=e.HostID AND AccountStatus IN ('ACTIVE','RESTRICTED')) AND e.ReviewStatus='APPROVED' AND (e.HostID=? OR EXISTS(
SELECT 1 FROM EventStaff WHERE EventID=e.EventID AND HelperID=? AND RevokedAt IS NULL AND ExpiresAt>GETUTCDATE()))
"""
                                    .formatted(criterion),
                            event,
                            lookup ? d.id("ticketId") : d.required("code", 64),
                            d.uid,
                            d.uid);
            if (row.isEmpty()) return status("REVOKED");
            if (lookup)
                check(
                        !d.one(
                                        "SELECT UserID id FROM Users WHERE UserID=? AND Email=? AND"
                                                + " EmailVerifiedAt IS NOT NULL",
                                        row.getInt("holder"),
                                        d.required("holderEmail", 100))
                                .isEmpty());
            if (row.getInt("holder") == d.uid) return status("SELF_SCAN");
            if (!row.getString("state").equals("VALID")) return status("DUPLICATE");
            if (!Set.of("UPCOMING", "ONGOING").contains(row.getString("lifecycle")))
                return status("POSTPONED");
            if (!row.getBoolean("inWindow")) return status("OUTSIDE_WINDOW");
            d.update(
                    "UPDATE Tickets SET"
                        + " AdmissionStatus='ADMITTED',CheckedInAt=GETUTCDATE(),CheckedBy=? WHERE"
                        + " TicketID=?",
                    d.uid,
                    row.getInt("id"));
            d.update(
                    "UPDATE Tickets SET ChangeRefundUntil=NULL WHERE EventID=? AND"
                            + " ChangeRefundUntil IS NOT NULL",
                    event);
            d.audit("ADMIT", "Tickets", row.getInt("id"));
            return status("CHECKED_IN");
        }
        if (op.equals("tickets.cancel")) return cancel(d);
        if (op.equals("registration.respond")) {
            String response = d.input.getBoolean("accept") ? "ACCEPTED" : "DECLINED";
            check(
                    d.update(
                                    """
UPDATE t SET AdmissionStatus=? FROM Tickets t JOIN Bookings b ON t.BookingID=b.BookingID
JOIN Events e ON e.EventID=b.EventID WHERE t.TicketID=? AND t.AttendeeID=? AND t.AdmissionStatus='INVITED'
AND b.Status='INVITING' AND b.InviteUntil>GETUTCDATE() AND b.EventRevisionNo=e.RevisionNo
""",
                                    response,
                                    d.id("invitationId"),
                                    d.uid)
                            == 1);
            return status(response);
        }
        check(
                Set.of("registration.quote", "registration.confirm", "registration.invite")
                        .contains(op));
        if (!op.equals("registration.quote") && !d.s("requestKey").isBlank()) {
            String key = key(d.s("requestKey"));
            String fingerprint =
                    Identity.B64.encodeToString(
                            Identity.digest(
                                    d.s("quoteId")
                                            + "|"
                                            + d.s("emails")
                                            + "|"
                                            + d.s("draftId")
                                            + "|"
                                            + d.s("eventId")
                                            + "|"
                                            + d.s("voucherId")));
            d.one("SELECT UserID id FROM Users WITH(UPDLOCK,HOLDLOCK) WHERE UserID=?", d.uid);
            var prior =
                    d.one(
                            "SELECT Details payload FROM AuditLogs WHERE ActorID=? AND ActionType=?"
                                    + " AND TargetEntity='Checkout' AND Details LIKE ?",
                            d.uid,
                            op,
                            key + "|%");
            String prefix = key + "|" + fingerprint + "|";
            if (!prior.isEmpty()) {
                String payload = prior.getString("payload");
                check(payload.startsWith(prefix));
                return parse(payload.substring(prefix.length()));
            }
            var result = checkout(d, op, u);
            if (result.containsKey("id"))
                d.update(
                        "INSERT AuditLogs(ActorID,ActionType,TargetEntity,Details)"
                                + " VALUES(?,?,'Checkout',?)",
                        d.uid,
                        op,
                        prefix + result);
            return result;
        }
        return checkout(d, op, u);
    }

    private static JsonObject checkout(Db d, String op, JsonObject u) throws Exception {
        check("ACTIVE".equals(u.getString("state")));
        boolean quote = op.endsWith("quote");
        var input = quote ? d.input : Tokens.read(d, "booking", d.s("quoteId"));
        int event = Integer.parseInt(str(input, "eventId"));
        String draft = str(input, "draftId");
        String voucher = str(input, "voucherId");
        if (quote && draft.isEmpty() && !d.input.getBoolean("newOrder", false)) {
            var open =
                    d.one(
                            """
SELECT TOP 1 b.BookingID id FROM Bookings b JOIN Events e ON e.EventID=b.EventID
WHERE b.EventID=? AND b.BuyerID=? AND b.Status='INVITING' AND b.InviteUntil>GETUTCDATE()
AND b.EventRevisionNo=e.RevisionNo AND NOT EXISTS(SELECT 1 FROM Tickets WHERE BookingID=b.BookingID AND AdmissionStatus='DECLINED')
ORDER BY b.BookingID DESC
""",
                            event,
                            d.uid);
            draft = str(open, "id");
        }
        var e =
                d.one(
                        """
SELECT e.Title title,e.HostID host,e.TicketPrice price,e.BaseRate rate,
COALESCE(TRY_CONVERT(decimal(6,2),(SELECT JSON_VALUE(TermsJson,'$.minCommissionFloor') FROM PolicyVersions p WHERE p.VersionID=e.VersionID)),5) floorRate,
v.ValueAtIssue rebate,v.AllocatedUSD budget,v.UserVoucherID hostVoucher,
COALESCE((SELECT SUM(t.HostRelief) FROM Tickets t WHERE t.EventID=e.EventID),0) savings,
e.StartDate startDate,e.SalesCloseAt closeAt,
e.MaxCapacity capacity,e.RevisionNo rev,(SELECT TOP 1 VersionID FROM PolicyVersions WHERE EffectiveAt<=SYSUTCDATETIME() ORDER BY EffectiveAt DESC,VersionID DESC) policy, e.MaxCapacity-(SELECT COUNT(*) FROM Tickets t WHERE t.EventID=e.EventID
AND t.AdmissionStatus IN ('VALID','ADMITTED','NO_SHOW')) seats
FROM Events e WITH(UPDLOCK,HOLDLOCK) JOIN Users h ON e.HostID=h.UserID LEFT JOIN UserVouchers v ON e.AppliedHostVoucherID=v.UserVoucherID AND v.Status='USED'
WHERE e.EventID=? AND e.ReviewStatus='APPROVED' AND h.AccountStatus='ACTIVE'
  AND e.IsSuspended=0 AND e.SalesPaused=0 AND e.Lifecycle='UPCOMING' AND (e.PricingType='FREE' OR h.HostVerificationStatus='VERIFIED')
  AND e.SalesOpenAt<=GETUTCDATE() AND e.SalesCloseAt>GETUTCDATE()
""",
                        event);
        if (e.isEmpty()) return status("EXPIRED");
        check(e.getInt("host") != d.uid);
        if (!d.one(
                        "SELECT TicketID id FROM Tickets WHERE EventID=? AND AttendeeID=? AND"
                                + " AdmissionStatus IN ('VALID','ADMITTED','NO_SHOW')",
                        event,
                        d.uid)
                .isEmpty()) return status("ALREADY_REGISTERED");
        var holders = JsonValue.EMPTY_JSON_ARRAY;
        if (!draft.isEmpty()) {
            check(
                    !d.one(
                                    "SELECT BookingID id FROM Bookings WHERE BookingID=? AND"
                                            + " EventID=? AND BuyerID=? AND Status='INVITING' AND"
                                            + " InviteUntil>GETUTCDATE() AND EventRevisionNo=?",
                                    Integer.parseInt(draft),
                                    event,
                                    d.uid,
                                    e.getInt("rev"))
                            .isEmpty());
            holders =
                    d.rows(
                            "SELECT t.TicketID id,u.UserID uid,u.Email email,t.AdmissionStatus"
                                + " status,CAST(1 AS BIT) verified FROM Tickets t JOIN Users u ON"
                                + " u.UserID=t.AttendeeID WHERE t.BookingID=? AND"
                                + " u.AccountStatus='ACTIVE' AND u.EmailVerifiedAt IS NOT NULL",
                            Integer.parseInt(draft));
            check(
                    holders.size()
                            == d.one(
                                            "SELECT COUNT(*) n FROM Tickets WHERE BookingID=?",
                                            Integer.parseInt(draft))
                                    .getInt("n"));
        }
        int n = 1 + holders.size();
        boolean requiresApproval = false;
        if (d.extended()) {
            var options =
                    d.one(
                            "SELECT o.WaitlistEnabled waitlist,o.RequiresApproval approval,r.Status"
                                + " stage FROM EventOptions o LEFT JOIN RegistrationRequests r ON"
                                + " r.EventID=o.EventID AND r.UserID=? WHERE o.EventID=?",
                            d.uid,
                            event);
            requiresApproval = options.getBoolean("approval", false);
            String stage = options.getString("stage", "");
            if (!stage.isEmpty() && !stage.equals("OFFERED") && !stage.equals("CLAIMED"))
                return status(stage);
            boolean full = e.getInt("seats") < 1;
            if (stage.isEmpty()
                    && (full ? options.getBoolean("waitlist", false) : requiresApproval)) {
                String mode = full ? "WAITLIST" : "REQUEST";
                var payload = json("eventId", event, "mode", mode, "revision", e.getInt("rev"));
                if (quote)
                    return json(
                            "id",
                            Tokens.issue(d, "booking", payload),
                            "mode",
                            mode,
                            "eventId",
                            event,
                            "startDate",
                            e.getString("startDate"),
                            "totalUsdCents",
                            0,
                            "expiresAt",
                            Instant.now().plusSeconds(600).toString());
                check(op.equals("registration.confirm") && payload.equals(input));
                String status = full ? "WAITLISTED" : "PENDING_APPROVAL";
                int id =
                        d.one(
                                        "INSERT RegistrationRequests(EventID,UserID,Status) OUTPUT"
                                                + " inserted.RequestID id VALUES(?,?,?)",
                                        event,
                                        d.uid,
                                        status)
                                .getInt("id");
                return json("id", id, "status", status);
            }
            check(!requiresApproval || draft.isEmpty() && !op.endsWith("invite"));
        }
        if (e.getInt("seats") < n) return status("SOLD_OUT");
        var price = money(e, "price");
        var baseFee =
                price.multiply(money(e, "rate")).movePointLeft(2).setScale(2, RoundingMode.HALF_UP);
        var floor =
                price.multiply(money(e, "floorRate"))
                        .movePointLeft(2)
                        .setScale(2, RoundingMode.HALF_UP);
        var remaining =
                e.containsKey("hostVoucher")
                        ? money(e, "budget").subtract(money(e, "savings")).max(BigDecimal.ZERO)
                        : BigDecimal.ZERO;
        var relief =
                e.containsKey("hostVoucher")
                        ? price.multiply(money(e, "rebate"))
                                .movePointLeft(2)
                                .setScale(2, RoundingMode.HALF_UP)
                                .min(baseFee.subtract(floor).max(BigDecimal.ZERO))
                        : BigDecimal.ZERO;
        var offers =
                d.rows(
                        """
SELECT v.UserVoucherID id,r.Name name,v.ValueAtIssue discount FROM UserVouchers v
JOIN RewardItems r ON v.RewardItemID=r.RewardItemID WHERE v.UserID=? AND v.Status='UNUSED'
AND v.ExpiresAt>GETUTCDATE() AND r.VoucherType='TICKET_DISCOUNT'
AND r.MinOrderValue<=? AND v.ValueAtIssue<=?
""",
                        d.uid,
                        price,
                        baseFee.subtract(relief.min(remaining)));
        BigDecimal discount = BigDecimal.ZERO;
        if (!voucher.isEmpty()) {
            var v =
                    offers.getValuesAs(JsonObject.class).stream()
                            .filter(x -> str(x, "id").equals(voucher))
                            .findFirst()
                            .orElseThrow();
            discount = money(v, "discount");
        }
        var total = price.multiply(BigDecimal.valueOf(n)).subtract(discount);
        var token =
                json(
                        "policy",
                        str(e, "policy"),
                        "relief",
                        cents(remaining.min(relief.multiply(BigDecimal.valueOf(n)))),
                        "eventId",
                        event,
                        "draftId",
                        draft,
                        "voucherId",
                        voucher,
                        "revision",
                        e.getInt("rev"),
                        "total",
                        cents(total));
        if (quote)
            return json(
                    "id",
                    Tokens.issue(d, "booking", token),
                    "mode",
                    "REGISTER",
                    "maxHolders",
                    requiresApproval ? 1 : Math.min(10, e.getInt("seats")),
                    "eventId",
                    event,
                    "title",
                    e.getString("title"),
                    "startDate",
                    e.getString("startDate"),
                    "totalUsdCents",
                    cents(total),
                    "expiresAt",
                    Instant.now().plusSeconds(600).toString(),
                    "voucherId",
                    voucher,
                    "vouchers",
                    offers,
                    "draftId",
                    draft,
                    "invitees",
                    holders,
                    "consentCurrent",
                    true,
                    "buyerEmail",
                    u.getString("email"));
        check(input.equals(token));
        String k = key(d.s("requestKey"));
        boolean invite = op.endsWith("invite");
        int b =
                draft.isEmpty()
                        ? d.one(
                                        """
INSERT Bookings(EventID,BuyerID,RequestKey,TotalPaid,CreatedAt,Status,InviteUntil,VersionID,EventRevisionNo)
OUTPUT INSERTED.BookingID id VALUES(?,?,?,0,SYSUTCDATETIME(),?,IIF(?<DATEADD(day,1,GETUTCDATE()),?,DATEADD(day,1,GETUTCDATE())),?,?)
""",
                                        event,
                                        d.uid,
                                        k,
                                        invite ? "INVITING" : "READY",
                                        utc(e.getString("closeAt")),
                                        utc(e.getString("closeAt")),
                                        e.containsKey("policy") ? e.getInt("policy") : null,
                                        e.getInt("rev"))
                                .getInt("id")
                        : Integer.parseInt(draft);
        if (invite) {
            var emails = d.input.getJsonArray("emails");
            check(
                    draft.isEmpty()
                            && emails.size() > 0
                            && emails.size() <= 9
                            && emails.size() < e.getInt("seats"));
            Set<Integer> seen = new HashSet<>();
            for (var email : emails.getValuesAs(JsonString.class)) {
                int member =
                        d.one(
                                        "SELECT UserID id FROM Users WHERE Email=? AND"
                                                + " EmailVerifiedAt IS NOT NULL AND"
                                                + " AccountStatus='ACTIVE' AND Role='MEMBER'",
                                        email.getString())
                                .getInt("id");
                check(member != e.getInt("host") && member != d.uid && seen.add(member));
                var ticket =
                        d.one(
                                        "INSERT"
                                            + " Tickets(EventID,BookingID,AttendeeID,AdmissionStatus)"
                                            + " OUTPUT INSERTED.TicketID id"
                                            + " VALUES(?,?,?,'INVITED')",
                                        event,
                                        b,
                                        member)
                                .getInt("id");
                d.update(
                        "INSERT Notifications(UserID,EventID,DeliveryKey,Message,DueAt,Channel)"
                                + " VALUES(?,?,?,'You have a ticket"
                                + " invitation.',GETUTCDATE(),'IN_APP')",
                        member,
                        event,
                        "invite:" + ticket);
            }
            return json("id", "" + b, "status", "INVITING");
        }
        for (var h : holders.getValuesAs(JsonObject.class))
            check(h.getString("status").equals("ACCEPTED"));
        var w = wallet(d, d.uid);
        var balance = money(w, "available");
        if (balance.compareTo(total) < 0) throw new Unavailable("Insufficient wallet balance.");
        var used = money(w, "earnings").subtract(balance.subtract(total)).max(BigDecimal.ZERO);
        var remain = used;
        var escrow = money(wallet(d, e.getInt("host")), "escrow");
        var current = balance;
        for (int i = 0; i < n; i++) {
            var reduction = i == 0 ? discount : BigDecimal.ZERO;
            var paid = price.subtract(reduction);
            var saving = relief.min(remaining);
            remaining = remaining.subtract(saving);
            var fee = baseFee.subtract(saving).subtract(reduction);
            check(fee.signum() >= 0);
            var net = paid.subtract(fee);
            var share =
                    i == n - 1
                            ? remain
                            : total.signum() == 0
                                    ? BigDecimal.ZERO
                                    : used.multiply(paid)
                                            .divide(total, 2, RoundingMode.DOWN)
                                            .max(
                                                    remain.subtract(
                                                            price.multiply(
                                                                    BigDecimal.valueOf(
                                                                            n - i - 1))));
            remain = remain.subtract(share);
            int t =
                    i == 0
                            ? d.one(
                                            "INSERT"
                                                + " Tickets(EventID,BookingID,AttendeeID,AdmissionStatus)"
                                                + " OUTPUT INSERTED.TicketID id"
                                                + " VALUES(?,?,?,'ACCEPTED')",
                                            event,
                                            b,
                                            d.uid)
                                    .getInt("id")
                            : holders.getJsonObject(i - 1).getInt("id");
            check(
                    d.update(
                                    """
UPDATE Tickets SET QRCode=?,AdmissionStatus='VALID',OriginalPrice=?,PlatformSubsidy=?,
ActualPaid=?,PlatformFee=?,HostNet=?,EarningsUsed=?,HostRelief=?,AppliedVoucherID=?
WHERE TicketID=? AND AdmissionStatus='ACCEPTED'
""",
                                    ticketCode(),
                                    price,
                                    reduction,
                                    paid,
                                    fee,
                                    net,
                                    share,
                                    saving,
                                    i == 0 && !voucher.isEmpty() ? Integer.valueOf(voucher) : null,
                                    t)
                            == 1);
            if (paid.signum() > 0) {
                var tx = operation(d, UUID.randomUUID().toString(), "TICKET_PAY", paid, t);
                current = current.subtract(paid);
                escrow = escrow.add(net);
                ledger(
                        d,
                        tx,
                        d.uid,
                        t,
                        "AVAILABLE",
                        "TICKET_PAY",
                        paid.negate(),
                        current,
                        share.negate());
                ledger(
                        d,
                        tx,
                        e.getInt("host"),
                        t,
                        "ESCROW",
                        "ESCROW_IN",
                        net,
                        escrow,
                        BigDecimal.ZERO);
                var fees =
                        money(
                                d.one(
                                        "SELECT COALESCE(SUM(Amount),0) balance FROM MoneyLedger"
                                                + " WITH(UPDLOCK,HOLDLOCK) WHERE"
                                                + " BucketType='PLATFORM'"),
                                "balance");
                ledger(
                        d,
                        tx,
                        null,
                        t,
                        "PLATFORM",
                        "TICKET_PAY",
                        fee,
                        fees.add(fee),
                        BigDecimal.ZERO);
            }
        }
        if (!voucher.isEmpty())
            check(
                    d.update(
                                    "UPDATE UserVouchers SET Status='USED',UsedAt=GETUTCDATE()"
                                        + " WHERE UserVoucherID=? AND UserID=? AND Status='UNUSED'",
                                    Integer.valueOf(voucher),
                                    d.uid)
                            == 1);
        check(
                d.update(
                                "UPDATE Users SET WalletAvailable-=?,Withdrawable-=? WHERE UserID=?"
                                        + " AND WalletAvailable>=? AND Withdrawable>=?",
                                total,
                                used,
                                d.uid,
                                total,
                                used)
                        == 1);
        d.update("UPDATE Users SET WalletEscrow=? WHERE UserID=?", escrow, e.getInt("host"));
        d.update(
                "UPDATE Bookings SET Status='CONFIRMED',TotalPaid=?,VersionID=(SELECT TOP 1"
                    + " VersionID FROM PolicyVersions WHERE EffectiveAt<=SYSUTCDATETIME() ORDER BY"
                    + " EffectiveAt DESC,VersionID DESC) WHERE BookingID=?",
                total,
                b);
        if (d.extended())
            d.update(
                    "UPDATE RegistrationRequests SET Status='CLAIMED' WHERE EventID=? AND UserID=?"
                            + " AND Status='OFFERED'",
                    event,
                    d.uid);
        int seatsLeft = e.getInt("seats") - n;
        if (seatsLeft > 0 && seatsLeft * 10L <= e.getInt("capacity"))
            FavoriteAlerts.due(d, 0, event);
        return json("id", b, "status", "CONFIRMED");
    }

    // The QR renderer uses version 1-L byte mode (17 bytes maximum).
    static String ticketCode() {
        var raw = new byte[12];
        Identity.RANDOM.nextBytes(raw);
        return Identity.B64.encodeToString(raw);
    }

    static JsonObject cancel(Db d) throws Exception {
        int ticket = d.id("ticketId");
        d.one(
                "SELECT EventID id FROM Events WITH(UPDLOCK) WHERE EventID=(SELECT EventID FROM"
                        + " Tickets WHERE TicketID=?)",
                ticket);
        var r =
                d.one(
                        """
SELECT e.HostID host,t.ActualPaid paid,t.PlatformFee fee,t.EarningsUsed earnings,p.TermsJson terms,
CASE WHEN t.ChangeRefundUntil>SYSUTCDATETIME() OR e.Lifecycle='POSTPONED' OR e.StartDate>=DATEADD(hour,48,SYSUTCDATETIME()) THEN 172800
WHEN e.StartDate>=DATEADD(hour,24,SYSUTCDATETIME()) THEN 86400 ELSE 0 END secondsLeft,
CONVERT(bit,IIF(t.ChangeRefundUntil>SYSUTCDATETIME() OR e.Lifecycle='POSTPONED',1,0)) changed FROM Tickets t WITH(UPDLOCK)
JOIN Events e ON t.EventID=e.EventID JOIN Bookings b ON t.BookingID=b.BookingID
LEFT JOIN PolicyVersions p ON b.VersionID=p.VersionID
WHERE t.TicketID=? AND b.BuyerID=? AND (t.AdmissionStatus='VALID' OR (t.AdmissionStatus='VOID' AND t.ActualPaid>t.RefundAmount AND (t.ChangeRefundUntil>SYSUTCDATETIME() OR e.Lifecycle='POSTPONED')))
  AND t.ReleasedNet=0 AND (e.StartDate>SYSUTCDATETIME() OR e.Lifecycle='POSTPONED') AND e.RevisionNo=?
  AND NOT EXISTS(SELECT 1 FROM Disputes WHERE TicketID=t.TicketID AND (Status NOT IN ('REJECTED','RESOLVED_PENALTY') OR AppealDeadline>SYSUTCDATETIME()))
""",
                        ticket,
                        d.uid,
                        d.id("version"));
        check(!r.isEmpty());
        int secs = r.getInt("secondsLeft");
        String field =
                secs >= 172800
                        ? "refundEarlyPct"
                        : secs >= 86400 ? "refundStandardPct" : "refundLatePct";
        var terms = parse(r.getString("terms", "{}"));
        var pct =
                new BigDecimal(
                        terms.containsKey(field)
                                ? str(terms, field)
                                : secs >= 172800 ? "100" : secs >= 86400 ? "90" : "50");
        var paid = money(r, "paid");
        var refund =
                r.getBoolean("changed")
                        ? paid
                        : paid.multiply(pct).movePointLeft(2).setScale(2, RoundingMode.HALF_UP);
        String outcome =
                refund.signum() > 0
                        ? Refunds.request(
                                d, ticket, refund, r.getBoolean("changed") ? "CHANGE" : "VOLUNTARY")
                        : "CLOSED";
        Refunds.voidUnused(d, ticket);
        return json(
                "id",
                ticket,
                "status",
                "CANCELED",
                "refundCents",
                cents(refund),
                "refundStatus",
                outcome);
    }
}
