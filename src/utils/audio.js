// Phát audio giọng đọc trong sách Mimikara. KHÔNG dùng giọng máy (TTS):
// chỗ nào sách không có audio thì không phát và không hiện nút loa.
// File nằm ở public/clips/<cấp>/<id>w.mp3 (từ) và <id>e.mp3 (câu ví dụ sách có đọc),
// chỉ có trên máy (không đưa lên git).
import manifest from '../data/audioClips.json' with { type: 'json' };

const missing = Object.fromEntries(
  Object.entries(manifest).map(([level, m]) => [level, { w: new Set(m.noWord), e: new Set(m.noExample), exampleIndex: m.exampleIndex ?? {} }])
);

let player = null;

/** Đường dẫn audio của `text` thuộc từ `word` (chính từ đó hoặc câu ví dụ sách có đọc), null nếu không có. */
export function clipFor(word, text = word?.word) {
  if (!word || !text) return null;
  const info = missing[word.level];
  if (!info) return null;
  // Sách chỉ đọc một câu ví dụ cho mỗi từ, thường là câu đầu
  const spoken = word.examples?.[info.exampleIndex[word.id] ?? 0]?.japanese;
  const part = text === word.word ? 'w' : text === spoken ? 'e' : null;
  if (!part || info[part].has(word.id)) return null;
  return `/clips/${word.level.toLowerCase()}/${word.id}${part}.mp3`;
}

export function playClip(url, rate = 1.0) {
  stopSpeech();
  if (!url || typeof Audio === 'undefined') return;
  player = new Audio(url);
  player.playbackRate = rate;
  player.play().catch((err) => console.warn('Không phát được audio:', url, err.message));
}

export function stopSpeech() {
  if (player) {
    player.pause();
    player = null;
  }
}
