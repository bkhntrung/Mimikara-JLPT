import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seededShuffle } from '../src/utils/shuffle.js';

const ITEMS = Array.from({ length: 100 }, (_, i) => i + 1);

test('seededShuffle: cùng seed cho cùng thứ tự, đủ phần tử, không sửa mảng gốc', () => {
  const a = seededShuffle(ITEMS, 1796000000000);
  assert.deepEqual(a, seededShuffle(ITEMS, 1796000000000));
  assert.deepEqual([...a].sort((x, y) => x - y), ITEMS);
  assert.notDeepEqual(a, seededShuffle(ITEMS, 1796000000001));
  assert.equal(ITEMS[0], 1);
});

test('seededShuffle: thực sự trộn, không chỉ xoay vòng thứ tự sách', () => {
  for (let i = 0; i < 100; i++) {
    const r = seededShuffle(ITEMS, 1796000000000 + i * 98765);
    const adjacent = r.filter((v, k) => k > 0 && v === r[k - 1] + 1).length;
    assert.ok(adjacent < 12, `còn ${adjacent} cặp liền kề`);
  }
});
