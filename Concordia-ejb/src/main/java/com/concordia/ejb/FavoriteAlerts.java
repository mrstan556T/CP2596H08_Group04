package com.concordia.ejb;

import static com.concordia.ejb.Db.*;

import jakarta.json.*;

import java.sql.SQLException;

/** UC-04. Preferences live on active favorites. Critical ticket notices bypass these flags. */
final class FavoriteAlerts {
    static JsonArray favorites(Db d) throws SQLException {
        return d.rows(
                """
SELECT CONVERT(varchar,EventID) id,CollectionTag [group],PrivateNote note,
 NotifyBeforeStart [day],NotifyBeforeStart [hour],NotifyLowSeats low,NotifyReopened reopen
FROM FavoriteEvents WHERE UserID=? AND RemovedAt IS NULL
""",
                d.uid);
    }

    // The existing account form omits eventId. Its scope is the current set of favorites only.
    static JsonObject preferences(Db d, boolean save) throws SQLException {
        d.allow("MEMBER");
        int event =
                d.input.containsKey("eventId")
                        ? d.id("eventId")
                        : d.input.containsKey("id") ? d.id("id") : 0;
        String scope = " WHERE UserID=? AND RemovedAt IS NULL AND (?=0 OR EventID=?)";
        if (save) {
            Boolean before = flag(d, "day"),
                    hour = flag(d, "hour"),
                    low = flag(d, "low"),
                    reopen = flag(d, "reopen");
            if (before == null) before = hour;
            if (hour != null && !hour.equals(before))
                throw new Unavailable(
                        "The 24-hour and 1-hour reminders share one setting. Select both or"
                                + " neither.");
            check(before != null || low != null || reopen != null);
            int changed =
                    d.update(
                            """
UPDATE FavoriteEvents SET NotifyBeforeStart=COALESCE(CAST(? AS bit),NotifyBeforeStart),
NotifyLowSeats=COALESCE(CAST(? AS bit),NotifyLowSeats),
NotifyReopened=COALESCE(CAST(? AS bit),NotifyReopened)
"""
                                    + scope,
                            before,
                            low,
                            reopen,
                            d.uid,
                            event,
                            event);
            if (changed == 0) throw new Unavailable("Save an event before changing its reminders.");
            return status("SAVED");
        }
        var row =
                d.one(
                        """
SELECT COUNT(*) favorites,CAST(MIN(CAST(NotifyBeforeStart AS int)) AS bit) [day],
 CAST(MIN(CAST(NotifyLowSeats AS int)) AS bit) low,CAST(MIN(CAST(NotifyReopened AS int)) AS bit) reopen
FROM FavoriteEvents
"""
                                + scope,
                        d.uid,
                        event,
                        event);
        check(event == 0 || row.getInt("favorites") == 1);
        boolean before = row.getBoolean("day", false);
        return json(
                "day",
                before,
                "hour",
                before,
                "low",
                row.getBoolean("low", false),
                "reopen",
                row.getBoolean("reopen", false));
    }

    private static Boolean flag(Db d, String name) {
        return d.input.containsKey(name) ? d.input.getBoolean(name) : null;
    }

    // A sweep and an inbox refresh may overlap. Lock the unique delivery key until commit.
    static void due(Db d, int user, int event) throws SQLException {
        d.update(
                """
INSERT Notifications(UserID,EventID,Channel,DeliveryKey,Message,DueAt,SentAt)
SELECT f.UserID,e.EventID,'IN_APP',k.delivery,a.body,clock.utc,clock.utc
FROM FavoriteEvents f JOIN Events e ON e.EventID=f.EventID
CROSS JOIN (SELECT SYSUTCDATETIME() utc) clock
CROSS APPLY (SELECT COUNT_BIG(*) taken
 FROM Tickets t WHERE t.EventID=e.EventID AND t.AdmissionStatus IN ('VALID','ADMITTED','NO_SHOW')) seats
CROSS APPLY (VALUES
 (CASE WHEN f.NotifyBeforeStart=1 AND e.StartDate<=DATEADD(hour,1,clock.utc) THEN '1h'
       WHEN f.NotifyBeforeStart=1 AND e.StartDate<=DATEADD(hour,24,clock.utc) THEN '24h' END,
  CASE WHEN e.StartDate<=DATEADD(hour,1,clock.utc) THEN N'Starts within one hour.' ELSE N'Starts within 24 hours.' END),
 (CASE WHEN f.NotifyLowSeats=1 AND e.SalesPaused=0 AND e.SalesOpenAt<=clock.utc AND e.SalesCloseAt>clock.utc
       AND NOT EXISTS (SELECT 1 FROM Tickets mine WHERE mine.EventID=e.EventID AND mine.AttendeeID=f.UserID
                       AND mine.AdmissionStatus IN ('VALID','ADMITTED','NO_SHOW'))
       AND seats.taken<e.MaxCapacity AND seats.taken*10>=CAST(e.MaxCapacity AS bigint)*9
       THEN 'low' END,N'Only 10% or fewer seats remain.')
) a(kind,body)
CROSS APPLY (SELECT CONCAT('favorite:',f.FavoriteID,':',a.kind,':',CONVERT(varchar(33),e.StartDate,126),':IN_APP') delivery) k
WHERE f.RemovedAt IS NULL AND (?=0 OR f.UserID=?) AND (?=0 OR e.EventID=?)
 AND e.ReviewStatus='APPROVED' AND e.IsSuspended=0 AND e.Lifecycle='UPCOMING' AND e.StartDate>clock.utc
 AND a.kind IS NOT NULL AND NOT EXISTS
 (SELECT 1 FROM Notifications n WITH(UPDLOCK,HOLDLOCK) WHERE n.DeliveryKey=k.delivery)
""",
                user, user, event, event);
    }

    // Called only for a released valid ticket or an approved increase in capacity.
    static void reopened(Db d, int event, int previousCapacity, String trigger)
            throws SQLException {
        d.update(
                """
INSERT Notifications(UserID,EventID,Channel,DeliveryKey,Message,DueAt,SentAt)
SELECT f.UserID,e.EventID,'IN_APP',CONCAT('reopen:',e.EventID,':',?,':',f.UserID,':IN_APP'),
 N'A seat has become available for a saved event.',SYSUTCDATETIME(),SYSUTCDATETIME()
FROM Events e JOIN FavoriteEvents f ON f.EventID=e.EventID
CROSS APPLY (SELECT COUNT(*) taken FROM Tickets t WHERE t.EventID=e.EventID
 AND t.AdmissionStatus IN ('VALID','ADMITTED','NO_SHOW')) seats
WHERE e.EventID=? AND f.RemovedAt IS NULL AND f.NotifyReopened=1
 AND e.Lifecycle='UPCOMING' AND e.ReviewStatus='APPROVED' AND e.IsSuspended=0 AND e.SalesPaused=0
 AND e.StartDate>SYSUTCDATETIME() AND e.SalesOpenAt<=SYSUTCDATETIME() AND e.SalesCloseAt>SYSUTCDATETIME()
 AND seats.taken=COALESCE(NULLIF(?,0),e.MaxCapacity-1) AND seats.taken<e.MaxCapacity
 AND NOT EXISTS (SELECT 1 FROM Tickets t WHERE t.EventID=e.EventID AND t.AttendeeID=f.UserID
 AND t.AdmissionStatus IN ('VALID','ADMITTED','NO_SHOW'))
""",
                trigger,
                event,
                previousCapacity);
    }
}
