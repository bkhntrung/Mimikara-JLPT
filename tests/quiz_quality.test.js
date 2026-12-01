import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildQuizQuestions } from '../src/utils/quizHelper.js';

const LEVELS = ['n1', 'n2', 'n3'].map(level => [
  level, JSON.parse(fs.readFileSync(`src/data/mimikara_${level}.json`, 'utf8')).vocabulary
]);
const hasKanji = (word) => /[\u4E00-\u9FFF]/.test(word);

// Duyệt mọi câu hỏi của mọi Unit
function forEachQuestion(mode, check) {
  for (const [level, words] of LEVELS) {
    for (const unit of new Set(words.map(w => w.unit))) {
      const unitWords = words.filter(w => w.unit === unit);
      const questions = buildQuizQuestions(unitWords, words, mode);
      assert.equal(questions.length, unitWords.length, `${level} unit ${unit} phải đủ số câu`);
      questions.forEach(q => check(q, `${level} unit ${unit} ${q.target.word}`));
    }
  }
}

describe('Chất lượng câu hỏi trắc nghiệm', () => {
  for (const mode of ['kanji_to_reading', 'all_angles']) {
    test(`${mode}: không hỏi cách đọc của từ không có Kanji`, () => {
      forEachQuestion(mode, (q, label) => {
        const angle = q.questionAngle || q.mode;
        if (angle === 'kanji_to_reading') assert.ok(hasKanji(q.target.word), label);
      });
    });
  }

  for (const mode of ['kanji_to_reading', 'kanji_to_meaning', 'meaning_to_kanji']) {
    test(`${mode}: 4 phương án không trùng cách đọc, mặt chữ hoặc nghĩa`, () => {
      forEachQuestion(mode, (q, label) => {
        assert.equal(q.options.length, 4, label);
        for (const key of [o => o.word, o => o.reading, o => o.meanings.join(';')]) {
          assert.equal(new Set(q.options.map(key)).size, 4, label);
        }
      });
    });
  }
});
