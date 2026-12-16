// Vị trí học dở của flashcard: nhớ riêng cho từng Unit (và "Tất cả" = 0) trong mỗi cấp độ.
// Định dạng mới: { units: { "1": wordId, "0": wordId } }; định dạng cũ { unit, wordId } vẫn đọc được.

export const getPositionKey = (level) => `mimikara_${level.toLowerCase()}_position`;

const isId = (v) => typeof v === 'number' || (typeof v === 'string' && v !== '');

// Chuyển dữ liệu thô (đã JSON.parse hoặc chuỗi) thành { units }. Hỏng thì trả về rỗng.
export function parsePositions(raw) {
  let data = raw;
  if (typeof raw === 'string') {
    try {
      data = JSON.parse(raw);
    } catch {
      return { units: {} };
    }
  }
  const units = {};
  if (data && typeof data === 'object') {
    if (data.units && typeof data.units === 'object' && !Array.isArray(data.units)) {
      for (const [unit, id] of Object.entries(data.units)) {
        if (isId(id)) units[String(unit)] = id;
      }
    } else if (data.unit !== undefined && data.unit !== null && isId(data.wordId)) {
      units[String(data.unit)] = data.wordId;
    }
  }
  return { units };
}

// Trả về bản mới với units[unit] = wordId, giữ nguyên các unit khác
export function withUnitPosition(positions, unit, wordId) {
  return { ...positions, units: { ...(positions?.units || {}), [String(unit)]: wordId } };
}

export function getUnitWordId(positions, unit) {
  const id = positions?.units?.[String(unit)];
  return id === undefined ? null : id;
}

export function loadPositions(storage, level) {
  try {
    return parsePositions(storage.getItem(getPositionKey(level)));
  } catch {
    return { units: {} };
  }
}

export function saveUnitPosition(storage, level, unit, wordId) {
  const next = withUnitPosition(loadPositions(storage, level), unit, wordId);
  storage.setItem(getPositionKey(level), JSON.stringify(next));
  return next;
}

// Index đầu tiên của từ có id này trong danh sách, -1 nếu không có
export function indexOfWord(list, wordId) {
  if (wordId === null || wordId === undefined) return -1;
  return list.findIndex(w => w.id === wordId);
}

// Index khi đổi Unit: giữ từ đang xem → chỗ đã dừng của Unit mới → 0
export function pickIndexForUnitChange(list, currentWordId, savedWordId) {
  const keep = indexOfWord(list, currentWordId);
  if (keep >= 0) return keep;
  const saved = indexOfWord(list, savedWordId);
  return saved >= 0 ? saved : 0;
}
