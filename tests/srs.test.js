import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  getSRSStorageKey,
  getStarredStorageKey,
  loadSRSRecords,
  saveSRSRecords,
  loadStarredWords,
  saveStarredWords,
  getRetrievability,
  calculateNextReview,
  formatIntervalLabel,
  previewNextIntervals,
  getDueWords,
  getSmartStudyQueue,
  getSRSAnalytics,
  exportAllUserData,
  importAllUserData,
  getAllUserDataSummary
} from '../src/utils/srs.js';
import { intervalFromStability } from '../src/utils/fsrs.js';

describe('Hybrid FSRS-SM2 Spaced Repetition Engine Test Suite', () => {

  test('Test 1: Storage keys generation and isolation for N1, N2, N3', () => {
    assert.equal(getSRSStorageKey('N1'), 'mimikara_n1_srs_records');
    assert.equal(getSRSStorageKey('N2'), 'mimikara_n2_srs_records');
    assert.equal(getSRSStorageKey('n3'), 'mimikara_n3_srs_records');

    assert.equal(getStarredStorageKey('N1'), 'mimikara_n1_starred');
    assert.equal(getStarredStorageKey('N2'), 'mimikara_n2_starred');
    assert.equal(getStarredStorageKey('N3'), 'mimikara_n3_starred');
  });

  test('Test 2: Storage persistence and isolation across JLPT levels', () => {
    const recordsN1 = { 101: { stage: 'good', repetitions: 3 } };
    const recordsN2 = { 201: { stage: 'hard', repetitions: 1 } };

    saveSRSRecords(recordsN1, 'N1');
    saveSRSRecords(recordsN2, 'N2');

    const loadedN1 = loadSRSRecords('N1');
    const loadedN2 = loadSRSRecords('N2');

    assert.deepEqual(loadedN1[101], recordsN1[101]);
    assert.equal(loadedN1[201], undefined, 'N1 should not contain N2 records');
    assert.deepEqual(loadedN2[201], recordsN2[201]);

    const starSetN1 = new Set([101, 102]);
    const starSetN3 = new Set([301]);

    saveStarredWords(starSetN1, 'N1');
    saveStarredWords(starSetN3, 'N3');

    const loadedStarsN1 = loadStarredWords('N1');
    const loadedStarsN3 = loadStarredWords('N3');

    assert.ok(loadedStarsN1.has(101));
    assert.ok(loadedStarsN1.has(102));
    assert.ok(!loadedStarsN1.has(301));
    assert.ok(loadedStarsN3.has(301));
  });

  test('Test 3: Retrievability R(t, S) formula mathematical precision', () => {
    const now = new Date('2026-11-10T12:00:00Z');
    const S = 10; // Stability = 10 days

    // Condition 1: At t = 0 (immediately reviewed), R(0, S) = 1.0 (100%)
    const rec0 = {
      state: 'review',
      stability: S,
      lastReviewed: now.toISOString()
    };
    const r0 = getRetrievability(rec0, now);
    assert.equal(r0, 1.0, 'R at t=0 must be exactly 1.0');

    // Condition 2: At t = S (elapsed days == stability), R(S, S) = 0.90 (90%)
    const elapsedS = new Date(now.getTime() + S * 24 * 60 * 60 * 1000);
    const rS = getRetrievability(rec0, elapsedS);
    assert.ok(Math.abs(rS - 0.90) < 1e-4, `R at t=S should be 0.90, got ${rS}`);

    // Condition 3: Strictly monotonic decreasing over time
    const tValues = [0, 2, 5, 10, 20, 50];
    const rValues = tValues.map((t) => {
      const d = new Date(now.getTime() + t * 24 * 60 * 60 * 1000);
      return getRetrievability(rec0, d);
    });

    for (let i = 0; i < rValues.length - 1; i++) {
      assert.ok(
        rValues[i] > rValues[i + 1],
        `Monotonic decrease violated: R(t=${tValues[i]})=${rValues[i]} <= R(t=${tValues[i+1]})=${rValues[i+1]}`
      );
    }
  });

  test('Test 4: Retrievability edge cases (unlearned card, missing stability, zero interval)', () => {
    assert.equal(getRetrievability(null), 0);
    assert.equal(getRetrievability(undefined), 0);
    assert.equal(getRetrievability({ state: 'new' }), 0);
    assert.equal(getRetrievability({ state: 'review' }), 0, 'Missing lastReviewed should yield 0');
    assert.equal(getRetrievability({ state: 'review', lastReviewed: new Date().toISOString(), stability: 0, interval: 0 }), 0);
  });

  const START = new Date(2026, 10, 10, 10, 0);
  const rate = (rec, rating, now = new Date(rec.nextReview)) => calculateNextReview(rec, rating, now);
  const minutes = (rec) => Math.round(rec.interval * 1440);

  test('Test 5: Từ mới - Chưa nhớ 1 phút, Hơi khó 6 phút, Nhớ tốt 10 phút', () => {
    for (const [rating, expected] of [[1, 1], [2, 6], [3, 10]]) {
      const rec = calculateNextReview(null, rating, START);
      assert.equal(rec.state, 'learning');
      assert.equal(minutes(rec), expected);
      assert.equal(rec.lapses, 0);
      assert.equal(rec.history.length, 1);
      assert.equal(rec.firstReviewed, START.toISOString());
    }
  });

  test('Test 6: Từ mới - Rất vững vào thẳng chu kỳ 4 ngày', () => {
    const rec = calculateNextReview(null, 4, START);
    assert.equal(rec.state, 'review');
    assert.equal(rec.interval, 4);
    assert.equal(rec.repetitions, 1);
  });

  test('Test 7: Phải nhớ lại 2 lần trong ngày đầu mới lên chu kỳ 1 ngày', () => {
    for (const first of [2, 3]) {
      const rec = rate(calculateNextReview(null, first, START), 3);
      assert.equal(rec.state, 'review');
      assert.equal(rec.interval, 1);
    }
    // Quên giữa chừng thì làm lại từ đầu
    const failed = rate(calculateNextReview(null, 3, START), 1);
    assert.equal(minutes(failed), 1);
    assert.equal(minutes(rate(failed, 3)), 10);
  });

  test('Test 7b: Bấm Hơi khó/Nhớ tốt khi bước hẹn phút chưa tới giờ thì chỉ làm lại bước phút', () => {
    const early = (rec) => new Date(new Date(rec.nextReview).getTime() - 60 * 1000);

    // Từ mới: Nhớ tốt rồi tải lại trang bấm Nhớ tốt ngay, không được nhảy lên 1 ngày
    const learning = calculateNextReview(null, 3, START);
    let spam = learning;
    for (let i = 0; i < 5; i++) spam = calculateNextReview(spam, 3, early(spam));
    assert.equal(spam.state, 'learning');
    assert.equal(minutes(spam), 10);
    assert.equal(spam.stability, learning.stability);
    assert.equal(spam.difficulty, learning.difficulty);
    const preview = previewNextIntervals(learning, early(learning));
    assert.equal(preview[3], '10 phút');
    assert.equal(preview[4], '4 ngày');
    // Chờ đủ giờ thì vẫn lên 1 ngày như thường
    assert.equal(rate(spam, 3).interval, 1);

    // Từ đang học lại sau khi quên cũng phải chờ bước 10 phút
    const reviewed = rate(rate(learning, 3), 3);
    const relearning = rate(reviewed, 1);
    assert.equal(relearning.state, 'relearning');
    const relearnSpam = calculateNextReview(relearning, 3, early(relearning));
    assert.equal(relearnSpam.state, 'relearning');
    assert.equal(minutes(relearnSpam), 10);
    assert.equal(relearnSpam.lapses, relearning.lapses);
    assert.equal(rate(relearnSpam, 3).state, 'review');

    // Hơi khó bấm sớm nhiều lần: không trừ dồn độ bền, lịch sau đó giống học đúng cách
    let hardSpam = learning;
    for (let i = 0; i < 5; i++) hardSpam = calculateNextReview(hardSpam, 2, early(hardSpam));
    assert.equal(hardSpam.state, 'learning');
    assert.equal(minutes(hardSpam), 6);
    assert.equal(hardSpam.stability, learning.stability);
    assert.equal(hardSpam.difficulty, learning.difficulty);
    assert.equal(previewNextIntervals(learning, early(learning))[2], '6 phút');
    assert.equal(rate(hardSpam, 3).stability, rate(learning, 3).stability);

    const relearnHard = calculateNextReview(relearning, 2, early(relearning));
    assert.equal(relearnHard.state, 'relearning');
    assert.equal(minutes(relearnHard), 10);
    assert.equal(relearnHard.stability, relearning.stability);
  });

  test('Test 8: Trạng thái trí nhớ khởi tạo đúng tham số FSRS-5', () => {
    [0.40255, 1.18385, 3.173, 15.69105].forEach((expected, i) => {
      assert.ok(Math.abs(calculateNextReview(null, i + 1, START).stability - expected) < 1e-3);
    });
    const d = [1, 2, 3, 4].map(g => calculateNextReview(null, g, START).difficulty);
    assert.ok(d[0] > d[1] && d[1] > d[2] && d[2] > d[3]);
  });

  test('Test 9: Nhớ tốt đúng hạn - chu kỳ tăng dần và không vượt 365 ngày', () => {
    let rec = rate(calculateNextReview(null, 3, START), 3);
    const intervals = [rec.interval];
    for (let i = 0; i < 10; i++) {
      rec = rate(rec, 3);
      intervals.push(rec.interval);
    }
    for (let i = 1; i < intervals.length; i++) {
      assert.ok(intervals[i] > intervals[i - 1] || intervals[i] === 365, intervals.join(' > '));
    }
    assert.ok(intervals[1] >= 3 && intervals[1] <= 10, intervals.join(' > '));
    assert.equal(intervals.at(-1), 365);
  });

  test('Test 9b: Độ nhớ mục tiêu 95% - Nhớ tốt đúng hạn cho chu kỳ 1 > 3 > 7 > 14 > 27 > 50 > 91 ngày', () => {
    let rec = rate(calculateNextReview(null, 3, START), 3);
    const intervals = [rec.interval];
    for (let i = 0; i < 6; i++) {
      rec = rate(rec, 3);
      intervals.push(rec.interval);
    }
    assert.deepEqual(intervals, [1, 3, 7, 14, 27, 50, 91]);
    assert.equal(Math.round(intervalFromStability(10) * 10) / 10, 4.6);
  });

  test('Test 9c: Bản ghi cũ thời 90% (chu kỳ 69 ngày) - Nhớ tốt đúng hạn vẫn dài ra', () => {
    const last = new Date(START.getTime() - 69 * 86400000);
    const old = {
      state: 'review', repetitions: 4, lapses: 0, interval: 69, stability: 69, difficulty: 5,
      lastReviewed: last.toISOString(), nextReview: START.toISOString()
    };
    const next = rate(old, 3);
    assert.ok(next.interval > 69, String(next.interval));
  });

  test('Test 10: Cùng một thẻ: Hơi khó <= Nhớ tốt <= Rất vững', () => {
    const base = rate(rate(calculateNextReview(null, 3, START), 3), 3);
    const [hard, good, easy] = [2, 3, 4].map(g => rate(base, g).interval);
    assert.ok(hard < good && good < easy, [hard, good, easy].join());
  });

  test('Test 11: Ôn trước hạn kéo dài ít hơn ôn đúng hạn, ôn cùng ngày không đổi lịch', () => {
    const base = { state: 'review', stage: 'good', repetitions: 3, interval: 30, stability: 30, difficulty: 5, lastReviewed: START.toISOString(), nextReview: new Date(2026, 11, 10, 10).toISOString() };
    const early = calculateNextReview(base, 3, new Date(2026, 10, 13, 10)).stability;
    const onTime = calculateNextReview(base, 3, new Date(2026, 11, 10, 10)).stability;
    const late = calculateNextReview(base, 3, new Date(2027, 0, 20, 10)).stability;
    assert.ok(early < onTime && onTime < late);

    const sameDay = calculateNextReview(base, 4, new Date(2026, 10, 10, 20));
    assert.equal(sameDay.interval, 30);
    assert.equal(sameDay.stability, 30);
    assert.equal(sameDay.nextReview, base.nextReview);
  });

  test('Test 12: Độ khó luôn trong [1, 10], tăng khi quên và giảm khi rất vững', () => {
    let rec = calculateNextReview(null, 3, START);
    const start = rec.difficulty;
    for (let i = 0; i < 12; i++) rec = rate(rec, 1);
    assert.ok(rec.difficulty > start && rec.difficulty <= 10);
    const high = rec.difficulty;
    for (let i = 0; i < 40; i++) rec = rate(rec, 4);
    assert.ok(rec.difficulty < high && rec.difficulty >= 1);
  });

  test('Test 13: Quên thẻ đã thuộc - học lại 10 phút, giữ một phần độ bền', () => {
    const mastered = { state: 'review', stage: 'good', repetitions: 4, interval: 30, stability: 30, difficulty: 5, lapses: 0, lastReviewed: START.toISOString(), nextReview: new Date(2026, 11, 10, 10).toISOString() };
    const lapsed = rate(mastered, 1);
    assert.equal(lapsed.state, 'relearning');
    assert.equal(minutes(lapsed), 10);
    assert.equal(lapsed.lapses, 1);
    assert.ok(lapsed.stability > 0.5 && lapsed.stability < 30);

    const good = rate(lapsed, 3);
    assert.equal(good.state, 'review');
    assert.ok(good.interval >= 1 && good.interval < 30);
    assert.ok(rate(lapsed, 4).interval > good.interval - 1);
    assert.ok(rate(good, 3).interval > good.interval);
  });

  test('Test 14: Thẻ hay quên - 4 lần quên ở giai đoạn ôn; sai liên tiếp khi học lại chỉ tính 1 lần', () => {
    let rec = calculateNextReview(null, 4, START);
    rec = rate(rate(rate(rec, 1), 1), 1);
    assert.equal(rec.lapses, 1);
    for (let i = 0; i < 3; i++) {
      rec = rate(rec, 3);
      assert.equal(rec.isLeech, false);
      rec = rate(rec, 1);
    }
    assert.equal(rec.lapses, 4);
    assert.equal(rec.isLeech, true);
  });

  test('Test 15: Bản ghi của thuật toán cũ vẫn lập lịch được', () => {
    const old = { state: 'review', stage: 'good', step: 0, repetitions: 2, interval: 9, easeFactor: 2.5, priorInterval: null, stability: 9, difficulty: 5, lapses: 0, lastReviewed: START.toISOString(), nextReview: new Date(2026, 10, 19, 10).toISOString(), history: [{ timestamp: START.toISOString(), rating: 3, interval: 9 }] };
    const next = rate(old, 3);
    assert.ok(next.interval > 9 && next.interval < 60);
    assert.ok(rate({ state: 'review', stage: 'good', interval: 5, lastReviewed: START.toISOString(), nextReview: new Date(2026, 10, 15, 10).toISOString() }, 3).interval > 5);
  });

  test('Test 16: Review history tracking (max 20 records)', () => {
    const now = new Date();
    let rec = null;

    for (let i = 0; i < 25; i++) {
      rec = calculateNextReview(rec, (i % 4) + 1, now);
    }

    assert.equal(rec.history.length, 20, 'History should cap at exactly 20 entries');
    const lastEntry = rec.history[rec.history.length - 1];
    assert.ok(lastEntry.timestamp);
    assert.ok([1, 2, 3, 4].includes(lastEntry.rating));
    assert.ok(typeof lastEntry.interval === 'number');
  });

  test('Test 17: formatIntervalLabel formatting rules in Vietnamese', () => {
    // Under 1 hour
    assert.equal(formatIntervalLabel(1 / 1440), '1 phút');
    assert.equal(formatIntervalLabel(6 / 1440), '6 phút');
    assert.equal(formatIntervalLabel(10 / 1440), '10 phút');
    assert.equal(formatIntervalLabel(30 / 1440), '30 phút');

    // Under 1 day
    assert.equal(formatIntervalLabel(1 / 24), '1 giờ');
    assert.equal(formatIntervalLabel(0.5), '12 giờ');
    assert.equal(formatIntervalLabel(23 / 24), '23 giờ');

    // 1 to 29 days
    assert.equal(formatIntervalLabel(1), '1 ngày');
    assert.equal(formatIntervalLabel(3), '3 ngày');
    assert.equal(formatIntervalLabel(7), '7 ngày');
    assert.equal(formatIntervalLabel(29), '29 ngày');

    // 30 to 364 days
    assert.equal(formatIntervalLabel(30), '1 tháng');
    assert.equal(formatIntervalLabel(45), '1.5 tháng');
    assert.equal(formatIntervalLabel(60), '2 tháng');
    assert.equal(formatIntervalLabel(180), '6 tháng');

    // >= 365 days
    assert.equal(formatIntervalLabel(365), '1 năm');
    assert.equal(formatIntervalLabel(730), '2 năm');
  });

  test('Test 18: previewNextIntervals outputs valid formatted preview strings', () => {
    const now = new Date('2026-11-10T10:00:00Z');
    const previews = previewNextIntervals(null, now);

    assert.ok(previews[1], 'Preview for 1 must exist');
    assert.ok(previews[2], 'Preview for 2 must exist');
    assert.ok(previews[3], 'Preview for 3 must exist');
    assert.ok(previews[4], 'Preview for 4 must exist');

    assert.equal(previews[1], '1 phút');
    assert.equal(previews[2], '6 phút');
    assert.equal(previews[3], '10 phút');
    assert.equal(previews[4], '4 ngày');
  });

  test('Test 19: getDueWords accurately identifies due cards', () => {
    const now = new Date('2026-11-10T10:00:00Z');
    const words = [
      { id: 1, word: '新語1' },
      { id: 2, word: '復習期限切れ' },
      { id: 3, word: '未来期限' }
    ];

    const srsRecords = {
      2: {
        state: 'review',
        nextReview: '2026-11-09T10:00:00Z' // Past -> Due
      },
      3: {
        state: 'review',
        nextReview: '2026-11-20T10:00:00Z' // Future -> Not due
      }
    };

    const due = getDueWords(words, srsRecords, now);
    const dueIds = due.map(w => w.id);

    assert.ok(dueIds.includes(1), 'New card (id=1) must be due');
    assert.ok(dueIds.includes(2), 'Overdue card (id=2) must be due');
    assert.ok(!dueIds.includes(3), 'Future card (id=3) must NOT be due');
  });

  test('Test 20: getSmartStudyQueue cognitive priority ordering', () => {
    const now = new Date('2026-11-10T12:00:00Z');
    const words = [
      { id: 10, word: 'NotDue' },
      { id: 20, word: 'NewWord' },
      { id: 30, word: 'ReviewHighR' },
      { id: 40, word: 'ReviewLowR' },
      { id: 50, word: 'RelearningDue' }
    ];

    const srsRecords = {
      10: {
        state: 'review',
        nextReview: '2026-11-25T12:00:00Z',
        stability: 15,
        lastReviewed: '2026-11-10T11:00:00Z'
      },
      // 20 is not in srsRecords -> New Card
      30: {
        state: 'review',
        nextReview: '2026-11-09T12:00:00Z', // 1 day overdue, stability 10 -> high R
        stability: 10,
        lastReviewed: '2026-10-30T12:00:00Z'
      },
      40: {
        state: 'review',
        nextReview: '2026-11-05T12:00:00Z', // 5 days overdue, stability 2 -> very low R
        stability: 2,
        lastReviewed: '2026-10-25T12:00:00Z'
      },
      50: {
        state: 'relearning',
        nextReview: '2026-11-10T11:50:00Z', // Due 10 minutes ago
        stability: 0.5,
        lastReviewed: '2026-11-10T11:40:00Z'
      }
    };

    const queue = getSmartStudyQueue(words, srsRecords, {}, now);
    const queueIds = queue.map(w => w.id);

    // Priority 1: Relearning due (id=50)
    assert.equal(queueIds[0], 50, 'Priority 1 should be relearning/learning due card');
    // Priority 2: Review due with lowest R first (id=40 has lowest R)
    assert.equal(queueIds[1], 40, 'Priority 2 should be review due card with lowest retrievability');
    assert.equal(queueIds[2], 30, 'Priority 3 should be review due card with higher retrievability');
    // Priority 3: New card (id=20)
    assert.equal(queueIds[3], 20, 'Priority 4 should be new card');
    // Priority 4: Future not due card (id=10)
    assert.equal(queueIds[4], 10, 'Priority 5 should be future not-due card');
  });

  test('Test 21: getSRSAnalytics statistical metrics calculation', () => {
    const now = new Date('2026-11-10T12:00:00Z');
    const allWords = [
      { id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }, { id: 5 }, { id: 6 }
    ];

    const srsRecords = {
      1: { stage: 'again', state: 'relearning', lapses: 4, isLeech: true, lastReviewed: now.toISOString(), nextReview: now.toISOString(), stability: 1, difficulty: 7 },
      2: { stage: 'hard', state: 'review', lapses: 1, lastReviewed: now.toISOString(), nextReview: '2026-11-11T12:00:00Z', stability: 2, difficulty: 6 },
      3: { stage: 'good', state: 'review', lapses: 0, lastReviewed: now.toISOString(), nextReview: '2026-11-15T12:00:00Z', stability: 5, difficulty: 5 },
      4: { stage: 'easy', state: 'review', lapses: 0, lastReviewed: now.toISOString(), nextReview: '2026-11-20T12:00:00Z', stability: 10, difficulty: 4 },
      5: { stage: 'new' }
      // 6 is unrecorded -> new
    };

    const stats = getSRSAnalytics(allWords, srsRecords, now);

    assert.equal(stats.total, 6);
    assert.equal(stats.newCount, 2);
    assert.equal(stats.learningCount, 4);
    assert.equal(stats.masteredTotal, 0); // chưa thẻ nào có chu kỳ từ 21 ngày
    assert.equal(stats.dueReviewCount, 1); // card 1 is due
    assert.equal(stats.leechCount, 1); // card 1 has lapses >= 4
    assert.ok(stats.avgRetention >= 90, `Avg retention should be high just after review: ${stats.avgRetention}`);
    assert.ok(stats.avgStability > 0);
    assert.ok(stats.avgDifficulty > 0);
  });

  test('Test 22: getSRSAnalytics 7-day review forecast distribution', () => {
    const now = new Date('2026-11-10T12:00:00Z');
    const allWords = [
      { id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }
    ];

    const srsRecords = {
      // Due today (Day 0)
      1: { state: 'review', lastReviewed: '2026-11-09T00:00:00Z', nextReview: '2026-11-10T10:00:00Z' },
      // Due tomorrow (Day 1)
      2: { state: 'review', lastReviewed: '2026-11-09T00:00:00Z', nextReview: '2026-11-11T10:00:00Z' },
      // Due 3 days later (Day 3)
      3: { state: 'review', lastReviewed: '2026-11-09T00:00:00Z', nextReview: '2026-11-13T10:00:00Z' }
    };

    const stats = getSRSAnalytics(allWords, srsRecords, now);
    const forecast = stats.forecast7Days;

    assert.equal(forecast.length, 7, 'Forecast should cover exactly 7 days');
    assert.equal(forecast[0].label, 'Hôm nay');
    assert.equal(forecast[0].count, 1);
    assert.equal(forecast[1].count, 1);
    assert.equal(forecast[2].count, 0);
    assert.equal(forecast[3].count, 1);
    assert.equal(forecast[4].count, 0);
    assert.equal(forecast[5].count, 0);
    assert.equal(forecast[6].count, 0);
  });

  test('Test 23: exportAllUserData và getAllUserDataSummary cho cả 3 cấp độ N3, N2, N1', () => {
    // Chuẩn bị dữ liệu mẫu cho cả 3 cấp độ
    saveSRSRecords({ 301: { stage: 'good', reps: 2 } }, 'N3');
    saveStarredWords(new Set([301, 302]), 'N3');

    saveSRSRecords({ 201: { stage: 'easy', reps: 5 } }, 'N2');
    saveStarredWords(new Set([201]), 'N2');

    saveSRSRecords({ 101: { stage: 'hard', reps: 1 }, 102: { stage: 'good', reps: 3 } }, 'N1');
    saveStarredWords(new Set([101, 102, 103]), 'N1');

    // 1. Kiểm tra getAllUserDataSummary
    const summary = getAllUserDataSummary();
    assert.equal(summary.N3.srsCount, 1);
    assert.equal(summary.N3.starredCount, 2);
    assert.equal(summary.N2.srsCount, 1);
    assert.equal(summary.N2.starredCount, 1);
    assert.equal(summary.N1.srsCount, 2);
    assert.equal(summary.N1.starredCount, 3);
    assert.equal(summary.totalSRS, 4);
    assert.equal(summary.totalStarred, 6);

    // 2. Kiểm tra exportAllUserData
    const exported = exportAllUserData();
    assert.equal(exported.version, 2);
    assert.equal(exported.scope, 'ALL_LEVELS');
    assert.ok(exported.backupDate);
    assert.ok(exported.levels.N3.srsRecords[301]);
    assert.deepEqual(exported.levels.N3.starredList.sort(), [301, 302]);
    assert.ok(exported.levels.N2.srsRecords[201]);
    assert.deepEqual(exported.levels.N2.starredList, [201]);
    assert.ok(exported.levels.N1.srsRecords[101]);
    assert.ok(exported.levels.N1.srsRecords[102]);
    assert.deepEqual(exported.levels.N1.starredList.sort(), [101, 102, 103]);
  });

  test('Test 24: importAllUserData với merge: true (Gộp thông minh - bảo toàn từ cũ, ưu tiên bản ghi mới hơn, gộp sao)', () => {
    // Dữ liệu hiện có trên máy cho N1
    saveSRSRecords({
      101: { stage: 'good', reps: 2, lastReviewed: '2026-11-01T10:00:00Z' }, // Sẽ bị ghi đè vì backup mới hơn
      102: { stage: 'easy', reps: 6, lastReviewed: '2026-11-10T12:00:00Z' }  // Sẽ được giữ lại vì máy mới hơn backup
    }, 'N1');
    saveStarredWords(new Set([101, 105]), 'N1');

    // Dữ liệu trong file backup nạp vào
    const backupData = {
      version: 2,
      scope: 'ALL_LEVELS',
      levels: {
        N1: {
          srsRecords: {
            101: { stage: 'easy', reps: 4, lastReviewed: '2026-11-05T10:00:00Z' }, // Mới hơn ngày 01 -> Nhận bản này
            102: { stage: 'hard', reps: 1, lastReviewed: '2026-11-02T10:00:00Z' }, // Cũ hơn ngày 10 -> Giữ bản máy
            103: { stage: 'good', reps: 3, lastReviewed: '2026-11-04T10:00:00Z' }  // Từ mới chưa có trên máy -> Thêm mới
          },
          starredList: [101, 106]
        }
      }
    };

    const res = importAllUserData(backupData, { merge: true });
    assert.equal(res.success, true);
    assert.equal(res.merge, true);

    const mergedN1 = loadSRSRecords('N1');
    assert.equal(mergedN1[101].stage, 'easy', 'Từ 101 phải lấy bản ghi mới hơn từ backup');
    assert.equal(mergedN1[101].reps, 4);

    assert.equal(mergedN1[102].stage, 'easy', 'Từ 102 phải giữ bản ghi mới hơn trên máy');
    assert.equal(mergedN1[102].reps, 6);

    assert.ok(mergedN1[103], 'Từ 103 phải được thêm mới vào');
    assert.equal(mergedN1[103].reps, 3);

    const mergedStarred = loadStarredWords('N1');
    assert.equal(mergedStarred.size, 3, 'Starred phải là hợp của [101, 105] và [101, 106]');
    assert.ok(mergedStarred.has(101));
    assert.ok(mergedStarred.has(105));
    assert.ok(mergedStarred.has(106));
  });

  test('Test 25: importAllUserData với merge: false (Ghi đè) và tương thích ngược Version 1', () => {
    // 1. Kiểm tra Ghi đè toàn bộ (merge: false)
    saveSRSRecords({ 201: { stage: 'good' }, 202: { stage: 'easy' } }, 'N2');
    saveStarredWords(new Set([201, 202]), 'N2');

    const overwriteData = {
      version: 2,
      scope: 'ALL_LEVELS',
      levels: {
        N2: {
          srsRecords: { 203: { stage: 'hard' } },
          starredList: [203]
        }
      }
    };

    importAllUserData(overwriteData, { merge: false });
    const finalN2SRS = loadSRSRecords('N2');
    assert.equal(Object.keys(finalN2SRS).length, 1);
    assert.ok(finalN2SRS[203]);
    assert.equal(finalN2SRS[201], undefined);

    const finalN2Star = loadStarredWords('N2');
    assert.equal(finalN2Star.size, 1);
    assert.ok(finalN2Star.has(203));

    // 2. Kiểm tra tương thích ngược Version 1 (single level N3)
    const v1Data = {
      version: 1,
      app: 'Mimikara Oboeru JLPT',
      level: 'N3',
      srsRecords: { 301: { stage: 'easy', reps: 5 } },
      starredList: [301]
    };

    const resV1 = importAllUserData(v1Data, { merge: true });
    assert.equal(resV1.success, true);
    const n3SRS = loadSRSRecords('N3');
    assert.ok(n3SRS[301]);
    assert.equal(n3SRS[301].stage, 'easy');
  });

});
