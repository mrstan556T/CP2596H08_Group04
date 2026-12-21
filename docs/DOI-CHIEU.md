# Đối chiếu nghiệp vụ Concordia

Nguồn theo thứ tự gửi — [Form 01](https://docs.google.com/document/d/1Kq9towKLPW0iVsVCC6ftnJTS15mCIyIT/edit) · [Phân công](https://docs.google.com/document/d/1hbTCnhuNF6xONtTo4dY2VbG7yIA_h920XP6WFEtJsao/edit) · [Form 02A](https://docs.google.com/document/d/1Qo94TJgbpENQVKnpH0t8AemJrOpD-Yrb/edit) · [Form 02B](https://docs.google.com/document/d/1o2rUeCdLbWksGjfQAXkt9s1KCm0t6Ve2/edit) · [Form 03](https://docs.google.com/document/d/1_M-loz26wB7CL5F_8x0voiUEr-zOZbxB/edit) · [Form 06](https://docs.google.com/document/d/1LChf27kKLay9zqbp2Q80OhPQOd5r0kmm/edit) · [Form 07](https://docs.google.com/document/d/1yB2SjSIQYu8Su_CLUqhRRaVfJVcnCOGG/edit) · [Form 08](https://docs.google.com/document/d/13qmp-ailI9O2PXQdb_6Xpl967W5r2xzh/edit).

Đối chiếu phần văn bản của 8 tài liệu. Chưa đối chiếu các hình sơ đồ nhúng. Form 04 về GUI được nhắc trong Form 02B nhưng chưa có trong 8 liên kết. Các mục dưới đây là đề xuất sửa tài liệu, chưa thay đổi bản Google Docs.

## Các điểm nên sửa trước

1. **Form 07 đang dùng 21 UC**. Form 02A, 02B và phạm vi Form 03 dùng 27 UC. Đổi đồng thời số trong tiêu đề, mô tả, sơ đồ và tham chiếu. Dùng bảng dưới để giữ đúng nghiệp vụ.
2. **Giảm phí Host**. Form 07 dùng CoinsSpentForDiscount, COMMISSION_DISCOUNT và DISCOUNT_REFUND. Form 06 không có các loại giao dịch Xu này. Theo UC-08, UC-13 và tiêu chí 5, đổi Xu lấy voucher một lần, giữ voucher khi chờ duyệt, đánh dấu đã dùng khi duyệt và trả lại khi từ chối hoặc hủy. Cần chốt xử lý riêng lúc yêu cầu chỉnh sửa và khi sự kiện đã duyệt bị gỡ.
3. **Voucher UC-20**. Form 02A ghi Code, TotalStock và ExpiryDate. RewardItems trong Form 06 có Name, StockQuantity và MinOrderValue, chưa có mã mẫu và ngày hết hạn. VoucherCode của UserVouchers là mã từng lượt đổi. Nếu cần mã mẫu và hạn dùng, bổ sung cột và quy tắc hết hạn. Nếu chỉ theo dõi tồn hiện tại, đổi TotalStock thành StockQuantity. Ghi rõ đơn vị giảm giá vé là đồng, giảm phí là điểm phần trăm.
4. **Sàn phí**. AppliedCommissionRate bị chặn dưới bởi minCommissionFloor trong Form 06. Nên ghi rõ cả hai là phần trăm ở UC-24. Trợ giá vé không vượt phí gộp. Ví dụ vé 100.000 ₫, phí 15%, trợ giá tối đa 15.000 ₫, Host vẫn nhận 85.000 ₫.
5. **Phân quyền**. Trong Form 03 mục quản lý tài khoản nên tham chiếu thêm UC-23 nếu bao gồm đăng nhập quản lý sàn. Form 07 đổi Admin thành Platform Management ở nhãn vai trò. Member đăng nhập thông thường. OTP áp dụng cho đăng nhập Moderator, Platform Management và đổi mật khẩu theo tiêu chí 1.
6. **Ẩn địa điểm**. Theo tiêu chí 3, chỉ Host và chủ vé hợp lệ đã xác nhận hoặc đã điểm danh được thấy địa chỉ ẩn. Cần nêu ngoại lệ nếu Moderator cần địa chỉ để kiểm duyệt. Không gửi địa chỉ trong HTML công khai.
7. **Khiếu nại**. Form 06 có TargetUserID để Host báo cáo khách. UC-11 cần ghi rõ chủ thể, trường bắt buộc theo loại và TicketID để trống cho báo cáo sự kiện. Theo tiêu chí 10 và 12, chỉ tất toán khi đã đủ thời gian giữ tiền và không còn yêu cầu hoàn tiền đang mở. Chốt trường hợp chuyển cấp khi tiền chưa được xử lý.
8. **Trò chơi**. Form 06 mô tả giới hạn một lượt mỗi loại mỗi ngày qua UserID, GameType, PlayDate. Nên đồng bộ UC-14 và tiêu chí 15, ghi rõ thời điểm đặt lại ngày, áp trần trước hay sau thưởng bậc.
9. **Đặt lại vé**. UNIQUE(EventID, AttendeeID) trong Form 06 cũng chặn tạo dòng mới khi đã hủy. Nhóm cần chốt chính sách cho phép đặt lại và cách lưu lịch sử trước khi cài đặt.
10. **Chủ đề mùa**. Bộ tài liệu chưa mô tả đủ việc lưu và áp dụng mùa cho toàn hệ thống. Nếu đưa vào nghiệm thu, thêm khóa cấu hình và quyền chỉnh sửa vào UC-24, Form 06 và tiêu chí 17.

## Đổi mã trong Form 07

| Mã cũ | Mã theo Form 02A | Nghiệp vụ |
|---|---|---|
| 01–04 | 01–04 | Đăng ký, đăng nhập, khám phá, hồ sơ |
| Bổ sung | 05 | Yêu thích |
| 05–11 | 06–12 | Vé, ví, tạo và vận hành sự kiện, đánh giá, khiếu nại, thành tựu |
| Bổ sung | 13–15 | Đổi quà, điểm danh và trò chơi, trợ lý AI |
| 12–15 | 16–19 | Đăng nhập Moderator, duyệt, phân xử, mốc thành tựu |
| Bổ sung | 20–21 | Kho ưu đãi và cấu hình trò chơi |
| 16 | 22 | Thống kê Moderator |
| 17–21 | 23–27 | Đăng nhập quản lý sàn, chính sách, tài khoản, tài chính, nhật ký và báo cáo |

## Điều chỉnh trải nghiệm Member

- UC-01 và UC-02 dùng email và mật khẩu. Họ tên, tên đăng nhập, điện thoại và ảnh đại diện được bổ sung trong UC-04. Cần thống nhất với Form 06 cách xử lý Username và FullName đang bắt buộc khi tạo bản ghi Users. Đề xuất cho phép để trống đến khi hoàn thiện hồ sơ và giữ email duy nhất.
- Member có lịch cá nhân gồm Tham gia, Tôi tổ chức và Đã lưu. Host là quan hệ giữa Member và sự kiện do chính họ tạo. Không cần chuyển chế độ hoặc tạo thêm vai trò. Điều chỉnh tiêu chí 2 của Form 02B và sơ đồ hoạt động tương ứng. Giữ điều kiện chặn người tạo tự mua vé.
- Điểm danh hằng ngày nhận Xu khác với quét mã xác nhận tham dự tại sự kiện. Hai thao tác nằm ở Xu & quà và Lịch của tôi → Tôi tổ chức.