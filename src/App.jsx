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
  loadIntradaySchedule,
  saveIntradaySchedule
} from './utils/srs';
import { speakJapanese, stopSpeech } from './utils/audio';
import { TabSyncManager } from './utils/tabSync';

const DATASETS = {
  N1: mimikaraN1,
  N2: mimikaraN2,
  N3: mimikaraN3
};

export default function App() {
  // Level State: 'N1' | 'N2' | 'N3'
  const [currentLevel, setCurrentLevel] = useState(() => {
    return localStorage.getItem('mimikara_level') || 'N1';
  });

  const activeData = DATASETS[currentLevel] || DATASETS.N1;
  const allWords = activeData.vocabulary || [];
  const unitSummaries = activeData.unitSummaries || [];

  // App States
  const [currentUnit, setCurrentUnit] = useState(1); // Default to Unit 1
  const [studyMode, setStudyMode] = useState('flashcard'); // 'flashcard', 'quiz', 'cloze', 'dictionary'
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [furiganaMode, setFuriganaMode] = useState('show'); // 'show', 'hover', 'hide'
  const [soundSpeed, setSoundSpeed] = useState(1.0);
  const [isShuffled, setIsShuffled] = useState(false);
  const [shuffleSeed, setShuffleSeed] = useState(0);
  const [isSmartSRSSort, setIsSmartSRSSort] = useState(false);

  const [darkMode, setDarkMode] = useState(() => {
    return localStorage.getItem('mimikara_dark_mode') === 'true' || 
      window.matchMedia('(prefers-color-scheme: dark)').matches;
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

  // Hàng đợi hẹn giờ ôn tập ngắn hạn trong phiên (1 phút, 6 phút, 10 phút)
  const [intradaySchedule, setIntradaySchedule] = useState(() => loadIntradaySchedule(currentLevel));
  const [activeDueWordId, setActiveDueWordId] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const intradayScheduleRef = useRef(intradaySchedule);
  intradayScheduleRef.current = intradaySchedule;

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
          setSrsRecords(loadSRSRecords(curLvl));
          setStarredSet(loadStarredWords(curLvl));
        }
      }
    });

    tabSyncRef.current = manager;

    return () => {
      manager.destroy();
    };
  }, []);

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
    localStorage.setItem('mimikara_level', lvl);
    setCurrentUnit(1);
    setCurrentIndex(0);
    setIsFlipped(false);
    setIsShuffled(false);
    setIsSmartSRSSort(false);
    setIsSessionCompleted(false);
    sessionInitialRecordsRef.current = {};
    undoStackRef.current = [];
    setCanUndo(false);
    const loadedSchedule = loadIntradaySchedule(lvl);
    intradayScheduleRef.current = loadedSchedule;
    setIntradaySchedule(loadedSchedule);
    activeDueWordIdRef.current = null;
    setActiveDueWordId(null);
    setSrsQueueVersion(v => v + 1);
    setSrsRecords(loadSRSRecords(lvl));
    setStarredSet(loadStarredWords(lvl));
  }, [currentLevel]);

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
    activeDueWordIdRef.current = null;
    setActiveDueWordId(null);
    setSrsQueueVersion(v => v + 1);
  }, [currentUnit]);

  // Bộ đếm thời gian thực (1 giây/lần) theo dõi các thẻ hẹn ôn lại ngắn hạn (1 phút, 6 phút, 10 phút)
  useEffect(() => {
    const entries = Object.values(intradaySchedule);
    if (entries.length === 0) return;

    const checkDueCards = () => {
      const currentNow = Date.now();
      setNowMs(currentNow);

      if (studyModeRef.current !== 'flashcard' || isRatingLockedRef.current) return;

      // Tìm các thẻ đã đến hạn (dueAt <= currentNow) thuộc Unit hiện tại (hoặc toàn cấp độ nếu currentUnit === 0)
      const dueEntries = Object.values(intradayScheduleRef.current)
        .filter(item => {
          if (item.dueAt > currentNow) return false;
          const wordObj = allWordsRef.current.find(w => w.id === item.wordId);
          if (!wordObj) return false;
          return currentUnit === 0 || wordObj.unit === currentUnit;
        })
        .sort((a, b) => a.dueAt - b.dueAt);

      if (dueEntries.length > 0 && activeDueWordIdRef.current === null) {
        const firstDue = dueEntries[0];
        activeDueWordIdRef.current = firstDue.wordId;
        setActiveDueWordId(firstDue.wordId);
        setIsFlipped(false);
        setIsSessionCompleted(false);
        stopSpeech();
        showToast(`⏰ Đã đến hạn ôn lại (${firstDue.intervalLabel}): "${firstDue.wordText}"!`);
      }
    };

    checkDueCards();
    const timer = setInterval(checkDueCards, 1000);
    return () => clearInterval(timer);
  }, [intradaySchedule, currentUnit, studyMode, showToast]);

  // Danh sách thẻ đang đếm ngược & thẻ đã đến hạn trong Unit hiện tại
  const { pendingLearningList, dueLearningList, activeDueWord, activeDueEntry } = useMemo(() => {
    const pending = [];
    const due = [];

    for (const item of Object.values(intradaySchedule)) {
      const wordObj = allWords.find(w => w.id === item.wordId);
      if (!wordObj) continue;
      if (currentUnit !== 0 && wordObj.unit !== currentUnit) continue;

      const remainingSeconds = Math.max(0, Math.ceil((item.dueAt - nowMs) / 1000));
      const enriched = {
        ...item,
        word: wordObj,
        remainingSeconds
      };

      if (item.dueAt <= nowMs) {
        due.push(enriched);
      } else {
        pending.push(enriched);
      }
    }

    pending.sort((a, b) => a.dueAt - b.dueAt);
    due.sort((a, b) => a.dueAt - b.dueAt);

    const dueWordObj = activeDueWordId ? (allWords.find(w => w.id === activeDueWordId) || null) : null;
    const dueEntryObj = activeDueWordId ? (intradaySchedule[activeDueWordId] || null) : null;

    return {
      pendingLearningList: pending,
      dueLearningList: due,
      activeDueWord: dueWordObj,
      activeDueEntry: dueEntryObj
    };
  }, [intradaySchedule, allWords, currentUnit, nowMs, activeDueWordId]);

  // Cho phép người dùng bấm "Ôn ngay" trên thanh đếm ngược để kiểm tra lại thẻ đang chờ mà không cần đợi hết giờ
  const handleReviewScheduledNow = useCallback((targetWordId) => {
    const entry = intradayScheduleRef.current[targetWordId];
    if (!entry) return;

    const nowTime = Date.now();
    const nextSchedule = {
      ...intradayScheduleRef.current,
      [targetWordId]: {
        ...entry,
        dueAt: nowTime
      }
    };
    intradayScheduleRef.current = nextSchedule;
    setIntradaySchedule(nextSchedule);
    saveIntradaySchedule(nextSchedule, currentLevelRef.current);
    setNowMs(nowTime);

    activeDueWordIdRef.current = targetWordId;
    setActiveDueWordId(targetWordId);
    setIsFlipped(false);
    setIsSessionCompleted(false);
    stopSpeech();
    showToast(`⏰ Đang ôn lại thẻ "${entry.wordText}" (${entry.intervalLabel})`);
  }, [showToast]);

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
    const prevScheduleSnapshot = { ...intradayScheduleRef.current };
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
      previousIntradaySchedule: prevScheduleSnapshot,
      previousActiveDueWordId: prevActiveDueId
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

    const baseRecordSnapshot = sessionInitialRecordsRef.current[wordId];
    const computedNext = calculateNextReview(baseRecordSnapshot, rating);

    setSrsRecords(prev => {
      // CHỐNG SPAM CHU KỲ:
      // Lưu lại bản ghi gốc trước khi bắt đầu phiên học (nếu bấm nhiều lần trên cùng 1 từ, dùng lại bản ghi gốc)
      // để không bị nhân dồn chu kỳ liên tục khi bấm mãi nút Rất vững!
      if (sessionInitialRecordsRef.current[wordId] === undefined) {
        sessionInitialRecordsRef.current[wordId] = prev[wordId] || null;
      }
      const baseRecord = sessionInitialRecordsRef.current[wordId];
      const updated = calculateNextReview(baseRecord, rating);
      const next = { ...prev, [wordId]: updated };
      saveSRSRecords(next, currentLevelRef.current);
      return next;
    });

    // Cập nhật hàng đợi hẹn giờ ôn tập ngắn hạn trong phiên (1 phút / 6 phút / 10 phút)
    const nextSchedule = { ...intradayScheduleRef.current };
    if (computedNext.interval < 1 && (computedNext.state === 'learning' || computedNext.state === 'relearning')) {
      const dueAtMs = new Date(computedNext.nextReview).getTime();
      const label = formatIntervalLabel(computedNext.interval);
      nextSchedule[wordId] = {
        wordId,
        wordText: curWord?.word || '',
        dueAt: dueAtMs,
        intervalDays: computedNext.interval,
        intervalLabel: label,
        rating,
        scheduledAt: nowTime
      };
      showToast(`⏳ Đã hẹn ôn lại "${curWord?.word || ''}" sau ${label}`);
    } else {
      delete nextSchedule[wordId];
    }
    intradayScheduleRef.current = nextSchedule;
    setIntradaySchedule(nextSchedule);
    saveIntradaySchedule(nextSchedule, currentLevelRef.current);
    setNowMs(nowTime);

    // Kiểm tra xem có thẻ ngắn hạn nào khác đã đến hạn (dueAt <= nowTime) đang chờ hiển thị ngay không
    const otherDueEntries = Object.values(nextSchedule)
      .filter(item => item.wordId !== wordId && item.dueAt <= nowTime)
      .sort((a, b) => a.dueAt - b.dueAt);

    if (isReviewingDueCard) {
      if (otherDueEntries.length > 0) {
        const nextDueId = otherDueEntries[0].wordId;
        activeDueWordIdRef.current = nextDueId;
        setActiveDueWordId(nextDueId);
      } else {
        activeDueWordIdRef.current = null;
        setActiveDueWordId(null);
      }

      // Nếu thẻ đến hạn vừa ôn trùng với thẻ ở vị trí currentIndex hiện tại (ví dụ thẻ cuối cùng của phiên), tiến lên
      if (activeWordsRef.current[currentIndexRef.current]?.id === wordId) {
        setCurrentIndex(prev => {
          if (prev >= activeWords.length - 1) {
            if (otherDueEntries.length === 0) {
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
        if (otherDueEntries.length === 0) {
          setIsSessionCompleted(true);
          confetti({ particleCount: 70, spread: 60, origin: { y: 0.6 } });
        }
        return prev;
      }
      return prev + 1;
    });

    if (otherDueEntries.length > 0) {
      const nextDueId = otherDueEntries[0].wordId;
      activeDueWordIdRef.current = nextDueId;
      setActiveDueWordId(nextDueId);
    }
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
        previousIntradaySchedule,
        previousActiveDueWordId
      } = lastAction;

      // 1. Khôi phục bản ghi SRS
      setSrsRecords(prev => {
        const next = { ...prev };
        if (previousSrsRecord) {
          next[wordId] = previousSrsRecord;
        } else {
          delete next[wordId];
        }
        saveSRSRecords(next, currentLevelRef.current);
        return next;
      });

      // 2. Khôi phục sessionInitialRecordsRef
      if (previousSessionInitialRecord !== undefined) {
        sessionInitialRecordsRef.current[wordId] = previousSessionInitialRecord;
      } else {
        delete sessionInitialRecordsRef.current[wordId];
      }

      // 3. Khôi phục hàng đợi hẹn giờ ngắn hạn
      if (previousIntradaySchedule) {
        intradayScheduleRef.current = previousIntradaySchedule;
        setIntradaySchedule(previousIntradaySchedule);
        saveIntradaySchedule(previousIntradaySchedule, currentLevelRef.current);
      }
      activeDueWordIdRef.current = previousActiveDueWordId ?? null;
      setActiveDueWordId(previousActiveDueWordId ?? null);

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
  }, [showToast]);

  // Quiz / Cloze SRS Synchronization handler (chỉ cập nhật SRS, KHÔNG làm nhảy currentIndex của FlashcardDeck)
  const handleQuizSRSSync = useCallback((wordId, isCorrect) => {
    setSrsRecords(prev => {
      const currentRecord = prev[wordId]; // Đọc từ prev để tránh stale closure!
      const rating = isCorrect ? 3 : 1;
      const updated = calculateNextReview(currentRecord, rating);
      const next = { ...prev, [wordId]: updated };
      saveSRSRecords(next, currentLevel);
      return next;
    });
  }, [currentLevel]);

  // Restore SRS and Starred data from backup file (Hỗ trợ cả v2 summary và v1)
  const handleRestoreData = useCallback((restoreResult) => {
    // 1. Luôn nạp lại state mới nhất từ storage cho cấp độ đang mở
    setSrsRecords(loadSRSRecords(currentLevel));
    setStarredSet(loadStarredWords(currentLevel));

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
  }, [currentLevel, handleSelectLevel]);

  // Tab Conflict session handlers
  const handleClaimTabSession = useCallback(() => {
    tabSyncRef.current?.claimActiveSession();
    setIsTabLocked(false);
    setSrsRecords(loadSRSRecords(currentLevel));
    setStarredSet(loadStarredWords(currentLevel));
  }, [currentLevel]);

  const handleReloadData = useCallback(() => {
    setSrsRecords(loadSRSRecords(currentLevel));
    setStarredSet(loadStarredWords(currentLevel));
  }, [currentLevel]);

  // Navigation handler
  const handleNavigate = useCallback((direction) => {
    markCurrentWordAsLearningIfNeeded();
    stopSpeech();
    setIsFlipped(false);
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
        e.preventDefault();
        handleNavigate(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNavigate(1);
      } else if (e.key === 'f' || e.key === 'F') {
        handleToggleFurigana();
      } else if (e.key === 's' || e.key === 'S') {
        const curWord = activeDueWord || activeWords[currentIndex];
        if (curWord) handleToggleStar(curWord.id);
      } else if (e.key === 'a' || e.key === 'A') {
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
  }, [activeWords, activeDueWord, currentIndex, soundSpeed, studyMode, isTabLocked, isSessionCompleted, handleNavigate, handleToggleFlip, handleToggleFurigana, handleToggleStar, handleRateSRS, handleUndo]);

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
            dueLearningCount={dueLearningList.length}
            onReviewScheduledNow={handleReviewScheduledNow}
          />
        )}

        {studyMode === 'quiz' && (
          <QuizMode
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
        )}

        {studyMode === 'cloze' && (
          <ClozeQuiz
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
