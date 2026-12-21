# Concordia · Jakarta EE 11

Mở thư mục chứa `pom.xml` bằng Apache NetBeans. Chọn JDK 21 và GlassFish 8 Full Platform. Dự án dùng Maven 3.9 và mã nguồn UTF-8.

## Chạy nhanh trên Windows

Từ thư mục chứa `pom.xml`, mở PowerShell và chạy

```powershell
.\run.cmd
```

Cũng có thể nhấp đúp vào `run.cmd`. Lệnh build EAR, tạo hoặc dùng lại domain GlassFish riêng tại `%LOCALAPPDATA%\Concordia\domains\concordia`, cấu hình JDBC, kiểm tra kết nối, triển khai và mở [CONCORDIA](http://127.0.0.1:18380/concordia/). Mỗi lần chạy đều build và deploy code hiện tại. Cổng quản trị là 18348. Nếu đang chạy domain cũ trên cùng cổng, hãy dừng domain cũ trước.

### Chuẩn bị một lần sau khi clone

1. Cài JDK 21, Maven 3.9 và GlassFish 8 Full Platform. Có thể dùng Maven đi kèm Apache NetBeans. Đặt `JAVA_HOME`, `MAVEN_HOME`, `GLASSFISH_HOME` hoặc thêm các thư mục bin vào PATH nếu công cụ không nằm ở đường dẫn mặc định. Lần đầu cần Internet để tải các thư viện còn thiếu.
2. Chạy `.\run.cmd` để tạo các file local còn thiếu từ mẫu. Điền `DB_USER` và `AS_ADMIN_ALIASPASSWORD` trong `config/database.local.properties` bằng thông tin được cấp riêng. Nhờ quản trị viên cho phép IP máy trên Azure SQL. Không đưa file local lên Git.
3. Điền thông tin Gmail và Blob được cấp trong `config/services.local.properties` để dùng OTP và ảnh. Không cần Gemini. Chạy lại `.\run.cmd`. Không cần chạy SQL khởi tạo hoặc migration.

### Xem dữ liệu test của nhóm

- Giữ `DB_SERVER=concordia.database.windows.net`, `DB_PORT=1433` và `DB_NAME=concordiaDB` như file mẫu. Git chỉ chứa mã nguồn và cấu hình mẫu. Các máy đọc cùng dữ liệu trực tiếp từ Azure SQL.
- Mở trang khám phá để xem các sự kiện sắp diễn ra có tiền tố `[TEST]`. Ảnh của đợt test này có sẵn trong dự án. Khi sự kiện kết thúc, trang khám phá sẽ ẩn sự kiện đó.
- Đăng nhập bằng email và mật khẩu Member được trưởng nhóm cấp riêng để thử vé và mini-game. Tài khoản SQL chỉ dành cho backend. Dùng Member khác Host để đặt vé. Mỗi người nên dùng tài khoản riêng vì lượt chơi và vé được lưu chung trên Azure.
- Có thể để trống các khóa dịch vụ khi chỉ xem sự kiện test và đăng nhập bằng Member test. Các địa chỉ test dùng tên miền `example.invalid` nên không nhận OTP. Để thử đăng ký bằng email thật cần Gmail SMTP. Khi dùng ảnh tải lên cần cấu hình Azure Blob.

Dùng `.\run.cmd stop` để tắt server hoặc `.\run.cmd -NoBrowser` để chạy mà không mở trình duyệt. Tác vụ nền mặc định tắt. Ứng dụng kết nối database dùng chung, các thao tác trên web có thể thay đổi dữ liệu thật.

## Chạy thủ công

Trong PowerShell, đặt `JAVA_HOME` trỏ đến JDK 21. Nếu Maven hoặc asadmin chưa ở trong PATH, có thể dùng các đường dẫn sau trên máy phát triển hiện tại.

```powershell
$env:JAVA_HOME = 'C:\Program Files\Java\jdk-21.0.10'
$mvn = 'C:\Program Files\Apache NetBeans\java\maven\bin\mvn.cmd'
$gf = 'C:\glassfish8\glassfish\bin\asadmin.bat'
& $mvn clean package
```

Ứng dụng cần tài nguyên JNDI `jdbc/ConcordiaDB` trước khi triển khai. Dự án gồm `Concordia-war` (JSF, servlet và giao diện), `Concordia-ejb` (nghiệp vụ và truy vấn) và `Concordia-ear` (gói triển khai). Mở qua GlassFish để trình duyệt nhận được phiên và API cùng nguồn.

## Cấu hình Azure SQL cho từng máy

Không chạy lại SQL tạo bảng trên database chung.

1. Đảm bảo IP của máy được phép truy cập Azure SQL. Dùng tài khoản SQL riêng có quyền phù hợp. Script này dùng SQL Authentication.
2. Từ thư mục gốc, tạo bản riêng nếu chưa có. Mở file trên máy để điền `DB_USER` và `AS_ADMIN_ALIASPASSWORD`. Giữ nguyên tên khóa. Không thêm dấu nháy quanh giá trị. File dùng cú pháp Java properties, viết `\\` cho một dấu gạch ngược trong mật khẩu. Không gửi file này qua chat hoặc Git. File chứa mật khẩu dạng văn bản, chỉ lưu ở máy cá nhân và giới hạn quyền đọc.

```powershell
if (!(Test-Path config/database.local.properties)) {
    Copy-Item config/database.example.properties config/database.local.properties
}
git check-ignore -v config/database.local.properties
notepad config/database.local.properties
```

3. Cài Microsoft JDBC Driver vào thư mục lib của domain trước khi khởi động GlassFish. Dùng biến `$mvn`, `$gf` ở trên. Ví dụ dưới đây dùng domain thử nghiệm trên máy phát triển. Các thành viên dùng đúng đường dẫn domain riêng của mình và cổng admin tương ứng, thường là 4848. Nếu domain đang chạy, khởi động lại sau khi cài driver. Bỏ qua bước cài driver nếu GlassFish đã có driver trong thư mục lib chung hoặc lib của domain. Chỉ giữ một phiên bản driver.

```powershell
$domain = "$env:TEMP\pearlQA\gf\concordia"
$port = 18348
& $mvn org.apache.maven.plugins:maven-dependency-plugin:3.7.0:copy "-Dartifact=com.microsoft.sqlserver:mssql-jdbc:13.4.0.jre11" "-DoutputDirectory=$domain\lib"
```

4. Khi GlassFish đã chạy, tạo pool, bí danh mật khẩu và tài nguyên JNDI. Script yêu cầu quyền quản trị domain local qua asadmin. Script dùng kho chứng chỉ `JAVA_HOME/lib/security/cacerts` cho riêng ConcordiaPool và giữ xác minh TLS. Lệnh mặc định ping Azure. Nếu SQL Serverless đang khởi động lại, thử ping sau khi database sẵn sàng.

```powershell
.\tools\Set-ConcordiaDatabase.ps1 -Asadmin $gf -AdminPort $port
& $gf --port $port ping-connection-pool ConcordiaPool
```

5. Sau khi ping thành công, build bằng `& $mvn clean package` và deploy lại EAR. Nếu đổi mật khẩu, chạy lại script và khởi động lại domain. Nếu đổi tên đăng nhập hoặc máy chủ, kiểm tra cấu hình pool hiện có trước khi thay đổi. File local không được đóng gói vào EAR. Cấu hình GlassFish dùng alias `concordia-db`. Không dùng `git add -f` cho file local.

## Dịch vụ ngoài và triển khai

Tạo file riêng cho từng máy. Đặt biến `$domain` và `$port` theo domain GlassFish đã cấu hình. Lệnh sau lưu đường dẫn file vào thư mục cấu hình của domain. Có thể dùng biến môi trường `CONCORDIA_SERVICES` chứa đường dẫn tuyệt đối thay thế.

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
| `GMAIL_ADDRESS`, `GMAIL_APP_PASSWORD` | Gmail gửi OTP qua SMTP 587 và STARTTLS. Dùng mật khẩu ứng dụng. Khi chưa cấu hình, thao tác cần gửi mail sẽ báo lỗi. |
| `AZURE_BLOB_CONTAINER_URL` | URL đầy đủ dạng `https://<storage-account>.blob.core.windows.net/concordia-image`, bỏ phần sau dấu hỏi. Đặt container ở chế độ Private. |
| `AZURE_BLOB_SAS` | SAS của riêng container, HTTPS, quyền đọc, tạo và ghi, có ngày hết hạn. Không chia sẻ cho người không được quyền đọc minh chứng. Nên dùng container riêng khi phát triển. |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Dùng khi bật AI cho hội thoại, mô tả sự kiện và tạo câu hỏi. Không có khóa thì chỉ dùng được phần hướng dẫn cục bộ. |

Không gửi các file local qua chat, không commit, không chép vào webapp. Khi triển khai ra Internet cần HTTPS, giới hạn quyền truy cập file và dùng tài khoản CSDL có quyền tối thiểu cho ứng dụng.

## Thiết lập một lần trên database chung

1. Database hiện có 21 bảng. Chủ database mở [db/002-registration.sql](db/002-registration.sql), kiểm tra đang chọn đúng `concordiaDB` rồi chạy một lần nếu muốn dùng danh sách chờ và duyệt đăng ký. Script chỉ tạo ba bảng còn thiếu. Tải lại trang sau khi chạy. Bản 21 bảng lưu lịch sử điều khoản và tùy chọn qua AuditLogs.
2. Sau khi cấu hình Gmail, đăng ký tài khoản chuyên dùng cho Management và xác minh OTP. Chưa tạo sự kiện hay sử dụng ví trên tài khoản này.
3. Chủ database mở bản sao tạm của [tools/Grant-FirstManagement.sql](tools/Grant-FirstManagement.sql) trong trình soạn SQL. Điền email vừa xác minh vào `@Email` và chạy một lần trên `concordiaDB`. Script từ chối khi đã có Management. Đăng xuất rồi đăng nhập lại với OTP.
4. Management mời Moderator. Người được mời đặt mật khẩu qua Forgot password. Moderator tạo danh mục trước khi Member đăng sự kiện. Trang khám phá và cửa hàng chỉ có nội dung khi đã có bản ghi đủ điều kiện.

## Kiểm thử

Trên máy phát triển hiện tại, truy cập [Concordia](http://127.0.0.1:18380/concordia/). Đổi `UI_ORIGIN` nếu dùng cổng khác. Dùng Node.js 22 và Chrome.

```powershell
npm.cmd ci
$env:UI_ORIGIN = 'http://127.0.0.1:18380/concordia/'
npm.cmd test
```

Bộ kiểm thử đọc dữ liệu qua API thật, kiểm tra quyền khách, trang đăng nhập và các kích thước màn hình. Xem thêm [phạm vi tích hợp](docs/INTEGRATION.md). Tiền trong ví được ghi sổ theo USD mô phỏng của dự án. Không nạp tiền thật hoặc nhập thông tin ngân hàng.
