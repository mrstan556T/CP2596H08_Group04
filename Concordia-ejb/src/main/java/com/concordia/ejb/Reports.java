// Reports.java | Concordia Group 04 | 2026-12-21 | v1.0
package com.concordia.ejb;

import static com.concordia.ejb.Db.*;

import jakarta.json.*;

import java.util.*;

/**
 * Report projections use fixed SQL fragments. Personal rows are never included in staff exports.
 */
final class Reports {
    static JsonObject read(Db d) throws Exception {
        boolean member = d.role.equals("MEMBER"), admin = d.role.equals("ADMIN");
        String name = d.s("reportName");
        if (name.isEmpty())
            name =
                    member
                            ? "Free and paid tickets"
                            : admin ? "Sales and platform fees" : "Moderation";
        if (member
                && !Set.of(
                                "Free and paid tickets",
                                "Occupancy",
                                "Registrations, check-ins and no-shows")
                        .contains(name)) throw new SecurityException();
        String filter = " WHERE 1=1";
        var args = new ArrayList<Object>();
        if (member) {
            filter += " AND e.EventID=? AND e.HostID=?";
            args.add(d.id("eventId"));
            args.add(d.uid);
        }
        if (!d.s("categoryId").isEmpty()) {
            filter += " AND e.CategoryID=?";
            args.add(d.id("categoryId"));
        }
        if (!d.s("from").isEmpty()) {
            filter += " AND e.StartDate>=?";
            args.add(java.time.LocalDate.parse(d.s("from")).atStartOfDay().minusHours(7));
        }
        if (!d.s("to").isEmpty()) {
            filter += " AND e.StartDate<?";
            args.add(java.time.LocalDate.parse(d.s("to")).plusDays(1).atStartOfDay().minusHours(7));
        }
        String columns, query;
        String tickets =
                " FROM Events e LEFT JOIN Tickets t ON e.EventID=t.EventID AND EXISTS(SELECT 1 FROM"
                        + " Bookings b WHERE b.BookingID=t.BookingID AND b.Status='CONFIRMED') AND"
                        + " t.AdmissionStatus IN ('VALID','ADMITTED','NO_SHOW','VOID')";
        boolean global = false;
        switch (name) {
            case "Sales and platform fees" -> {
                d.allow("ADMIN");
                columns = "Event|GMV USD|Paid USD|Refunded USD|Net platform fees" + " USD";
                query =
                        """
SELECT e.Title c0,COALESCE(SUM(t.OriginalPrice),0) c1,COALESCE(SUM(t.ActualPaid),0) c2,
 COALESCE(SUM(t.RefundAmount),0) c3,COALESCE(SUM(f.net),0) c4
"""
                                + tickets
                                + """
 OUTER APPLY(SELECT SUM(Amount) net FROM MoneyLedger WHERE TicketID=t.TicketID AND BucketType='PLATFORM') f
"""
                                + filter
                                + " AND e.PricingType='PAID' GROUP BY e.EventID,e.Title";
            }
            case "Account growth" -> {
                d.allow("ADMIN");
                global = true;
                columns = "Month (GMT+7)|New accounts";
                query =
                        "SELECT CONVERT(varchar(7),DATEADD(hour,7,CreatedAt),120) c0,COUNT(*) c1"
                                + " FROM Users GROUP BY"
                                + " CONVERT(varchar(7),DATEADD(hour,7,CreatedAt),120) ORDER BY c0";
            }
            case "Account status", "Wallet balances by status" -> {
                d.allow("ADMIN");
                global = true;
                columns = "Status|Accounts|Available USD|Escrow USD|Pending USD";
                query =
                        "SELECT AccountStatus c0,COUNT(*) c1,SUM(WalletAvailable)"
                                + " c2,SUM(WalletEscrow) c3,SUM(WalletPendingPayout) c4 FROM Users"
                                + " GROUP BY AccountStatus";
            }
            case "Payout rate" -> {
                d.allow("ADMIN");
                global = true;
                columns = "Status|Payouts|Share (%)|USD";
                query =
                        "SELECT Status c0,COUNT(*) c1,CAST(ROUND(100.0*COUNT(*)/SUM(COUNT(*)) OVER(),2) AS decimal(6,2))"
                                + " c2,SUM(Amount) c3 FROM PayoutRequests GROUP BY Status";
            }
            case "Event activity", "Moderation" -> {
                d.allow("ADMIN", "MODERATOR");
                columns = "Review|Lifecycle|Events";
                query =
                        "SELECT e.ReviewStatus c0,e.Lifecycle c1,COUNT(*) c2 FROM Events e"
                                + filter
                                + " GROUP BY e.ReviewStatus,e.Lifecycle";
            }
            case "Disputes", "Dispute resolution" -> {
                d.allow("ADMIN", "MODERATOR");
                columns = "Type|Status|Cases";
                query =
                        "SELECT d.DisputeType c0,d.Status c1,COUNT(*) c2 FROM Events e JOIN"
                                + " Disputes d ON d.EventID=e.EventID"
                                + filter
                                + " GROUP BY d.DisputeType,d.Status";
            }
            case "Rating distribution" -> {
                d.allow("MODERATOR");
                columns = "Rating|Reviews";
                query =
                        "SELECT r.Rating c0,COUNT(*) c1 FROM Events e JOIN EventReviews r ON"
                                + " r.EventID=e.EventID"
                                + filter
                                + " AND r.HiddenReason IS NULL GROUP BY r.Rating ORDER BY c0";
            }
            case "Achievements", "Achievements by category and tier" -> {
                d.allow("ADMIN", "MODERATOR");
                global = true;
                columns = "Branch|Tier|Awards";
                query =
                        "SELECT a.BranchType c0,a.Tier c1,COUNT(l.CoinTxID) c2 FROM Achievements a"
                                + " LEFT JOIN CoinLedger l ON l.AchievementID=a.AchievementID AND"
                                + " l.RefType='ACHIEVEMENT' GROUP BY a.BranchType,a.Tier";
            }
            case "Favorites", "Saved events and categories" -> {
                d.allow("ADMIN", "MODERATOR");
                columns = "Category|Events saved|Active saves|Converted saves";
                query =
                        """
SELECT c.CategoryName c0,COUNT(DISTINCT e.EventID) c1,SUM(IIF(f.RemovedAt IS NULL,1,0)) c2,COUNT(b.converted) c3
FROM Events e JOIN EventCategories c ON c.CategoryID=e.CategoryID JOIN FavoriteEvents f ON f.EventID=e.EventID
OUTER APPLY(SELECT TOP 1 BookingID converted FROM Bookings WHERE BuyerID=f.UserID AND EventID=e.EventID
    AND Status='CONFIRMED' AND CreatedAt>=f.CreatedAt AND (f.RemovedAt IS NULL OR CreatedAt<=f.RemovedAt)) b
"""
                                + filter
                                + " GROUP BY c.CategoryName";
            }
            case "Booking conversion" -> {
                d.allow("MODERATOR");
                columns = "Event|Orders|Confirmed (%)";
                query =
                        "SELECT e.Title c0,COUNT(*)"
                            + " c1,CAST(ROUND(100.0*SUM(IIF(b.Status='CONFIRMED',1,0))/COUNT(*),2) AS decimal(6,2)) c2"
                            + " FROM Events e JOIN Bookings b ON e.EventID=b.EventID"
                                + filter
                                + " GROUP BY e.EventID,e.Title";
            }
            case "Coin circulation", "Check-ins and games" -> {
                d.allow("MODERATOR");
                global = true;
                columns = "Source|Transactions|Net coins";
                query =
                        "SELECT RefType c0,COUNT(*) c1,SUM(CONVERT(bigint,Amount)) c2 FROM"
                                + " CoinLedger "
                                + (name.startsWith("Check")
                                        ? " WHERE RefType IN"
                                                + " ('DAILY_CHECKIN','MINI_GAME','DAILY_BONUS') "
                                        : "")
                                + " GROUP BY RefType";
            }
            case "Reward inventory", "Voucher redemptions" -> {
                d.allow("ADMIN", "MODERATOR");
                global = true;
                columns = "Reward|Available|Redeemed|Used";
                query =
                        "SELECT r.Name c0,r.StockQuantity c1,COUNT(v.UserVoucherID)"
                            + " c2,SUM(IIF(v.Status='USED',1,0)) c3 FROM RewardItems r LEFT JOIN"
                            + " UserVouchers v ON v.RewardItemID=r.RewardItemID GROUP BY"
                            + " r.RewardItemID,r.Name,r.StockQuantity";
            }
            case "Games" -> {
                d.allow("ADMIN");
                global = true;
                columns = "Game|Plays|Coins";
                query =
                        "SELECT g.Title c0,COUNT(l.CoinTxID) c1,COALESCE(SUM(l.Amount),0) c2 FROM"
                            + " MiniGameConfigs g LEFT JOIN CoinLedger l ON l.GameID=g.GameID AND"
                            + " l.RefType='MINI_GAME' GROUP BY g.GameID,g.Title";
            }
            case "Free and paid tickets" -> {
                d.allow("MEMBER");
                columns = "Pricing|Issued|Voided|Paid USD|Refunded USD";
                query =
                        "SELECT e.PricingType c0,COUNT(t.TicketID)"
                            + " c1,SUM(IIF(t.AdmissionStatus='VOID',1,0))"
                            + " c2,COALESCE(SUM(t.ActualPaid),0) c3,COALESCE(SUM(t.RefundAmount),0)"
                            + " c4"
                                + tickets
                                + filter
                                + " GROUP BY e.PricingType";
            }
            case "Occupancy" -> {
                d.allow("MEMBER");
                columns = "Capacity|Active tickets|Remaining|Occupancy (%)";
                query =
                        "SELECT e.MaxCapacity c0,COUNT(t.TicketID)"
                                + " c1,e.MaxCapacity-COUNT(t.TicketID)"
                                + " c2,CAST(COALESCE(ROUND(100.0*COUNT(t.TicketID)/NULLIF(e.MaxCapacity,0),2),0) AS decimal(6,2))"
                                + " c3"
                                + tickets.replace(",'VOID'", "")
                                + filter
                                + " GROUP BY e.MaxCapacity";
            }
            case "Registrations, check-ins and no-shows" -> {
                d.allow("MEMBER");
                columns = "Registered|Admitted|No shows";
                query =
                        "SELECT COUNT(t.TicketID) c0,SUM(IIF(t.AdmissionStatus='ADMITTED',1,0))"
                                + " c1,SUM(IIF(t.AdmissionStatus='NO_SHOW',1,0)) c2"
                                + tickets.replace(",'VOID'", "")
                                + filter
                                + " GROUP BY e.EventID";
            }
            default -> throw new IllegalArgumentException();
        }
        var rows = d.rows(query, global ? new Object[] {} : args.toArray());
        var result =
                Json.createObjectBuilder(Records.table(d, columns, rows))
                        .add("reportId", name)
                        .add("eventId", d.s("eventId"))
                        .add("global", global)
                        .add("scope", member ? "OWN_EVENT" : "AGGREGATE");
        if (admin) {
            var totals =
                    d.one(
                            """
SELECT COALESCE(SUM(ActualPaid-RefundAmount),0) sales,
(SELECT COALESCE(SUM(Amount),0) FROM MoneyLedger WHERE BucketType='PLATFORM' AND TicketID IS NOT NULL) fees,
(SELECT COUNT(*) FROM Users) accounts,
(SELECT COUNT(*) FROM PayoutRequests WHERE Status IN ('PENDING','PROCESSING')) pending FROM Tickets t WHERE EXISTS(SELECT 1 FROM Bookings b WHERE b.BookingID=t.BookingID AND b.Status='CONFIRMED')
""");
            result.add(
                    "totals",
                    Json.createArrayBuilder()
                            .add("$" + str(totals, "sales"))
                            .add("$" + str(totals, "fees"))
                            .add(totals.getInt("accounts"))
                            .add(totals.getInt("pending")));
        }
        return result.build();
    }
}
