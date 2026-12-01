import React from 'react';

// direction: dạng câu hỏi của QuizMode; 'cloze' do ClozeQuiz đảm nhận
export const EXERCISE_TYPES = [
  { id: 'reading', label: 'Cách đọc', direction: 'kanji_to_reading', title: 'Chọn cách đọc của từ (JLPT Mondai 1)' },
  { id: 'meaning', label: 'Nghĩa', direction: 'kanji_to_meaning', title: 'Chọn nghĩa tiếng Việt của từ' },
  { id: 'cloze', label: 'Điền câu', direction: null, title: 'Điền từ vào câu ví dụ và cụm từ' },
  { id: 'synonym', label: 'Đồng/Trái nghĩa', direction: 'synonym_antonym', title: 'Chọn từ đồng nghĩa hoặc trái nghĩa (JLPT Mondai 4)' },
  { id: 'mixed', label: 'Trộn', direction: 'all_angles', title: 'Trộn cách đọc, nghĩa, tìm từ theo nghĩa và đồng/trái nghĩa' }
];

export default function ExerciseTabs({ type, onChange }) {
  return (
    <div className="w-full max-w-2xl mx-auto mb-4 flex flex-wrap items-center justify-center gap-1 p-1 rounded-xl bg-slate-200/80 dark:bg-slate-800/80 border border-slate-300/60 dark:border-slate-700/60">
      {EXERCISE_TYPES.map(item => (
        <button
          key={item.id}
          onClick={() => onChange(item.id)}
          title={item.title}
          aria-pressed={type === item.id}
          className={`px-3.5 py-1.5 rounded-lg text-sm font-semibold transition-colors ${
            type === item.id
              ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm'
              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
