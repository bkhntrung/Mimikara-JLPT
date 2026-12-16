/**
 * Mô hình trí nhớ FSRS-5 (Free Spaced Repetition Scheduler) với bộ tham số mặc định.
 * S (stability): số ngày để xác suất nhớ giảm còn 90%. D (difficulty): 1 dễ - 10 khó.
 * File này chỉ chứa công thức; các bước học và lịch ôn nằm ở srs.js.
 */
const W = [
  0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192,
  1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655, 0.6621
];

const DECAY = -0.5;
const FACTOR = 19 / 81;
const MIN_STABILITY = 0.1;
const MAX_STABILITY = 3650;

// Xác suất nhớ mong muốn vào ngày ôn (95%: lịch ôn dày hơn mức 90%; S vẫn là số ngày tới lúc còn 90%)
export const REQUEST_RETENTION = 0.95;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const clampStability = (s) => clamp(s, MIN_STABILITY, MAX_STABILITY);
const clampDifficulty = (d) => clamp(d, 1, 10);

const rawInitialDifficulty = (rating) => W[4] - Math.exp(W[5] * (rating - 1)) + 1;

export const initialStability = (rating) => W[rating - 1];
export const initialDifficulty = (rating) => clampDifficulty(rawInitialDifficulty(rating));

// Trả lời sai/khó làm từ khó lên; hồi quy nhẹ về mức dễ để không kẹt mãi ở 10
export function nextDifficulty(d, rating) {
  const damped = d - W[6] * (rating - 3) * ((10 - d) / 9);
  return clampDifficulty(W[7] * rawInitialDifficulty(4) + (1 - W[7]) * damped);
}

export function retrievability(elapsedDays, stability) {
  return Math.pow(1 + FACTOR * (elapsedDays / stability), DECAY);
}

// Nhớ được: càng sắp quên mà vẫn nhớ thì trí nhớ càng bền thêm
export function stabilityAfterRecall(d, s, r, rating) {
  const hardPenalty = rating === 2 ? W[15] : 1;
  const easyBonus = rating === 4 ? W[16] : 1;
  const growth = Math.exp(W[8]) * (11 - d) * Math.pow(s, -W[9]) * (Math.exp(W[10] * (1 - r)) - 1);
  return clampStability(s * (1 + growth * hardPenalty * easyBonus));
}

// Quên: độ bền giảm nhưng không mất hết, và không bao giờ tăng
export function stabilityAfterForget(d, s, r) {
  const next = W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1) * Math.exp(W[14] * (1 - r));
  return clampStability(Math.min(next, s));
}

// Ôn lại trong cùng một ngày (các bước học ngắn)
export function stabilityAfterSameDay(s, rating) {
  return clampStability(s * Math.exp(W[17] * (rating - 3 + W[18])));
}

export function intervalFromStability(s, retention = REQUEST_RETENTION) {
  return (s / FACTOR) * (Math.pow(retention, 1 / DECAY) - 1);
}
