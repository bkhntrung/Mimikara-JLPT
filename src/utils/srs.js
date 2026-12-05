// Lập lịch ôn tập cho từ vựng: mô hình trí nhớ FSRS-5 (fsrs.js) + các bước học trong ngày.
// Bản ghi cũ của thuật toán FSRS-SM2 vẫn dùng được (stability và difficulty cùng ý nghĩa).
import {
  initialStability,
  initialDifficulty,
  nextDifficulty,
  retrievability,
  stabilityAfterRecall,
  stabilityAfterForget,
  stabilityAfterSameDay,
  intervalFromStability
} from './fsrs.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE = 1 / 1440; // đơn vị: ngày
const MAX_INTERVAL = 365;
// Ngày học bắt đầu lúc 4 giờ sáng: học khuya vẫn tính là hôm trước
const DAY_START_HOUR = 4;
// Chu kỳ từ 21 ngày trở lên được coi là đã thuộc
export const MASTERED_INTERVAL = 21;

// Thời điểm bắt đầu ngày học chứa mốc thời gian đã cho
function startOfStudyDay(time) {
  const d = new Date(new Date(time).getTime() - DAY_START_HOUR * 60 * 60 * 1000);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), DAY_START_HOUR).getTime();
}

function studyDaysBetween(from, to) {
  return Math.max(0, Math.round((startOfStudyDay(to) - startOfStudyDay(from)) / DAY_MS));
}

/**
 * Thẻ hẹn theo phút đến hạn đúng giờ; thẻ hẹn theo ngày đến hạn từ đầu ngày học,
 * để học sớm hơn giờ hôm trước vẫn có bài.
 */
export function getDueTime(record) {
  if (!record?.nextReview) return 0;
  const time = new Date(record.nextReview).getTime();
  if (Number.isNaN(time)) return 0;
  const isShortStep = record.state === 'learning' || record.state === 'relearning';
  return isShortStep ? time : startOfStudyDay(time);
}

export function isMastered(record) {
  return record?.state === 'review' && record.interval >= MASTERED_INTERVAL;
}

/**
 * Storage key generators isolated per JLPT level
 */
export function getSRSStorageKey(level = 'N1') {
  return `mimikara_${level.toLowerCase()}_srs_records`;
}

export function getStarredStorageKey(level = 'N1') {
  return `mimikara_${level.toLowerCase()}_starred`;
}

// In-memory fallback for non-browser or test environments
const memoryStorage = new Map();

function getStorage() {
  if (typeof localStorage !== 'undefined') {
    return localStorage;
  }
  return {
    getItem: (key) => (memoryStorage.has(key) ? memoryStorage.get(key) : null),
    setItem: (key, val) => { memoryStorage.set(key, String(val)); },
    removeItem: (key) => { memoryStorage.delete(key); },
    clear: () => { memoryStorage.clear(); }
  };
}

/**
 * Load SRS records for a given JLPT level
 */
export function loadSRSRecords(level = 'N1') {
  try {
    const raw = getStorage().getItem(getSRSStorageKey(level));
    return raw ? JSON.parse(raw) : {};
  } catch (e) {
    console.error('Failed to load SRS records', e);
    return {};
  }
}

/**
 * Save SRS records for a given JLPT level
 */
export function saveSRSRecords(records, level = 'N1') {
  try {
    getStorage().setItem(getSRSStorageKey(level), JSON.stringify(records));
    return true;
  } catch (e) {
    console.error('Failed to save SRS records', e);
    return false;
  }
}

/**
 * Load starred words set for a given JLPT level
 */
export function loadStarredWords(level = 'N1') {
  try {
    const raw = getStorage().getItem(getStarredStorageKey(level));
    return raw ? new Set(JSON.parse(raw)) : new Set();
  } catch (e) {
    return new Set();
  }
}

/**
 * Save starred words set for a given JLPT level
 */
export function saveStarredWords(starredSet, level = 'N1') {
  try {
    getStorage().setItem(getStarredStorageKey(level), JSON.stringify([...starredSet]));
    return true;
  } catch (e) {
    console.error('Failed to save starred words', e);
    return false;
  }
}

/**
 * Lấy tóm tắt dữ liệu SRS & Starred của cả 3 cấp độ (N3, N2, N1)
 */
export function getAllUserDataSummary() {
  const levels = ['N3', 'N2', 'N1'];
  const summary = {
    totalSRS: 0,
    totalStarred: 0
  };

  levels.forEach(lvl => {
    const srs = loadSRSRecords(lvl);
    const starred = loadStarredWords(lvl);
    const srsCount = Object.keys(srs).length;
    const starredCount = starred.size;

    summary[lvl] = {
      srsCount,
      starredCount
    };
    summary.totalSRS += srsCount;
    summary.totalStarred += starredCount;
  });

  return summary;
}

/**
 * Xuất toàn bộ dữ liệu người dùng (SRS + Starred + Cài đặt) cho cả 3 cấp độ N3, N2, N1
 * Chuẩn định dạng Version 2 (scope: 'ALL_LEVELS')
 */
export function exportAllUserData() {
  const levels = ['N3', 'N2', 'N1'];
  const levelsData = {};
  const summary = {
    totalSRS: 0,
    totalStarred: 0
  };

  levels.forEach(lvl => {
    const srs = loadSRSRecords(lvl);
    const starred = Array.from(loadStarredWords(lvl));
    const srsCount = Object.keys(srs).length;
    const starredCount = starred.length;

    levelsData[lvl] = {
      srsRecords: srs,
      starredList: starred
    };
    summary[lvl] = {
      srsCount,
      starredCount
    };
    summary.totalSRS += srsCount;
    summary.totalStarred += starredCount;
  });

  let currentLevel = 'N1';
  let darkMode = true;
  try {
    const storedLvl = getStorage().getItem('mimikara_level');
    if (storedLvl) currentLevel = storedLvl;
    const storedDark = getStorage().getItem('mimikara_dark_mode');
    if (storedDark !== null) darkMode = storedDark === 'true';
  } catch (e) {}

  return {
    version: 2,
    app: 'Mimikara Oboeru JLPT',
    scope: 'ALL_LEVELS',
    backupDate: new Date().toISOString(),
    settings: {
      currentLevel,
      darkMode
    },
    summary,
    levels: levelsData
  };
}

/**
 * Xóa tiến độ học của các cấp độ được chọn (mọi từ trở về "Từ mới"); mặc định giữ từ gắn sao
 * @returns {boolean} true nếu ghi thành công
 */
export function resetProgress(levels, { includeStarred = false } = {}) {
  return levels.map(lvl => {
    const ok = saveSRSRecords({}, lvl) && (!includeStarred || saveStarredWords(new Set(), lvl));
    // Khóa lịch hẹn của phiên bản cũ, hiện không còn dùng
    getStorage().removeItem(`mimikara_${lvl.toLowerCase()}_intraday_schedule`);
    return ok;
  }).every(Boolean);
}

const isPlainObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

function getTimestamp(value) {
  const time = value ? new Date(value).getTime() : 0;
  return Number.isNaN(time) ? 0 : time;
}

// Bản ghi thật dùng `repetitions`; `reps` chỉ có trong các file sao lưu cũ
function getRepetitions(record) {
  return Number(record.repetitions ?? record.reps ?? 0) || 0;
}

/**
 * Chọn bản ghi SRS cần giữ khi gộp: ưu tiên lần ôn mới hơn, sau đó số lần lặp nhiều hơn.
 * Nếu bằng nhau hoàn toàn thì giữ bản trên máy.
 */
export function pickNewerRecord(current, incoming) {
  const curTime = getTimestamp(current.lastReviewed);
  const incTime = getTimestamp(incoming.lastReviewed);
  if (incTime !== curTime) return incTime > curTime ? incoming : current;
  return getRepetitions(incoming) > getRepetitions(current) ? incoming : current;
}

// Trả về null cho phần không có trong file, để chế độ Ghi đè không xóa nhầm dữ liệu trên máy
function readBackupLevel(source) {
  const starred = Array.isArray(source.starredList)
    ? source.starredList
    : Array.isArray(source.starred) ? source.starred : null;

  return {
    srsRecords: isPlainObject(source.srsRecords)
      ? Object.fromEntries(Object.entries(source.srsRecords).filter(([, rec]) => isPlainObject(rec)))
      : null,
    // ID từ vựng là số; chuẩn hóa để starredSet.has(id) luôn khớp
    starredList: starred ? starred.map(Number).filter(Number.isFinite) : null
  };
}

/**
 * Khôi phục / Nhập dữ liệu người dùng từ file JSON
 * Hỗ trợ định dạng v2 (ALL_LEVELS đa cấp độ) và tương thích ngược v1 (đơn cấp độ).
 * Hỗ trợ 2 chế độ:
 *  - merge: true (mặc định - Gộp thông minh, ưu tiên bản ghi mới hơn, gộp sao)
 *  - merge: false (Ghi đè các phần dữ liệu có trong file)
 *
 * File không hợp lệ bị từ chối trước khi ghi; nếu ghi thất bại giữa chừng thì hoàn nguyên dữ liệu cũ.
 *
 * @param {string|Object} rawJsonOrObj
 * @param {Object} [options={ merge: true }]
 * @returns {Object} Kết quả import kèm summary
 */
export function importAllUserData(rawJsonOrObj, options = { merge: true }) {
  const shouldMerge = options && options.merge !== false;

  let data = rawJsonOrObj;
  if (typeof data === 'string') {
    try {
      data = JSON.parse(data);
    } catch (e) {
      throw new Error('Dữ liệu JSON không hợp lệ: ' + e.message);
    }
  }

  if (!isPlainObject(data)) {
    throw new Error('Định dạng dữ liệu sao lưu không hợp lệ');
  }

  const standardLevels = ['N3', 'N2', 'N1'];
  const levelsToProcess = {};

  if (data.scope === 'ALL_LEVELS' && isPlainObject(data.levels)) {
    // Định dạng Version 2: Đa cấp độ
    standardLevels.forEach(lvl => {
      if (isPlainObject(data.levels[lvl])) levelsToProcess[lvl] = readBackupLevel(data.levels[lvl]);
    });
  } else {
    // Định dạng Version 1 (tương thích ngược) hoặc file 1 cấp độ; file rất cũ không ghi level là N1
    const level = data.level === undefined ? 'N1' : String(data.level).toUpperCase();
    if (standardLevels.includes(level)) levelsToProcess[level] = readBackupLevel(data);
  }

  const hasData = Object.values(levelsToProcess).some(l => l.srsRecords || l.starredList);
  if (!hasData) {
    throw new Error('File không chứa dữ liệu học Mimikara');
  }

  // Tính toàn bộ kết quả trước, rồi mới ghi
  const previous = {};
  const final = {};
  standardLevels.forEach(lvl => {
    const curSRS = loadSRSRecords(lvl);
    const curStarred = loadStarredWords(lvl);
    previous[lvl] = { srs: curSRS, starred: curStarred };

    const incoming = levelsToProcess[lvl];
    let srs = curSRS;
    let starred = curStarred;

    if (incoming?.srsRecords) {
      srs = shouldMerge ? { ...curSRS } : {};
      for (const [wordId, record] of Object.entries(incoming.srsRecords)) {
        srs[wordId] = srs[wordId] ? pickNewerRecord(srs[wordId], record) : record;
      }
    }
    if (incoming?.starredList) {
      starred = new Set(shouldMerge ? [...curStarred, ...incoming.starredList] : incoming.starredList);
    }
    final[lvl] = { srs, starred };
  });

  const writtenOk = Object.keys(levelsToProcess).every(lvl =>
    saveSRSRecords(final[lvl].srs, lvl) && saveStarredWords(final[lvl].starred, lvl)
  );
  if (!writtenOk) {
    Object.keys(levelsToProcess).forEach(lvl => {
      saveSRSRecords(previous[lvl].srs, lvl);
      saveStarredWords(previous[lvl].starred, lvl);
    });
    throw new Error('Không ghi được dữ liệu vào trình duyệt (có thể đã hết dung lượng). Dữ liệu cũ được giữ nguyên.');
  }

  const resultSummary = { totalSRS: 0, totalStarred: 0 };
  standardLevels.forEach(lvl => {
    const srsCount = Object.keys(final[lvl].srs).length;
    const starredCount = final[lvl].starred.size;
    resultSummary[lvl] = { srsCount, starredCount, updated: Boolean(levelsToProcess[lvl]) };
    resultSummary.totalSRS += srsCount;
    resultSummary.totalStarred += starredCount;
  });

  // Khôi phục cài đặt nếu có
  if (isPlainObject(data.settings)) {
    try {
      if (standardLevels.includes(data.settings.currentLevel)) {
        getStorage().setItem('mimikara_level', data.settings.currentLevel);
      }
      if (data.settings.darkMode !== undefined) {
        getStorage().setItem('mimikara_dark_mode', String(data.settings.darkMode));
      }
    } catch (e) {}
  }

  return {
    success: true,
    merge: shouldMerge,
    summary: resultSummary,
    settings: data.settings || null,
    levels: levelsToProcess
  };
}

/**
 * Calculate current memory retrievability probability R(t, S)
 * Based on FSRS v4.5 forgetting curve power model:
 * R(t, S) = (1 + (19/81) * (t / S))^(-0.5)
 * 
 * Properties:
 * - At t = 0 (immediately after review): R = 1.0 (100%)
 * - At t = S (elapsed days equal to stability S): R = (1 + 19/81)^(-0.5) = (100/81)^(-0.5) = 9/10 = 0.90 (90%)
 * - As t -> infinity: R decreases monotonically towards 0
 * 
 * @param {Object} record - SRS record of the word
 * @param {Date|string|number} [now=new Date()] - Reference timestamp
 * @returns {number} Retrievability probability between 0.0 and 1.0
 */
export function getRetrievability(record, now = new Date()) {
  if (!record || record.state === 'new' || !record.lastReviewed) {
    return 0;
  }

  const S = typeof record.stability === 'number' && record.stability > 0
    ? record.stability
    : (typeof record.interval === 'number' && record.interval > 0 ? record.interval : 0);

  if (S <= 0) {
    return 0;
  }

  const nowDate = now instanceof Date ? now : new Date(now);
  const lastReviewedDate = new Date(record.lastReviewed);
  const diffMs = nowDate.getTime() - lastReviewedDate.getTime();
  const t = Math.max(0, diffMs / (24 * 60 * 60 * 1000));

  const R = Math.pow(1 + (19 / 81) * (t / S), -0.5);
  return Math.max(0, Math.min(1, R));
}

// Xê dịch chu kỳ dài vài % theo từng từ: các từ học cùng buổi (thường gần nghĩa) không dồn về cùng một ngày
function applyFuzz(interval, wordId, repetitions) {
  if (wordId === undefined || interval < 3) return interval;
  let h = Math.imul((Number(wordId) || 0) ^ Math.imul(repetitions + 1, 0x9e3779b1), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  const unit = ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  return Math.round(interval * (0.92 + unit * 0.16));
}

const toInterval = (stability) =>
  Math.min(MAX_INTERVAL, Math.max(1, Math.round(intervalFromStability(stability))));

/**
 * Tính lịch ôn tiếp theo
 *
 * Đánh giá: 1 Chưa nhớ, 2 Hơi khó, 3 Nhớ tốt, 4 Rất vững
 *
 * - Từ mới / đang học: Chưa nhớ 1 phút, Hơi khó 6 phút, Nhớ tốt 10 phút rồi 1 ngày, Rất vững 4 ngày
 *   (bước phút phải chờ tới giờ; "Hơi khó"/"Nhớ tốt" bấm sớm chỉ làm lại bước phút, giữ nguyên độ bền)
 * - Đang ôn: chu kỳ theo FSRS; ôn lại trong cùng ngày không kéo dài thêm
 * - Quên: học lại sau 10 phút rồi về chu kỳ theo độ bền còn lại
 *
 * @param {Object} currentRecord - Existing SRS record or undefined/null
 * @param {number} rating - Grade from 1 to 4
 * @param {Date|string|number} [now=new Date()] - Reference review time
 * @param {{ wordId?: number }} [options]
 * @returns {Object} Updated SRSRecord
 */
export function calculateNextReview(currentRecord, rating, now = new Date(), { wordId } = {}) {
  const nowDate = now instanceof Date ? now : new Date(now);
  const prev = currentRecord || {};
  const id = wordId ?? prev.wordId;

  const isNew = !prev.lastReviewed || !prev.state || prev.state === 'new';
  const prevState = isNew ? 'new' : prev.state;
  const prevInterval = typeof prev.interval === 'number' ? prev.interval : 0;
  let repetitions = prev.repetitions || 0;
  let lapses = prev.lapses || 0;

  const days = isNew ? 0 : studyDaysBetween(prev.lastReviewed, nowDate);
  const isSameDayReview = prevState === 'review' && days === 0 && rating >= 2;
  // Bấm "Hơi khó"/"Nhớ tốt" khi bước hẹn theo phút chưa tới giờ (vd. tải lại trang rồi bấm ngay):
  // chưa kiểm tra được trí nhớ ngắn hạn nên chỉ làm lại bước phút, không lên lịch theo ngày
  // và không đổi độ bền/độ khó (bấm nhiều lần không bị cộng dồn theo chiều nào)
  const isEarlyStep = (rating === 2 || rating === 3)
    && (prevState === 'learning' || prevState === 'relearning')
    && getDueTime(prev) > nowDate.getTime();

  // 1. Trạng thái trí nhớ
  const oldS = prev.stability > 0 ? prev.stability : (prevInterval > 0 ? prevInterval : initialStability(3));
  const oldD = prev.difficulty > 0 ? prev.difficulty : initialDifficulty(3);
  const r = retrievability(days, oldS);

  const stabilityFor = (grade) => {
    if (isNew) return initialStability(grade);
    if (days === 0 && prevState !== 'review') return stabilityAfterSameDay(oldS, grade);
    if (grade === 1) return stabilityAfterForget(oldD, oldS, r);
    return stabilityAfterRecall(oldD, oldS, r, grade);
  };

  const keepsMemoryState = isSameDayReview || isEarlyStep;
  let stability = keepsMemoryState ? oldS : stabilityFor(rating);
  let difficulty = isNew ? initialDifficulty(rating) : (keepsMemoryState ? oldD : nextDifficulty(oldD, rating));

  // 2. Bước học và chu kỳ
  let state;
  let interval;
  let nextReview = null;

  if (rating === 1) {
    if (prevState === 'review') lapses += 1;
    const isRelearning = prevState === 'review' || prevState === 'relearning';
    state = isRelearning ? 'relearning' : 'learning';
    interval = (isRelearning ? 10 : 1) * MINUTE;
    repetitions = 0;
  } else if (isEarlyStep) {
    state = prevState;
    interval = (rating === 2 && prevState === 'learning' ? 6 : 10) * MINUTE;
  } else if (prevState === 'relearning') {
    if (rating === 2) {
      state = 'relearning';
      interval = 10 * MINUTE;
    } else {
      state = 'review';
      interval = toInterval(stability) + (rating === 4 ? 1 : 0);
      repetitions += 1;
    }
  } else if (prevState === 'review') {
    state = 'review';
    if (isSameDayReview) {
      interval = prevInterval;
      nextReview = prev.nextReview;
    } else {
      const isOnTime = days >= prevInterval;
      const hard = toInterval(stabilityFor(2));
      const good = Math.max(toInterval(stabilityFor(3)), hard);
      const easy = Math.max(toInterval(stabilityFor(4)), good);
      interval = applyFuzz({ 2: hard, 3: good, 4: easy }[rating], id, repetitions);
      // Nhớ được đúng hạn thì chu kỳ phải dài ra
      if (isOnTime && rating >= 3) interval = Math.max(interval, prevInterval + (rating === 4 ? 2 : 1));
      interval = Math.min(MAX_INTERVAL, Math.max(1, interval));
      repetitions += 1;
    }
  } else if (rating === 4) {
    state = 'review';
    interval = 4;
    repetitions += 1;
  } else if (rating === 3 && repetitions >= 1) {
    state = 'review';
    interval = 1;
    repetitions += 1;
  } else {
    state = 'learning';
    interval = (rating === 2 ? 6 : 10) * MINUTE;
    repetitions = 1;
  }

  const history = [
    ...(Array.isArray(prev.history) ? prev.history : []),
    { timestamp: nowDate.toISOString(), rating, interval, state: prevState }
  ].slice(-20);

  return {
    wordId: id,
    state,
    stage: ['again', 'hard', 'good', 'easy'][rating - 1],
    repetitions,
    lapses,
    isLeech: lapses >= 4,
    interval,
    stability: Number(stability.toFixed(4)),
    difficulty: Number(difficulty.toFixed(4)),
    firstReviewed: prev.firstReviewed || prev.history?.[0]?.timestamp || nowDate.toISOString(),
    lastReviewed: nowDate.toISOString(),
    nextReview: nextReview || new Date(nowDate.getTime() + interval * DAY_MS).toISOString(),
    history
  };
}

/**
 * Format interval in days to compact, user-friendly Vietnamese label
 * 
 * Rules:
 * - < 1 / 24 (< 1 hour): X phút (minimum 1 phút)
 * - < 1 (< 1 day): X giờ
 * - 1..29 days: X ngày
 * - 30..364 days: X.X tháng (or X tháng if integer)
 * - >= 365 days: 1 năm (or X năm)
 * 
 * @param {number} intervalDays - Interval in days
 * @returns {string} Formatted label (e.g., '10 phút', '2 giờ', '3 ngày', '1.5 tháng', '1 năm')
 */
export function formatIntervalLabel(intervalDays) {
  if (typeof intervalDays !== 'number' || isNaN(intervalDays) || intervalDays <= 0) {
    return '1 phút';
  }

  // Under 1 hour (< 1 / 24 day)
  if (intervalDays < 1 / 24) {
    const mins = Math.max(1, Math.round(intervalDays * 1440));
    return `${mins} phút`;
  }

  // Under 1 day (< 1 day)
  if (intervalDays < 1) {
    const hours = Math.max(1, Math.round(intervalDays * 24));
    return `${hours} giờ`;
  }

  // 1 to 29 days
  if (intervalDays < 30) {
    const days = Math.round(intervalDays);
    return `${days} ngày`;
  }

  // 30 to 364 days
  if (intervalDays < 365) {
    const months = intervalDays / 30;
    const rounded = Math.round(months * 10) / 10;
    if (rounded % 1 === 0) {
      return `${rounded.toFixed(0)} tháng`;
    }
    return `${rounded.toFixed(1)} tháng`;
  }

  // >= 365 days
  const years = Math.round(intervalDays / 365);
  return `${years} năm`;
}

/**
 * Preview next review interval labels for all 4 grading buttons for a given card
 * 
 * @param {Object} currentRecord - Current SRS record
 * @param {Date|string|number} [now=new Date()] - Reference timestamp
 * @returns {{ 1: string, 2: string, 3: string, 4: string }}
 */
export function previewNextIntervals(currentRecord, now = new Date(), options = {}) {
  return Object.fromEntries([1, 2, 3, 4].map(rating => [
    rating,
    formatIntervalLabel(calculateNextReview(currentRecord, rating, now, options).interval)
  ]));
}

/**
 * Filter words that are due for review (including new unstudied words)
 * 
 * @param {Array} words - Array of vocabulary items
 * @param {Object} srsRecords - Map of wordId -> SRSRecord
 * @param {Date|string|number} [now=new Date()] - Reference timestamp
 * @returns {Array} Words that are due or new
 */
export function getDueWords(words, srsRecords = {}, now = new Date()) {
  const nowDate = now instanceof Date ? now : new Date(now);
  return words.filter((w) => {
    const rec = srsRecords[w.id];
    if (!rec || rec.state === 'new') return true;
    return getDueTime(rec) <= nowDate.getTime();
  });
}

/**
 * Cognitive Priority Smart Study Queue
 * Orders words according to cognitive learning urgency:
 * 1. Due learning / relearning cards (short-term memory consolidation, nextReview <= now)
 * 2. Due review cards (nextReview <= now), sorted ascending by Retrievability R(t, S) (save fading memories first!)
 * 3. New unstudied words (state === 'new' or unrecorded)
 * 4. Not due cards, sorted ascending by nextReview
 * 
 * @param {Array} words - Vocabulary word list
 * @param {Object} srsRecords - Map of wordId -> SRSRecord
 * @param {Object} [options={}] - Custom options
 * @param {Date|string|number} [now=new Date()] - Reference timestamp
 * @returns {Array} Smart sorted words list
 */
export function getSmartStudyQueue(words, srsRecords = {}, options = {}, now = new Date()) {
  const nowDate = now instanceof Date ? now : new Date(now);

  const learningDue = [];
  const reviewDue = [];
  const newCards = [];
  const notDue = [];

  for (const word of words) {
    const rec = srsRecords[word.id];
    if (!rec || rec.state === 'new') {
      newCards.push(word);
    } else {
      const nextReviewDate = rec.nextReview ? new Date(rec.nextReview) : new Date(0);
      const isDue = getDueTime(rec) <= nowDate.getTime();

      if (isDue) {
        if (rec.state === 'learning' || rec.state === 'relearning') {
          learningDue.push({ word, rec, nextReviewDate });
        } else {
          // Review state
          const retrievability = getRetrievability(rec, nowDate);
          reviewDue.push({ word, rec, nextReviewDate, retrievability });
        }
      } else {
        notDue.push({ word, rec, nextReviewDate });
      }
    }
  }

  // 1. Learning/Relearning due cards sorted by nextReview ascending
  learningDue.sort((a, b) => a.nextReviewDate.getTime() - b.nextReviewDate.getTime());

  // 2. Review due cards sorted by retrievability ascending (lowest probability of recall first)
  reviewDue.sort((a, b) => {
    if (a.retrievability !== b.retrievability) {
      return a.retrievability - b.retrievability;
    }
    return a.nextReviewDate.getTime() - b.nextReviewDate.getTime();
  });

  // 3. New cards retain natural order

  // 4. Not due cards sorted by nextReview ascending
  notDue.sort((a, b) => a.nextReviewDate.getTime() - b.nextReviewDate.getTime());

  return [
    ...learningDue.map(item => item.word),
    ...reviewDue.map(item => item.word),
    ...newCards,
    ...notDue.map(item => item.word)
  ];
}

/**
 * Generate comprehensive SRS learning analytics and 7-day review forecast
 * 
 * @param {Array} allWords - All vocabulary items for the level
 * @param {Object} srsRecords - Map of wordId -> SRSRecord
 * @param {Date|string|number} [now=new Date()] - Reference timestamp
 * @returns {Object} Analytics summary object
 */
export function getSRSAnalytics(allWords = [], srsRecords = {}, now = new Date()) {
  const nowDate = now instanceof Date ? now : new Date(now);
  const total = allWords.length;

  let newCount = 0;
  let learningCount = 0;
  let masteredTotal = 0;
  let dueReviewCount = 0;
  let leechCount = 0;

  const learnedRecords = [];

  for (const word of allWords) {
    const rec = srsRecords[word.id];
    const stage = rec?.stage || 'new';

    if (!rec || stage === 'new') {
      newCount++;
    } else if (isMastered(rec)) {
      masteredTotal++;
    } else {
      learningCount++;
    }

    if (rec && (rec.isLeech === true || (typeof rec.lapses === 'number' && rec.lapses >= 4))) {
      leechCount++;
    }

    if (rec && rec.state !== 'new' && rec.lastReviewed) {
      learnedRecords.push(rec);
      if (rec.nextReview && getDueTime(rec) <= nowDate.getTime()) {
        dueReviewCount++;
      }
    }
  }

  // Tỉ lệ nhớ thật trong 30 ngày: chỉ tính các lần ôn thẻ đã ở giai đoạn ôn theo ngày
  let recentReviews = 0;
  let recentPassed = 0;
  for (const rec of learnedRecords) {
    for (const item of rec.history || []) {
      if (item.state !== 'review' || nowDate.getTime() - new Date(item.timestamp).getTime() > 30 * DAY_MS) continue;
      recentReviews++;
      if (item.rating > 1) recentPassed++;
    }
  }
  const trueRetention = recentReviews > 0 ? Math.round((recentPassed / recentReviews) * 100) : null;

  let avgRetention = 0;
  let avgStability = 0;
  let avgDifficulty = 5.0;

  if (learnedRecords.length > 0) {
    const sumR = learnedRecords.reduce((acc, rec) => acc + getRetrievability(rec, nowDate), 0);
    avgRetention = Math.round((sumR / learnedRecords.length) * 100);

    const sumS = learnedRecords.reduce((acc, rec) => acc + (rec.stability || rec.interval || 0), 0);
    avgStability = Number((sumS / learnedRecords.length).toFixed(1));

    const sumD = learnedRecords.reduce((acc, rec) => acc + (rec.difficulty || 5.0), 0);
    avgDifficulty = Number((sumD / learnedRecords.length).toFixed(1));
  }

  // 7-Day Review Forecast
  const MS_PER_DAY = 24 * 60 * 60 * 1000;
  const startOfToday = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate()).getTime();
  const endOfToday = startOfToday + MS_PER_DAY;

  const bucketCounts = [0, 0, 0, 0, 0, 0, 0];

  for (const rec of learnedRecords) {
    if (!rec.nextReview) continue;
    const reviewTime = new Date(rec.nextReview).getTime();
    if (reviewTime <= endOfToday) {
      bucketCounts[0]++;
    } else {
      const diffDays = Math.floor((reviewTime - startOfToday) / MS_PER_DAY);
      if (diffDays >= 1 && diffDays < 7) {
        bucketCounts[diffDays]++;
      }
    }
  }

  const forecast7Days = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(startOfToday + i * MS_PER_DAY);
    const dayLabel = i === 0 ? 'Hôm nay' : `+${i} ngày`;
    const item = {
      day: i,
      label: dayLabel,
      date: d.toISOString().slice(0, 10),
      count: bucketCounts[i],
      valueOf() {
        return this.count;
      }
    };
    forecast7Days.push(item);
  }

  return {
    total,
    newCount,
    learningCount,
    masteredTotal,
    trueRetention,
    dueReviewCount,
    leechCount,
    avgRetention,
    avgStability,
    avgDifficulty,
    forecast7Days
  };
}

/**
 * Cập nhật SRS từ kết quả bài tập (Trắc nghiệm / Điền câu).
 * Chọn đáp án là nhận diện, dễ hơn tự nhớ lại và có thể đoán trúng, nên trả lời đúng không làm giãn lịch
 * và không đưa từ mới vào lịch. Trả lời sai một từ đã học thì từ đó phải học lại.
 */
export function applyQuizResult(record, isCorrect, now = new Date(), options = {}) {
  if (isCorrect || !record || record.state === 'new') return record;
  // Đang chờ học lại thì không tính thêm một lần quên
  if (record.stage === 'again' && getDueTime(record) > new Date(now).getTime()) return record;
  return calculateNextReview(record, 1, now, options);
}

/**
 * Các từ đã học và đến hạn ôn (không gồm từ mới), sắp theo độ ưu tiên của getSmartStudyQueue
 */
export function getDueReviewQueue(words, srsRecords = {}, now = new Date()) {
  const studied = words.filter(w => {
    const rec = srsRecords[w.id];
    return rec && rec.state !== 'new';
  });
  return getSmartStudyQueue(getDueWords(studied, srsRecords, now), srsRecords, {}, now);
}

/**
 * Từ mới được học hôm nay: theo thứ tự sách từ Unit đang chọn, trong hạn mức mỗi ngày.
 * Từ đã bắt đầu học trong ngày (ở bất kỳ đâu) đều tính vào hạn mức.
 */
export function getNewWordsForToday(words, srsRecords = {}, { newPerDay, startUnit = 1 }, now = new Date()) {
  const today = startOfStudyDay(now);
  let introduced = 0;
  for (const rec of Object.values(srsRecords)) {
    const first = rec?.firstReviewed || rec?.history?.[0]?.timestamp;
    if (first && startOfStudyDay(first) === today) introduced++;
  }
  const remaining = Math.max(0, newPerDay - introduced);
  if (remaining === 0) return [];

  const fresh = words.filter(w => !srsRecords[w.id] || srsRecords[w.id].state === 'new');
  return [
    ...fresh.filter(w => w.unit >= startUnit),
    ...fresh.filter(w => w.unit < startUnit)
  ].slice(0, remaining);
}

/**
 * Lịch hẹn ngắn hạn (1 / 6 / 10 phút), suy ra trực tiếp từ bản ghi SRS nên luôn khớp với dữ liệu
 * đã lưu, kể cả sau khi làm bài tập, khôi phục sao lưu hoặc đồng bộ từ tab khác.
 */
export function buildIntradaySchedule(words, srsRecords = {}) {
  const schedule = {};
  for (const word of words) {
    const rec = srsRecords[word.id];
    if (!rec || (rec.state !== 'learning' && rec.state !== 'relearning')) continue;
    if (!(rec.interval < 1) || !rec.nextReview) continue;
    schedule[word.id] = {
      wordId: word.id,
      wordText: word.word || '',
      dueAt: getTimestamp(rec.nextReview),
      intervalLabel: formatIntervalLabel(rec.interval)
    };
  }
  return schedule;
}

/**
 * Format remaining seconds into MM:SS countdown string (e.g., 360 -> "06:00", 59 -> "00:59")
 */
export function formatCountdownMMSS(totalSeconds) {
  const safeSecs = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const mins = Math.floor(safeSecs / 60);
  const secs = safeSecs % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

