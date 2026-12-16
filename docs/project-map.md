# Bản đồ mã nguồn Mimikara
<!-- khung v1. Một trang: đọc cái này trước khi mở code. Giải thích kiến trúc và các hành vi dễ hỏng ở CLAUDE.md mục Architecture.
     Dời hoặc đổi tên file thì sửa bảng ở đây. Lập 2026-12-09. -->

## Điểm vào

| Lệnh / thao tác | File | Ghi chú |
|---|---|---|
| `Chay_Mimikara.bat` | `scripts/ensure-build.cjs` → `serve.cjs` | Build lại khi mã nguồn đổi, phục vụ `dist/` ở cổng 4173 cố định |
| `npm run dev` | `vite.config.js` | Cổng 3000, tiến độ học tách riêng với bản 4173 |
| `npm run export:anki` | `scripts/export_anki.js` → `src/utils/ankiExport.js` | Ra `anki_exports/*.tsv` (không commit) |
| Mở app | `src/main.jsx` (nạp cấp độ đã lưu) → `src/App.jsx` | |

## Việc nào ở đâu

| Việc | File : hàm |
|---|---|
| Trạng thái toàn app, phím tắt chung, chấm điểm thẻ, hoàn tác | `src/App.jsx` (988 dòng) : `handleRateSRS`, `handleUndo`, `handleSelectLevel` |
| Công thức FSRS-5 | `src/utils/fsrs.js` |
| Lịch ôn, hàng đợi, từ mới mỗi ngày, thống kê | `src/utils/srs.js` : `calculateNextReview`, `previewNextIntervals`, `getDueTime`, `getDueReviewQueue`, `getNewWordsForToday`, `buildIntradaySchedule`, `getSRSAnalytics` |
| Kết quả bài tập chỉ phát hiện quên | `src/utils/srs.js` : `applyQuizResult` |
| Lưu/đọc LocalStorage, sao lưu, nhập, xóa tiến độ | `src/utils/srs.js` : `loadSRSRecords`, `saveSRSRecords`, `exportAllUserData`, `importAllUserData`, `resetProgress` |
| Chỉ một tab hoạt động | `src/utils/tabSync.js` : `TabSyncManager`; `src/components/TabConflictModal.jsx` |
| Sinh câu hỏi và đáp án nhiễu | `src/utils/quizHelper.js` : `buildQuizQuestions`, `buildCombinedClozeQuestions`, `getSmartDistractors` |
| Furigana, điền chỗ trống giữ `<ruby>` | `src/utils/text.js` : `makeRubyCloze`, `formatRelatedRuby`, `tokenizeRuby` |
| Âm thanh từ sách | `src/utils/audio.js` : `clipFor`, `playClip`, `stopSpeech`; danh sách thiếu: `src/data/audioClips.json` |
| Vị trí học dở theo từng Unit | `src/utils/position.js` : `pickIndexForUnitChange`, `saveUnitPosition`, `loadPositions` |
| Thứ tự trộn cố định | `src/utils/shuffle.js` : `seededShuffle` |
| Nạp dữ liệu từng cấp độ | `src/data/levels.js` : `loadLevelData`, `DATASETS` |
| Thẻ học | `src/components/FlashcardDeck.jsx` (1.055 dòng) |
| Bài tập | `src/components/ExerciseTabs.jsx` → `QuizMode.jsx` (các dạng chọn đáp án), `ClozeQuiz.jsx` (điền chỗ trống) |
| Tra từ | `src/components/DictionaryView.jsx` |
| Cài đặt, sao lưu, xóa tiến độ, xuất Anki, giao diện sáng/tối | `src/components/SettingsModal.jsx`, `ResetProgress.jsx` |
| Thống kê (chỉ đọc) / bảng phím tắt / thanh trên | `src/components/StatsModal.jsx`, `ShortcutModal.jsx`, `Header.jsx` |
| Màu giao diện | `tailwind.config.js` (đổi bảng màu gốc), biến CSS ở `src/index.css` |

## Thư mục

- `src/utils/`: logic thuần, test chạy thẳng bằng Node.
- `src/components/`: giao diện React; test không dựng giao diện, nên sửa giao diện thì xem thêm trên trình duyệt.
- `src/data/`: `mimikara_n1|n2|n3.json` (rất lớn: tra bằng script Node, không đọc cả file).
- `tests/`: `node:test`; file test mới phải thêm vào script `test` trong `package.json`.
  `tests/app_audit.test.js` kiểm cả chuỗi chữ trong mã nguồn (tên class, nhãn tiếng Việt).
- `public/clips/`: âm thanh từ sách, không có trong git.
- `.agents/rules/`: quy trình dành cho Gemini, Claude không dùng.

## Dữ liệu

- Tiến độ học: LocalStorage của trình duyệt, khóa `mimikara_{n1|n2|n3}_{srs_records|starred}`, `mimikara_{cấp}_unit` và `mimikara_*`.
  Gắn với địa chỉ và cổng (4173): đổi cổng hay địa chỉ thì tiến độ trông như mất.
