-- Select concordiaDB. Additive and safe to execute again. No seed data.
SET XACT_ABORT ON;
BEGIN TRANSACTION;
IF OBJECT_ID(N'dbo.EventOptions',N'U') IS NULL
CREATE TABLE dbo.EventOptions(
 EventID int PRIMARY KEY REFERENCES dbo.Events(EventID),
 WaitlistEnabled bit NOT NULL DEFAULT 0,
 RequiresApproval bit NOT NULL DEFAULT 0,
 Terms nvarchar(1500) NOT NULL DEFAULT N''
);
IF OBJECT_ID(N'dbo.RegistrationRequests',N'U') IS NULL
CREATE TABLE dbo.RegistrationRequests(
 RequestID int IDENTITY PRIMARY KEY,
 EventID int NOT NULL REFERENCES dbo.Events(EventID),
 UserID int NOT NULL REFERENCES dbo.Users(UserID),
 Status varchar(20) NOT NULL CHECK(Status IN ('WAITLISTED','PENDING_APPROVAL','OFFERED','DECLINED','CLAIMED')),
 CreatedAt datetime2 NOT NULL DEFAULT SYSUTCDATETIME(),
 DecidedAt datetime2 NULL,
 UNIQUE(EventID,UserID)
);
IF OBJECT_ID(N'dbo.NotificationPreferences',N'U') IS NULL
CREATE TABLE dbo.NotificationPreferences(
 UserID int PRIMARY KEY REFERENCES dbo.Users(UserID),
 Preferences nvarchar(512) NOT NULL CHECK(ISJSON(Preferences)=1)
);
COMMIT;
