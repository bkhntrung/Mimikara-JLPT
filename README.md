# 🎴 Mimikara Oboeru JLPT (N3 • N2 • N1) - Bộ Thẻ Học & Ôn Luyện Từ Vựng Toàn Diện

Ứng dụng Flashcard & Luyện tập tương tác chất lượng cao dành cho máy tính cá nhân, được xây dựng dựa trên bộ giáo trình kinh điển **耳から覚える日本語能力試験 語彙 (Mimi Kara Oboeru Goi)** trọn vẹn cả 3 cấp độ: **JLPT N3, N2 và N1**.

- **Tổng cộng 3,201 từ vựng chuẩn thi**:
  - 🟢 **JLPT N3:** 871 từ vựng
  - 🔵 **JLPT N2:** 1,160 từ vựng
  - 🟣 **JLPT N1:** 1,170 từ vựng
- **Hơn 8,500 câu ví dụ thực tế** kèm phiên âm Furigana chuẩn mực, dịch nghĩa tiếng Việt và âm thanh giọng đọc bản ngữ.
- **Hơn 3,600 cụm từ liên ngữ (Collocations 連), từ ghép (Compounds 合), từ đồng nghĩa (Synonyms 類) và trái nghĩa (Antonyms 対)**.
- **Lặp lại ngắt quãng (SRS)** theo mô hình trí nhớ FSRS-5, thiết kế riêng cho việc học từ vựng.

---

## 🚀 Hướng Dẫn Cài Đặt & Chạy Trên Máy Tính Cá Nhân

Mỗi người có thể tải về và chạy ứng dụng độc lập trên máy tính của riêng mình. Toàn bộ dữ liệu học tập, tiến độ ghi nhớ SRS, lịch sử làm bài và từ vựng yêu thích đều được lưu trữ an toàn ngay trên trình duyệt của máy bạn (LocalStorage), hoàn toàn riêng tư và không lo bị lẫn lộn.

### Yêu cầu tiên quyết
Máy tính của bạn cần cài đặt **Node.js** (phiên bản khuyến nghị LTS 18 hoặc 20 trở lên).  
👉 Tải Node.js chính thức miễn phí tại: [https://nodejs.org/](https://nodejs.org/)

---

### Cách 1: Chạy 1-Click bằng file Batch (Dành cho Windows - Cực kỳ đơn giản)
1. Tải toàn bộ mã nguồn dự án về máy tính hoặc chạy lệnh:
   ```bash
   git clone https://github.com/bkhntrung/Mimikara-JLPT.git
   cd Mimikara-JLPT
   ```
2. **Nhấp đúp chuột vào file `Chay_Mimikara.bat`**.
3. Ứng dụng sẽ tự động:
   - Cài đặt các gói thư viện cần thiết (`npm install`) trong lần chạy đầu tiên.
   - Biên dịch ứng dụng, và tự biên dịch lại mỗi khi mã nguồn được cập nhật.
   - Tự động mở trình duyệt web tại địa chỉ: **`http://localhost:4173/`**.
4. Bắt đầu học ngay! Khi học xong, bạn chỉ cần đóng cửa sổ lệnh màu đen lại. Lần sau mở lại chỉ mất 1 giây!

---

### Cách 2: Chạy bằng dòng lệnh Terminal / PowerShell (Windows, macOS, Linux)
```bash
# 1. Đi tới thư mục dự án
cd Mimikara-JLPT

# 2. Cài đặt các thư viện phụ thuộc
npm install

# 3. Biên dịch bản phát hành
npm run build

# 4. Khởi chạy máy chủ chạy thử (Preview Server)
npm run preview -- --port 4173
```
Mở trình duyệt của bạn và truy cập: **`http://localhost:4173/`**

Nếu muốn chạy ở chế độ phát triển (Development):
```bash
npm run dev
```

---

## 🌟 Các Tính Năng Nổi Bật

### 1. 🎴 Thẻ Flashcard 3D Kép (Dual Perspective Flashcards)
- **Chế độ Thẻ Ngữ Cảnh (Cloze Context - Khuyên dùng):** Áp dụng nguyên lý Active Recall và Minimum Information. Mặt trước đưa ra bối cảnh và câu khuyết chữ Hán `【 ？ 】`, buộc não bộ phải truy hồi từ vựng từ ngữ cảnh đời thực.
- **Chế độ Thẻ Chữ Hán (Kanji Focus):** Tập trung nhận diện mặt chữ Kanji cỡ lớn, Hán Việt và các nét nghĩa mở rộng.
- **Lật thẻ 3D mượt mà:** Nhấn `Space` hoặc nhấp chuột để lật đáp án.
- **Furigana thông minh:** Hỗ trợ 3 chế độ: **Hiện luôn**, **Chỉ hiện khi rê chuột (Hover)** để thử thách trí nhớ, hoặc **Ẩn hoàn toàn**.
- **Chống lệch dòng 100%:** Sử dụng CSS chuyên biệt cho thẻ `<ruby><rt>` đảm bảo không bao giờ bị nhảy dòng, xô lệch chữ kể cả trên màn hình nhỏ.

### 2. 🧠 Lặp Lại Ngắt Quãng Cho Từ Vựng (FSRS-5)
- **Học hôm nay:** ôn các từ đến hạn trước, sau đó tới từ mới theo hạn mức mỗi ngày (chọn trong ⚙️ Cài đặt).
- **Từ mới** phải nhớ lại 2 lần trong ngày đầu (10 phút, rồi 1 ngày); bấm Rất vững thì vào thẳng 4 ngày.
- **Chu kỳ sau đó** do mô hình trí nhớ FSRS-5 tính cho từng từ, nhắm tới xác suất nhớ 90% vào ngày ôn.
- **Kiểu thẻ Tự động:** từ còn non hỏi mặt chữ, từ đã chắc hỏi trong câu.
- **Bài tập chỉ phát hiện từ đã quên:** trả lời sai thì từ đó được học lại, trả lời đúng không làm giãn lịch.
- **Đã thuộc** nghĩa là chu kỳ ôn từ 21 ngày; thẻ quên từ 4 lần được đánh dấu Hay quên.

### 3. ✏️ Bài Tập (một mục, 5 dạng)
- **Cách đọc** (JLPT Mondai 1), **Nghĩa** (Mondai 2/3), **Điền câu** (câu ví dụ, cụm từ 連語 và từ ghép 合), **Đồng/Trái nghĩa** (Mondai 4) và **Trộn**.
- Phương án gây nhiễu cùng Unit, độ dài tương đồng và không trùng cách đọc hay nghĩa với đáp án.
- Chuyển sang mục khác rồi quay lại vẫn giữ bài đang làm.

### 4. ⚙️ Cài Đặt
- Tốc độ đọc, giao diện sáng/tối, sao lưu và khôi phục, xuất Anki, đặt lại tiến độ.

### 5. 📖 Sổ Tra Cứu Từ Vựng & Lọc Nâng Cao (Dictionary)
- Tìm kiếm tức thì theo Kanji, Hiragana, Hán Việt hoặc nghĩa tiếng Việt.
- Lọc theo cấp độ JLPT (N3, N2, N1), theo Unit bài học, theo từ yêu thích (⭐) hoặc theo tình trạng SRS.

---

## ⌨️ Bảng Phím Tắt Tiện Lợi (Shortcuts)

| Phím | Chức năng |
| :---: | :--- |
| `Space` | Lật thẻ Flashcard (Xem nghĩa / Xem câu hỏi) - Không bị cuộn trang |
| `←` / `→` | Chuyển sang từ vựng Trước / Kế tiếp |
| `1` / `2` / `3` / `4` | Đánh giá SRS (Chưa nhớ / Khó / Đã nhớ / Rất vững) hoặc Chọn đáp án A, B, C, D |
| `C` | Đổi kiểu thẻ: Tự động, Ngữ Cảnh (Cloze), Chữ Hán (Kanji) |
| `H` | Xem / Ẩn gợi ý (Hán Việt, chữ cái đầu hoặc nghĩa câu) |
| `A` | Nghe phát âm tiếng Nhật |
| `F` | Chuyển đổi chế độ Furigana (Hiện / Rê chuột / Ẩn) |
| `S` | Đánh dấu sao / Bỏ lưu từ vựng yêu thích |
| `Q` | Chuyển đổi nhanh giữa các chế độ học |

---

## 🛡️ Công Nghệ & Bản Quyền
- Xây dựng bằng: **React 18, Vite, TailwindCSS, Lucide Icons, Canvas Confetti**.
- Kiểm thử tự động: Bộ test suite chuẩn Node.js (`node --test`) đảm bảo tính toàn vẹn 100% dữ liệu và thuật toán.
- Mã nguồn mở phục vụ mục đích học tập phi thương mại cho cộng đồng học tiếng Nhật.
