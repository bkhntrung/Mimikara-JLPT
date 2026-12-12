// Phát audio giọng đọc trong sách Mimikara. KHÔNG dùng giọng máy (TTS):
// chỗ nào sách không có audio thì không phát và không hiện nút loa.
// File nằm ở public/clips/<cấp>/<id>w.mp3 (từ) và <id>e.mp3 (câu ví dụ sách có đọc),
// chỉ có trên máy (không đưa lên git).
import manifest from '../data/audioClips.json' with { type: 'json' };

const missing = Object.fromEntries(
  Object.entries(manifest).map(([level, m]) => [level, { w: new Set(m.noWord), e: new Set(m.noExample), exampleIndex: m.exampleIndex ?? {} }])
);

let player = null;

const VOLUME_KEY = 'mimikara_sound_volume';

/** Âm lượng 0–1, lưu trong LocalStorage (mặc định 1). */
export function getVolume() {
  try {
    const raw = globalThis.localStorage?.getItem(VOLUME_KEY);
    const v = raw == null ? NaN : Number(raw);
    return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 1;
  } catch {
    return 1;
  }
}

/** Đổi âm lượng, áp dụng ngay cho clip đang phát. */
export function setVolume(value) {
  const v = Math.min(1, Math.max(0, Number(value) || 0));
  try { globalThis.localStorage?.setItem(VOLUME_KEY, String(v)); } catch { /* bỏ qua */ }
  if (player) player.volume = v;
  return v;
}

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
  player.volume = getVolume();
  player.play().catch((err) => console.warn('Không phát được audio:', url, err.message));
}

export function stopSpeech() {
  if (player) {
    player.pause();
    player = null;
  }
}
