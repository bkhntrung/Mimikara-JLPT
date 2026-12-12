import React from 'react';
import {
  Layers,
  Eye,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Settings
} from 'lucide-react';
import VolumeControl from './VolumeControl';

export default function Header({
  currentLevel = 'N1',
  onSelectLevel,
  currentUnit,
  onSelectUnit,
  unitSummaries = [],
  studyMode,
  onSelectMode,
  furiganaMode,
  onToggleFurigana,
  onOpenSettings,
  onOpenStats,
  learnedCount,
  learningCount = 0,
  totalWordsCount
}) {
  const percentLearned = totalWordsCount > 0 ? Math.round((learnedCount / totalWordsCount) * 100) : 0;

  return (
    <header className="sticky top-0 z-40 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 transition-colors">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 gap-3">
          
          {/* Logo & Level Switcher & Unit Selector */}
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="flex items-center gap-2 font-japanese font-black text-lg text-indigo-600 dark:text-indigo-400 whitespace-nowrap shrink-0">
              <span className="text-2xl">🎴</span>
              <span className="hidden xl:inline tracking-tight whitespace-nowrap">耳から覚える</span>
            </div>

            {/* Level Selector Pills: N3, N2, N1 */}
            <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700">
              {['N3', 'N2', 'N1'].map(lvl => (
                <button
                  key={lvl}
                  onClick={() => onSelectLevel(lvl)}
                  className={`px-2.5 py-1 text-xs font-bold rounded-md transition-all ${
                    currentLevel === lvl
                      ? lvl === 'N1'
                        ? 'bg-rose-600 text-white shadow-sm'
                        : lvl === 'N2'
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'bg-emerald-600 text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>

            {/* Unit Dropdown */}
            <div className="relative">
              <select
                value={currentUnit}
                onChange={(e) => onSelectUnit(Number(e.target.value))}
                className="bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-sm font-semibold rounded-lg px-2.5 py-1.5 pr-7 border border-slate-200 dark:border-slate-700 hover:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer transition-all"
              >
                <option value={0}>🌟 Tất cả {unitSummaries.length} Unit ({totalWordsCount} từ)</option>
                {unitSummaries.map((u) => (
                  <option key={u.unit} value={u.unit}>
                    Unit {u.unit < 10 ? `0${u.unit}` : u.unit} ({u.words} từ)
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Mode Switcher Pills */}
          <nav className="hidden md:flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl border border-slate-200/60 dark:border-slate-700/60 whitespace-nowrap shrink-0">
            <button
              onClick={() => onSelectMode('flashcard')}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap transition-all ${
                studyMode === 'flashcard'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Layers className="w-3.5 h-3.5 shrink-0" />
              <span>Flashcard</span>
            </button>

            <button
              onClick={() => onSelectMode('exercise')}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap transition-all ${
                studyMode === 'exercise'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>Bài tập</span>
            </button>

            <button
              onClick={() => onSelectMode('dictionary')}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap transition-all ${
                studyMode === 'dictionary'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5 shrink-0" />
              <span>Sổ từ vựng</span>
            </button>
          </nav>

          {/* Quick Toolbar */}
          <div className="flex items-center gap-1.5 shrink-0 whitespace-nowrap">
            
            {/* Furigana Mode Toggle Button */}
            <button
              onClick={onToggleFurigana}
              title={`Furigana: ${furiganaMode === 'show' ? 'Hiện' : furiganaMode === 'hover' ? 'Rê chuột hiện' : 'Ẩn'}`}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Eye className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
              <span className="hidden sm:inline font-mono whitespace-nowrap">
                {furiganaMode === 'show' ? 'Furi: Bật' : furiganaMode === 'hover' ? 'Furi: Hover' : 'Furi: Tắt'}
              </span>
            </button>

            {/* Stats Button */}
            <button
              onClick={onOpenStats}
              title={`Đã thuộc ${learnedCount}/${totalWordsCount} từ (${percentLearned}%), đang học ${learningCount} từ - Bấm xem thống kê`}
              className="relative px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <BarChart3 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span className="hidden sm:inline font-semibold whitespace-nowrap">
                {learnedCount} thuộc · {learningCount} đang học
              </span>
              <span className="sm:hidden font-semibold whitespace-nowrap">
                {learnedCount} thuộc
              </span>
            </button>

            <VolumeControl />

            {/* Settings Button */}
            <button
              onClick={onOpenSettings}
              title="Cài đặt: tốc độ đọc, giao diện, sao lưu, đặt lại tiến độ"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:border-indigo-400 transition-all"
            >
              <Settings className="w-4 h-4" />
            </button>

          </div>

        </div>

        {/* Mobile Navigation bar */}
        <div className="flex md:hidden items-center justify-around py-2 border-t border-slate-100 dark:border-slate-800/60">
          <button
            onClick={() => onSelectMode('flashcard')}
            className={`flex flex-col items-center gap-1 text-xs font-semibold ${
              studyMode === 'flashcard' ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-500'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>Thẻ</span>
          </button>
          <button
            onClick={() => onSelectMode('exercise')}
            className={`flex flex-col items-center gap-1 text-xs font-semibold ${
              studyMode === 'exercise' ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-500'
            }`}
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>Bài tập</span>
          </button>
          <button
            onClick={() => onSelectMode('dictionary')}
            className={`flex flex-col items-center gap-1 text-xs font-semibold ${
              studyMode === 'dictionary' ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-500'
            }`}
          >
            <BookOpen className="w-4 h-4" />
            <span>Sổ từ vựng</span>
          </button>
        </div>

      </div>
    </header>
  );
}
