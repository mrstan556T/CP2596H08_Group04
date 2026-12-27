# CONCORDIA — Smart Event Platform

Nền tảng quản lý sự kiện trực tiếp đơn phiên được phát triển bởi nhóm **CP2596H08_Group 04** (CUSC / Aptech) trên **Jakarta EE 11**, **JDK 21**, **Maven 3.9**, **GlassFish 8 Full Platform**, **Azure SQL (`concordiaDB`)**, **Azure Blob Storage (Private)** và **Gemini REST API**.

> **Lưu ý đồ án:** Mọi số dư ví, giao dịch mua vé, ký quỹ, hoàn tiền và rút tiền trong hệ thống sử dụng **USD mô phỏng (Simulated USD)** để kiểm thử nghiệp vụ tài chính. Không nạp tiền thật và không nhập thông tin ngân hàng thật.

---

## 1. Tổng quan công nghệ

| Thành phần | Công nghệ / Phiên bản |
| --- | --- |
| **Runtime & Build** | Java 21 (JDK 21), Apache Maven 3.9 (Multi-module EAR) |
| **Application Server** | Eclipse GlassFish 8 Full Platform (HTTP `18380`, Admin `18348`) |
| **Backend** | Jakarta EE 11 (Stateless EJB, JTA, Servlet, Facelets, JPA/JDBC) |
| **Frontend** | JSF shell (`UI_QT_Layout.xhtml`), ES6 Modules, CSS Design System |
| **Database** | Azure SQL Database `concordiaDB` (`EngineEdition = 5`, **25 bảng**) |
| **Object Storage** | Azure Blob Storage (container Private + SAS phía server) |
| **Email & AI** | Gmail SMTP (`587` STARTTLS) cho OTP 6 số, Gemini REST API |

---

## 2. Phạm vi nghiệp vụ & Vai trò (Forms 01–12 · H08)

Hệ thống đáp ứng trọn bộ **19 Use Cases (`UC-01` → `UC-19`)**, **25 bảng dữ liệu** (22 bảng lõi + 3 bảng mở rộng `EventOptions`, `RegistrationRequests`, `NotificationPreferences`) và **26 test case nghiệm thu (`TC-01` → `TC-26`)**:

| Vai trò | Phạm vi chính |
| --- | --- |
| **Guest** | Xem trang chủ, khám phá/lọc sự kiện đã duyệt tại Cần Thơ, xem chi tiết & đánh giá xác minh, đăng ký/đăng nhập chung và khôi phục mật khẩu qua OTP. |
| **Member** *(vai trò kép Attendee & Host)* | Đặt vé cá nhân/nhóm với mã QR riêng, hủy vé hoàn tiền theo bậc chính sách, lưu yêu thích & cài nhắc lịch, ví 3 ngăn (`Available`, `Escrow`, `PendingPayout`), **Host Studio** (tạo/chỉnh sửa sự kiện, Poster Studio, quản lý khách & Helper tạm thời, điểm danh QR/thủ công, báo cáo), điểm danh ngày & 3 mini-game, thành tựu 2 nhánh, đổi voucher, khiếu nại & kháng nghị 48 giờ, trợ lý AI đọc-duy-nhất (`UC-12`). |
| **Moderator** | Kiểm duyệt sự kiện & đề xuất đổi lịch/địa điểm, quản lý danh mục, xác minh điểm danh quá hạn, xử lý tranh chấp & chuyển cấp, quản trị mốc thành tựu / kho voucher / Game Studio, thống kê kiểm duyệt, xem trước trang công khai ở chế độ **Read-only Preview**. |
| **Platform Management** *(`ADMIN`)* | Tổng quan & biểu đồ doanh thu/phí, quản trị tài khoản, xác minh Paid Host & mời Moderator, giải ngân lô Escrow sau hạn bảo vệ 24 giờ, cấp vốn & đối soát quỹ dự phòng hoàn tiền (`REFUND_RESERVE`), duyệt/đối soát rút tiền, quản lý phiên bản chính sách (`PolicyVersions`), tra cứu `AuditLogs`, xem trước trang công khai **Read-only Preview**. |

---

## 3. Kiến trúc & Cấu trúc thư mục

```text
CP2596H08_Group04/
├── pom.xml                        # Parent POM (JDK 21, UTF-8, 3 modules)
├── run.cmd                        # Script 1 chạm: build, cấu hình domain, deploy & mở web
├── config/
│   ├── database.example.properties
│   └── services.example.properties
├── Concordia-ejb/                 # Tầng EJB & nghiệp vụ (JTA + JDBC Azure SQL)
│   └── src/main/java/com/concordia/ejb/
│       ├── QtApplication.java     # Biên JTA, xác thực phiên và điều phối operation
│       ├── Identity.java          # PBKDF2-SHA256 (600k), OTP 6 số, SMTP, config cache
│       ├── Accounts.java          # Hồ sơ, bảo mật, yêu thích, đánh giá, khiếu nại, chính sách
│       ├── Events.java            # Catalog công khai, kiểm duyệt, Host Studio, Helper
│       ├── EventChanges.java      # Đổi lịch/hoãn/hủy sự kiện & phát thông báo đồng bộ
│       ├── Booking.java           # Đặt vé cá nhân/nhóm, check-in QR, ví & hủy vé
│       ├── Finance.java           # Giải ngân lô Escrow, quỹ dự phòng hoàn tiền, rút tiền
│       ├── Refunds.java           # Waterfall hoàn tiền (Escrow → Platform → Reserve) & đối soát
│       ├── Rewards.java           # Điểm danh ngày (GMT+7), xu, thành tựu, voucher, mini-game
│       ├── Records.java           # Danh sách quản trị theo quyền & quyết định trạng thái
│       ├── Reports.java           # Báo cáo tổng hợp & biểu đồ theo vai trò
│       ├── Assistant.java         # Trợ lý AI đọc-duy-nhất (UC-12), gợi ý mô tả & tạo câu hỏi
│       ├── Media.java             # Lưu/đọc ảnh qua Azure Blob Private (SAS server-side)
│       ├── Db.java                # Kết nối Azure SQL (xác minh concordiaDB), SQL helpers
│       ├── Tls.java               # Cache SSLContext (JDK cacerts) & shared HttpClient pool
│       ├── Tokens.java            # Token báo giá HMAC-SHA256 ngắn hạn
│       ├── FavoriteAlerts.java    # Nhắc lịch 24h/1h, sắp hết vé và mở lại chỗ
│       ├── ManualGame.java        # Kiểm định bộ câu hỏi Trivia/Crossword thủ công
│       └── QtMaintenance.java     # Tác vụ nền tùy chọn (mặc định tắt)
├── Concordia-war/                 # Tầng Web (JSF shell + Servlets + ES6 Frontend)
│   └── src/main/
│       ├── java/com/concordia/
│       │   ├── web/               # QtApiServlet (/api/v1), QtHealthServlet, QtImageServlet (/media/*), QtPortalBean
│       │   └── filter/            # QtRoleFilter (/api/*)
│       └── webapp/
│           ├── WEB-INF/templates/ # UI_QT_Layout.xhtml, UI_QT_Home.xhtml
│           └── resources/         # css/ (bao gồm craft.css), js/ (ES6 modules), assets/
├── Concordia-ear/                 # Đóng gói ứng dụng EAR (Concordia-ear.ear)
├── tools/                         # PowerShell setup domain/JDBC/services & Grant-FirstManagement.sql
├── docs/                          # INTEGRATION.md — đặc tả tích hợp API & kiểm thử cục bộ
└── tests/                         # Kiểm thử E2E Playwright/Node, Python QA và Java backend cô lập
```

### Đảm bảo bảo mật & tính toàn vẹn
- **Phiên & mật khẩu:** `HttpSession` xoay ID sau đăng nhập, băm mật khẩu `PBKDF2WithHmacSHA256` (600.000 vòng), bắt buộc 2FA OTP 6 số cho Staff và các thao tác nhạy cảm (đổi mật khẩu, đổi liên hệ, rút tiền, đóng tài khoản).
- **Phân quyền máy chủ (RBAC & Separation of Duties):** Mọi API qua `POST api/v1` đều đối chiếu lại `UserID`, `Role`, trạng thái tài khoản và dấu phiên trong DB; Staff bị chặn khỏi toàn bộ nghiệp vụ cá nhân/giao dịch `/member/*` và chỉ xem trang công khai ở chế độ đọc.
- **Toàn vẹn tài chính:** Sổ cái kép `MoneyLedger` & `CoinLedger`, khóa bi quan `WITH(UPDLOCK, HOLDLOCK)`, khóa chống lặp `RequestKey` + SHA-256 fingerprint, kiểm tra ràng buộc số dư không âm ở cả ứng dụng và SQL.
- **Hiệu năng & kết nối:** Tái sử dụng `SSLContext` + `HttpClient` pool cho Azure Blob & Gemini, cache xác minh Azure SQL/schema theo `DataSource` và cache file cấu hình theo thời gian sửa đổi.

---

## 4. Cài đặt & Chạy nhanh trên Windows

### Yêu cầu môi trường
- **JDK 21** (`JAVA_HOME` hoặc trong `PATH`)
- **Apache Maven 3.9+** (có thể dùng Maven tích hợp của Apache NetBeans)
- **Eclipse GlassFish 8 Full Platform** (`GLASSFISH_HOME` hoặc `C:\glassfish8`)
- **Node.js 22+** và **Google Chrome** (nếu chạy bộ kiểm thử E2E)

### Bước 1 — Khởi tạo cấu hình cục bộ (chỉ làm 1 lần sau khi clone)

Từ thư mục gốc chứa `pom.xml`, mở PowerShell và chạy:

```powershell
.\run.cmd
```

Lần chạy đầu sẽ tự tạo 2 file cấu hình cục bộ từ mẫu (đã được `.gitignore` chặn commit):

1. **`config/database.local.properties`**: điền `DB_USER` và `AS_ADMIN_ALIASPASSWORD` bằng tài khoản Azure SQL được cấp riêng (giữ nguyên `DB_SERVER=concordia.database.windows.net`, `DB_PORT=1433`, `DB_NAME=concordiaDB`, và nhờ quản trị viên mở firewall IP máy).
2. **`config/services.local.properties`**: điền thông tin dịch vụ ngoài (xem bảng mục 5).

> **Lưu ý:** Tuyệt đối **không** commit file `*.local.properties` lên Git và **không** chạy script tạo bảng/migration lên database Azure SQL chung.

### Bước 2 — Chạy ứng dụng

```powershell
.\run.cmd                 # Build EAR, cấu hình domain/JDBC, deploy và mở trình duyệt
.\run.cmd -NoBrowser      # Build & deploy mà không tự mở trình duyệt
.\run.cmd stop            # Dừng domain GlassFish của Concordia
```

- URL ứng dụng: `http://127.0.0.1:18380/concordia/`
- Health check: `http://127.0.0.1:18380/concordia/api/health`
- Domain GlassFish riêng: `%LOCALAPPDATA%\Concordia\domains\concordia` (HTTP `18380`, Admin `18348`).

---

## 5. Tham chiếu cấu hình dịch vụ ngoài (`config/services.local.properties`)

| Khóa | Mục đích & ghi chú |
| --- | --- |
| `GMAIL_ADDRESS`, `GMAIL_APP_PASSWORD` | Gửi OTP 6 số (đăng ký, đăng nhập Staff, đổi mật khẩu/liên hệ, rút tiền, đóng tài khoản) và thư mời Moderator qua Gmail SMTP `587` + STARTTLS (dùng App Password). |
| `AZURE_BLOB_CONTAINER_URL` | URL container Private dạng `https://<account>.blob.core.windows.net/<container>` (không kèm `?SAS`). |
| `AZURE_BLOB_SAS` | Container SAS có quyền đọc/tạo/ghi qua HTTPS. Chỉ lưu phía server, không bao giờ gửi xuống trình duyệt. |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Bật trợ lý AI đọc-duy-nhất (`UC-12`), gợi ý mô tả sự kiện và tạo câu hỏi mini-game. Khi chưa cấu hình hoặc Gemini gián đoạn, API AI trả HTTP `503` và mọi chức năng thủ công vẫn hoạt động bình thường. |

---

## 6. Triển khai thủ công (tùy chọn)

Nếu muốn tự cấu hình từng bước thay vì dùng `.\run.cmd`:

```powershell
$env:JAVA_HOME = 'C:\Program Files\Java\jdk-21.0.10'
$mvn = 'C:\Program Files\Apache NetBeans\java\maven\bin\mvn.cmd'
$gf  = 'C:\glassfish8\glassfish\bin\asadmin.bat'
$domain = "$env:LOCALAPPDATA\Concordia\domains\concordia"
$port   = 18348

# 1. Cài Microsoft JDBC Driver vào lib của domain (giữ duy nhất 1 phiên bản)
& $mvn org.apache.maven.plugins:maven-dependency-plugin:3.7.0:copy `
  "-Dartifact=com.microsoft.sqlserver:mssql-jdbc:13.4.0.jre11" `
  "-DoutputDirectory=$domain\lib"

# 2. Tạo JDBC pool ConcordiaPool & JNDI jdbc/ConcordiaDB, sau đó ping kiểm tra
.\tools\Set-ConcordiaDatabase.ps1 -Asadmin $gf -AdminPort $port
& $gf --port $port ping-connection-pool ConcordiaPool

# 3. Đăng ký đường dẫn config/services.local.properties (hoặc biến môi trường CONCORDIA_SERVICES)
.\tools\Set-ConcordiaServices.ps1 -DomainPath $domain

# 4. Build và deploy EAR
& $mvn clean package
& $gf --port $port deploy --force=true --name Concordia .\Concordia-ear\target\Concordia-ear.ear
```

> Trong `database.local.properties`, không bọc giá trị bằng dấu nháy; nếu mật khẩu chứa ký tự `\` hãy viết thành `\\`. Tác vụ nền `QtMaintenance` mặc định tắt (chỉ bật khi cấu hình `-Dconcordia.maintenance.enabled=true` và `-Dconcordia.mail.enabled=true`).

---

## 7. Khởi tạo quản trị lần đầu trên database chung

1. Đăng ký một tài khoản chuyên dụng cho `PLATFORM_MANAGEMENT` và xác minh email OTP (không dùng để tạo sự kiện hoặc giao dịch ví).
2. Chủ database mở bản sao tạm của [tools/Grant-FirstManagement.sql](tools/Grant-FirstManagement.sql), điền email đã xác minh vào `@Email` và chạy duy nhất một lần trên `concordiaDB`.
3. Đăng xuất và đăng nhập lại bằng 2FA OTP, vào `#/admin/policies` lưu phiên bản chính sách đầu tiên (`PolicyVersions`: phí 10%, sàn 5%, giữ ký quỹ 24h, hoàn 100/90/50%, thưởng xu).
4. Vào `#/admin/accounts` mời tài khoản `Moderator` (kích hoạt bằng *Forgot password* trên màn hình đăng nhập chung). Moderator tạo danh mục sự kiện trước khi Member đăng sự kiện mới.

---

## 8. Kiểm thử

### 1. Kiểm thử E2E & tuyến bảo vệ trên GlassFish (Node.js 22 + Chrome)

```powershell
npm.cmd ci
$env:UI_ORIGIN = 'http://127.0.0.1:18380/concordia/'
npm.cmd test
```

Chạy tuần tự `tests/deployment.cjs`, `tests/guards.cjs` và `tests/browser.cjs` trên EAR đã deploy: xác minh JSF, `api/health`, 9 API bảo vệ (`401`), dữ liệu catalog thật, luồng Auth/Recovery và 3 độ rộng viewport (`1360`, `390`, `320`).

### 2. Kiểm thử đọc-duy-nhất trên GlassFish với tài khoản Member QA & Gemini thật

Tạo file JSON bảo vệ nằm **ngoài repo** chứa `email` và `password` của tài khoản Member QA, đặt biến môi trường rồi chạy:

```powershell
$env:CONCORDIA_QA_MEMBER_FILE = 'C:\path\to\qa-member.json'
python tests/tan-glassfish.py
```

### 3. Kiểm thử tích hợp Backend cô lập (SQL Server local + Azurite)

Chạy bộ `tests/backend/Integration.java` và `tests/backend/BlobRoundTrip.java` trên **database tạm ngẫu nhiên** dựng từ `tests/backend/tables.fixture` (tự xóa sau khi chạy, không ảnh hưởng Azure SQL chung). Xem chi tiết tham số tại [docs/INTEGRATION.md](docs/INTEGRATION.md).

---

## 9. Thành viên nhóm `CP2596H08_Group 04`

- **Lê Võ Minh Tân** *(Leader)* — Requirements, Design, Development, Testing
- **Phạm Thế Duyệt** *(Member)* — Requirements, Design, Development, Testing
- **Thái Tấn Lộc** *(Member)* — Requirements, Design, Development, Testing
