-- Run manually on concordiaDB as the database owner. Use a dedicated, verified account.
SET XACT_ABORT ON;
DECLARE @Email nvarchar(100)=N'';
IF DB_NAME() <> N'concordiaDB' OR LEN(TRIM(@Email))=0 THROW 51000,'Select concordiaDB and set the verified email first.',1;
BEGIN TRANSACTION;
IF EXISTS (SELECT 1 FROM dbo.Users WITH (UPDLOCK,HOLDLOCK) WHERE Role='PLATFORM_MANAGEMENT')
    THROW 51001,'Management already exists.',1;
DECLARE @Id int=(SELECT UserID FROM dbo.Users WITH (UPDLOCK,HOLDLOCK)
    WHERE Email=@Email AND Role='MEMBER' AND EmailVerifiedAt IS NOT NULL AND AccountStatus='ACTIVE'
    AND HostVerificationStatus='NONE');
IF @Id IS NULL OR EXISTS(SELECT 1 FROM dbo.Events WHERE HostID=@Id)
    OR EXISTS(SELECT 1 FROM dbo.Tickets WHERE AttendeeID=@Id)
    OR EXISTS(SELECT 1 FROM dbo.Bookings WHERE BuyerID=@Id)
    OR EXISTS(SELECT 1 FROM dbo.UserVouchers WHERE UserID=@Id)
    OR EXISTS(SELECT 1 FROM dbo.CoinLedger WHERE UserID=@Id)
    OR EXISTS(SELECT 1 FROM dbo.MoneyLedger WHERE UserID=@Id)
    THROW 51002,'Use a new verified Member without activity.',1;
UPDATE dbo.Users SET Role='PLATFORM_MANAGEMENT' WHERE UserID=@Id;
UPDATE dbo.AuthChallenges SET ConsumedAt=SYSUTCDATETIME() WHERE UserID=@Id AND ConsumedAt IS NULL;
INSERT dbo.AuditLogs(ActorID,ActionType,TargetEntity,TargetID,Details)
VALUES(NULL,'FIRST_MANAGEMENT','Users',@Id,ORIGINAL_LOGIN());
COMMIT;
