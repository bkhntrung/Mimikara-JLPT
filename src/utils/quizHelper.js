import { makeRubyCloze, formatRelatedRuby } from './text.js';

/**
 * Thuật toán sinh câu hỏi thông minh cho Bài tập Điền câu (ClozeQuiz) và Trắc nghiệm (QuizMode)
 * Tuân thủ phương pháp Active Recall, Elaborative Interrogation và chuẩn đề thi JLPT
 */

/**
 * Trải đều và giãn cách các câu hỏi có cùng từ đích (target.id) để không nằm sát cạnh nhau
 * Đồng thời ưu tiên các câu hỏi của từ yếu lên trước
 * 
 * @param {Array} questions - Danh sách câu hỏi
 * @returns {Array} Danh sách câu hỏi đã được sắp xếp giãn cách
 */
export function interleaveQuestionsByTarget(questions = []) {
  if (!questions || questions.length <= 1) return questions;

  // 1. Phân nhóm câu hỏi theo target.id
  const groupMap = new Map();
  for (const q of questions) {
    const tid = q.target?.id || q.id;
    if (!groupMap.has(tid)) {
      groupMap.set(tid, []);
    }
    groupMap.get(tid).push(q);
  }

  // 2. Chuyển thành danh sách các nhóm theo đúng thứ tự xuất hiện (không xáo trộn ngẫu nhiên nhóm)
  const groups = Array.from(groupMap.values());

  // Nếu mỗi nhóm chỉ có 1 câu hỏi, giữ nguyên 100% thứ tự ban đầu để đảm bảo tính đồng bộ & không nhảy câu
  let maxPerGroup = 0;
  for (const list of groups) {
    if (list.length > maxPerGroup) maxPerGroup = list.length;
  }
  if (maxPerGroup <= 1) {
    return questions;
  }

  // 3. Round-Robin rút dần từng câu hỏi từ mỗi nhóm để không 2 câu cùng từ nào nằm sát nhau
  const result = [];
  let remaining = true;

  while (remaining) {
    remaining = false;
    for (const group of groups) {
      if (group.length > 0) {
        result.push(group.shift());
        if (group.length > 0) {
          remaining = true;
        }
      }
    }
  }

  return result;
}

const hasKanji = (word) => /[\u4E00-\u9FFF]/.test(word || '');

// Hai từ trùng mặt chữ, cách đọc hoặc nghĩa thì không thể cùng là phương án của một câu hỏi
function isSameAnswer(a, b) {
  const meaningA = (a.meanings || []).join(';');
  return Boolean(
    (a.word && a.word === b.word) ||
    (a.reading && a.reading === b.reading) ||
    (meaningA && meaningA === (b.meanings || []).join(';'))
  );
}

/**
 * Lấy danh sách từ gây nhiễu (distractors) thông minh
 * Ưu tiên các từ cùng Unit, độ dài tương đồng và thuộc tính từ vựng gần gũi
 * 
 * @param {Object} targetWord - Từ đích cần kiểm tra
 * @param {Array} unitWords - Danh sách từ trong cùng Unit
 * @param {Array} allWords - Toàn bộ từ vựng của cấp độ
 * @param {number} count - Số lượng từ gây nhiễu cần lấy (mặc định 3)
 * @returns {Array} Mảng gồm `count` từ gây nhiễu
 */
export function getSmartDistractors(targetWord, unitWords = [], allWords = [], count = 3) {
  const targetId = targetWord.id;
  const targetLen = (targetWord.word || '').length;

  // 1. Ứng viên cùng Unit (loại trừ từ đích)
  const poolSameUnit = unitWords.filter(w => w.id !== targetId);

  // Sắp xếp ưu tiên độ dài tương đồng
  const sortedSameUnit = [...poolSameUnit].sort((a, b) => {
    const diffA = Math.abs((a.word || '').length - targetLen);
    const diffB = Math.abs((b.word || '').length - targetLen);
    if (diffA !== diffB) return diffA - diffB;
    return Math.random() - 0.5;
  });

  const selected = [];
  const selectedIds = new Set([targetId]);
  const isUsable = (w) => !selectedIds.has(w.id) && ![targetWord, ...selected].some(s => isSameAnswer(s, w));

  for (const w of sortedSameUnit) {
    if (selected.length >= count) break;
    if (isUsable(w)) {
      selected.push(w);
      selectedIds.add(w.id);
    }
  }

  // 2. Nếu cùng Unit không đủ (ví dụ Unit quá ít từ), lấy thêm từ allWords
  if (selected.length < count) {
    const poolAll = allWords.filter(w => !selectedIds.has(w.id));
    const sortedAll = [...poolAll].sort((a, b) => {
      const diffA = Math.abs((a.word || '').length - targetLen);
      const diffB = Math.abs((b.word || '').length - targetLen);
      if (diffA !== diffB) return diffA - diffB;
      return Math.random() - 0.5;
    });

    for (const w of sortedAll) {
      if (selected.length >= count) break;
      if (!isUsable(w)) continue;
      selected.push(w);
      selectedIds.add(w.id);
    }
  }

  return selected;
}

const JAPANESE_ONLY = /^[\u3041-\u3096\u30A1-\u30FA\u30FC\u4E00-\u9FFF々]+$/;

// Tách HTML thành từng <ruby> hoặc từng ký tự, kèm mặt chữ
function tokenizeHtml(html) {
  return (html.match(/<ruby>[\s\S]*?<\/ruby>|<[^>]+>|[\s\S]/g) || [])
    .filter(t => !/^<(?!ruby>)/.test(t))
    .map(t => ({
      html: t,
      text: t.startsWith('<ruby>') ? t.replace(/<r[tp]>[\s\S]*?<\/r[tp]>/g, '').replace(/<[^>]+>/g, '') : t
    }));
}

/**
 * Tách một mục đồng/trái nghĩa ("ガびっくりする、ガ驚く") thành các từ riêng, bỏ số thứ tự, trợ từ và ghi chú.
 * Phần không còn là một từ thuần (có ký hiệu, dấu gạch) bị loại.
 */
export function splitRelatedItem(item) {
  const parts = [[]];
  let depth = 0;
  for (const token of tokenizeHtml(item.rubyHtml || item.text || '')) {
    if (/[（(＜<｛「]/.test(token.text)) depth++;
    else if (/[）)＞>｝」]/.test(token.text)) depth = Math.max(0, depth - 1);
    else if (depth === 0) {
      if (/^[、，,]$/.test(token.text)) parts.push([]);
      else if (!/^[\s　。．①-⑨]$/.test(token.text)) parts[parts.length - 1].push(token);
    }
  }

  return parts.map(tokens => {
    const text = tokens.map(t => t.text).join('');
    // Trợ từ đứng đầu viết bằng katakana: "ヲ触る", "ガ／ヲ告げ口する"
    const marker = text.match(/^(?:[ガヲニトデ](?:／[ガヲニトデ])+|ヲ|[ガニトデ](?=[\u3041-\u3096\u4E00-\u9FFF]))/)?.[0] || '';
    const rest = tokens.slice(marker.length);
    return { text: rest.map(t => t.text).join(''), html: rest.map(t => t.html).join('') };
  }).filter(p => JAPANESE_ONLY.test(p.text));
}

// Nhóm hình thức cuối từ: để phương án nhiễu cùng dạng (động từ, tính từ, danh từ...) với đáp án
function getEndingType(word) {
  const last = word.slice(-1);
  if (last === 'な' || last === 'い') return last;
  if (/[うくぐすつぬぶむる]/.test(last)) return 'verb';
  if (/[\u4E00-\u9FFF々]/.test(last)) return 'kanji';
  if (/[\u30A1-\u30FA\u30FC]/.test(last)) return 'katakana';
  return 'kana';
}

const getRelatedWords = (word) => [...(word.related?.synonyms || []), ...(word.related?.antonyms || [])]
  .flatMap(splitRelatedItem);

/**
 * Câu hỏi đồng/trái nghĩa cho một mục liên quan; trả về null nếu không rút ra được đáp án một từ
 */
function buildRelationQuestion(target, item, isSynonym, allWords, idx, mode) {
  const headWord = (target.word || '').replace(/[(（].*?[)）]/g, '').replace(/[～~]/g, '').trim();
  // Đáp án chứa chính từ đang hỏi (用心 → 不用心) thì lộ ngay
  const answer = splitRelatedItem(item).find(p => !headWord || !p.text.includes(headWord));
  if (!answer) return null;

  const excluded = new Set([target.word, ...getRelatedWords(target).map(p => p.text)]);
  const ending = getEndingType(answer.text);
  const ranked = allWords
    .filter(w => w.id !== target.id && JAPANESE_ONLY.test(w.word) && !excluded.has(w.word))
    .filter(w => !isSameAnswer({ word: answer.text, reading: target.reading, meanings: target.meanings }, w))
    .map(w => ({
      w,
      score: (getEndingType(w.word) === ending ? 0 : 4) + Math.abs(w.word.length - answer.text.length) + Math.random()
    }))
    .sort((a, b) => a.score - b.score);

  const distractors = [];
  for (const { w } of ranked) {
    if (distractors.length >= 3) break;
    if (!distractors.some(d => isSameAnswer(d, w))) distractors.push(w);
  }

  const correctOption = {
    id: `correct_${target.id}_${idx}`,
    word: answer.text,
    wordHtml: answer.html,
    reading: '',
    meanings: [item.meaning || 'Từ đồng/trái nghĩa chính xác'],
    hanviet: '',
    isCorrect: true
  };
  const distractorOptions = distractors.map(d => ({
    id: `dist_${d.id}`,
    word: d.word,
    wordHtml: d.wordHtml || d.word,
    reading: d.reading || '',
    meanings: d.meanings || [],
    hanviet: d.hanviet || '',
    isCorrect: false
  }));

  return {
    id: `syn_ant_${target.id}_${idx}`,
    target,
    mode,
    relationType: isSynonym ? 'synonym' : 'antonym',
    relationLabel: isSynonym ? 'Từ đồng nghĩa (類義語)' : 'Từ trái nghĩa (対義語)',
    badge: isSynonym ? '類' : '対',
    correctAnswer: answer.text,
    // Phần giải thích hiện đầy đủ mục trong sách
    correctRubyHtml: formatRelatedRuby(item.rubyHtml || item.text, target.word, target.wordHtml, target.reading),
    correctOptionId: correctOption.id,
    relationMeaning: item.meaning || '',
    options: [correctOption, ...distractorOptions].sort(() => Math.random() - 0.5)
  };
}

/**
 * Sinh danh sách câu hỏi Điền từ vào Câu ví dụ (Cloze Sentence)
 * Khai thác tối đa toàn bộ câu ví dụ (w.examples) cho mỗi từ vựng
 */
export function buildClozeSentenceQuestions(unitWords, allWords, options = {}) {
  const { expandAllExamples = true } = options;

  const eligible = [];

  for (const w of unitWords) {
    if (!w.examples || w.examples.length === 0) continue;

    if (!expandAllExamples) {
      // Chế độ 1 câu ví dụ duy nhất cho mỗi từ (không lặp từ trong cùng 1 bài thi)
      const matches = [];
      for (let exIdx = 0; exIdx < w.examples.length; exIdx++) {
        const ex = w.examples[exIdx];
        const res = makeRubyCloze(ex.rubyHtml, ex.japanese, w.word, w.reading);
        if (res.hasMatch) {
          matches.push({ word: w, example: ex, clozeRes: res, exIdx, totalExamples: w.examples.length });
        }
      }

      if (matches.length > 0) {
        // Lấy câu ví dụ đầu tiên có match để bộ câu hỏi ổn định, không bị xáo trộn vị trí khi chuyển chế độ
        const chosen = matches[0];
        eligible.push(chosen);
      } else if (w.examples.length > 0) {
        const first = w.examples[0];
        const res = makeRubyCloze(first.rubyHtml, first.japanese, w.word, w.reading);
        eligible.push({ word: w, example: first, clozeRes: res, exIdx: 0, totalExamples: w.examples.length });
      }
    } else {
      // Chế độ Mở khóa toàn bộ câu ví dụ
      let addedForWord = 0;
      let fallbackFirst = null;

      for (let exIdx = 0; exIdx < w.examples.length; exIdx++) {
        const ex = w.examples[exIdx];
        const res = makeRubyCloze(ex.rubyHtml, ex.japanese, w.word, w.reading);

        if (exIdx === 0) {
          fallbackFirst = { word: w, example: ex, clozeRes: res, exIdx: 0, totalExamples: w.examples.length };
        }

        if (res.hasMatch) {
          eligible.push({ word: w, example: ex, clozeRes: res, exIdx, totalExamples: w.examples.length });
          addedForWord++;
        }
      }

      // Nếu không câu nào match, vẫn lấy câu đầu tiên làm fallback để không bỏ sót từ
      if (addedForWord === 0 && fallbackFirst) {
        eligible.push(fallbackFirst);
      }
    }
  }

  const questions = eligible.map(({ word: target, example, clozeRes, exIdx, totalExamples }) => {
    let clozeText = example.japanese || '';
    const cleanWord = (target.word || '').replace(/\(.*?\)/g, '').trim();

    if (cleanWord && clozeText.includes(cleanWord)) {
      clozeText = clozeText.split(cleanWord).join('【  ？  】');
    } else if (target.word && clozeText.includes(target.word)) {
      clozeText = clozeText.split(target.word).join('【  ？  】');
    } else if (target.reading && clozeText.includes(target.reading)) {
      clozeText = clozeText.split(target.reading).join('【  ？  】');
    } else {
      clozeText = clozeText + ' 【  ？  】';
    }

    const distractors = getSmartDistractors(target, unitWords, allWords, 3);
    const optionsList = [target, ...distractors].sort(() => Math.random() - 0.5);

    return {
      id: exIdx === 0 ? `sentence_${target.id}` : `sentence_${target.id}_${exIdx}`,
      type: 'sentence',
      target,
      example,
      exampleIndex: exIdx,
      totalExamplesForWord: totalExamples,
      clozeText,
      clozeRubyHtml: clozeRes.clozeRubyHtml,
      solvedRubyHtml: clozeRes.solvedRubyHtml,
      options: optionsList
    };
  });

  return interleaveQuestionsByTarget(questions);
}

/**
 * Sinh danh sách câu hỏi Điền từ vào Cụm từ đi kèm / Từ ghép / Thành ngữ (Collocation / Compound / Idiom)
 */
export function buildClozeCollocationQuestions(unitWords, allWords, options = {}) {
  const { strictPool = false, expandAllExamples = false } = options;
  const eligible = [];

  for (const w of unitWords) {
    const collocations = w.related?.collocations || [];
    const compounds = w.related?.compounds || [];
    const idioms = w.related?.idioms || [];
    const items = [...collocations, ...compounds, ...idioms];

    const matchedForWord = [];
    for (const item of items) {
      const text = item.text || '';
      if (!text) continue;

      const ruby = item.rubyHtml || item.text || '';
      let clozeRubyHtml = '';
      let solvedRubyHtml = '';
      let clozeText = text;
      let matched = false;

      // 1. Ký hiệu ― hoặc ＿
      if (/[―—＿]/.test(ruby) || /[―—＿]/.test(text)) {
        clozeRubyHtml = ruby.replace(/[―—＿]/g, '<span class="cloze animate-pulse">【 ？ 】</span>');
        solvedRubyHtml = ruby.replace(/[―—＿]/g, `<span class="cloze-solved">${w.wordHtml || w.word}</span>`);
        clozeText = text.replace(/[―—＿]/g, '【  ？  】');
        matched = true;
      } else {
        const res = makeRubyCloze(ruby, text, w.word, w.reading);
        if (res.hasMatch) {
          clozeRubyHtml = res.clozeRubyHtml;
          solvedRubyHtml = res.solvedRubyHtml;
          clozeText = text.includes(w.word) ? text.split(w.word).join('【  ？  】') : text + ' 【  ？  】';
          matched = true;
        }
      }

      if (matched) {
        matchedForWord.push({
          word: w,
          item,
          clozeRubyHtml,
          solvedRubyHtml,
          clozeText,
          originalText: item.text,
          rubyHtml: item.rubyHtml,
          meaning: item.meaning || w.meanings?.[0] || '',
          badge: item.badge || '連'
        });
      }
    }

    if (matchedForWord.length > 0) {
      if (!expandAllExamples) {
        // Mỗi từ lấy đúng 1 cụm liên ngữ đầu tiên để bộ câu hỏi ổn định, không bị xáo trộn vị trí
        const chosen = matchedForWord[0];
        eligible.push(chosen);
      } else {
        eligible.push(...matchedForWord);
      }
    }
  }

  // Nếu trong unit hiện tại không có cụm từ nào:
  // Nếu strictPool = true (chế độ lọc đã học): trả về rỗng không tự ý fallback allWords
  if (eligible.length === 0) {
    if (strictPool) return [];
    if (allWords.length > 0) {
      return buildClozeCollocationQuestions(allWords, allWords, options);
    }
  }

  const questions = eligible.map(({ word: target, item, clozeRubyHtml, solvedRubyHtml, clozeText, originalText, rubyHtml, meaning, badge }, idx) => {
    const distractors = getSmartDistractors(target, unitWords, allWords, 3);
    const optionsList = [target, ...distractors].sort(() => Math.random() - 0.5);

    return {
      id: `colloc_${target.id}_${idx}`,
      type: 'collocation',
      target,
      item,
      clozeRubyHtml,
      solvedRubyHtml,
      clozeText,
      originalText,
      rubyHtml,
      meaning,
      badge,
      options: optionsList
    };
  });

  return interleaveQuestionsByTarget(questions);
}

/**
 * Sinh danh sách câu hỏi Kết hợp Câu ví dụ & Cụm từ liên ngữ (Combined Cloze)
 */
export function buildCombinedClozeQuestions(unitWords, allWords, options = {}) {
  const sentenceQs = buildClozeSentenceQuestions(unitWords, allWords, options);
  const collocQs = buildClozeCollocationQuestions(unitWords, allWords, options);

  if (!options.expandAllExamples) {
    // Để tránh lặp cùng 1 từ vựng trong chế độ kết hợp:
    // Xen kẽ câu hỏi giữa sentence và collocation, mỗi từ xuất hiện đúng 1 lần
    const seenWords = new Set();
    const combined = [];
    const maxLen = Math.max(sentenceQs.length, collocQs.length);
    for (let i = 0; i < maxLen; i++) {
      if (i < sentenceQs.length && !seenWords.has(sentenceQs[i].target.id)) {
        combined.push(sentenceQs[i]);
        seenWords.add(sentenceQs[i].target.id);
      }
      if (i < collocQs.length && !seenWords.has(collocQs[i].target.id)) {
        combined.push(collocQs[i]);
        seenWords.add(collocQs[i].target.id);
      }
    }
    return interleaveQuestionsByTarget(combined);
  }

  const combined = [...sentenceQs, ...collocQs];
  return interleaveQuestionsByTarget(combined);
}

/**
 * Sinh danh sách câu hỏi Trắc nghiệm (QuizMode)
 * Hỗ trợ 5 chế độ:
 * - 'kanji_to_reading': Kanji -> Cách đọc Hiragana (JLPT Mondai 1)
 * - 'kanji_to_meaning': Từ vựng -> Nghĩa tiếng Việt (JLPT Mondai 2/3)
 * - 'meaning_to_kanji': Nghĩa tiếng Việt -> Từ vựng
 * - 'synonym_antonym': Đồng nghĩa / Trái nghĩa (JLPT Mondai 4)
 * - 'all_angles': Tổng hợp Đa chiều (Tất cả các góc hỏi cho từ đang học)
 */
export function buildQuizQuestions(unitWords, allWords, mode = 'kanji_to_meaning', options = {}) {
  if (!unitWords || unitWords.length === 0) return [];

  const { strictPool = false } = options;

  // =========================================================================
  // CHẾ ĐỘ 5: TỔNG HỢP ĐA CHIỀU (ALL ANGLES)
  // =========================================================================
  if (mode === 'all_angles') {
    const questions = [];
    const availableAngles = ['kanji_to_reading', 'kanji_to_meaning', 'meaning_to_kanji'];

    unitWords.forEach((target, idx) => {
      const syns = target.related?.synonyms || [];
      const ants = target.related?.antonyms || [];
      const relationItem = syns[0] || ants[0];
      const relationQuestion = idx % 4 === 3 && relationItem
        ? buildRelationQuestion(target, relationItem, Boolean(syns[0]), allWords, 'angle', 'all_angles')
        : null;

      // Luân phiên các góc hỏi cho từng từ để đảm bảo mỗi từ xuất hiện đúng 1 lần với góc hỏi đa dạng
      let angle = relationQuestion ? 'synonym_antonym' : availableAngles[idx % availableAngles.length];
      // Từ không có Kanji thì mặt chữ đã là cách đọc, hỏi nghĩa để không lộ đáp án
      if (angle === 'kanji_to_reading' && !hasKanji(target.word)) angle = 'kanji_to_meaning';

      if (angle === 'kanji_to_reading') {
        const dist = getSmartDistractors(target, unitWords, allWords, 3);
        questions.push({
          id: `quiz_${target.id}_angle_reading`,
          target,
          mode: 'all_angles',
          questionAngle: 'kanji_to_reading',
          options: [target, ...dist].sort(() => Math.random() - 0.5)
        });
      } else if (angle === 'meaning_to_kanji') {
        const dist = getSmartDistractors(target, unitWords, allWords, 3);
        questions.push({
          id: `quiz_${target.id}_angle_kanji`,
          target,
          mode: 'all_angles',
          questionAngle: 'meaning_to_kanji',
          options: [target, ...dist].sort(() => Math.random() - 0.5)
        });
      } else if (angle === 'synonym_antonym') {
        questions.push({ ...relationQuestion, questionAngle: 'synonym_antonym' });
      } else {
        // Mặc định kanji_to_meaning
        const dist = getSmartDistractors(target, unitWords, allWords, 3);
        questions.push({
          id: `quiz_${target.id}_angle_meaning`,
          target,
          mode: 'all_angles',
          questionAngle: 'kanji_to_meaning',
          options: [target, ...dist].sort(() => Math.random() - 0.5)
        });
      }
    });

    // Giữ nguyên thứ tự tuần tự của unitWords để câu hỏi đồng bộ hoàn toàn với các góc hỏi khác
    return questions;
  }

  // =========================================================================
  // CHẾ ĐỘ 4: ĐỒNG NGHĨA / TRÁI NGHĨA (SYNONYM / ANTONYM)
  // =========================================================================
  if (mode === 'synonym_antonym') {
    const pool = unitWords.length >= 4 ? unitWords : allWords;
    const questions = [];

    // Giữ nguyên thứ tự từ vựng của unitWords để không bị nhảy câu khi chuyển chế độ
    for (const target of pool) {
      for (const [items, isSynonym] of [[target.related?.synonyms, true], [target.related?.antonyms, false]]) {
        for (const item of items || []) {
          const question = buildRelationQuestion(target, item, isSynonym, allWords, questions.length, mode);
          if (question) questions.push(question);
        }
      }
    }

    if (questions.length === 0 && !strictPool && pool !== allWords) {
      return buildQuizQuestions(allWords, allWords, 'synonym_antonym', options);
    }
    return questions;
  }

  // =========================================================================
  // CHẾ ĐỘ 1, 2, 3: kanji_to_reading, kanji_to_meaning, meaning_to_kanji
  // =========================================================================
  const questions = [];

  for (const target of unitWords) {
    const distractors = getSmartDistractors(target, unitWords, allWords, 3);
    const optionsList = [target, ...distractors].sort(() => Math.random() - 0.5);

    // Từ không có Kanji thì mặt chữ đã là cách đọc: vẫn giữ đủ số câu của Unit nhưng chuyển sang hỏi nghĩa
    const angleOverride = mode === 'kanji_to_reading' && !hasKanji(target.word)
      ? { questionAngle: 'kanji_to_meaning' }
      : {};

    questions.push({
      id: `quiz_${target.id}`,
      target,
      mode,
      ...angleOverride,
      options: optionsList
    });
  }

  return interleaveQuestionsByTarget(questions);
}
