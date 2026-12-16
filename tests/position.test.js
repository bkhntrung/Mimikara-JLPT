import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parsePositions, withUnitPosition, getUnitWordId, loadPositions, saveUnitPosition,
  indexOfWord, pickIndexForUnitChange, getPositionKey,
} from '../src/utils/position.js';
import { seededShuffle } from '../src/utils/shuffle.js';

const makeStorage = (init = {}) => {
  const m = { ...init };
  return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); } };
};
// Từ giả: Unit 1 có 100 từ (id 1-100), Unit 2 và 3 mỗi unit 50 từ, Unit 5 có 30 từ
const words = [];
let id = 1;
for (const [unit, n] of [[1, 100], [2, 50], [3, 50], [5, 30]]) {
  for (let i = 0; i < n; i++) words.push({ id: id++, unit });
}
const listOf = (unit) => (unit === 0 ? words : words.filter(w => w.unit === unit));

test('Đọc định dạng mới', () => {
  assert.deepEqual(parsePositions('{"units":{"1":5,"0":7}}'), { units: { 1: 5, 0: 7 } });
});

test('Đọc định dạng cũ { unit, wordId }', () => {
  assert.deepEqual(parsePositions('{"unit":1,"wordId":42}'), { units: { 1: 42 } });
  assert.deepEqual(parsePositions('{"unit":0,"wordId":9}'), { units: { 0: 9 } });
});

test('JSON hỏng hoặc rỗng coi như rỗng, không crash', () => {
  for (const raw of ['{bad', null, '', '123', '[]', '{"units":[1,2]}']) {
    assert.deepEqual(parsePositions(raw), { units: {} });
  }
  assert.deepEqual(loadPositions(makeStorage(), 'N1'), { units: {} });
});

test('Cập nhật một unit giữ nguyên unit khác', () => {
  const p = withUnitPosition({ units: { 1: 5, 0: 7 } }, 3, 120);
  assert.deepEqual(p, { units: { 1: 5, 0: 7, 3: 120 } });
  assert.equal(getUnitWordId(p, 3), 120);
  assert.equal(getUnitWordId(p, 9), null);
});

test('saveUnitPosition nâng cấp bản lưu cũ mà không mất vị trí cũ', () => {
  const s = makeStorage({ [getPositionKey('N1')]: '{"unit":1,"wordId":42}' });
  saveUnitPosition(s, 'N1', 2, 150);
  assert.deepEqual(loadPositions(s, 'N1'), { units: { 1: 42, 2: 150 } });
});

test('Đang ở từ thứ 50 Unit 1, chọn Tất cả: trỏ đúng từ đó (49)', () => {
  const cur = listOf(1)[49].id;
  assert.equal(pickIndexForUnitChange(listOf(0), cur, null), 49);
});

test('Đang ở thẻ Unit 3 trong Tất cả, chọn Unit 3: đúng từ đó trong Unit 3', () => {
  const cur = listOf(3)[7].id;
  assert.equal(pickIndexForUnitChange(listOf(3), cur, null), 7);
});

test('Từ đang xem không có trong Unit mới: về chỗ đã dừng của Unit đó', () => {
  const cur = listOf(2)[0].id;
  const saved = listOf(5)[11].id;
  assert.equal(pickIndexForUnitChange(listOf(5), cur, saved), 11);
});

test('Chưa từng mở Unit mới: index 0', () => {
  assert.equal(pickIndexForUnitChange(listOf(5), listOf(2)[0].id, null), 0);
  assert.equal(pickIndexForUnitChange(listOf(5), null, 99999), 0);
});

test('Bản lưu cũ vẫn mở đúng từ ở Unit 1 sau F5', () => {
  const target = listOf(1)[30].id;
  const p = parsePositions(JSON.stringify({ unit: 1, wordId: target }));
  assert.equal(indexOfWord(listOf(1), getUnitWordId(p, 1)), 30);
});

test('Danh sách đã xáo: tìm đúng index của từ trong danh sách xáo', () => {
  const shuffled = seededShuffle(listOf(0), 123);
  const cur = listOf(1)[49].id;
  const idx = pickIndexForUnitChange(shuffled, cur, null);
  assert.equal(shuffled[idx].id, cur);
});
