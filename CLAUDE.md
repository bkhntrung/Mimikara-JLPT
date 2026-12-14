# Mimikara: ghi chú cho Claude

## Project

Client-only React 18 + Vite + Tailwind 3 flashcard/quiz app for the Mimikara Oboeru JLPT vocabulary books (N3: 880, N2: 1,160, N1: 1,170 words; total 3,210). There is no backend: all progress lives in the browser's LocalStorage. UI text, most code comments, and test names are in Vietnamese.
Việc nào ở file/hàm nào: [docs/project-map.md](docs/project-map.md). Việc đang làm: [PROGRESS.md](PROGRESS.md) (chỉ đọc mục "Đang làm").

## Người dùng

Không phải lập trình viên chuyên. Trả lời tiếng Việt, câu ngắn, nói tác động thực tế. Tên file, lệnh, code, commit message giữ tiếng Anh.

## Lệnh (Commands)

```bash
npm install
npm run dev            # Vite dev server, port 3000
npm run build          # output to dist/
node serve.cjs         # serve dist/ on port 4173; add --open to launch a browser
npm test               # full suite (node:test, no browser/DOM needed)
npm run export:anki    # generate anki_exports/*.tsv from src/data

# Single file / single test
node --test tests/srs.test.js
node --test --test-name-pattern="Test 5.16" tests/app_audit.test.js
```

No linter, formatter, or type checker is configured. Run tests from the repo root (they resolve `src/...` against the cwd).

- `Chay_Mimikara.bat` runs `scripts/ensure-build.cjs`, which compares a content hash of the sources with `dist/.build-signature`, rebuilds into `dist-next/` when they differ, and keeps the old build if that fails. `npm run build` writes the same stamp.
- Port 4173 is fixed on purpose: LocalStorage is per-origin, so changing the port/host would make the user's progress appear lost. On `EADDRINUSE`, `serve.cjs` exits cleanly rather than picking another port. Keep dual-stack `server.listen(port)` with no host. The dev server (3000) is a different origin and therefore has separate progress.
- The package is `"type": "module"`; CommonJS scripts must use `.cjs`. `src/utils/*` imports need explicit `.js` extensions because Node runs them directly in tests.

## KHÔNG tự chạy / không bao giờ

- Không xóa, dời hay ghi đè `public/clips/`: âm thanh từ sách không có trong git, mất là mất hẳn.
- Không commit file âm thanh: repo công khai, âm thanh có bản quyền.
- Script ghi đè hàng loạt `src/data/*.json`: hỏi người dùng trước (file rất lớn, khó soát bằng mắt).

## Vùng rủi ro cao

Sửa ở đây, dù vài dòng, là việc lớn (chốt kế hoạch kèm ví dụ số, giao `coder`) và phải qua `auditor` ở `/check`.
- `src/utils/srs.js`, `src/utils/fsrs.js`: lịch ôn. Sai thì lịch học của người dùng lệch; bản ghi cũ (thuật toán hybrid, backup v1) phải đọc được.
- Lưu/sao lưu/nhập/xóa tiến độ trong `src/utils/srs.js`, khóa LocalStorage, `src/utils/tabSync.js`: sai có thể làm mất tiến độ học.
- `serve.cjs` (cổng 4173 cố định): đổi cổng hay địa chỉ thì tiến độ trông như biến mất.
- `src/data/*.json`: dữ liệu 3.210 từ; chạy `tests/app_audit.test.js` sau khi sửa.

## Quy trình

- Việc mới: `/task <việc>`. Trước commit: `/check`. Ngưỡng việc nhỏ/lớn: `.claude/skills/task/SKILL.md`.
- Commit hoặc push chỉ khi người dùng bảo. Commit message: tiếng Anh, 1 dòng mệnh lệnh.
- Trợ lý trong `.claude/` chép từ `../claude-khung`: sửa ở đó rồi đồng bộ, không sửa trong repo này.

## Architecture

**State lives in `src/App.jsx`.** It owns level/unit/mode, SRS records, starred set, the undo stack, the intraday timer, and global keyboard shortcuts, and passes everything down as props (no router, context, or store). `studyMode` is `flashcard`, `exercise`, or `dictionary`. In `exercise`, `ExerciseTabs` picks the type: `cloze` shows `ClozeQuiz`, every other type shows `QuizMode` with a `direction`. `StatsModal` is read-only; backup, reset, Anki export, speed, and theme live in `SettingsModal`. `currentUnit === 0` means "all units". The two quiz components register their own keydown handlers alongside App's; shortcut changes must be checked in all three and in `ShortcutModal`.

Many state values are mirrored into refs (`srsRecordsRef`, `activeWordsRef`, `activeDueWordIdRef`, …) so timers and handlers avoid stale closures. When changing one of these, update the ref and the state together as existing handlers do.

**Logic lives in `src/utils/`**, mostly pure and testable in Node:
- `fsrs.js`: the FSRS-5 memory-model formulas only (default weights, 90% target retention).
- `srs.js`: learning steps and scheduling on top of it, study queues, daily new-word quota, analytics, per-level persistence, and backup import/export (v2 = all levels; v1 single-level files must still import; invalid files are rejected before anything is written). Falls back to in-memory storage when `localStorage` is absent. Functions accept `now` for testing. Intervals are in days; steps are `n / 1440`. Records from the older hybrid algorithm must keep working.
- `quizHelper.js`: question generation and distractors.
- `text.js`: ruby/furigana handling. `makeRubyCloze` blanks out a target word without breaking surrounding `<ruby>`; `formatRelatedRuby` replaces the `―`/`＿` placeholder in related items with the head word.
- `tabSync.js`: allows only one active tab (heartbeat + BroadcastChannel + storage events); other tabs are locked by `TabConflictModal`. The manager is created once per tab and must survive level switches.

**Storage keys**: `mimikara_{n1|n2|n3}_{srs_records|starred}` plus `mimikara_{level}_unit` (last unit) and global `mimikara_*` settings. Word `id`s are unique only within a level (and not contiguous in N3), so anything keyed by word id must also be scoped by level. `tabSync.js` matches the SRS and starred keys by regex.

**Colours:** `tailwind.config.js` overrides Tailwind's default palettes (`slate`, `indigo`, `rose`, …, `white`), so class names do not mean stock Tailwind colours (`indigo` is a fresh sea blue). `slate-400/500` and every `*-500` use CSS variables in `src/index.css` that differ between light and dark. Change the theme there, not per component.

### Behaviours that are easy to regress

- **Scheduling rules:** new words need two successful recalls on day one (10 min, then 1 day; Easy goes straight to 4 days). Hard/Good on a learning/relearning card before its minute step is due (e.g. after a reload, which clears the session baseline) only repeats the minute step (6/10 min) and keeps stability/difficulty. Re-rating in the same session computes from `sessionInitialRecordsRef`; a review card re-rated on the same study day keeps its schedule. Day-level cards are due from 04:00 (`getDueTime`), so never compare `nextReview` directly. Pass `wordId` to `calculateNextReview`/`previewNextIntervals` so the per-word interval fuzz matches the button labels. "Đã thuộc" means `isMastered` (review interval of 21+ days).
- **Quizzes only detect forgetting:** `applyQuizResult` never lengthens a schedule and never adds new words; a wrong answer on a studied word sends it to relearning. The flashcard index must not move.
- **Card type:** `cardMode` `auto` shows kanji recognition until stability reaches 7 days, then cloze in context. The kanji front hides furigana and Hán Việt for studied words unless the hint is open.
- **Stable queue:** `activeWords` is book order or `seededShuffle`, and deliberately does not depend on `srsRecords`, so the order does not shift mid-session.
- **Due cards:** everything is derived from `srsRecords[id].nextReview`; there is no separate stored schedule. Due cards are level-wide, not limited to the current unit. 1/6/10-minute cards never interrupt the card being studied: they wait for a card change (rating or prev/next in `handleNavigate`), shown meanwhile as the `heldDueList` pill; the timer only pops them on the session-complete screen or right after entering flashcard mode; the "Học hôm nay" banner starts a session (`isDueSessionRef`) of all due cards followed by the remaining daily new words. `activeDueWord` overrides `words[currentIndex]`, and afterwards the deck returns to where it was. "Để sau" (or navigating) defers the card until it is rated again or the app reloads.
- **Undo:** any new state changed by rating must also be snapshotted in the undo entry and restored in `handleUndo`.
- **Fixed quiz pools:** one question per word in the unit (N1 Unit 1 = exactly 100), in the same target order across question types so switching between `QuizMode` types keeps the current word. Words without kanji stay in the reading quiz but carry `questionAngle: 'kanji_to_meaning'`, because their reading would be visible; render from `activeDirection`, not `direction`. Distractors never share a word, reading, or meaning with another option. Opened quizzes stay mounted (hidden) to keep progress, so their key handlers must respect `isActive`. Quiz components must not depend on `srsRecords`/`starredSet`, and there are no scope filters, session limits, or retry insertion (tests assert this).
- **Audio:** call `stopSpeech()` on card, mode, and level changes so audio doesn't leak the answer.
- **Book audio only, no TTS:** clips are `public/clips/{level}/{id}w.mp3` (word) and `{id}e.mp3` (one example sentence), git-ignored because the audio is copyrighted and the repo is public. `src/data/audioClips.json` lists which are missing (a level absent from it has no audio at all). `clipFor` in `utils/audio.js` returns null for anything without a clip, and speaker buttons are hidden then. `serve.cjs` serves `/clips/` from `public/`; the build does not copy `public/`. Editing the spoken example's `japanese` text without updating the manifest breaks the match.

### Data (`src/data/mimikara_n{1,2,3}.json`)

Shape: `{ unitSummaries, vocabulary: [{ id, unit, word, reading, wordHtml, hanviet, meanings[], examples[{ japanese, rubyHtml, meaning }], related{ compounds, collocations, synonyms, antonyms, relatedWords, idioms, notes } }] }`. Each level is a separate lazily loaded chunk: `src/data/levels.js` caches loaded levels in `DATASETS`, `main.jsx` loads the saved level before rendering, and `handleSelectLevel` is async. Files are large; query them with a Node script instead of reading them whole. Kanji in `rubyHtml` must be wrapped in `<ruby>`, and HTML entities are not allowed (audited by tests). The Anki `.tsv` files are generated and git-ignored.

## Tests

`tests/quiz_quality.test.js` checks every generated question. `tests/srs.test.js` and `tests/srs_review.test.js` cover the scheduler, due queue, and backup. New test files must be added to the `test` script in `package.json`. `tests/app_audit.test.js` audits the datasets and question generation, and **also asserts on literal source strings** in JSX, CSS, `index.html`, `tailwind.config.js`, and `serve.cjs` (identifier names, class names, Vietnamese labels). A pure rename or restyle can therefore fail tests; update the assertion only if the behaviour it guards is still preserved. It also checks that every React hook used in a JSX file is imported. Because components are never rendered in tests, verify UI changes in a browser too.

## Other agent rules

`.agents/rules/argon4-orchestration.md` describes a Gemini-specific architect/executor workflow (plan, implement, get `node --test` to 100% pass, check `npm run build`, write a `.log` report).
