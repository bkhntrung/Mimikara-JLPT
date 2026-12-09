---
name: check
description: Soát gộp mọi thay đổi chưa commit trước khi lưu - chạy test và lint, gọi auditor khi đụng vùng rủi ro cao hoặc việc lớn - rồi giải thích bằng lời thường. Không tự commit.
argument-hint: "[tên nhánh để soát cả nhánh; trống = thay đổi chưa commit]"
disable-model-invocation: true
khung: v1
---

Phạm vi: $ARGUMENTS (trống: các thay đổi chưa commit; có tên nhánh: nhánh đó so với `main`).

**1. Xem có gì.** Chạy `git status --porcelain` và `git diff HEAD --stat` (nhánh: `git diff main...<nhánh> --stat`).
Không có thay đổi thì nói vậy và dừng.

**2. Phân loại rủi ro.** So danh sách file với mục "Vùng rủi ro cao" của `CLAUDE.md`.
- Có file thuộc vùng rủi ro cao, hoặc thay đổi lớn hơn cỡ S (quá 2 file hoặc quá khoảng 30 dòng): gọi `auditor` (bước 3).
- Còn lại (ít rủi ro): chỉ chạy toàn bộ test + lint (lệnh ở `CLAUDE.md` mục "Lệnh"), không gọi `auditor`.

**3. Gọi `auditor`.** Brief ngắn:
- Phạm vi (chưa commit / nhánh), danh sách file, file nào thuộc vùng rủi ro cao.
- Mục đích thay đổi 1–3 dòng (lấy từ tóm tắt người dùng đã duyệt).
- Test đã chạy sau lần sửa cuối: nếu `coder` hoặc phiên chính vừa chạy toàn bộ test đạt thì ghi "full test đạt" để auditor khỏi chạy lại.

**4. Sửa sau soát.**
- Lỗi nhỏ (vài dòng): phiên chính tự sửa, chạy test mục tiêu, rồi nhắn tiếp (SendMessage) cho **đúng auditor vừa soát**,
  chỉ nêu các điểm đã sửa. Không gọi auditor mới, không gọi lại coder.
- Lỗi lớn: đưa người dùng duyệt cách sửa như việc M của `/task`.

**5. Báo người dùng**, tiếng Việt, lời thường:
1. Một câu kết luận: **lưu được** / **nên sửa trước khi lưu** / **không được lưu**.
2. Mỗi vấn đề một dòng: chuyện gì có thể xảy ra trong thực tế, ở file nào. Không dán nguyên báo cáo kỹ thuật.
3. Test và lint: đạt hay không.
4. Hỏi người dùng sửa tiếp hay commit. Người dùng bảo commit: đưa commit message (tiếng Anh, 1 dòng mệnh lệnh) rồi mới commit.
   Không push nếu người dùng không nói rõ.
