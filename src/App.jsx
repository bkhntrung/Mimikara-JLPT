import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { RotateCcw } from 'lucide-react';
import confetti from 'canvas-confetti';
import mimikaraN1 from './data/mimikara_n1.json';
import mimikaraN2 from './data/mimikara_n2.json';
import mimikaraN3 from './data/mimikara_n3.json';
import Header from './components/Header';
import FlashcardDeck from './components/FlashcardDeck';
import QuizMode from './components/QuizMode';
import ClozeQuiz from './components/ClozeQuiz';
import DictionaryView from './components/DictionaryView';
import StatsModal from './components/StatsModal';
import ShortcutModal from './components/ShortcutModal';
import TabConflictModal from './components/TabConflictModal';
import { 
  loadSRSRecords, 
  saveSRSRecords, 
  loadStarredWords, 
  saveStarredWords,
  calculateNextReview,
  getSmartStudyQueue,
  formatIntervalLabel,
  applyQuizResult,
  buildIntradaySchedule,
  getDueReviewQueue
} from './utils/srs';
import { speakJapanese, stopSpeech } from './utils/audio';
import { TabSyncManager } from './utils/tabSync';

const DATASETS = {
  N1: mimikaraN1,
  N2: mimikaraN2,
  N3: mimikaraN3
};

const FURIGANA_MODES = ['show', 'hover', 'hide'];
const SOUND_SPEEDS = [0.8, 1.0, 1.2];
const getUnitKey = (level) => `mimikara_${level.toLowerCase()}_unit`;

// Unit đang học gần nhất của một cấp độ (0 = tất cả Unit)
function loadSavedUnit(level) {
  const raw = localStorage.getItem(getUnitKey(level));
  if (raw === null) return 1;
  const unit = Number(raw);
  const units = DATASETS[level]?.unitSummaries || [];
  return unit === 0 || units.some(u => u.unit === unit) ? unit : 1;
}

export default function App() {
  // Level State: 'N1' | 'N2' | 'N3'
  const [currentLevel, setCurrentLevel] = useState(() => {
    return localStorage.getItem('mimikara_level') || 'N1';
  });

  const activeData = DATASETS[currentLevel] || DATASETS.N1;
  const allWords = activeData.vocabulary || [];
  const unitSummaries = activeData.unitSummaries || [];

  // App States
  const [currentUnit, setCurrentUnit] = useState(() => loadSavedUnit(currentLevel));
  const [studyMode, setStudyMode] = useState('flashcard'); // 'flashcard', 'quiz', 'cloze', 'dictionary'
  // Bài tập đã mở thì giữ nguyên (chỉ ẩn đi) để chuyển chế độ rồi quay lại không mất bài làm dở
  const [openedExercises, setOpenedExercises] = useState({ quiz: false, cloze: false });
  useEffect(() => {
    if (studyMode === 'quiz' || studyMode === 'cloze') {
      setOpenedExercises(prev => (prev[studyMode] ? prev : { ...prev, [studyMode]: true }));
    }
  }, [studyMode]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [furiganaMode, setFuriganaMode] = useState(() => {
    const saved = localStorage.getItem('mimikara_furigana_mode');
    return FURIGANA_MODES.includes(saved) ? saved : 'show';
  });
  const [soundSpeed, setSoundSpeed] = useState(() => {
    const saved = Number(localStorage.getItem('mimikara_sound_speed'));
    return SOUND_SPEEDS.includes(saved) ? saved : 1.0;
  });
  const [isShuffled, setIsShuffled] = useState(false);
  const [shuffleSeed, setShuffleSeed] = useState(0);
  const [isSmartSRSSort, setIsSmartSRSSort] = useState(false);

  const [darkMode, setDarkMode] = useState(() => {
    // Lựa chọn của người dùng được ưu tiên; chưa chọn lần nào thì theo hệ điều hành
    const saved = localStorage.getItem('mimikara_dark_mode');
    return saved !== null
      ? saved === 'true'
      : window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  // SRS and Starred storage isolated per level
  const [srsRecords, setSrsRecords] = useState(() => loadSRSRecords(currentLevel));
  const [starredSet, setStarredSet] = useState(() => loadStarredWords(currentLevel));

  // Modals
  const [isShortcutOpen, setIsShortcutOpen] = useState(false);
  const [isStatsOpen, setIsStatsOpen] = useState(false);

  // Multi-tab Conflict Prevention State
  const [isTabLocked, setIsTabLocked] = useState(false);
  const tabSyncRef = useRef(null);
  const currentLevelRef = useRef(currentLevel);

  const isFlippedRef = useRef(isFlipped);
  const activeWordsRef = useRef([]);
  const currentIndexRef = useRef(currentIndex);
  const studyModeRef = useRef(studyMode);

  // Phiên học SRS & chống spam chu kỳ
  const [isSessionCompleted, setIsSessionCompleted] = useState(false);
  const [srsQueueVersion, setSrsQueueVersion] = useState(0);
  const sessionInitialRecordsRef = useRef({});
  const isRatingLockedRef = useRef(false);
  const srsRecordsRef = useRef(srsRecords);
  srsRecordsRef.current = srsRecords;

  const isSessionCompletedRef = useRef(isSessionCompleted);
  isSessionCompletedRef.current = isSessionCompleted;

  const starredSetRef = useRef(starredSet);
  starredSetRef.current = starredSet;

  // Lịch hẹn ngắn hạn (1 phút, 6 phút, 10 phút) suy ra từ bản ghi SRS của cả cấp độ
  const intradaySchedule = useMemo(
    () => buildIntradaySchedule(allWords, srsRecords),
    [allWords, srsRecords]
  );
  // Đang ôn lần lượt toàn bộ thẻ đến hạn (bấm "Ôn ngay" trên thanh thẻ đến hạn)
  const isDueSessionRef = useRef(false);
  // Các thẻ người dùng chọn "Để sau": không tự bật lên nữa cho tới khi được đánh giá lại hoặc mở lại ứng dụng
  const deferredDueIdsRef = useRef(new Set());
  const [activeDueWordId, setActiveDueWordId] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const activeDueWordIdRef = useRef(activeDueWordId);
  activeDueWordIdRef.current = activeDueWordId;

  const allWordsRef = useRef(allWords);
  allWordsRef.current = allWords;

  // Lịch sử hoàn tác (Undo Stack cho Flashcard)
  const undoStackRef = useRef([]);
  const [canUndo, setCanUndo] = useState(false);
  const [toastMessage, setToastMessage] = useState(null);
  const toastTimerRef = useRef(null);

  const showToast = useCallback((msg) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToastMessage(msg);
    toastTimerRef.current = setTimeout(() => {
      setToastMessage(null);
    }, 2500);
  }, []);

  useEffect(() => {
    currentLevelRef.current = currentLevel;
  }, [currentLevel]);

  const setActiveDue = useCallback((wordId) => {
    activeDueWordIdRef.current = wordId;
    setActiveDueWordId(wordId);
    if (wordId === null) isDueSessionRef.current = false;
  }, []);

  const commitSrsRecords = useCallback((next) => {
    srsRecordsRef.current = next;
    setSrsRecords(next);
    saveSRSRecords(next, currentLevelRef.current);
  }, []);

  // Xóa các mốc của phiên học cũ, dùng khi dữ liệu bên dưới bị thay thế
  const resetStudySession = useCallback(() => {
    sessionInitialRecordsRef.current = {};
    undoStackRef.current = [];
    setCanUndo(false);
    deferredDueIdsRef.current = new Set();
    setActiveDue(null);
  }, [setActiveDue]);

  const reloadFromStorage = useCallback((lvl) => {
    resetStudySession();
    setSrsRecords(loadSRSRecords(lvl));
    setStarredSet(loadStarredWords(lvl));
  }, [resetStudySession]);

  // Thẻ đến hạn tiếp theo: trong phiên ôn thì lấy mọi thẻ đến hạn, ngoài phiên chỉ lấy thẻ hẹn 1/6/10 phút
  const findNextDueWordId = useCallback((records, nowTime, excludeId = null) => {
    if (isDueSessionRef.current) {
      const next = getDueReviewQueue(allWordsRef.current, records, nowTime).find(w => w.id !== excludeId);
      return next ? next.id : null;
    }
    const due = Object.values(buildIntradaySchedule(allWordsRef.current, records))
      .filter(item => item.dueAt <= nowTime && item.wordId !== excludeId && !deferredDueIdsRef.current.has(item.wordId))
      .sort((a, b) => a.dueAt - b.dueAt);
    return due.length > 0 ? due[0].wordId : null;
  }, []);

  // "Để sau": đóng thẻ đến hạn đang hiện và quay về thẻ đang học dở
  const handleDeferDue = useCallback(() => {
    const nowTime = Date.now();
    if (activeDueWordIdRef.current !== null) deferredDueIdsRef.current.add(activeDueWordIdRef.current);
    Object.values(buildIntradaySchedule(allWordsRef.current, srsRecordsRef.current))
      .filter(item => item.dueAt <= nowTime)
      .forEach(item => deferredDueIdsRef.current.add(item.wordId));
    setActiveDue(null);
    setIsFlipped(false);
    stopSpeech();
  }, [setActiveDue]);

  // Không tự ý đánh giá mức 2 (Hơi khó - 6 phút) khi chỉ lật thẻ xem mặt sau
  const markCurrentWordAsLearningIfNeeded = useCallback(() => {}, []);

  // Initialize TabSyncManager for Multi-tab Conflict Prevention & Real-time Sync
  // Khởi tạo một lần duy nhất cho vòng đời của tab trình duyệt này (không hủy tạo lại khi chuyển N1, N2, N3)
  useEffect(() => {
    const manager = new TabSyncManager({
      onLockChange: (locked) => {
        setIsTabLocked(locked);
      },
      onRemoteDataUpdate: ({ level }) => {
        // Tự động đồng bộ state nếu tab khác vừa thay đổi dữ liệu cấp độ này
        const curLvl = currentLevelRef.current;
        if (!level || level === curLvl) {
          reloadFromStorage(curLvl);
        }
      }
    });

    tabSyncRef.current = manager;

    return () => {
      manager.destroy();
    };
  }, []);

  // Ghi nhớ Unit, Furigana và tốc độ đọc cho lần mở sau
  useEffect(() => {
    localStorage.setItem(getUnitKey(currentLevel), currentUnit);
  }, [currentLevel, currentUnit]);

  useEffect(() => {
    localStorage.setItem('mimikara_furigana_mode', furiganaMode);
    localStorage.setItem('mimikara_sound_speed', soundSpeed);
  }, [furiganaMode, soundSpeed]);

  // Sync dark mode class
  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    localStorage.setItem('mimikara_dark_mode', darkMode);
  }, [darkMode]);

  // Level change handler
  const handleSelectLevel = useCallback((lvl) => {
    if (lvl === currentLevel) return;
    stopSpeech();
    setCurrentLevel(lvl);
    currentLevelRef.current = lvl;
    localStorage.setItem('mimikara_level', lvl);
    setCurrentUnit(loadSavedUnit(lvl));
    setCurrentIndex(0);
    setIsFlipped(false);
    setIsShuffled(false);
    setIsSmartSRSSort(false);
    setIsSessionCompleted(false);
    setSrsQueueVersion(v => v + 1);
    reloadFromStorage(lvl);
  }, [currentLevel, reloadFromStorage]);

  // Filter words for current unit (TÁCH BIỆT srsRecords để danh sách trong phiên học ổn định, không bị xáo trộn giữa chừng)
  const activeWords = useMemo(() => {
    let list = currentUnit === 0 
      ? [...allWords] 
      : allWords.filter(w => w.unit === currentUnit);
    
    if (isSmartSRSSort) {
      list = getSmartStudyQueue(list, srsRecordsRef.current);
    } else if (isShuffled) {
      // Deterministic shuffle with seed
      list = [...list].sort((a, b) => {
        const hashA = ((a.id * 1664525 + shuffleSeed) % 1013904223);
        const hashB = ((b.id * 1664525 + shuffleSeed) % 1013904223);
        return hashA - hashB;
      });
    }

    return list;
  }, [allWords, currentUnit, isSmartSRSSort, isShuffled, shuffleSeed, srsQueueVersion]);

  // Luôn cập nhật ref đồng bộ để markCurrentWordAsLearningIfNeeded luôn có dữ liệu mới nhất
  activeWordsRef.current = activeWords;
  currentIndexRef.current = currentIndex;
  isFlippedRef.current = isFlipped;
  studyModeRef.current = studyMode;

  // Reset index & flip state when unit changes
  useEffect(() => {
    stopSpeech();
    setCurrentIndex(0);
    setIsFlipped(false);
    setIsSessionCompleted(false);
    sessionInitialRecordsRef.current = {};
    undoStackRef.current = [];
    setCanUndo(false);
    setActiveDue(null);
    setSrsQueueVersion(v => v + 1);
  }, [currentUnit, setActiveDue]);

  // Bộ đếm thời gian thực theo dõi thẻ đến hạn trong toàn cấp độ (không giới hạn ở Unit đang mở)
  useEffect(() => {
    const checkDueCards = () => {
      const currentNow = Date.now();
      setNowMs(currentNow);

      // Không chen ngang khi người dùng đang xem mặt sau để đánh giá
      if (studyModeRef.current !== 'flashcard' || isRatingLockedRef.current || isFlippedRef.current) return;
      if (activeDueWordIdRef.current !== null) return;

      const dueId = findNextDueWordId(srsRecordsRef.current, currentNow);
      if (dueId === null) return;

      // Khóa phím đánh giá trong chốc lát để phím vừa bấm cho thẻ cũ không rơi vào thẻ vừa hiện
      isRatingLockedRef.current = true;
      setTimeout(() => {
        isRatingLockedRef.current = false;
      }, 600);

      setActiveDue(dueId);
      setIsFlipped(false);
      setIsSessionCompleted(false);
      stopSpeech();
      const entry = intradaySchedule[dueId];
      if (entry) showToast(`⏰ Đã đến hạn ôn lại (${entry.intervalLabel}): "${entry.wordText}"!`);
    };

    checkDueCards();
    const hasScheduled = Object.keys(intradaySchedule).length > 0;
    const timer = setInterval(checkDueCards, hasScheduled ? 1000 : 30000);
    return () => clearInterval(timer);
  }, [intradaySchedule, studyMode, findNextDueWordId, setActiveDue, showToast]);

  // Thẻ đang đếm ngược, số thẻ đến hạn và thẻ đến hạn đang hiện (tính trên toàn cấp độ)
  const { pendingLearningList, activeDueWord, activeDueEntry } = useMemo(() => {
    const pending = Object.values(intradaySchedule)
      .filter(item => item.dueAt > nowMs)
      .map(item => ({ ...item, remainingSeconds: Math.ceil((item.dueAt - nowMs) / 1000) }))
      .sort((a, b) => a.dueAt - b.dueAt);

    return {
      pendingLearningList: pending,
      activeDueWord: activeDueWordId !== null ? (allWords.find(w => w.id === activeDueWordId) || null) : null,
      activeDueEntry: activeDueWordId !== null ? (intradaySchedule[activeDueWordId] || null) : null
    };
  }, [intradaySchedule, allWords, nowMs, activeDueWordId]);

  const dueReviewCount = useMemo(
    () => getDueReviewQueue(allWords, srsRecords, nowMs).length,
    [allWords, srsRecords, nowMs]
  );

  // Bấm "Ôn ngay" trên thanh đếm ngược để ôn thẻ đang chờ mà không cần đợi hết giờ
  const handleReviewScheduledNow = useCallback((targetWordId) => {
    setActiveDue(targetWordId);
    setIsFlipped(false);
    setIsSessionCompleted(false);
    stopSpeech();
  }, [setActiveDue]);

  // Ôn lần lượt mọi thẻ đến hạn của cấp độ, gồm cả thẻ Nhớ tốt / Rất vững đã hết chu kỳ ngày
  const handleStartDueReview = useCallback(() => {
    isDueSessionRef.current = true;
    const firstId = findNextDueWordId(srsRecordsRef.current, Date.now());
    setActiveDue(firstId);
    setIsFlipped(false);
    if (firstId !== null) setIsSessionCompleted(false);
    stopSpeech();
  }, [findNextDueWordId, setActiveDue]);

  // Dừng âm thanh khi chuyển chế độ học
  useEffect(() => {
    stopSpeech();
  }, [studyMode]);

  // Reset flip state when navigating word
  useEffect(() => {
    setIsFlipped(false);
  }, [currentIndex]);

  const handleToggleFlip = useCallback(() => {
    setIsFlipped(prev => !prev);
  }, []);

  const handleShuffle = useCallback(() => {
    stopSpeech();
    markCurrentWordAsLearningIfNeeded();
    setIsShuffled(true);
    setIsSmartSRSSort(false);
    setShuffleSeed(Date.now());
    setCurrentIndex(0);
    setIsFlipped(false);
    setIsSessionCompleted(false);
    sessionInitialRecordsRef.current = {};
  }, [markCurrentWordAsLearningIfNeeded]);

  const handleToggleSmartSRS = useCallback(() => {
    stopSpeech();
    markCurrentWordAsLearningIfNeeded();
    setIsSessionCompleted(false);
    sessionInitialRecordsRef.current = {};

    const curWord = activeWordsRef.current[currentIndexRef.current];
    const nextSmartSRS = !isSmartSRSSort;

    // Tính toán trước danh sách từ mới sau khi bật/tắt SRS
    const baseList = currentUnit === 0 
      ? [...allWords] 
      : allWords.filter(w => w.unit === currentUnit);

    const nextList = nextSmartSRS 
      ? getSmartStudyQueue(baseList, srsRecordsRef.current)
      : baseList;

    // Tìm lại vị trí mới của đúng từ vựng hiện tại đang xem để giữ nguyên trên màn hình
    if (curWord) {
      const newIdx = nextList.findIndex(w => w.id === curWord.id);
      if (newIdx !== -1) {
        setCurrentIndex(newIdx);
      } else {
        setCurrentIndex(0);
      }
    } else {
      setCurrentIndex(0);
    }

    if (nextSmartSRS) {
      setIsShuffled(false);
    }
    setIsSmartSRSSort(nextSmartSRS);
    setSrsQueueVersion(v => v + 1);
    setIsFlipped(false);
  }, [allWords, currentUnit, isSmartSRSSort, markCurrentWordAsLearningIfNeeded]);

  const handleRestartSession = useCallback(() => {
    stopSpeech();
    setCurrentIndex(0);
    setIsFlipped(false);
    setIsSessionCompleted(false);
    sessionInitialRecordsRef.current = {};
    setSrsQueueVersion(v => v + 1);
  }, []);

  // Starred toggle handler
  const handleToggleStar = useCallback((wordId) => {
    const curWord = activeWordsRef.current.find(w => w.id === wordId);
    const wasStarred = starredSetRef.current.has(wordId);

    undoStackRef.current.push({
      type: 'star',
      wordId,
      wordText: curWord?.word || '',
      previousStarred: wasStarred
    });
    if (undoStackRef.current.length > 25) {
      undoStackRef.current.shift();
    }
    setCanUndo(true);

    setStarredSet(prev => {
      const next = new Set(prev);
      if (next.has(wordId)) next.delete(wordId);
      else next.add(wordId);
      saveStarredWords(next, currentLevel);
      return next;
    });
  }, [currentLevel]);

  // SRS Rating handler
  const handleRateSRS = useCallback((wordId, rating) => {
    if (isRatingLockedRef.current) return;
    isRatingLockedRef.current = true;
    setTimeout(() => {
      isRatingLockedRef.current = false;
    }, 300);

    stopSpeech();

    const isReviewingDueCard = activeDueWordIdRef.current === wordId;
    const curWord = isReviewingDueCard
      ? (allWordsRef.current.find(w => w.id === wordId) || activeWordsRef.current[currentIndexRef.current])
      : activeWordsRef.current[currentIndexRef.current];
    const prevRecord = srsRecordsRef.current[wordId] ? { ...srsRecordsRef.current[wordId] } : null;
    const prevInitial = sessionInitialRecordsRef.current[wordId];
    const prevActiveDueId = activeDueWordIdRef.current;

    // Lưu snapshot vào undoStack trước khi thay đổi trạng thái
    undoStackRef.current.push({
      type: 'rate',
      wordId,
      wordText: curWord?.word || '',
      previousSrsRecord: prevRecord,
      previousIndex: currentIndexRef.current,
      previousFlipped: isFlippedRef.current,
      previousSessionCompleted: isSessionCompletedRef.current,
      previousSessionInitialRecord: prevInitial,
      previousActiveDueWordId: prevActiveDueId,
      previousDueSession: isDueSessionRef.current
    });
    if (undoStackRef.current.length > 25) {
      undoStackRef.current.shift();
    }
    setCanUndo(true);

    setIsFlipped(false);

    // Nếu thẻ này đã đến hạn ôn lại ngắn hạn (isReviewingDueCard hoặc nextReview <= now),
    // cập nhật mốc baseRecord bằng bản ghi hiện tại để chu kỳ SRS tiến triển đúng bậc tiếp theo.
    const nowTime = Date.now();
    const isCurrentlyDue = isReviewingDueCard || (
      prevRecord?.nextReview && new Date(prevRecord.nextReview).getTime() <= nowTime
    );
    if (isCurrentlyDue) {
      sessionInitialRecordsRef.current[wordId] = prevRecord;
    } else if (sessionInitialRecordsRef.current[wordId] === undefined) {
      sessionInitialRecordsRef.current[wordId] = prevRecord;
    }

    // CHỐNG SPAM CHU KỲ: bấm nhiều lần trên cùng 1 từ thì luôn tính từ bản ghi gốc của phiên học
    const updated = calculateNextReview(sessionInitialRecordsRef.current[wordId], rating, nowTime);
    const nextRecords = { ...srsRecordsRef.current, [wordId]: updated };
    commitSrsRecords(nextRecords);
    deferredDueIdsRef.current.delete(wordId);
    setNowMs(nowTime);

    // Báo cho người dùng biết khi nào thẻ sẽ hiện lại
    if (updated.interval < 1) {
      showToast(`⏳ Đã hẹn ôn lại "${curWord?.word || ''}" sau ${formatIntervalLabel(updated.interval)}`);
    }

    // Thẻ đến hạn khác cần hiện ngay sau thẻ này
    const nextDueId = findNextDueWordId(nextRecords, nowTime, wordId);

    if (isReviewingDueCard) {
      const finishedDueSession = isDueSessionRef.current && nextDueId === null;
      setActiveDue(nextDueId);
      if (finishedDueSession) showToast('✅ Đã ôn xong toàn bộ thẻ đến hạn!');

      // Nếu thẻ đến hạn vừa ôn trùng với thẻ ở vị trí currentIndex hiện tại (ví dụ thẻ cuối cùng của phiên), tiến lên
      if (activeWordsRef.current[currentIndexRef.current]?.id === wordId) {
        setCurrentIndex(prev => {
          if (prev >= activeWords.length - 1) {
            if (nextDueId === null) {
              setIsSessionCompleted(true);
              confetti({ particleCount: 70, spread: 60, origin: { y: 0.6 } });
            }
            return prev;
          }
          return prev + 1;
        });
      }
      return;
    }

    // Advance to next word or mark session complete
    setCurrentIndex(prev => {
      if (prev >= activeWords.length - 1) {
        if (nextDueId === null) {
          setIsSessionCompleted(true);
          confetti({ particleCount: 70, spread: 60, origin: { y: 0.6 } });
        }
        return prev;
      }
      return prev + 1;
    });

    if (nextDueId !== null) setActiveDue(nextDueId);
  }, [activeWords.length, currentLevel]);

  // Hoàn tác thao tác vừa rồi trên Flashcard (Ctrl+Z / Z)
  const handleUndo = useCallback(() => {
    if (undoStackRef.current.length === 0) {
      showToast('Không có thao tác nào để hoàn tác');
      return;
    }

    const lastAction = undoStackRef.current.pop();
    setCanUndo(undoStackRef.current.length > 0);

    stopSpeech();

    if (lastAction.type === 'rate') {
      const {
        wordId,
        wordText,
        previousSrsRecord,
        previousIndex,
        previousFlipped,
        previousSessionCompleted,
        previousSessionInitialRecord,
        previousActiveDueWordId,
        previousDueSession
      } = lastAction;

      // 1. Khôi phục bản ghi SRS
      const restored = { ...srsRecordsRef.current };
      if (previousSrsRecord) {
        restored[wordId] = previousSrsRecord;
      } else {
        delete restored[wordId];
      }
      commitSrsRecords(restored);

      // 2. Khôi phục sessionInitialRecordsRef
      if (previousSessionInitialRecord !== undefined) {
        sessionInitialRecordsRef.current[wordId] = previousSessionInitialRecord;
      } else {
        delete sessionInitialRecordsRef.current[wordId];
      }

      // 3. Khôi phục thẻ đến hạn đang hiện (lịch hẹn ngắn hạn tự khớp theo bản ghi SRS)
      setActiveDue(previousActiveDueWordId ?? null);
      isDueSessionRef.current = previousDueSession;

      // 4. Khôi phục vị trí thẻ và trạng thái lật
      setCurrentIndex(previousIndex);
      setIsFlipped(previousFlipped);
      setIsSessionCompleted(previousSessionCompleted);

      showToast(`Đã hoàn tác đánh giá từ "${wordText}"`);
    } else if (lastAction.type === 'star') {
      const { wordId, wordText, previousStarred } = lastAction;
      setStarredSet(prev => {
        const next = new Set(prev);
        if (previousStarred) {
          next.add(wordId);
        } else {
          next.delete(wordId);
        }
        saveStarredWords(next, currentLevelRef.current);
        return next;
      });
      showToast(`Đã hoàn tác gắn sao từ "${wordText}"`);
    }
  }, [showToast, commitSrsRecords, setActiveDue]);

  // Quiz / Cloze SRS Synchronization handler (chỉ cập nhật SRS, KHÔNG làm nhảy currentIndex của FlashcardDeck)
  const handleQuizSRSSync = useCallback((wordId, isCorrect) => {
    if (tabSyncRef.current?.isLocked) return;
    const currentRecord = srsRecordsRef.current[wordId];
    const updated = applyQuizResult(currentRecord, isCorrect);
    if (updated === currentRecord) return;
    commitSrsRecords({ ...srsRecordsRef.current, [wordId]: updated });
  }, [commitSrsRecords]);

  // Restore SRS and Starred data from backup file (Hỗ trợ cả v2 summary và v1)
  const handleRestoreData = useCallback((restoreResult) => {
    // 1. Luôn nạp lại state mới nhất từ storage cho cấp độ đang mở, bỏ các mốc phiên học của dữ liệu cũ
    reloadFromStorage(currentLevel);

    // 2. Nếu file sao lưu có chứa thông tin settings
    if (restoreResult?.settings?.currentLevel && restoreResult.settings.currentLevel !== currentLevel) {
      handleSelectLevel(restoreResult.settings.currentLevel);
    }
    if (restoreResult?.settings?.darkMode !== undefined) {
      setDarkMode(restoreResult.settings.darkMode);
    }

    // 3. Tương thích ngược với object đơn lẻ { level, srsRecords, starredList }
    if (restoreResult?.srsRecords && restoreResult?.level) {
      const lvl = restoreResult.level;
      saveSRSRecords(restoreResult.srsRecords, lvl);
      if (Array.isArray(restoreResult.starredList)) {
        saveStarredWords(new Set(restoreResult.starredList), lvl);
      }
      if (lvl === currentLevel) {
        setSrsRecords(restoreResult.srsRecords);
        if (Array.isArray(restoreResult.starredList)) {
          setStarredSet(new Set(restoreResult.starredList));
        }
      }
    }

    // 4. Phát tín hiệu đồng bộ cho các tab khác
    tabSyncRef.current?.broadcastDataUpdate(currentLevel, 'restore');
  }, [currentLevel, handleSelectLevel, reloadFromStorage]);

  // Sau khi đặt lại tiến độ: nạp lại dữ liệu trống và quay về đầu Unit 1
  const handleResetDone = useCallback(() => {
    reloadFromStorage(currentLevel);
    setCurrentUnit(1);
    setCurrentIndex(0);
    setIsFlipped(false);
    setIsSessionCompleted(false);
    setIsShuffled(false);
    setIsSmartSRSSort(false);
    setSrsQueueVersion(v => v + 1);
    tabSyncRef.current?.broadcastDataUpdate(currentLevel, 'reset');
  }, [currentLevel, reloadFromStorage]);

  // Tab Conflict session handlers
  const handleClaimTabSession = useCallback(() => {
    tabSyncRef.current?.claimActiveSession();
    setIsTabLocked(false);
    reloadFromStorage(currentLevel);
  }, [currentLevel, reloadFromStorage]);

  const handleReloadData = useCallback(() => {
    reloadFromStorage(currentLevel);
  }, [currentLevel, reloadFromStorage]);

  // Navigation handler
  const handleNavigate = useCallback((direction) => {
    markCurrentWordAsLearningIfNeeded();
    stopSpeech();
    setIsFlipped(false);
    // Đang hiện thẻ đến hạn: chuyển thẻ nghĩa là "Để sau", không đổi vị trí thẻ bị che bên dưới
    if (activeDueWordIdRef.current !== null) {
      handleDeferDue();
      return;
    }
    setIsSessionCompleted(false);
    setCurrentIndex(prev => {
      const next = prev + direction;
      if (next >= 0 && next < activeWords.length) return next;
      return prev;
    });
  }, [activeWords.length]);

  // Furigana toggle cycle
  const handleToggleFurigana = useCallback(() => {
    setFuriganaMode(prev => {
      if (prev === 'show') return 'hover';
      if (prev === 'hover') return 'hide';
      return 'show';
    });
  }, []);

  // Global Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e) => {
      // Vô hiệu hóa phím tắt khi tab đang bị khóa chống xung đột đa cửa sổ
      if (isTabLocked) return;

      // Ignore if user is typing in an input
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;

      // Khi đang mở bảng thống kê / phím tắt, không để phím bấm đánh giá nhầm thẻ phía sau
      if ((isStatsOpen || isShortcutOpen) && e.key !== 'Escape' && e.key !== '?') return;

      // Các tổ hợp Ctrl/Alt/Cmd khác (Ctrl+F, Ctrl+A...) thuộc về trình duyệt
      const isUndoCombo = (e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z');
      if ((e.ctrlKey || e.altKey || e.metaKey) && !isUndoCombo) return;

      // Hoàn tác (Undo): Ctrl + Z / Cmd + Z hoặc phím Z đơn ở chế độ Flashcard
      if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) {
        e.preventDefault();
        if (studyMode === 'flashcard') {
          handleUndo();
        }
      } else if (!e.ctrlKey && !e.altKey && !e.metaKey && (e.key === 'z' || e.key === 'Z')) {
        if (studyMode === 'flashcard') {
          e.preventDefault();
          handleUndo();
        }
      } else if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault(); // Prevent page scroll down!
        if (studyMode === 'flashcard') {
          handleToggleFlip();
        }
      } else if (e.key === '?') {
        e.preventDefault();
        setIsShortcutOpen(prev => !prev);
      } else if (e.key === 'Escape') {
        setIsShortcutOpen(false);
        setIsStatsOpen(false);
      } else if (e.key === 'ArrowLeft') {
        if (studyMode !== 'flashcard') return;
        e.preventDefault();
        handleNavigate(-1);
      } else if (e.key === 'ArrowRight') {
        if (studyMode !== 'flashcard') return;
        e.preventDefault();
        handleNavigate(1);
      } else if (e.key === 'f' || e.key === 'F') {
        handleToggleFurigana();
      } else if (e.key === 's' || e.key === 'S') {
        if (studyMode !== 'flashcard') return;
        const curWord = activeDueWord || activeWords[currentIndex];
        if (curWord) handleToggleStar(curWord.id);
      } else if (e.key === 'a' || e.key === 'A') {
        // Trong bài tập, phím A là chọn đáp án A
        if (studyMode !== 'flashcard') return;
        const curWord = activeDueWord || activeWords[currentIndex];
        if (curWord) speakJapanese(curWord.word, soundSpeed);
      } else if (['1', '2', '3', '4'].includes(e.key)) {
        const curWord = activeDueWord || activeWords[currentIndex];
        if (curWord && studyMode === 'flashcard' && (!isSessionCompleted || activeDueWord)) {
          handleRateSRS(curWord.id, Number(e.key));
        }
      } else if (e.key === 'q' || e.key === 'Q') {
        markCurrentWordAsLearningIfNeeded();
        setStudyMode(prev => {
          const modes = ['flashcard', 'quiz', 'cloze', 'dictionary'];
          const nextIdx = (modes.indexOf(prev) + 1) % modes.length;
          return modes[nextIdx];
        });
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeWords, activeDueWord, currentIndex, soundSpeed, studyMode, isTabLocked, isStatsOpen, isShortcutOpen, isSessionCompleted, handleNavigate, handleToggleFlip, handleToggleFurigana, handleToggleStar, handleRateSRS, handleUndo]);

  // Learned count
  const learnedCount = useMemo(() => {
    return Object.values(srsRecords).filter(r => r.stage === 'good' || r.stage === 'easy').length;
  }, [srsRecords]);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 transition-colors">
      
      {/* Top Header */}
      <Header
        currentLevel={currentLevel}
        onSelectLevel={handleSelectLevel}
        currentUnit={currentUnit}
        onSelectUnit={setCurrentUnit}
        unitSummaries={unitSummaries}
        studyMode={studyMode}
        onSelectMode={(mode) => {
          markCurrentWordAsLearningIfNeeded();
          setStudyMode(mode);
        }}
        furiganaMode={furiganaMode}
        onToggleFurigana={handleToggleFurigana}
        soundSpeed={soundSpeed}
        onChangeSoundSpeed={setSoundSpeed}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode(prev => !prev)}
        onOpenShortcuts={() => setIsShortcutOpen(true)}
        onOpenStats={() => setIsStatsOpen(true)}
        learnedCount={learnedCount}
        totalWordsCount={allWords.length}
      />

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col items-center justify-center">
        {studyMode === 'flashcard' && (
          <FlashcardDeck
            words={activeWords}
            currentIndex={currentIndex}
            onNavigate={handleNavigate}
            onRateSRS={handleRateSRS}
            srsRecords={srsRecords}
            starredSet={starredSet}
            onToggleStar={handleToggleStar}
            furiganaMode={furiganaMode}
            soundSpeed={soundSpeed}
            isFlipped={isFlipped}
            onToggleFlip={handleToggleFlip}
            onShuffle={handleShuffle}
            isSmartSRSSort={isSmartSRSSort}
            onToggleSmartSRS={handleToggleSmartSRS}
            isSessionCompleted={isSessionCompleted}
            onRestartSession={handleRestartSession}
            onSwitchToQuiz={() => setStudyMode('quiz')}
            onSwitchToCloze={() => setStudyMode('cloze')}
            onUndo={handleUndo}
            canUndo={canUndo}
            activeDueWord={activeDueWord}
            activeDueEntry={activeDueEntry}
            pendingLearningList={pendingLearningList}
            dueReviewCount={dueReviewCount}
            onStartDueReview={handleStartDueReview}
            onDeferDue={handleDeferDue}
            onReviewScheduledNow={handleReviewScheduledNow}
          />
        )}

        {(studyMode === 'quiz' || openedExercises.quiz) && (
          <div className={studyMode === 'quiz' ? 'contents' : 'hidden'}>
          <QuizMode
            isActive={studyMode === 'quiz' && !isTabLocked && !isStatsOpen && !isShortcutOpen}
            allWords={allWords}
            currentUnit={currentUnit}
            currentLevel={currentLevel}
            furiganaMode={furiganaMode}
            soundSpeed={soundSpeed}
            onQuizSRSSync={handleQuizSRSSync}
            srsRecords={srsRecords}
            starredSet={starredSet}
            onSwitchToFlashcard={() => setStudyMode('flashcard')}
            onSelectUnit={setCurrentUnit}
          />
          </div>
        )}

        {(studyMode === 'cloze' || openedExercises.cloze) && (
          <div className={studyMode === 'cloze' ? 'contents' : 'hidden'}>
          <ClozeQuiz
            isActive={studyMode === 'cloze' && !isTabLocked && !isStatsOpen && !isShortcutOpen}
            allWords={allWords}
            currentUnit={currentUnit}
            currentLevel={currentLevel}
            furiganaMode={furiganaMode}
            soundSpeed={soundSpeed}
            onQuizSRSSync={handleQuizSRSSync}
            srsRecords={srsRecords}
            starredSet={starredSet}
            onSwitchToFlashcard={() => setStudyMode('flashcard')}
            onSelectUnit={setCurrentUnit}
          />
          </div>
        )}

        {studyMode === 'dictionary' && (
          <DictionaryView
            allWords={allWords}
            currentUnit={currentUnit}
            onSelectUnit={setCurrentUnit}
            srsRecords={srsRecords}
            starredSet={starredSet}
            onToggleStar={handleToggleStar}
            furiganaMode={furiganaMode}
            soundSpeed={soundSpeed}
          />
        )}
      </main>

      {/* Modals */}
      <ShortcutModal
        isOpen={isShortcutOpen}
        onClose={() => setIsShortcutOpen(false)}
      />

      <StatsModal
        isOpen={isStatsOpen}
        onClose={() => setIsStatsOpen(false)}
        currentLevel={currentLevel}
        allWords={allWords}
        unitSummaries={unitSummaries}
        srsRecords={srsRecords}
        starredSet={starredSet}
        onRestoreData={handleRestoreData}
        onResetDone={handleResetDone}
      />

      <TabConflictModal
        isOpen={isTabLocked}
        onClaimSession={handleClaimTabSession}
        onReloadData={handleReloadData}
      />

      {/* Footer */}
      <footer className="border-t border-slate-200/60 dark:border-slate-800/60 py-3 text-center text-xs text-slate-400 dark:text-slate-500">
        <p>
          Mimikara Oboeru JLPT (N3 • N2 • N1) Flashcard App • Đang học cấp độ <strong className="text-indigo-600 dark:text-indigo-400">{currentLevel}</strong> ({allWords.length} từ vựng, {unitSummaries.length} Unit) • Nhấn <kbd className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 font-mono text-[10px]">?</kbd> xem phím tắt
        </p>
      </footer>

      {/* Toast Notification cho Hoàn tác */}
      {toastMessage && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-2xl bg-slate-900/95 text-white dark:bg-white dark:text-slate-900 text-xs sm:text-sm font-semibold shadow-2xl border border-slate-700/50 dark:border-slate-200/50 backdrop-blur-md flex items-center gap-2 animate-bounce">
          <RotateCcw className="w-4 h-4 text-indigo-400 dark:text-indigo-600 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

    </div>
  );
}
