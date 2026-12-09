---
name: task
description: Làm một việc theo quy trình - định vị, phân cỡ S/M/L, chốt kế hoạch với người dùng, tự làm hoặc giao coder, chạy test, báo ngắn. Dùng khi người dùng muốn sửa lỗi, thêm tính năng hay đổi cách chạy.
argument-hint: "<việc cần làm, vd: thêm cột ngày hết hạn vào file Excel>"
disable-model-invocation: true
khung: v1
---

Việc người dùng muốn làm: $ARGUMENTS
(Trống thì hỏi người dùng muốn làm gì, rồi dừng.)

Mọi câu hỏi và báo cáo gửi người dùng: tiếng Việt, câu ngắn, nói tác động thực tế. Luật cứng ở `CLAUDE.md`.

**1. Định vị.** Mở `docs/project-map.md`, rồi chỉ đọc file đúng chủ đề. Không đọc lịch sử trong `PROGRESS.md` hay `docs/history/`.
Phải dò khoảng 5 file trở lên hoặc tài liệu dài thì giao `scout` một câu hỏi cụ thể (cần tìm gì, trả về gì); ít hơn thì tự tìm.

**2. Phân cỡ.**
- **S**: tối đa 2 file đã đọc, tổng khoảng 30 dòng trở xuống, không cần bộ test mới lớn, **không đụng "Vùng rủi ro cao"**.
- **M**: lớn hơn S, hoặc **bất kỳ sửa nào đụng "Vùng rủi ro cao"**, dù vài dòng.
- **L**: việc M quá lớn cho một brief. Tách thành 2 việc M nối tiếp, làm xong và kiểm việc 1 rồi mới giao việc 2.

**3. Chốt với người dùng.**
- S: báo 1–2 dòng "sẽ sửa gì, ở đâu" rồi làm luôn. Chỉ hỏi trước khi yêu cầu có 2 cách hiểu dẫn tới kết quả khác nhau.
- M/L: đưa tóm tắt 5–8 dòng lời thường và **chờ đồng ý**: sửa gì; người dùng sẽ thấy khác gì; ví dụ đầu vào → đầu ra bằng số
  cụ thể (đây là chỗ người dùng bắt được lỗi hiểu sai); điều không đụng tới; cách kiểm tra. L thì nêu rõ 2 bước.
- Phát sinh điều làm đổi kết quả đã duyệt (nhất là tiền, số liệu, dữ liệu bị ghi/xóa): hỏi lại trước khi làm tiếp.

**4. Làm.**
- S: tự sửa, chạy test mục tiêu, rồi toàn bộ test + lint một lần (lệnh ở `CLAUDE.md` mục "Lệnh").
- M: viết brief 6 mục (khớp tóm tắt đã duyệt) giao `coder`:
  1. Mục tiêu (1–2 câu). 2. File/hàm cần đọc và sửa. 3. Hành vi mong muốn kèm ví dụ đầu vào → đầu ra.
  4. Điều không được đụng. 5. Test cần viết. 6. Lệnh kiểm tra.
  Không chép luật từ `CLAUDE.md` vào brief (coder đã nạp sẵn); chỉ nhắc tên mục luật liên quan.

**5. Khi kẹt.** `coder` dừng vì cầu dao, hoặc phiên chính sửa 2 vòng chưa xong: **hỏi người dùng 1 câu** có gọi `architect`
(model đắt nhất) không. Đồng ý thì brief phải dán sẵn: triệu chứng, 5–15 dòng lỗi hoặc test hỏng, những gì đã thử và thất bại,
file liên quan (architect không có Bash, không tự chạy được gì).

**6. Kết thúc.** Không gọi `auditor` ở đây; soát gộp ở `/check` trước khi commit.
Ngoại lệ: việc L đụng "Vùng rủi ro cao" và người dùng đã nói commit ngay: làm như bước 2–4 của `/check`.
- Báo người dùng tối đa 5 dòng: đã đổi gì (tác động thực tế), file chính, test/lint đạt hay không, điều chưa làm.
- Hỏi: **làm tiếp việc khác** (soát gộp sau) hay **chạy `/check`** để chuẩn bị commit.
- Chốt quyết định mới hoặc xong việc dài: cập nhật mục "Đang làm" / "Quyết định đã chốt" của `PROGRESS.md` (vài dòng).
- Không tự commit. Xong hẳn một việc và đã commit: nhắc người dùng `/clear` để phiên sau bắt đầu gọn.
