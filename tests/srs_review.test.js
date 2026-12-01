import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateNextReview, applyQuizResult, getDueReviewQueue, buildIntradaySchedule,
  importAllUserData, exportAllUserData, pickNewerRecord, resetProgress,
  loadSRSRecords, saveSRSRecords, loadStarredWords, saveStarredWords
} from '../src/utils/srs.js';

const NOW = new Date('2026-12-01T10:00:00Z');
const LEVELS = ['N1', 'N2', 'N3'];

describe('Lịch ôn và thẻ đến hạn', () => {
  test('Ôn nhiều lần trong cùng một thời điểm không kéo dài chu kỳ', () => {
    for (const [rating, expected] of [[3, 1], [4, 4]]) {
      let rec = null;
      for (let i = 0; i < 7; i++) rec = calculateNextReview(rec, rating, NOW);
      assert.equal(rec.interval, expected);
    }
  });

  test('Nhớ được đúng hạn thì chu kỳ không bao giờ ngắn lại', () => {
    const easy = calculateNextReview(null, 4, NOW);
    assert.ok(calculateNextReview(easy, 3, new Date(easy.nextReview)).interval > easy.interval);

    const lapsed = calculateNextReview(
      { state: 'review', repetitions: 4, interval: 30, stability: 30, lastReviewed: '2026-11-01T10:00:00Z' }, 1, NOW
    );
    const good = calculateNextReview(lapsed, 3, NOW);
    assert.ok(calculateNextReview(lapsed, 4, NOW).interval >= good.interval);
    assert.ok(calculateNextReview(good, 3, new Date(good.nextReview)).interval > good.interval);
  });

  test('Bài tập: đúng khi chưa đến hạn giữ nguyên lịch, đúng khi đến hạn thì tiến bậc', () => {
    const rec = calculateNextReview(null, 3, NOW);
    assert.equal(applyQuizResult(rec, true, NOW), rec);
    assert.equal(applyQuizResult(rec, true, new Date(rec.nextReview)).interval, 3);
  });

  test('Bài tập: sai liên tiếp chỉ tính một lần quên', () => {
    const rec = calculateNextReview(null, 3, NOW);
    const wrong = applyQuizResult(rec, false, NOW);
    assert.equal(wrong.lapses, 1);
    assert.equal(applyQuizResult(wrong, false, NOW), wrong);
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
    const schedule = buildIntradaySchedule(words, records);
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
