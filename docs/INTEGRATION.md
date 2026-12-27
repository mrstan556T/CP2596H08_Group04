# Concordia · Kết nối giao diện với backend

`resources/js/gateway.js` gọi `POST api/v1` trong cùng context với JSF, dùng JSON `{operation,data}` và header `X-Concordia: 1`. File ảnh JPEG, PNG hoặc WebP tối đa 3 MiB được gửi dưới dạng data URL. `QtApiServlet` giữ danh tính trong HttpSession, đổi phiên sau đăng nhập. `QtApplication` đọc lại tài khoản, quyền, tình trạng và dấu phiên rồi phân phối trong giao dịch EJB. `api/health` chỉ kiểm tra container và EJB. Để kiểm tra SQL, dùng `catalog.list`.

| Lớp EJB | Phạm vi |
| --- | --- |
| Identity, Accounts | Xác minh email, đăng nhập chung, OTP nhân viên, hồ sơ, mật khẩu, yêu thích, thông báo, tranh chấp, đánh giá và chính sách |
| Events | Danh mục Moderator, lịch sự kiện đã duyệt, địa điểm ẩn có nhật ký, quyền host và người hỗ trợ |
| Booking, Finance | Báo giá gắn phiên người dùng, vé cá nhân và nhóm, điểm danh, ví, ký quỹ và xử lý hoàn tiền |
| Rewards | Cấu hình trò chơi, ghi sổ xu, mốc thành tích, kho ưu đãi và đổi voucher |
| Records | Danh sách theo quyền, quyết định có kiểm tra trạng thái, báo cáo và lịch sử |
| Media, Assistant | Blob dùng SAS phía server (`Tls.httpClient()` tái sử dụng kết nối). UC-12 đọc-duy-nhất theo vai trò qua Azure SQL + Gemini REST API (chỉ hiện sau đăng nhập; trả HTTP 503 khi chưa cấu hình hoặc Gemini gián đoạn). Minh chứng chỉ trả cho người xử lý đúng giai đoạn qua `support.evidence` |

## Vận hành

- Ngày giờ sự kiện gửi kèm độ lệch +07:00, lưu theo UTC. Xác nhận vé dùng báo giá có hạn, khóa sự kiện rồi kiểm tra lại số chỗ và số tiền. Báo giá tạm hết hiệu lực khi tiến trình khởi động lại.
- Đơn đăng ký nhóm yêu cầu xác nhận từng người. Danh sách chờ và duyệt tại My events chỉ dùng sau migration. Host gửi lời mời mua khi có chỗ. Chấp thuận chưa giữ ghế. Người tham dự phải hoàn tất checkout.
- Lời nhắc hiển thị trong Inbox. Gmail dành cho OTP và thư mời Moderator. QtMaintenance chỉ chạy khi bật tham số JVM `-Dconcordia.maintenance.enabled=true`. Để gửi hàng đợi thư nền, bật thêm `-Dconcordia.mail.enabled=true`. Cả hai mặc định tắt. Việc bật sẽ ghi dữ liệu và có thể gửi thư thật.
- Ảnh công khai đi qua `media/<id>`. Ảnh minh chứng có tiền tố riêng trong container. Tài khoản nắm SAS đọc được cả hai loại. Việc ghi Blob và gửi SMTP nằm ngoài khả năng hoàn tác của SQL. Khi vận hành cần kiểm soát ảnh mồ côi và gia hạn SAS.
- Dữ liệu nghiệp vụ dùng Azure SQL (`concordiaDB`, 25 bảng). Bản nháp chưa xuất bản thuộc trình duyệt của người tạo. Chưa có cổng thanh toán thật; mọi khoản ghi sổ USD tuân theo cơ chế USD mô phỏng của đồ án.
- Khi triển khai trên máy mới, kiểm tra kết nối Gmail SMTP, Azure Blob Private và Gemini bằng file `config/services.local.properties` (tuyệt đối không đưa lên Git).

## Thao tác bổ sung ở backend

- `hosting.proposeChange` nhận eventId, version, startDate, endDate, checkinStart, checkinEnd, venue và maxCapacity. Gửi thời gian kèm độ lệch múi giờ.
- Moderator dùng `games.manual` với gameType (0 cho trivia, 1 cho crossword), title, maxRewardCoins và questions. Duyệt nội dung trước khi gọi `games.publish`.
- Khi thiếu mã QR, `tickets.checkIn` hỗ trợ ticketId và holderEmail. Quyền điểm danh vẫn được kiểm tra.
- Management dùng `rewards.invalidateAttendance` với ticketId và reason để xử lý điểm danh không hợp lệ.

## Kiểm thử dịch vụ trên Windows

Dùng JDK 21, Maven, GlassFish 8, Microsoft JDBC và DLL xác thực Windows cùng phiên bản, SQL Server localhost với quyền tạo database tạm, Node.js có Azurite và Python có azure-storage-blob cùng requests. Từ thư mục gốc chạy các lệnh dưới đây sau khi đặt các biến đường dẫn trên máy kiểm thử.

```powershell
mvn clean package
./tests/backend/run.ps1 -GlassfishHome $glassfish -JdbcJar $jdbcJar -NativeAuthDirectory $dllDirectory -AzuriteBlobScript $azuriteMainJs
```

GlassfishHome trỏ đến thư mục chứa modules. AzuriteBlobScript trỏ đến azurite/dist/src/blob/main.js. Bộ kiểm thử dùng DDL trong tests/backend/tables.fixture trên database tạm có tên ngẫu nhiên rồi xóa database đó. Blob dùng Azurite trong bộ nhớ trên loopback. Không dùng bootstrap hoặc migration trên Azure. Các kiểm thử gọi trực tiếp lớp dịch vụ, chưa bao gồm phiên HTTP, giao dịch container, SMTP hay triển khai EAR.
