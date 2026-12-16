import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Volume2,
  RotateCw,
  Star,
  ChevronLeft,
  ChevronRight,
  Shuffle,
  Sparkles,
  Lightbulb,
  BookOpen,
  Type,
  VolumeX,
  Check,
  BrainCircuit,
  Trophy,
  RotateCcw,
  CheckCircle2
} from 'lucide-react';
import { clipFor, playClip, stopSpeech } from '../utils/audio';
import { 
  previewNextIntervals,
  isMastered,
  formatIntervalLabel,
  formatCountdownMMSS
} from '../utils/srs';
import { formatRelatedRuby, makeRubyCloze, formatExampleMeaning } from '../utils/text';

/**
 * Trích xuất câu khuyết ngữ cảnh (Cloze Deletion) từ ví dụ của từ vựng
 * Theo nguyên tắc Active Recall & Minimum Information của chuyên gia nhận thức học
 * Sử dụng makeRubyCloze để bảo toàn 100% Furigana của các chữ Hán xung quanh
 */
function getClozeData(word) {
  if (!word) return null;

  const examples = word.examples || [];
  const cleanWord = (word.word || '').replace(/\(.*?\)/g, '').trim();

  if (examples.length === 0) {
    return {
      example: null,
      clozeRubyHtml: '<span class="cloze animate-pulse">【 ？ 】</span>',
      solvedRubyHtml: `<span class="cloze-solved">${word.wordHtml || word.word}</span>`,
      targetHtml: word.wordHtml || word.word,
      target: cleanWord || word.word,
      situation: word.meanings?.[0] || 'Từ vựng tiếng Nhật',
      hasSentence: false
    };
  }

  // Tìm ví dụ khớp từ vựng qua makeRubyCloze
  for (const ex of examples) {
    const res = makeRubyCloze(ex.rubyHtml, ex.japanese, word.word, word.reading);
    if (res.hasMatch) {
      return {
        example: ex,
        clozeRubyHtml: res.clozeRubyHtml,
        solvedRubyHtml: res.solvedRubyHtml,
        targetHtml: res.targetHtml,
        target: cleanWord || word.word,
        situation: ex.meaning,
        hasSentence: true
      };
    }
  }

  // Dự phòng: Lấy câu ví dụ đầu tiên
  const first = examples[0];
  const fallbackRes = makeRubyCloze(first.rubyHtml, first.japanese, word.word, word.reading);
  return {
    example: first,
    clozeRubyHtml: fallbackRes.clozeRubyHtml,
    solvedRubyHtml: fallbackRes.solvedRubyHtml,
    targetHtml: fallbackRes.targetHtml,
    target: cleanWord || word.word,
    situation: first.meaning,
    hasSentence: true
  };
}

const CARD_MODES = ['auto', 'context', 'vocab'];
// Từ độ bền này (ngày) trở lên, kiểu thẻ Tự động chuyển từ nhận diện mặt chữ sang nhớ từ trong câu
const CONTEXT_STABILITY = 7;

export default function FlashcardDeck({
  words,
  currentIndex,
  onNavigate,
  onRateSRS,
  srsRecords,
  starredSet,
  onToggleStar,
  furiganaMode,
  soundSpeed,
  isFlipped,
  onToggleFlip,
  speakFrontRef,
  scrollCardRef,
  onShuffle,
  isShuffled = false,
  isSessionCompleted = false,
  onRestartSession,
  onSwitchToQuiz,
  onUndo,
  canUndo = false,
  activeDueWord = null,
  activeDueEntry = null,
  pendingLearningList = [],
  heldDueList = [],
  dueReviewCount = 0,
  newTodayCount = 0,
  onStartDueReview,
  onDeferDue,
  onReviewScheduledNow
}) {
  // Kiểu thẻ: 'auto' (theo độ chắc của từ), 'context' (Thẻ Ngữ Cảnh) hoặc 'vocab' (Thẻ Chữ Hán)
  const [cardMode, setCardMode] = useState(() => {
    const saved = localStorage.getItem('mimikara_card_mode_v2');
    return CARD_MODES.includes(saved) ? saved : 'auto';
  });

  // Tự động phát âm thanh khi lật thẻ (Dual Coding Principle)
  const [autoPlayAudio, setAutoPlayAudio] = useState(() => {
    return localStorage.getItem('mimikara_auto_audio') !== 'false';
  });

  const [showHint, setShowHint] = useState(false);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [isRatingPending, setIsRatingPending] = useState(false);

  const handleRate = (rating) => {
    if (isRatingPending || !currentWord) return;
    setIsRatingPending(true);
    onRateSRS(currentWord.id, rating);
    setTimeout(() => {
      setIsRatingPending(false);
    }, 300);
  };

  const currentWord = activeDueWord || words[currentIndex];

  // Lưu lựa chọn cardMode & autoPlayAudio
  useEffect(() => {
    localStorage.setItem('mimikara_card_mode_v2', cardMode);
  }, [cardMode]);

  useEffect(() => {
    localStorage.setItem('mimikara_auto_audio', autoPlayAudio);
  }, [autoPlayAudio]);

  // Reset hint khi đổi từ
  useEffect(() => {
    setShowHint(false);
  }, [currentIndex, currentWord?.id]);

  // Refs lưu trữ trạng thái lật và ID của từ ở lần render trước đó
  const prevFlippedRef = useRef(isFlipped);
  const prevWordIdRef = useRef(currentWord?.id);

  // Tự động phát âm thanh CHỈ KHI lật từ mặt trước sang mặt sau của CÙNG MỘT TỪ
  // Tuyệt đối không phát âm thanh khi chuyển sang từ mới để tránh làm lộ đáp án!
  useEffect(() => {
    const isSameWord = prevWordIdRef.current === currentWord?.id;
    const wasFlippedToBack = !prevFlippedRef.current && isFlipped;

    // Lưu lại trạng thái hiện tại cho lần render tiếp theo
    prevFlippedRef.current = isFlipped;
    prevWordIdRef.current = currentWord?.id;

    // 1. Khi chuyển sang từ khác: Ngắt ngay lập tức mọi âm thanh đang đọc của từ cũ
    if (!isSameWord) {
      stopSpeech();
      return;
    }

    // 2. Khi lật ngược lại từ mặt sau về mặt trước: Dừng âm thanh đang đọc
    if (!isFlipped) {
      stopSpeech();
      return;
    }

    // 3. Chỉ tự động phát âm khi người dùng THỰC SỰ LẬT từ trước ra sau của CÙNG MỘT TỪ
    if (wasFlippedToBack && autoPlayAudio && currentWord) {
      playClip(clipFor(currentWord), soundSpeed);
    }
  }, [isFlipped, currentWord?.id, autoPlayAudio, soundSpeed]);

  // Dọn dẹp âm thanh khi component unmount
  useEffect(() => {
    return () => {
      stopSpeech();
    };
  }, []);

  // Phím tắt C để đổi chế độ thẻ, H để bật gợi ý
  useEffect(() => {
    const handleDeckKeys = (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      // Ctrl+C, Cmd+C... thuộc về trình duyệt (copy chữ trên thẻ)
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key === 'c' || e.key === 'C') {
        e.preventDefault();
        setCardMode(prev => CARD_MODES[(CARD_MODES.indexOf(prev) + 1) % CARD_MODES.length]);
      } else if (e.key === 'h' || e.key === 'H') {
        e.preventDefault();
        setShowHint(prev => !prev);
      }
    };
    window.addEventListener('keydown', handleDeckKeys);
    return () => window.removeEventListener('keydown', handleDeckKeys);
  }, []);

  // Đổi mặt thẻ hoặc đổi từ thì bỏ vùng đang quét, tránh còn bôi chữ trên mặt đã ẩn
  useEffect(() => {
    window.getSelection()?.removeAllRanges();
  }, [isFlipped, currentWord?.id]);

  // Đổi từ thì mặt sau cuộn về đầu ngay (không cuộn mượt)
  const backRef = useRef(null);
  useEffect(() => {
    if (backRef.current) backRef.current.scrollTop = 0;
  }, [currentWord]); // theo object: các cấp độ có thể trùng id

  // Vừa quét chữ để copy thì không lật thẻ
  const handleCardClick = () => {
    if (window.getSelection()?.toString()) return;
    onToggleFlip();
  };

  const isStarred = starredSet.has(currentWord?.id);
  const srsInfo = srsRecords[currentWord?.id];
  const srsStage = srsInfo?.stage || 'new';

  const intervalsPreview = useMemo(() => {
    return previewNextIntervals(srsInfo, new Date(), { wordId: currentWord?.id });
  }, [srsInfo, currentWord?.id]);

  // Từ đã học thì mặt trước Thẻ Chữ Hán không lộ cách đọc và Hán Việt, trừ khi bấm gợi ý
  const showFrontReading = srsStage === 'new' || showHint;

  const activeCardMode = cardMode !== 'auto'
    ? cardMode
    : (srsInfo?.state === 'review' && srsInfo.stability >= CONTEXT_STABILITY ? 'context' : 'vocab');

  const clozeData = useMemo(() => getClozeData(currentWord), [currentWord]);

  if (!currentWord) {
    return (
      <div className="flex flex-col items-center justify-center p-12 text-center text-slate-500">
        <Sparkles className="w-12 h-12 text-indigo-400 mb-3 animate-pulse" />
        <p className="text-lg font-medium">Không tìm thấy từ vựng nào trong danh sách này.</p>
      </div>
    );
  }

  const handleSpeak = (text, e) => {
    if (e) e.stopPropagation();
    setIsPlayingAudio(true);
    playClip(clipFor(currentWord, text), soundSpeed);
    setTimeout(() => setIsPlayingAudio(false), 1200);
  };

  // Phím A đọc từ, phím Enter đọc câu ví dụ mà sách có đọc (không có thì im lặng)
  if (speakFrontRef) {
    speakFrontRef.current = (kind) => {
      if (kind === 'word') return handleSpeak(currentWord.word);
      const spoken = currentWord.examples?.find(ex => clipFor(currentWord, ex.japanese));
      if (spoken) handleSpeak(spoken.japanese);
    };
  }

  // Phím ↑/↓ cuộn mặt sau của thẻ, mỗi lần 1/3 chiều cao khung
  if (scrollCardRef) {
    scrollCardRef.current = (dir) => {
      const el = backRef.current;
      if (!isFlipped) return; // mặt trước đang hiện: không cuộn ngầm mặt sau
      if (el) el.scrollBy({ top: dir * Math.round(el.clientHeight / 3), behavior: 'smooth' });
    };
  }

  const getSRSBadge = () => {
    if (srsStage === 'new') {
      return <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400">Từ mới</span>;
    }
    if (isMastered(srsInfo)) {
      return <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300">Đã thuộc</span>;
    }
    if (srsInfo.state === 'review') {
      return <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-sky-100 text-sky-700 dark:bg-sky-900/50 dark:text-sky-300">Đang ôn</span>;
    }
    return <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300">Đang học</span>;
  };

  const furiganaClass = furiganaMode === 'hide' 
    ? 'furigana-hide' 
    : furiganaMode === 'hover' 
      ? 'furigana-hover' 
      : '';

  const related = currentWord.related || {};
  const hasRelated = 
    (related.compounds?.length || 0) +
    (related.collocations?.length || 0) +
    (related.synonyms?.length || 0) +
    (related.antonyms?.length || 0) +
    (related.relatedWords?.length || 0) +
    (related.idioms?.length || 0) +
    (related.notes?.length || 0) > 0;

  const dueReviewBanner = (dueReviewCount > 0 || newTodayCount > 0) && !activeDueWord && onStartDueReview && (
    <div
      data-testid="due-review-banner"
      className="w-full mb-3 px-4 py-2.5 rounded-2xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800/70 flex flex-wrap items-center justify-between gap-2 text-sm text-indigo-800 dark:text-indigo-200 shadow-sm animate-fadeIn"
    >
      <span>
        Hôm nay: <strong>{dueReviewCount} từ ôn lại</strong> · <strong>{newTodayCount} từ mới</strong>
      </span>
      <button
        onClick={onStartDueReview}
        className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm shadow-sm transition-all active:scale-95"
      >
        Học hôm nay
      </button>
    </div>
  );

  if (isSessionCompleted && words.length > 0 && !activeDueWord) {
    return (
      <div className="w-full max-w-xl mx-auto p-6 sm:p-8 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xl text-center space-y-6 animate-fadeIn my-auto">
        <div className="w-20 h-20 mx-auto rounded-3xl bg-gradient-to-tr from-amber-400 to-orange-500 flex items-center justify-center text-white shadow-lg shadow-orange-500/30">
          <Trophy className="w-10 h-10" />
        </div>
        <div className="space-y-2">
          <h2 className="text-2xl font-bold text-slate-800 dark:text-slate-100">
            🎉 Hoàn thành phiên ôn tập!
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Bạn đã ôn tập xong toàn bộ <b>{words.length} từ</b> trong phiên học này. Chu kỳ ghi nhớ đã được cập nhật thành công!
          </p>
        </div>

        {dueReviewBanner}

        {pendingLearningList.length > 0 && (
          <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
            <span>
              ⏳ Đang chờ đến hạn ôn lại ({pendingLearningList.length} thẻ): <strong>{pendingLearningList[0].wordText}</strong> ({formatCountdownMMSS(pendingLearningList[0].remainingSeconds)})
            </span>
            {onReviewScheduledNow && (
              <button
                onClick={() => onReviewScheduledNow(pendingLearningList[0].wordId)}
                className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold"
              >
                Ôn ngay
              </button>
            )}
          </div>
        )}

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          {onUndo && canUndo && (
            <button
              onClick={onUndo}
              className="w-full sm:w-auto flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700 hover:bg-amber-100 dark:hover:bg-amber-900/60 text-amber-800 dark:text-amber-200 font-semibold text-sm shadow-md active:scale-95 transition-all"
            >
              <RotateCcw className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <span>Hoàn tác câu vừa rồi (Z)</span>
            </button>
          )}
          {onRestartSession && (
            <button
              onClick={onRestartSession}
              className="w-full sm:w-auto flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm shadow-md shadow-indigo-500/25 active:scale-95 transition-all"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Ôn lại từ đầu</span>
            </button>
          )}
          {onSwitchToQuiz && (
            <button
              onClick={onSwitchToQuiz}
              className="w-full sm:w-auto flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-sm transition-all"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-500" />
              <span>Làm bài Trắc nghiệm</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-4xl mx-auto flex flex-col items-center">
      
      {/* Top Deck Controls: Unit Badge + Perspective Switcher + Shuffle + Star */}
      <div className="w-full flex flex-wrap items-center justify-between gap-2 mb-3 px-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
        
        {/* Left: Unit & SRS */}
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <span className="bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 px-2.5 py-1 rounded-md border border-indigo-200/60 dark:border-indigo-800/60">
            Unit {currentWord.unit} • #{currentWord.id}
          </span>
          {getSRSBadge()}
          {srsInfo?.isLeech && (
            <span 
              className="px-2 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-700 dark:bg-rose-900/60 dark:text-rose-200 border border-rose-300 dark:border-rose-800 animate-pulse flex items-center gap-1"
              title={`Thẻ hay quên (Lapses >= 4 lần: ${srsInfo.lapses}) - Cần chú ý đặc biệt!`}
            >
              ⚠️ Hay quên ({srsInfo.lapses} lần)
            </span>
          )}
          {heldDueList.length > 0 && !activeDueWord && onReviewScheduledNow && (
            <button
              data-testid="held-due-banner"
              onClick={() => onReviewScheduledNow(heldDueList[0].wordId)}
              title={`"${heldDueList[0].wordText}" đã đến hạn, sẽ hiện sau khi bạn học xong thẻ này - Bấm để ôn ngay`}
              className="px-2 py-0.5 rounded-full bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-200 hover:bg-rose-100 dark:hover:bg-rose-900/60 transition-colors animate-pulse"
            >
              ⏰ {heldDueList.length} thẻ đến hạn · hiện sau thẻ này
            </button>
          )}
          {pendingLearningList.length > 0 && !activeDueWord && onReviewScheduledNow && (
            <button
              data-testid="intraday-countdown-banner"
              onClick={() => onReviewScheduledNow(pendingLearningList[0].wordId)}
              title={`"${pendingLearningList[0].wordText}" hiện ở thẻ kế tiếp khi hết giờ - Bấm để ôn ngay`}
              className="px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/60 transition-colors"
            >
              ⏳ {pendingLearningList.length} thẻ chờ{' '}
              <span data-testid="intraday-countdown-timer" className="font-mono">
                {formatCountdownMMSS(pendingLearningList[0].remainingSeconds)}
              </span>
            </button>
          )}
        </div>

        {/* Center: Card Mode Switcher (Active Recall / Context vs Kanji Focus) */}
        <div className="flex items-center bg-slate-200/80 dark:bg-slate-800/80 p-0.5 rounded-xl border border-slate-300/60 dark:border-slate-700/60 shadow-inner">
          <button
            onClick={() => setCardMode('auto')}
            title="Tự động: từ mới hỏi mặt chữ, từ đã chắc hỏi trong câu (Phím C)"
            className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold transition-all ${
              cardMode === 'auto'
                ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm'
                : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
            }`}
          >
            <span>Tự động</span>
          </button>

          <button
            onClick={() => setCardMode('context')}
            title="Thẻ Ngữ Cảnh (Cloze Deletion) - Ép truy hồi chủ động từ tình huống thực tế (Phím C)"
            className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold transition-all ${
              cardMode === 'context'
                ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm'
                : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
            }`}
          >
            <BrainCircuit className="w-3.5 h-3.5" />
            <span>Thẻ Ngữ Cảnh</span>
            <span className="text-xs px-1 rounded bg-indigo-50 dark:bg-indigo-950 text-indigo-500 font-mono">C</span>
          </button>

          <button
            onClick={() => setCardMode('vocab')}
            title="Thẻ Chữ Hán & Từ Vựng - Tập trung nhận diện mặt chữ Kanji lớn (Phím C)"
            className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold transition-all ${
              cardMode === 'vocab'
                ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm'
                : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
            }`}
          >
            <Type className="w-3.5 h-3.5" />
            <span>Thẻ Chữ Hán</span>
            <span className="text-xs px-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 font-mono">C</span>
          </button>
        </div>

        {/* Right: Auto Sound + Shuffle + Counter + Star */}
        <div className="flex items-center gap-2">
          
          {/* Toggle Auto Audio on Flip */}
          <button
            onClick={() => setAutoPlayAudio(prev => !prev)}
            title={autoPlayAudio ? "Tự động phát âm khi lật thẻ: ĐANG BẬT" : "Tự động phát âm khi lật thẻ: ĐANG TẮT"}
            className={`flex items-center gap-1 px-2 py-1 rounded-lg border text-xs font-medium transition-all ${
              autoPlayAudio 
                ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border-indigo-200 dark:border-indigo-800' 
                : 'text-slate-400 hover:text-slate-600 border-transparent hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {autoPlayAudio ? <Volume2 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span className="hidden md:inline">Tự phát âm</span>
          </button>

          <button
            onClick={onShuffle}
            title={isShuffled ? 'Đang trộn ngẫu nhiên - Bấm để về thứ tự sách' : 'Trộn ngẫu nhiên thứ tự từ vựng'}
            aria-pressed={isShuffled}
            className={`flex items-center gap-1 px-2 py-1 rounded-lg transition-colors ${
              isShuffled
                ? 'bg-indigo-600 text-white'
                : 'text-slate-500 hover:text-indigo-600 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Shuffle className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Trộn thẻ</span>
          </button>

          {onUndo && (
            <button
              onClick={onUndo}
              disabled={!canUndo}
              title="Hoàn tác thao tác vừa rồi (Ctrl+Z hoặc Z)"
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
                canUndo
                  ? 'text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 border border-indigo-200/60 dark:border-indigo-800/60 shadow-sm active:scale-95'
                  : 'text-slate-400 dark:text-slate-600 opacity-40 cursor-not-allowed border border-transparent'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Hoàn tác</span>
              <span className="text-xs px-1 rounded bg-slate-200/60 dark:bg-slate-800 text-slate-500 font-mono">Z</span>
            </button>
          )}

          <span className="font-mono">{currentIndex + 1} / {words.length}</span>

          <button
            onClick={() => onToggleStar(currentWord.id)}
            title={isStarred ? "Bỏ lưu yêu thích (S)" : "Lưu vào từ yêu thích (S)"}
            className={`p-1.5 rounded-lg transition-colors ${
              isStarred 
                ? 'text-amber-500 bg-amber-50 dark:bg-amber-950/40' 
                : 'text-slate-400 hover:text-amber-500 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Star className={`w-4 h-4 ${isStarred ? 'fill-current' : ''}`} />
          </button>
        </div>

      </div>

      {/* Thanh thông báo thẻ ĐẾN HẠN ÔN LẠI NGẮN HẠN (1 phút / 6 phút / 10 phút), hiện ở lần chuyển thẻ kế tiếp */}
      {activeDueWord && (
        <div
          data-testid="intraday-due-banner"
          className="w-full mb-3 px-4 py-3 rounded-2xl bg-orange-100 dark:bg-orange-950 border border-orange-300 dark:border-orange-800 text-orange-900 dark:text-orange-200 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm font-bold shadow-lg shadow-orange-500/20 animate-fadeIn"
        >
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2.5 py-0.5 rounded-lg bg-orange-200 dark:bg-orange-900 font-mono text-xs">
              {srsStage === 'new'
                ? '🌱 TỪ MỚI HÔM NAY'
                : `⏰ ĐẾN HẠN ÔN LẠI (${activeDueEntry?.intervalLabel || formatIntervalLabel(srsInfo?.interval)})`}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-orange-200 dark:bg-orange-900 text-xs">
              Còn {dueReviewCount} ôn lại · {newTodayCount} từ mới
            </span>
          </div>
          {onDeferDue && (
            <button
              onClick={onDeferDue}
              className="px-3 py-1 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold transition-all active:scale-95"
            >
              Để sau
            </button>
          )}
        </div>
      )}

      {dueReviewBanner}

      {/* 3D Flashcard Container */}
      <div 
        className="w-full min-h-[520px] sm:min-h-[540px] perspective-1000 cursor-pointer"
        onClick={handleCardClick}
      >
        <div 
          className={`relative w-full h-full min-h-[520px] sm:min-h-[540px] duration-500 transform-style-3d transition-transform ${
            isFlipped ? 'rotate-y-180' : ''
          }`}
        >
          {/* ================= CARD FRONT ================= */}
          <div className={`${isFlipped ? 'select-none ' : ''}absolute inset-0 w-full h-full backface-hidden bg-white dark:bg-slate-900 rounded-3xl shadow-xl border border-slate-200/80 dark:border-slate-800/80 p-6 sm:p-8 flex flex-col justify-between overflow-hidden group hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors`}>
            
            {/* Front Top Row */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold tracking-wider uppercase text-slate-400 dark:text-slate-500">
                  Thẻ số #{currentWord.id}
                </span>
                {activeCardMode === 'context' ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-indigo-50 dark:bg-indigo-950/80 text-indigo-600 dark:text-indigo-400 border border-indigo-200/60 dark:border-indigo-800/60">
                    <BrainCircuit className="w-3 h-3" />
                    <span>TRUY HỒI NGỮ CẢNH (CLOZE)</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                    <Type className="w-3 h-3" />
                    <span>NHẬN DIỆN MẶT CHỮ (KANJI)</span>
                  </span>
                )}
              </div>

              {clipFor(currentWord, activeCardMode === 'context' && clozeData?.example ? clozeData.example.japanese : currentWord.word) && (
                <button
                  onClick={(e) => handleSpeak(activeCardMode === 'context' && clozeData?.example ? clozeData.example.japanese : currentWord.word, e)}
                  title="Nghe phát âm (A)"
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-indigo-50 dark:bg-indigo-950/80 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-100 dark:hover:bg-indigo-900 border border-indigo-200/60 dark:border-indigo-800/60 text-xs font-semibold transition-all hover:scale-105 active:scale-95"
                >
                  <Volume2 className={`w-4 h-4 ${isPlayingAudio ? 'animate-bounce text-indigo-600' : ''}`} />
                  <span>Nghe đọc (A)</span>
                </button>
              )}
            </div>

            {/* Front Main Body: Context Cloze Mode vs Kanji Focus Mode */}
            {activeCardMode === 'context' ? (
              /* --- CHẾ ĐỘ THẺ NGỮ CẢNH (CLOZE CONTEXT) --- */
              <div className="flex flex-col items-center justify-center my-auto text-center px-2 sm:px-6 max-w-2xl mx-auto space-y-6">
                
                {/* 1. Situation / Context Prompt in Vietnamese */}
                <div className="space-y-1.5">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-bold uppercase tracking-wider">
                    <BookOpen className="w-3.5 h-3.5 text-indigo-500" />
                    <span>Tình huống thực tế (Bối cảnh)</span>
                  </div>
                  <p className="text-base sm:text-xl text-slate-700 dark:text-slate-200 font-medium italic leading-relaxed pt-1">
                    {formatExampleMeaning(clozeData?.situation || currentWord.meanings?.[0])}
                  </p>
                </div>

                {/* 2. Cloze Sentence in Japanese with .cloze Blank */}
                <div className="w-full p-4 sm:p-5 rounded-2xl bg-slate-50/90 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 shadow-sm">
                  <div className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-2">
                    Điền từ thích hợp vào chỗ trống
                  </div>
                  <p 
                    className={`jp-sentence font-japanese text-xl sm:text-2xl md:text-3xl font-semibold leading-relaxed text-slate-800 dark:text-slate-100 ${furiganaClass}`}
                    dangerouslySetInnerHTML={{ __html: clozeData?.clozeRubyHtml || '<span class="cloze animate-pulse">【 ？ 】</span>' }}
                  />
                </div>

                {/* 3. Hint Toggle (Spoiler: Han Viet / First character) */}
                {showHint && (
                  <div 
                    onClick={(e) => e.stopPropagation()}
                    className="animate-fadeIn p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 text-xs text-amber-800 dark:text-amber-200 flex items-center justify-center gap-2 max-w-md"
                  >
                    <Lightbulb className="w-4 h-4 text-amber-500 shrink-0" />
                    <span>
                      {currentWord.hanviet ? (
                        <><b>Hán Việt:</b> <span className="font-bold uppercase tracking-wider">{currentWord.hanviet}</span></>
                      ) : null}
                      {currentWord.reading ? (
                        <> • <b>Bắt đầu bằng:</b> "{currentWord.reading[0]}..."</>
                      ) : null}
                      {currentWord.meanings?.length > 1 ? (
                        <> • <b>Nghĩa mở rộng:</b> {currentWord.meanings[1]}</>
                      ) : null}
                    </span>
                  </div>
                )}

              </div>
            ) : (
              /* --- CHẾ ĐỘ THẺ CHỮ HÁN (KANJI FOCUS) --- */
              <div className="flex flex-col items-center justify-center my-auto text-center px-4">
                
                {/* Large Kanji Display */}
                <div 
                  className={`font-japanese text-5xl sm:text-6xl md:text-7xl font-bold tracking-wide text-slate-800 dark:text-slate-100 transition-all ${showFrontReading ? furiganaClass : 'furigana-hide'}`}
                  dangerouslySetInnerHTML={{ __html: currentWord.wordHtml || currentWord.word }}
                />

                {/* Han Viet Badge */}
                {showFrontReading && currentWord.hanviet && (
                  <div className="mt-5 inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800/90 text-slate-700 dark:text-slate-300 font-semibold text-sm tracking-widest border border-slate-200 dark:border-slate-700">
                    <span className="text-indigo-500 font-bold">HÁN VIỆT:</span>
                    <span>{currentWord.hanviet}</span>
                  </div>
                )}

                {/* Optional Cloze Sentence Hint */}
                {showHint && clozeData?.hasSentence && (
                  <div 
                    onClick={(e) => e.stopPropagation()} 
                    className="mt-6 p-3.5 max-w-lg rounded-2xl bg-indigo-50/80 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-900 text-xs text-left animate-fadeIn space-y-1.5"
                  >
                    <div className="font-semibold text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                      <BrainCircuit className="w-3.5 h-3.5" />
                      <span>Gợi ý câu khuyết từ (Cloze Context):</span>
                    </div>
                    <p 
                      className={`jp-sentence font-japanese font-medium text-slate-800 dark:text-slate-200 ${furiganaClass}`}
                      dangerouslySetInnerHTML={{ __html: clozeData.clozeRubyHtml }}
                    />
                    <p className="text-slate-500 dark:text-slate-400 italic">
                      "{clozeData.situation}"
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Front Bottom Controls */}
            <div className="flex items-center justify-between text-xs text-slate-400 dark:text-slate-500 border-t border-slate-100 dark:border-slate-800/80 pt-4">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setShowHint(prev => !prev);
                }}
                className="flex items-center gap-1.5 hover:text-amber-500 dark:hover:text-amber-400 transition-colors font-medium"
              >
                <Lightbulb className="w-4 h-4 text-amber-500" />
                <span>{showHint ? "Ẩn gợi ý (H)" : "Xem gợi ý (H)"}</span>
              </button>

              <div className="flex items-center gap-1.5 text-indigo-600 dark:text-indigo-400 font-semibold group-hover:translate-x-1 transition-transform">
                <RotateCw className="w-4 h-4 animate-spin-slow" />
                <span>Nhấn Space hoặc Click để lật đáp án</span>
              </div>
            </div>

          </div>

          {/* ================= CARD BACK ================= */}
          <div ref={backRef} className={`${isFlipped ? '' : 'select-none '}absolute inset-0 w-full h-full backface-hidden rotate-y-180 bg-white dark:bg-slate-900 rounded-3xl shadow-xl border border-slate-200/80 dark:border-slate-800/80 p-6 sm:p-7 flex flex-col justify-between overflow-y-auto`}>
            
            <div className="space-y-4">
              
              {/* Back Header: Target Word + Furigana + Han Viet + Speak & Re-flip */}
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <div className="flex items-center gap-3">
                  <span 
                    className={`font-japanese text-3xl font-bold text-indigo-600 dark:text-indigo-400 ${furiganaClass}`}
                    dangerouslySetInnerHTML={{ __html: currentWord.wordHtml || currentWord.word }}
                  />
                  {currentWord.hanviet && (
                    <span className="text-xs font-bold uppercase bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 px-2.5 py-1 rounded-md border border-indigo-200 dark:border-indigo-800">
                      {currentWord.hanviet}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {clipFor(currentWord) && (
                    <button
                      onClick={(e) => handleSpeak(currentWord.word, e)}
                      className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-100 dark:hover:bg-indigo-900 border border-indigo-200 dark:border-indigo-800 transition-colors"
                      title="Phát âm từ vựng (A)"
                    >
                      <Volume2 className="w-4 h-4" />
                    </button>
                  )}

                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFlip();
                    }}
                    className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                    title="Lật lại mặt trước (Space)"
                  >
                    <RotateCw className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* 1. Solved Context Sentence (Khắc sâu trí nhớ từ câu hỏi mặt trước) */}
              {clozeData?.hasSentence && (
                <div className="p-3.5 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900/60 text-xs sm:text-sm space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Câu ví dụ hoàn chỉnh (Đã giải mã)</span>
                    </div>

                    {clipFor(currentWord, clozeData.example.japanese) && (
                      <button
                        onClick={(e) => handleSpeak(clozeData.example.japanese, e)}
                        title="Nghe đọc toàn bộ câu này"
                        className="flex items-center gap-1 px-2 py-0.5 rounded-md text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 font-semibold text-xs transition-colors"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                        <span>Nghe câu</span>
                      </button>
                    )}
                  </div>

                  <p 
                    className={`jp-sentence font-japanese text-base sm:text-lg font-medium text-slate-800 dark:text-slate-100 leading-relaxed ${furiganaClass}`}
                    dangerouslySetInnerHTML={{ __html: clozeData.solvedRubyHtml }}
                  />

                  <p className="text-slate-600 dark:text-slate-400 italic text-xs">
                    "{clozeData.situation}"
                  </p>
                </div>
              )}

              {/* 2. Structured Meanings Section */}
              <div className="space-y-1.5 pt-1">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  Ý nghĩa tiếng Việt
                </div>
                <div className="space-y-1">
                  {currentWord.meanings?.map((m, idx) => (
                    <div key={idx} className="flex items-start gap-2">
                      {currentWord.meanings.length > 1 && (
                        <span className="w-5 h-5 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                          {idx + 1}
                        </span>
                      )}
                      <p className="text-base font-semibold text-slate-800 dark:text-slate-100">
                        {m}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* 3. Collocations / Cụm từ đi kèm (連語 - Cốt lõi của Mimi Kara) */}
              {related.collocations?.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                  <div className="text-xs font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400 flex items-center gap-1.5">
                    <span>Cụm từ hay đi kèm (連語 Collocations - Mimi Kara)</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {related.collocations.map((item, i) => (
                      <div key={`col-${i}`} className="p-3 rounded-2xl bg-blue-50/70 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/60 flex items-start gap-2.5">
                        <span className="px-2 py-0.5 rounded-lg font-bold text-xs bg-blue-200 dark:bg-blue-800 text-blue-800 dark:text-blue-200 shrink-0 mt-1">
                          連 Đi kèm
                        </span>
                        <div className="space-y-1">
                          <div 
                            className={`jp-sentence font-japanese text-base sm:text-lg font-semibold text-slate-800 dark:text-slate-100 leading-relaxed ${furiganaClass}`} 
                            dangerouslySetInnerHTML={{ __html: formatRelatedRuby(item.rubyHtml || item.text, currentWord.word, currentWord.wordHtml, currentWord.reading) }} 
                          />
                          <div className="text-sm text-slate-600 dark:text-slate-300 mt-0.5">{item.meaning}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 4. Related Words (Synonyms, Antonyms, Compounds, Idioms) */}
              {hasRelated && (
                <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    Từ liên quan & Mở rộng ngữ nghĩa
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    
                    {/* Synonyms 類 */}
                    {related.synonyms?.map((item, i) => (
                      <div key={`syn-${i}`} className="p-3 rounded-2xl bg-purple-50/70 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800/60 flex items-start gap-2.5">
                        <span className="px-2 py-0.5 rounded-lg font-bold text-xs bg-purple-200 dark:bg-purple-800 text-purple-800 dark:text-purple-200 shrink-0 mt-1">
                          類 Đồng nghĩa
                        </span>
                        <div className="space-y-1">
                          <div 
                            className={`jp-sentence font-japanese text-base sm:text-lg font-semibold text-slate-800 dark:text-slate-100 leading-relaxed ${furiganaClass}`} 
                            dangerouslySetInnerHTML={{ __html: formatRelatedRuby(item.rubyHtml || item.text, currentWord.word, currentWord.wordHtml, currentWord.reading) }} 
                          />
                          <div className="text-sm text-slate-600 dark:text-slate-300 mt-0.5">{item.meaning}</div>
                        </div>
                      </div>
                    ))}

                    {/* Antonyms 対 */}
                    {related.antonyms?.map((item, i) => (
                      <div key={`ant-${i}`} className="p-3 rounded-2xl bg-rose-50/70 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 flex items-start gap-2.5">
                        <span className="px-2 py-0.5 rounded-lg font-bold text-xs bg-rose-200 dark:bg-rose-800 text-rose-800 dark:text-rose-200 shrink-0 mt-1">
                          対 Trái nghĩa
                        </span>
                        <div className="space-y-1">
                          <div 
                            className={`jp-sentence font-japanese text-base sm:text-lg font-semibold text-slate-800 dark:text-slate-100 leading-relaxed ${furiganaClass}`} 
                            dangerouslySetInnerHTML={{ __html: formatRelatedRuby(item.rubyHtml || item.text, currentWord.word, currentWord.wordHtml, currentWord.reading) }} 
                          />
                          <div className="text-sm text-slate-600 dark:text-slate-300 mt-0.5">{item.meaning}</div>
                        </div>
                      </div>
                    ))}

                    {/* Compounds 合 */}
                    {related.compounds?.map((item, i) => (
                      <div key={`cmp-${i}`} className="p-3 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 flex items-start gap-2.5">
                        <span className="px-2 py-0.5 rounded-lg font-bold text-xs bg-emerald-200 dark:bg-emerald-800 text-emerald-800 dark:text-emerald-200 shrink-0 mt-1">
                          合 Từ ghép
                        </span>
                        <div className="space-y-1">
                          <div 
                            className={`jp-sentence font-japanese text-base sm:text-lg font-semibold text-slate-800 dark:text-slate-100 leading-relaxed ${furiganaClass}`} 
                            dangerouslySetInnerHTML={{ __html: formatRelatedRuby(item.rubyHtml || item.text, currentWord.word, currentWord.wordHtml, currentWord.reading) }} 
                          />
                          <div className="text-sm text-slate-600 dark:text-slate-300 mt-0.5">{item.meaning}</div>
                        </div>
                      </div>
                    ))}

                    {/* Related Words 関 */}
                    {related.relatedWords?.map((item, i) => (
                      <div key={`rel-${i}`} className="p-3 rounded-2xl bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 flex items-start gap-2.5">
                        <span className="px-2 py-0.5 rounded-lg font-bold text-xs bg-amber-200 dark:bg-amber-800 text-amber-800 dark:text-amber-200 shrink-0 mt-1">
                          関 Liên quan
                        </span>
                        <div className="space-y-1">
                          <div 
                            className={`jp-sentence font-japanese text-base sm:text-lg font-semibold text-slate-800 dark:text-slate-100 leading-relaxed ${furiganaClass}`} 
                            dangerouslySetInnerHTML={{ __html: formatRelatedRuby(item.rubyHtml || item.text, currentWord.word, currentWord.wordHtml, currentWord.reading) }} 
                          />
                          <div className="text-sm text-slate-600 dark:text-slate-300 mt-0.5">{item.meaning}</div>
                        </div>
                      </div>
                    ))}

                    {/* Idioms 慣 */}
                    {related.idioms?.map((item, i) => (
                      <div key={`idm-${i}`} className="p-3 rounded-2xl bg-orange-50/70 dark:bg-orange-950/40 border border-orange-200 dark:border-orange-800/60 flex items-start gap-2.5">
                        <span className="px-2 py-0.5 rounded-lg font-bold text-xs bg-orange-200 dark:bg-orange-800 text-orange-800 dark:text-orange-200 shrink-0 mt-1">
                          慣 Quán ngữ
                        </span>
                        <div className="space-y-1">
                          <div 
                            className={`jp-sentence font-japanese text-base sm:text-lg font-semibold text-slate-800 dark:text-slate-100 leading-relaxed ${furiganaClass}`} 
                            dangerouslySetInnerHTML={{ __html: formatRelatedRuby(item.rubyHtml || item.text, currentWord.word, currentWord.wordHtml, currentWord.reading) }} 
                          />
                          <div className="text-sm text-slate-600 dark:text-slate-300 mt-0.5">{item.meaning}</div>
                        </div>
                      </div>
                    ))}

                    {/* Notes ※ */}
                    {related.notes?.map((item, i) => (
                      <div key={`nte-${i}`} className="p-3 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-start gap-2.5">
                        <span className="px-2 py-0.5 rounded-lg font-bold text-xs bg-slate-300 dark:bg-slate-700 text-slate-700 dark:text-slate-300 shrink-0 mt-1">
                          ※ Lưu ý
                        </span>
                        <div className="space-y-1">
                          <div 
                            className={`jp-sentence font-japanese text-base sm:text-lg font-semibold text-slate-800 dark:text-slate-100 leading-relaxed ${furiganaClass}`} 
                            dangerouslySetInnerHTML={{ __html: formatRelatedRuby(item.rubyHtml || item.text, currentWord.word, currentWord.wordHtml, currentWord.reading) }} 
                          />
                          <div className="text-sm text-slate-600 dark:text-slate-300 mt-0.5">{item.meaning}</div>
                        </div>
                      </div>
                    ))}

                  </div>
                </div>
              )}

              {/* 5. Additional Example Sentences */}
              {currentWord.examples?.length > 1 && (
                <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    Các câu ví dụ khác ({currentWord.examples.length - 1})
                  </div>
                  <div className="space-y-3">
                    {currentWord.examples.slice(1).map((ex, idx) => (
                      <div 
                        key={idx} 
                        className="p-3 sm:p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60 space-y-1.5 group hover:border-indigo-300 dark:hover:border-indigo-600 transition-colors"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div 
                            className={`jp-sentence font-japanese text-base sm:text-lg font-semibold text-slate-800 dark:text-slate-100 leading-relaxed ${furiganaClass}`}
                            dangerouslySetInnerHTML={{ __html: ex.rubyHtml || ex.japanese }}
                          />
                          {clipFor(currentWord, ex.japanese) && (
                            <button
                              onClick={(e) => handleSpeak(ex.japanese, e)}
                              title="Nghe câu này"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-white dark:hover:bg-slate-700 shrink-0 transition-colors"
                            >
                              <Volume2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                        <p className="text-slate-500 dark:text-slate-400 text-sm italic">
                          {formatExampleMeaning(ex.meaning)}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

            </div>

            {/* Back Footer Hint */}
            <div className="text-center text-xs text-slate-400 dark:text-slate-500 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <span>Đánh giá mức độ nhớ bằng phím số <b>[1 - 4]</b></span>
              <span className="text-indigo-500 font-medium">Bấm Space để lật lại</span>
            </div>

          </div>

        </div>
      </div>

      {/* SRS Rating Actions (Phím 1, 2, 3, 4) */}
      <div className="w-full mt-4 flex items-center justify-center gap-2 sm:gap-3">
        <button
          onClick={() => handleRate(1)}
          disabled={isRatingPending}
          className="flex-1 max-w-[130px] flex flex-col items-center py-2 px-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-900/60 hover:bg-rose-100 dark:hover:bg-rose-900/60 font-semibold text-xs transition-all hover:scale-105 active:scale-95 shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <span className="text-xs opacity-75 font-mono">[1]</span>
          <span>Chưa nhớ</span>
          <span className="text-xs font-medium opacity-80">{intervalsPreview[1]}</span>
        </button>

        <button
          onClick={() => handleRate(2)}
          disabled={isRatingPending}
          className="flex-1 max-w-[130px] flex flex-col items-center py-2 px-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-900/60 hover:bg-amber-100 dark:hover:bg-amber-900/60 font-semibold text-xs transition-all hover:scale-105 active:scale-95 shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <span className="text-xs opacity-75 font-mono">[2]</span>
          <span>Hơi khó</span>
          <span className="text-xs font-medium opacity-80">{intervalsPreview[2]}</span>
        </button>

        <button
          onClick={() => handleRate(3)}
          disabled={isRatingPending}
          className="flex-1 max-w-[130px] flex flex-col items-center py-2 px-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 font-semibold text-xs transition-all hover:scale-105 active:scale-95 shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <span className="text-xs opacity-75 font-mono">[3]</span>
          <span>Nhớ tốt</span>
          <span className="text-xs font-medium opacity-80">{intervalsPreview[3]}</span>
        </button>

        <button
          onClick={() => handleRate(4)}
          disabled={isRatingPending}
          className="flex-1 max-w-[130px] flex flex-col items-center py-2 px-2 rounded-xl bg-sky-50 dark:bg-sky-950/40 text-sky-600 dark:text-sky-400 border border-sky-200 dark:border-sky-900/60 hover:bg-sky-100 dark:hover:bg-sky-900/60 font-semibold text-xs transition-all hover:scale-105 active:scale-95 shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <span className="text-xs opacity-75 font-mono">[4]</span>
          <span>Rất vững</span>
          <span className="text-xs font-medium opacity-80">{intervalsPreview[4]}</span>
        </button>
      </div>

      {/* Navigation Controls */}
      <div className="w-full mt-4 flex items-center justify-between px-4 max-w-lg text-slate-600 dark:text-slate-300">
        <button
          onClick={() => onNavigate(-1)}
          disabled={currentIndex === 0}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-semibold shadow-sm transition-all"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>Trước (←)</span>
        </button>

        <button
          onClick={onToggleFlip}
          className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs shadow-md shadow-indigo-500/25 active:scale-95 transition-all"
        >
          <RotateCw className="w-4 h-4" />
          <span>Lật thẻ (Space)</span>
        </button>

        <button
          onClick={() => onNavigate(1)}
          disabled={currentIndex === words.length - 1}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-semibold shadow-sm transition-all"
        >
          <span>Tiếp (→)</span>
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

    </div>
  );
}
