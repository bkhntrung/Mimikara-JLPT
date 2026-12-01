/**
 * Trộn danh sách (Fisher-Yates) với seed cố định: cùng seed luôn cho cùng thứ tự
 */
export function seededShuffle(items, seed) {
  const result = [...items];
  let state = (seed ^ Math.floor(seed / 4294967296)) >>> 0;
  // Bộ sinh số giả ngẫu nhiên mulberry32
  const random = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
