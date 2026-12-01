import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildQuizQuestions, splitRelatedItem } from '../src/utils/quizHelper.js';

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

  test('splitRelatedItem: tách từng từ, bỏ trợ từ, số thứ tự và ghi chú', () => {
    const split = (text) => splitRelatedItem({ text }).map(p => p.text);
    assert.deepEqual(split('ガびっくりする、ガ驚く'), ['びっくりする', '驚く']);
    assert.deepEqual(split('①②ヲ触る'), ['触る']);
    assert.deepEqual(split('ガ／ヲ告げ口　（を）する'), ['告げ口する']);
    assert.deepEqual(split('デフレ（デフレーション）'), ['デフレ']);
    assert.deepEqual(split('ガス、ニュース、ヲ消す'), ['ガス', 'ニュース', '消す']);
    assert.deepEqual(split('無＿'), []);
    assert.deepEqual(splitRelatedItem({ text: '人、人物', rubyHtml: '<ruby>人<rp>（</rp><rt>ひと</rt><rp>）</rp></ruby>、<ruby>人物<rp>（</rp><rt>じんぶつ</rt><rp>）</rp></ruby>' })[1].html, '<ruby>人物<rp>（</rp><rt>じんぶつ</rt><rp>）</rp></ruby>');
  });

  test('Đồng/Trái nghĩa: 4 phương án đều là một từ thuần, chỉ một đáp án đúng', () => {
    const single = /^[\u3041-\u3096\u30A1-\u30FA\u30FC\u4E00-\u9FFF々]+$/;
    let total = 0;
    for (const [level, words] of LEVELS) {
      for (const unit of new Set(words.map(w => w.unit))) {
        for (const q of buildQuizQuestions(words.filter(w => w.unit === unit), words, 'synonym_antonym')) {
          total++;
          const label = `${level} unit ${unit} ${q.target.word} -> ${q.correctAnswer}`;
          assert.equal(new Set(q.options.map(o => o.word)).size, 4, label);
          assert.ok(q.options.every(o => single.test(o.word)), label);
          assert.equal(q.options.filter(o => o.isCorrect).length, 1, label);
          const related = new Set([...q.target.related.synonyms, ...q.target.related.antonyms].flatMap(splitRelatedItem).map(p => p.text));
          for (const o of q.options) {
            if (!o.isCorrect) assert.ok(!related.has(o.word) && o.word !== q.target.word, label);
          }
        }
      }
    }
    assert.ok(total > 1400, `chỉ còn ${total} câu`);
  });
});
