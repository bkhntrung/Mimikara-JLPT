import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateNextReview, applyQuizResult, getDueReviewQueue, buildIntradaySchedule, getNewWordsForToday, isMastered,
  importAllUserData, exportAllUserData, pickNewerRecord, resetProgress,
  loadSRSRecords, saveSRSRecords, loadStarredWords, saveStarredWords
} from '../src/utils/srs.js';

const NOW = new Date('2026-12-01T10:00:00Z');
const LEVELS = ['N1', 'N2', 'N3'];

describe('Lịch ôn và thẻ đến hạn', () => {
  test('Bài tập: trả lời đúng không đổi lịch, từ mới không bị đưa vào lịch', () => {
    const rec = calculateNextReview(null, 4, NOW);
    assert.equal(applyQuizResult(rec, true, NOW), rec);
    assert.equal(applyQuizResult(rec, true, new Date(rec.nextReview)), rec);
    assert.equal(applyQuizResult(undefined, true, NOW), undefined);
    assert.equal(applyQuizResult(undefined, false, NOW), undefined);
  });

  test('Bài tập: sai từ đã học thì phải học lại, sai liên tiếp chỉ tính một lần quên', () => {
    const rec = calculateNextReview(null, 4, NOW);
    const wrong = applyQuizResult(rec, false, NOW);
    assert.equal(wrong.state, 'relearning');
    assert.equal(wrong.lapses, 1);
    assert.equal(applyQuizResult(wrong, false, NOW), wrong);
  });

  test('Thẻ hẹn theo ngày đến hạn từ 4 giờ sáng, thẻ hẹn theo phút đến hạn đúng giờ', () => {
    const evening = new Date(2026, 11, 1, 21, 0);
    const words = [{ id: 1, word: 'a' }, { id: 2, word: 'b' }];
    const learning = calculateNextReview(null, 3, evening);
    const records = { 1: calculateNextReview(learning, 3, new Date(learning.nextReview)), 2: calculateNextReview(null, 4, evening) };
    assert.equal(records[1].interval, 1);
    const due = (date) => getDueReviewQueue(words, records, date).map(w => w.id);
    assert.deepEqual(due(new Date(2026, 11, 2, 3, 59)), []);
    assert.deepEqual(due(new Date(2026, 11, 2, 7, 0)), [1]);
    assert.equal(getDueReviewQueue(words, { 1: learning }, new Date(2026, 11, 1, 21, 9)).length, 0);
    assert.equal(getDueReviewQueue(words, { 1: learning }, new Date(2026, 11, 1, 21, 10)).length, 1);
  });

  test('Từ mới trong ngày: đúng hạn mức, theo thứ tự sách từ Unit đang chọn, sang ngày mới thì cấp lại', () => {
    const words = [1, 2, 3, 4, 5, 6].map(id => ({ id, word: 'w' + id, unit: id <= 3 ? 1 : 2 }));
    const at = new Date(2026, 11, 1, 10, 0);
    const ids = (records, startUnit, now = at) => getNewWordsForToday(words, records, { newPerDay: 3, startUnit }, now).map(w => w.id);
    assert.deepEqual(ids({}, 1), [1, 2, 3]);
    assert.deepEqual(ids({}, 2), [4, 5, 6]);
    const records = { 4: calculateNextReview(null, 3, at), 5: calculateNextReview(null, 4, at) };
    assert.deepEqual(ids(records, 2), [6]);
    assert.deepEqual(ids(records, 2, new Date(2026, 11, 2, 10, 0)), [6, 1, 2]);
    assert.deepEqual(ids(records, 2, new Date(2026, 11, 2, 2, 0)), [6]);
  });

  test('Xê dịch chu kỳ: cố định theo từ, khác nhau giữa các từ, tối đa 8%', () => {
    const base = { state: 'review', repetitions: 4, interval: 40, stability: 40, difficulty: 5, lastReviewed: new Date(2026, 9, 20, 10).toISOString(), nextReview: new Date(2026, 10, 29, 10).toISOString() };
    const at = new Date(2026, 10, 29, 10);
    const plain = calculateNextReview(base, 3, at).interval;
    const values = Array.from({ length: 100 }, (_, i) => calculateNextReview(base, 3, at, { wordId: i + 1 }).interval);
    assert.equal(values[7], calculateNextReview(base, 3, at, { wordId: 8 }).interval);
    assert.ok(new Set(values).size > 5);
    for (const v of values) assert.ok(Math.abs(v - plain) <= plain * 0.08 + 1);
  });

  test('Đã thuộc: chỉ khi đang ôn với chu kỳ từ 21 ngày', () => {
    assert.equal(isMastered({ state: 'review', interval: 20 }), false);
    assert.equal(isMastered({ state: 'review', interval: 21 }), true);
    assert.equal(isMastered({ state: 'relearning', interval: 30 }), false);
    assert.equal(isMastered(undefined), false);
  });

  test('Cả 4 mức đánh giá đều quay lại hàng đến hạn khi hết thời gian', () => {
    const words = [1, 2, 3, 4, 5].map(id => ({ id, word: 'w' + id }));
    const records = {};
    for (const rating of [1, 2, 3, 4]) records[rating] = calculateNextReview(null, rating, NOW);

    assert.equal(getDueReviewQueue(words, records, NOW).length, 0);
    for (const rating of [1, 2, 3, 4]) {
      const ids = getDueReviewQueue(words, records, new Date(records[rating].nextReview)).map(w => w.id);
      assert.ok(ids.includes(rating), `Mức ${rating} phải hiện lại`);
      assert.ok(!ids.includes(5), 'Từ mới không nằm trong hàng đến hạn');
    }
  });

  test('Lịch ngắn hạn suy ra từ bản ghi SRS, chỉ gồm thẻ 1/6/10 phút', () => {
    const words = [1, 2, 3].map(id => ({ id, word: 'w' + id }));
    const records = {
      1: calculateNextReview(null, 1, NOW), 2: calculateNextReview(null, 2, NOW), 3: calculateNextReview(null, 3, NOW)
    };
    const schedule = buildIntradaySchedule(words, { ...records, 3: calculateNextReview(null, 4, NOW) });
    assert.deepEqual(Object.keys(schedule), ['1', '2']);
    assert.equal(schedule[2].dueAt - NOW.getTime(), 6 * 60 * 1000);
  });
});

describe('Sao lưu và gộp dữ liệu', () => {
  beforeEach(() => LEVELS.forEach(l => { saveSRSRecords({}, l); saveStarredWords(new Set(), l); }));

  test('Cùng thời điểm ôn: so theo repetitions, bằng nhau thì giữ bản trên máy', () => {
    const at = '2026-11-01T00:00:00Z';
    const local = { repetitions: 9, lastReviewed: at };
    assert.equal(pickNewerRecord(local, { repetitions: 1, lastReviewed: at }), local);
    assert.equal(pickNewerRecord(local, { repetitions: 9, lastReviewed: at }), local);
    const more = { repetitions: 10, lastReviewed: at };
    assert.equal(pickNewerRecord(local, more), more);
    assert.equal(pickNewerRecord(local, { repetitions: 99, lastReviewed: 'hỏng' }), local);
  });

  test('File không phải bản sao lưu bị từ chối, dữ liệu cũ còn nguyên', () => {
    saveSRSRecords({ 1: { stage: 'good' } }, 'N1');
    for (const bad of [{}, { foo: 1 }, [], '{"level":"N9","srsRecords":{}}', { scope: 'ALL_LEVELS', levels: {} }, 'x']) {
      assert.throws(() => importAllUserData(bad, { merge: false }));
    }
    assert.deepEqual(loadSRSRecords('N1'), { 1: { stage: 'good' } });
  });

  test('Ghi đè không xóa phần không có trong file', () => {
    saveSRSRecords({ 1: { stage: 'good' } }, 'N1');
    saveStarredWords(new Set([7]), 'N1');
    importAllUserData({ level: 'N1', srsRecords: { 2: { stage: 'easy' }, 3: null } }, { merge: false });
    assert.deepEqual(Object.keys(loadSRSRecords('N1')), ['2']);
    assert.ok(loadStarredWords('N1').has(7));
  });

  test('Ghi thất bại giữa chừng thì hoàn nguyên và báo lỗi', () => {
    const store = new Map();
    let failing = false;
    globalThis.localStorage = {
      getItem: k => store.get(k) ?? null,
      setItem: (k, v) => { if (failing && k === 'mimikara_n1_starred') throw new Error('quota'); store.set(k, v); }
    };
    const originalError = console.error;
    console.error = () => {};
    try {
      saveSRSRecords({ 1: { stage: 'good' } }, 'N1');
      failing = true;
      assert.throws(() => importAllUserData({ level: 'N1', srsRecords: { 2: {} }, starredList: [2] }), /giữ nguyên/);
      assert.deepEqual(loadSRSRecords('N1'), { 1: { stage: 'good' } });
    } finally {
      console.error = originalError;
      delete globalThis.localStorage;
    }
  });

  test('Đặt lại tiến độ: chỉ xóa cấp độ được chọn, mặc định giữ từ gắn sao', () => {
    LEVELS.forEach(l => { saveSRSRecords({ 1: { stage: 'good' } }, l); saveStarredWords(new Set([1]), l); });
    assert.equal(resetProgress(['N1', 'N2']), true);
    assert.deepEqual(LEVELS.map(l => Object.keys(loadSRSRecords(l)).length), [0, 0, 1]);
    assert.ok(loadStarredWords('N1').has(1));
    resetProgress(['N1'], { includeStarred: true });
    assert.equal(loadStarredWords('N1').size, 0);
    assert.equal(loadStarredWords('N2').size, 1);
  });

  test('Xuất rồi nhập lại: giữ nguyên dữ liệu và lịch hẹn ngắn hạn', () => {
    const words = [{ id: 1, word: 'a' }];
    const records = { 1: calculateNextReview(null, 2, NOW) };
    saveSRSRecords(records, 'N2');
    saveStarredWords(new Set([1]), 'N2');
    const json = JSON.stringify(exportAllUserData());
    saveSRSRecords({}, 'N2');
    saveStarredWords(new Set(), 'N2');
    importAllUserData(json, { merge: false });
    assert.ok(loadStarredWords('N2').has(1));
    assert.deepEqual(buildIntradaySchedule(words, loadSRSRecords('N2')), buildIntradaySchedule(words, records));
  });
});
