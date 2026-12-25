# CONCORDIA · Smart Event Platform (Jakarta EE 11)

Nền tảng quản lý sự kiện trực tiếp đơn phiên cho nhóm **CP2596H08_Group 04** (CUSC / Aptech), xây dựng trên **Jakarta EE 11**, **JDK 21**, **Maven 3.9**, **GlassFish 8 Full Platform**, **Azure SQL (`concordiaDB`)**, **Azure Blob Storage** và **Gemini REST API**.

- **Phạm vi theo Forms 01–12 & H08:** 3 vai trò (`Member` kép Attendee/Host, `Moderator`, `Platform Management`), **19 Use Cases (`UC-01` → `UC-19`)**, **25 bảng SQL Server trên Azure SQL `concordiaDB` (22 bảng lõi + 3 bảng mở rộng `EventOptions`, `RegistrationRequests`, `NotificationPreferences`)**, **26 tiêu chí nghiệm thu & test case (`TC-01` → `TC-26`)**.
- **Nghiệp vụ cốt lõi:** đăng nhập chung & 2FA OTP qua Gmail SMTP (`PBKDF2WithHmacSHA256`), khám phá/yêu thích/thông báo, đặt vé cá nhân & nhóm có QR riêng, điểm danh online (Host & Helper tạm thời), ví 3 ngăn **USD mô phỏng** (`Available`, `Escrow`, `PendingPayout`), giải ngân lô sau hạn bảo vệ 24 giờ, quỹ dự phòng hoàn tiền (`REFUND_RESERVE`) & đối soát, đánh giá xác minh, khiếu nại/kháng nghị 48 giờ, điểm danh ngày Việt Nam, thành tựu 2 nhánh, đổi voucher, 3 mini-game, báo cáo & biểu đồ theo quyền, và trợ lý AI đọc-duy-nhất (`UC-12`).
- **Kiến trúc dự án:** `Concordia-ejb` (EJB stateless `QtApplication`, dịch vụ nghiệp vụ, JTA & JDBC tới Azure SQL), `Concordia-war` (vỏ JSF `QT_DSEvent.xhtml`, servlet `api/v1`, `api/health`, `media/*`, giao diện ES6), `Concordia-ear` (gói triển khai EAR).

Mở thư mục chứa `pom.xml` bằng Apache NetBeans hoặc VS Code. Chọn JDK 21 và GlassFish 8 Full Platform. Mã nguồn dùng UTF-8.

## Chạy nhanh trên Windows

Từ thư mục chứa `pom.xml`, mở PowerShell và chạy:

```powershell
.\run.cmd
```

Cũng có thể nhấp đúp vào `run.cmd`. Lệnh tự động build EAR, tạo hoặc dùng lại domain GlassFish riêng tại `%LOCALAPPDATA%\Concordia\domains\concordia`, cài Microsoft JDBC Driver nếu thiếu, cấu hình JDBC (`jdbc/ConcordiaDB`), kiểm tra kết nối Azure SQL, triển khai và mở [CONCORDIA](http://127.0.0.1:18380/concordia/). Cổng HTTP là `18380`, cổng quản trị là `18348`. Nếu đang chạy domain cũ trên cùng cổng, hãy dừng domain cũ trước.

### Chuẩn bị một lần sau khi clone

1. Cài **JDK 21**, **Maven 3.9** (có thể dùng Maven đi kèm Apache NetBeans) và **GlassFish 8 Full Platform**. Đặt `JAVA_HOME`, `MAVEN_HOME`, `GLASSFISH_HOME` hoặc thêm thư mục `bin` vào `PATH` nếu không ở đường dẫn mặc định. Lần đầu cần Internet để Maven tải thư viện.
2. Chạy `.\run.cmd` để tạo các file cấu hình local từ mẫu. Điền `DB_USER` và `AS_ADMIN_ALIASPASSWORD` trong `config/database.local.properties` bằng tài khoản SQL được cấp riêng. Nhờ quản trị viên mở firewall IP máy trên Azure SQL. Không đưa file local lên Git.
3. Điền thông tin được cấp trong `config/services.local.properties`:
   - `GMAIL_ADDRESS`, `GMAIL_APP_PASSWORD` để gửi OTP 6 số và thư mời Moderator.
   - `AZURE_BLOB_CONTAINER_URL`, `AZURE_BLOB_SAS` để tải lên/đọc ảnh đại diện, banner và minh chứng private.
   - `GEMINI_API_KEY`, `GEMINI_MODEL` để bật trợ lý AI (`UC-12`), AI viết mô tả sự kiện và AI tạo câu hỏi mini-game.
4. Chạy lại `.\run.cmd`. Không chạy script khởi tạo bảng hay migration lên database chung.

### Xem dữ liệu test của nhóm

- Giữ nguyên `DB_SERVER=concordia.database.windows.net`, `DB_PORT=1433` và `DB_NAME=concordiaDB` như file mẫu. Ứng dụng kiểm tra bắt buộc `concordiaDB` trên Azure SQL (`EngineEdition = 5`) trước mọi API và đọc/ghi trực tiếp dữ liệu thật (không dùng mock hay fallback cục bộ).
- Mở trang khám phá để xem các sự kiện đã duyệt sắp diễn ra. Khi sự kiện kết thúc, trang khám phá sẽ tự ẩn sự kiện đó.
- Đăng nhập bằng tài khoản QA được trưởng nhóm cấp riêng. Tài khoản SQL chỉ dành cho backend. Dùng Member khác Host để đặt vé; mỗi thành viên dùng tài khoản riêng để tránh đè vé và lượt chơi trên Azure.
- Có thể để trống các khóa dịch vụ khi chỉ xem sự kiện công khai và đăng nhập Member đã xác minh. Các địa chỉ `example.invalid` không nhận email OTP. Để thử đăng ký/OTP/đổi mật khẩu/rút tiền cần Gmail SMTP; thử upload ảnh cần Azure Blob; thử trợ lý AI cần Gemini.

Dùng `.\run.cmd stop` để tắt server hoặc `.\run.cmd -NoBrowser` để chạy mà không mở trình duyệt. Tác vụ nền (`QtMaintenance`) mặc định tắt. Ứng dụng kết nối database dùng chung nên mọi thao tác ghi trên web sẽ tác động dữ liệu thật.

## Chạy thủ công

Trong PowerShell, đặt `JAVA_HOME` trỏ tới JDK 21:

```powershell
$env:JAVA_HOME = 'C:\Program Files\Java\jdk-21.0.10'
$mvn = 'C:\Program Files\Apache NetBeans\java\maven\bin\mvn.cmd'
$gf = 'C:\glassfish8\glassfish\bin\asadmin.bat'
& $mvn clean package
```

Ứng dụng yêu cầu tài nguyên JNDI `jdbc/ConcordiaDB` trước khi triển khai. Mở qua GlassFish để trình duyệt nhận phiên `HttpSession` và API `POST api/v1` cùng nguồn.

## Cấu hình Azure SQL thủ công cho từng máy

Không chạy lại SQL tạo bảng trên database chung.

1. Đảm bảo IP máy được phép truy cập Azure SQL và dùng tài khoản SQL riêng có quyền tối thiểu.
2. Tạo bản local từ mẫu, giữ nguyên tên khóa, không bọc giá trị trong dấu nháy (viết `\\` cho dấu gạch ngược trong mật khẩu Java properties). Không gửi qua chat hay commit lên Git:

```powershell
if (!(Test-Path config/database.local.properties)) {
    Copy-Item config/database.example.properties config/database.local.properties
}
git check-ignore -v config/database.local.properties
notepad config/database.local.properties
```

3. Cài Microsoft JDBC Driver (`mssql-jdbc:13.4.0.jre11`) vào thư mục `lib` của domain trước khi khởi động GlassFish (chỉ giữ một phiên bản driver):

```powershell
$domain = "$env:LOCALAPPDATA\Concordia\domains\concordia"
$port = 18348
& $mvn org.apache.maven.plugins:maven-dependency-plugin:3.7.0:copy "-Dartifact=com.microsoft.sqlserver:mssql-jdbc:13.4.0.jre11" "-DoutputDirectory=$domain\lib"
```

4. Khi GlassFish đang chạy, tạo pool, password alias `concordia-db` và JNDI `jdbc/ConcordiaDB` (giữ xác minh TLS qua `JAVA_HOME/lib/security/cacerts`), rồi ping kiểm tra kết nối:

```powershell
.\tools\Set-ConcordiaDatabase.ps1 -Asadmin $gf -AdminPort $port
& $gf --port $port ping-connection-pool ConcordiaPool
```

5. Build bằng `& $mvn clean package` và deploy EAR. File local không được đóng gói vào EAR; không dùng `git add -f` cho file local.

## Dịch vụ ngoài và triển khai

Tạo `config/services.local.properties` từ file mẫu và đăng ký đường dẫn vào domain GlassFish (hoặc đặt biến môi trường `CONCORDIA_SERVICES` trỏ tới file):

```powershell
if (!(Test-Path config/services.local.properties)) {
    Copy-Item config/services.example.properties config/services.local.properties
}
git check-ignore config/database.local.properties config/services.local.properties
notepad config/services.local.properties
.\tools\Set-ConcordiaServices.ps1 -DomainPath $domain
& $gf --port $port deploy --force=true --name Concordia .\Concordia-ear\target\Concordia-ear.ear
```

| Khóa | Cách dùng |
| --- | --- |
| `GMAIL_ADDRESS`, `GMAIL_APP_PASSWORD` | Gmail gửi OTP 6 số và thư mời Moderator qua SMTP 587 + STARTTLS (dùng App Password). Khi chưa cấu hình, thao tác cần gửi mail sẽ báo lỗi. |
| `AZURE_BLOB_CONTAINER_URL` | URL container dạng `https://<storage-account>.blob.core.windows.net/<container>` (bỏ phần `?SAS`). Đặt container ở chế độ Private. |
| `AZURE_BLOB_SAS` | SAS của container (HTTPS, quyền đọc/tạo/ghi, có ngày hết hạn). Chỉ giữ ở phía server, không bao giờ gửi xuống trình duyệt. |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Bật trợ lý AI đọc-duy-nhất (`UC-12`), AI viết mô tả sự kiện và AI soạn câu hỏi mini-game. Khi chưa cấu hình hoặc Gemini gián đoạn, API AI trả HTTP `503`; toàn bộ thao tác thủ công và trò chơi đã xuất bản vẫn hoạt động bình thường. |

## Thiết lập một lần trên database chung

1. Sau khi cấu hình Gmail, đăng ký một tài khoản chuyên dùng cho `PLATFORM_MANAGEMENT` và xác minh OTP. Chưa tạo sự kiện hay sử dụng ví trên tài khoản này.
2. Chủ database mở bản sao tạm của [tools/Grant-FirstManagement.sql](tools/Grant-FirstManagement.sql), điền email vừa xác minh vào `@Email` và chạy một lần trên `concordiaDB`. Script từ chối nếu đã có Management. Đăng xuất rồi đăng nhập lại bằng OTP.
3. Management vào `#/admin/policies` để lưu phiên bản chính sách đầu tiên (mặc định nghiệp vụ: phí 10%, sàn 5%, giữ tiền 24 giờ, bậc hoàn 100/90/50%, thưởng Xu) để hệ thống và trợ lý AI đọc dữ liệu chính sách thật từ `PolicyVersions`.
4. Management mời `Moderator` tại `#/admin/accounts`. Người được mời kích hoạt bằng *Forgot password* (chỉ áp dụng cho Member và Moderator; Management dùng quy trình khôi phục triển khai riêng). Moderator tạo danh mục trước khi Member đăng sự kiện.

## Kiểm thử

### 1. Kiểm thử giao diện & tuyến bảo vệ trên GlassFish (Node.js 22 + Chrome)

```powershell
npm.cmd ci
$env:UI_ORIGIN = 'http://127.0.0.1:18380/concordia/'
npm.cmd test
```

Bộ kiểm thử chạy `tests/deployment.cjs`, `tests/guards.cjs` và `tests/browser.cjs` qua API thật, kiểm tra JSF, EJB health, 9 API bảo vệ, màn hình đăng nhập/khôi phục và 3 kích thước màn hình (`1360`, `390`, `320`).

### 2. Kiểm thử đọc-duy-nhất trên GlassFish với tài khoản Member QA & Gemini thật

Tạo file JSON bảo vệ ngoài repo chứa `email` và `password` của tài khoản Member QA, đặt biến môi trường `CONCORDIA_QA_MEMBER_FILE` rồi chạy:

```powershell
$env:CONCORDIA_QA_MEMBER_FILE = 'C:\path\to\qa-member.json'
python tests/tan-glassfish.py
```

### 3. Kiểm thử tích hợp backend cô lập trên SQL Server local

Chạy bộ `tests/backend/Integration.java` và `tests/backend/BlobRoundTrip.java` trên **database tạm ngẫu nhiên** (tạo từ `tests/backend/tables.fixture` rồi tự xóa, không chạm Azure SQL chung) và Azurite Blob cục bộ. Xem chi tiết tham số trong [docs/INTEGRATION.md](docs/INTEGRATION.md).

Tiền trong ví được ghi sổ theo **USD mô phỏng** của đồ án. Không nạp tiền thật hoặc nhập thông tin ngân hàng.
