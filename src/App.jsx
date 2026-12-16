import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { RotateCcw } from 'lucide-react';
import confetti from 'canvas-confetti';
import Header from './components/Header';
import FlashcardDeck from './components/FlashcardDeck';
import QuizMode from './components/QuizMode';
import ClozeQuiz from './components/ClozeQuiz';
import ExerciseTabs, { EXERCISE_TYPES } from './components/ExerciseTabs';
import DictionaryView from './components/DictionaryView';
import StatsModal from './components/StatsModal';
import SettingsModal from './components/SettingsModal';
import ShortcutModal from './components/ShortcutModal';
import TabConflictModal from './components/TabConflictModal';
import { 
  loadSRSRecords, 
  saveSRSRecords, 
  loadStarredWords, 
  saveStarredWords,
  calculateNextReview,
  formatIntervalLabel,
  applyQuizResult,
  buildIntradaySchedule,
  getDueReviewQueue,
  getDueTime,
  getNewWordsForToday,
  isMastered
} from './utils/srs';
import { stopSpeech } from './utils/audio';
import { seededShuffle } from './utils/shuffle';
import { TabSyncManager } from './utils/tabSync';
import { DATASETS, isLevel, loadLevelData } from './data/levels';
import { loadPositions, saveUnitPosition, getUnitWordId, indexOfWord, pickIndexForUnitChange } from './utils/position.js';

const FURIGANA_MODES = ['show', 'hover', 'hide'];
const SOUND_SPEEDS = [0.8, 1.0, 1.2];
const DEFAULT_NEW_PER_DAY = 15;
const getUnitKey = (level) => `mimikara_${level.toLowerCase()}_unit`;

// Unit đang học gần nhất của một cấp độ (0 = tất cả Unit)
function loadSavedUnit(level) {
  const raw = localStorage.getItem(getUnitKey(level));
  if (raw === null) return 1;
  const unit = Number(raw);
  const units = DATASETS[level]?.unitSummaries || [];
  return unit === 0 || units.some(u => u.unit === unit) ? unit : 1;
}

// Từ đang học gần nhất của một cấp độ, lưu theo id để F5 quay lại đúng từ đó
function loadSavedIndex(level, unit) {
  const words = DATASETS[level]?.vocabulary || [];
  const list = unit === 0 ? words : words.filter(w => w.unit === unit);
  const index = indexOfWord(list, getUnitWordId(loadPositions(localStorage, level), unit));
  return index >= 0 ? index : 0;
}

export default function App() {
  // Level State: 'N1' | 'N2' | 'N3'
  const [currentLevel, setCurrentLevel] = useState(() => {
    // main.jsx đã tải sẵn dữ liệu của cấp độ này
    const saved = localStorage.getItem('mimikara_level');
    return isLevel(saved) ? saved : 'N1';
  });

  const activeData = DATASETS[currentLevel];
  const allWords = activeData.vocabulary || [];
  const unitSummaries = activeData.unitSummaries || [];

  // App States
  const [currentUnit, setCurrentUnit] = useState(() => loadSavedUnit(currentLevel));
  const [studyMode, setStudyMode] = useState('flashcard'); // 'flashcard', 'exercise', 'dictionary'
  const [exerciseType, setExerciseType] = useState('meaning'); // xem EXERCISE_TYPES
  // Dạng trắc nghiệm gần nhất: giữ nguyên khi chuyển sang Điền câu để bài làm dở không bị dựng lại
  const [quizDirection, setQuizDirection] = useState('kanji_to_meaning');
  const handleSelectExercise = useCallback((type) => {
    setExerciseType(type);
    const direction = EXERCISE_TYPES.find(t => t.id === type)?.direction;
    if (direction) setQuizDirection(direction);
    setStudyMode('exercise');
  }, []);
  const isQuizVisible = studyMode === 'exercise' && exerciseType !== 'cloze';
  const isClozeVisible = studyMode === 'exercise' && exerciseType === 'cloze';
  // Bài tập đã mở thì giữ nguyên (chỉ ẩn đi) để chuyển chế độ rồi quay lại không mất bài làm dở
  const [openedExercises, setOpenedExercises] = useState({ quiz: false, cloze: false });
  useEffect(() => {
    if (!isQuizVisible && !isClozeVisible) return;
    const key = isClozeVisible ? 'cloze' : 'quiz';
    setOpenedExercises(prev => (prev[key] ? prev : { ...prev, [key]: true }));
  }, [isQuizVisible, isClozeVisible]);
  const [currentIndex, setCurrentIndex] = useState(() => loadSavedIndex(currentLevel, currentUnit));
  // Vị trí cần khôi phục khi vừa mở app hoặc vừa đổi cấp độ (hiệu ứng đổi Unit bên dưới sẽ dùng nó thay cho 0)
  const restoreIndexRef = useRef({ level: currentLevel, unit: currentUnit, index: currentIndex });
  // Từ bộ thẻ đang xem (không phải thẻ đến hạn xen vào), kèm cấp độ vì id chỉ duy nhất trong một cấp độ
  const lastStudiedWordRef = useRef({ level: null, id: null });
  const [isFlipped, setIsFlipped] = useState(false);
  const [furiganaMode, setFuriganaMode] = useState(() => {
    const saved = localStorage.getItem('mimikara_furigana_mode');
    return FURIGANA_MODES.includes(saved) ? saved : 'show';
  });
  const [soundSpeed, setSoundSpeed] = useState(() => {
    const saved = Number(localStorage.getItem('mimikara_sound_speed'));
    return SOUND_SPEEDS.includes(saved) ? saved : 1.0;
  });
  // Số từ mới mỗi ngày
  const [newPerDay, setNewPerDay] = useState(() => {
    const saved = localStorage.getItem('mimikara_new_per_day');
    const value = Number(saved);
    return saved !== null && Number.isInteger(value) && value >= 0 ? value : DEFAULT_NEW_PER_DAY;
  });
  const newWordsOptionsRef = useRef(null);
  newWordsOptionsRef.current = { newPerDay, startUnit: currentUnit || 1 };
  const [isShuffled, setIsShuffled] = useState(false);
  const [shuffleSeed, setShuffleSeed] = useState(0);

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
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const isModalOpen = isShortcutOpen || isStatsOpen || isSettingsOpen;

  // Multi-tab Conflict Prevention State
  const [isTabLocked, setIsTabLocked] = useState(false);
  const tabSyncRef = useRef(null);
  const scrollCardRef = useRef(null); // FlashcardDeck đặt hàm cuộn mặt sau: (dir: 1 | -1)
  const speakFrontRef = useRef(null); // FlashcardDeck đặt hàm đọc: ('word' | 'sentence')
  const currentLevelRef = useRef(currentLevel);

  const isFlippedRef = useRef(isFlipped);
  const activeWordsRef = useRef([]);
  const currentIndexRef = useRef(currentIndex);
  const studyModeRef = useRef(studyMode);

  // Phiên học SRS & chống spam chu kỳ
  const [isSessionCompleted, setIsSessionCompleted] = useState(false);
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
  // Đang trong phiên "Học hôm nay": ôn hết thẻ đến hạn rồi tới từ mới của ngày
  const isDueSessionRef = useRef(false);
  // Các thẻ người dùng chọn "Để sau": không tự bật lên nữa cho tới khi được đánh giá lại hoặc mở lại ứng dụng
  const deferredDueIdsRef = useRef(new Set());
  // Thẻ đến hạn vừa bật ra lúc chuyển thẻ (trong 600ms): bỏ qua phím chuyển thẻ bấm lặp
  const justPoppedDueRef = useRef(false);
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

  // Thẻ tiếp theo: trong phiên "Học hôm nay" lấy mọi thẻ đến hạn rồi tới từ mới, ngoài phiên chỉ lấy thẻ hẹn 1/6/10 phút
  const findNextDueWordId = useCallback((records, nowTime, excludeId = null) => {
    if (isDueSessionRef.current) {
      const next = [
        ...getDueReviewQueue(allWordsRef.current, records, nowTime),
        ...getNewWordsForToday(allWordsRef.current, records, newWordsOptionsRef.current, nowTime)
      ].find(w => w.id !== excludeId);
      return next ? next.id : null;
    }
    const due = Object.values(buildIntradaySchedule(allWordsRef.current, records))
      .filter(item => item.dueAt <= nowTime && item.wordId !== excludeId && !deferredDueIdsRef.current.has(item.wordId))
      .sort((a, b) => a.dueAt - b.dueAt);
    return due.length > 0 ? due[0].wordId : null;
  }, []);

  // Hiện một thẻ đến hạn thay cho thẻ đang xem (chỉ gọi lúc chuyển thẻ, không chen ngang thẻ đang học)
  const popDueCard = useCallback((dueId) => {
    // Khóa phím đánh giá và phím chuyển thẻ trong chốc lát để phím vừa bấm cho thẻ cũ không rơi vào thẻ vừa hiện
    isRatingLockedRef.current = true;
    justPoppedDueRef.current = true;
    setTimeout(() => {
      isRatingLockedRef.current = false;
      justPoppedDueRef.current = false;
    }, 600);

    setActiveDue(dueId);
    setIsFlipped(false);
    setIsSessionCompleted(false);
    stopSpeech();
    const entry = buildIntradaySchedule(allWordsRef.current, srsRecordsRef.current)[dueId];
    if (entry) showToast(`⏰ Đã đến hạn ôn lại (${entry.intervalLabel}): "${entry.wordText}"!`);
  }, [setActiveDue, showToast]);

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
    localStorage.setItem('mimikara_new_per_day', newPerDay);
  }, [furiganaMode, soundSpeed, newPerDay]);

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
  const requestedLevelRef = useRef(currentLevel);
  const handleSelectLevel = useCallback(async (lvl) => {
    requestedLevelRef.current = lvl;
    if (lvl === currentLevelRef.current) return;
    try {
      await loadLevelData(lvl);
    } catch (e) {
      console.error('Failed to load level data', e);
      showToast(`Không tải được dữ liệu ${lvl}. Hãy tải lại trang.`);
      return;
    }
    // Người dùng đã chọn cấp độ khác trong lúc chờ tải
    if (requestedLevelRef.current !== lvl) return;
    stopSpeech();
    setCurrentLevel(lvl);
    currentLevelRef.current = lvl;
    localStorage.setItem('mimikara_level', lvl);
    const savedUnit = loadSavedUnit(lvl);
    const savedIndex = loadSavedIndex(lvl, savedUnit);
    restoreIndexRef.current = { level: lvl, unit: savedUnit, index: savedIndex };
    setCurrentUnit(savedUnit);
    setCurrentIndex(savedIndex);
    setIsFlipped(false);
    setIsShuffled(false);
    setIsSessionCompleted(false);
    reloadFromStorage(lvl);
  }, [reloadFromStorage, showToast]);

  // Filter words for current unit (TÁCH BIỆT srsRecords để danh sách trong phiên học ổn định, không bị xáo trộn giữa chừng)
  const activeWords = useMemo(() => {
    let list = currentUnit === 0 
      ? [...allWords] 
      : allWords.filter(w => w.unit === currentUnit);
    
    if (isShuffled) {
      list = seededShuffle(list, shuffleSeed);
    }

    return list;
  }, [allWords, currentUnit, isShuffled, shuffleSeed]);

  // Luôn cập nhật ref đồng bộ để các handler luôn có dữ liệu mới nhất
  activeWordsRef.current = activeWords;
  currentIndexRef.current = currentIndex;
  isFlippedRef.current = isFlipped;
  studyModeRef.current = studyMode;

  // Reset index & flip state when unit changes (trừ lúc vừa mở app/đổi cấp độ: giữ từ đang học dở)
  // Phải đứng TRƯỚC hiệu ứng lưu vị trí bên dưới: nó đọc chỗ dừng của Unit mới trước khi bị ghi đè
  useEffect(() => {
    stopSpeech();
    // Không xóa mốc khi còn khớp: StrictMode chạy hiệu ứng hai lần lúc mở app
    const restore = restoreIndexRef.current;
    const shouldRestore = restore && restore.level === currentLevelRef.current && restore.unit === currentUnit;
    if (!shouldRestore) restoreIndexRef.current = null;
    // Người dùng đổi Unit: giữ từ đang xem nếu có trong danh sách mới, không thì về chỗ đã dừng của Unit đó
    const level = currentLevelRef.current;
    const savedId = getUnitWordId(loadPositions(localStorage, level), currentUnit);
    const nextIndex = shouldRestore
      ? restore.index
      : pickIndexForUnitChange(activeWordsRef.current, lastStudiedWordRef.current.level === level ? lastStudiedWordRef.current.id : null, savedId);
    setCurrentIndex(nextIndex);
    setIsFlipped(false);
    setIsSessionCompleted(false);
    sessionInitialRecordsRef.current = {};
    undoStackRef.current = [];
    setCanUndo(false);
    setActiveDue(null);
  }, [currentUnit, setActiveDue]);

  // Ghi nhớ từ đang học (theo thứ tự trong Unit) để tải lại trang không quay về từ đầu
  useEffect(() => {
    const word = activeWords[currentIndex];
    if (!word) return;
    lastStudiedWordRef.current = { level: currentLevel, id: word.id };
    saveUnitPosition(localStorage, currentLevel, currentUnit, word.id);
  },[currentLevel, currentUnit, activeWords, currentIndex]);

  // Bộ đếm thời gian thực theo dõi thẻ đến hạn trong toàn cấp độ (không giới hạn ở Unit đang mở)
  // Thẻ đến hạn KHÔNG chen ngang thẻ đang học: nó chờ tới lúc chuyển thẻ (đánh giá hoặc bấm trước/sau).
  // Bộ đếm chỉ tự hiện thẻ khi không có thẻ nào đang học dở: màn hình hoàn thành phiên, hoặc vừa mở chế độ Flashcard.
  const lastCheckedStudyModeRef = useRef(null);
  useEffect(() => {
    const justEnteredMode = lastCheckedStudyModeRef.current !== studyMode;
    lastCheckedStudyModeRef.current = studyMode;

    const checkDueCards = (allowPopMidCard) => {
      const currentNow = Date.now();
      setNowMs(currentNow);

      if (studyModeRef.current !== 'flashcard' || isRatingLockedRef.current || isFlippedRef.current) return;
      if (activeDueWordIdRef.current !== null) return;
      if (!allowPopMidCard && !isSessionCompletedRef.current) return;

      const dueId = findNextDueWordId(srsRecordsRef.current, currentNow);
      if (dueId !== null) popDueCard(dueId);
    };

    checkDueCards(justEnteredMode);
    const hasScheduled = Object.keys(intradaySchedule).length > 0;
    const timer = setInterval(() => checkDueCards(false), hasScheduled ? 1000 : 30000);
    return () => clearInterval(timer);
  }, [intradaySchedule, studyMode, findNextDueWordId, popDueCard]);

  // Thẻ đang đếm ngược, số thẻ đến hạn và thẻ đến hạn đang hiện (tính trên toàn cấp độ)
  const { pendingLearningList, heldDueList, activeDueWord, activeDueEntry } = useMemo(() => {
    const pending = Object.values(intradaySchedule)
      .filter(item => item.dueAt > nowMs)
      .map(item => ({ ...item, remainingSeconds: Math.ceil((item.dueAt - nowMs) / 1000) }))
      .sort((a, b) => a.dueAt - b.dueAt);
    // Thẻ đã đến hạn nhưng đang chờ người dùng học xong thẻ hiện tại (bỏ qua thẻ "Để sau")
    const held = activeDueWordId !== null ? [] : Object.values(intradaySchedule)
      .filter(item => item.dueAt <= nowMs && !deferredDueIdsRef.current.has(item.wordId))
      .sort((a, b) => a.dueAt - b.dueAt);

    return {
      pendingLearningList: pending,
      heldDueList: held,
      activeDueWord: activeDueWordId !== null ? (allWords.find(w => w.id === activeDueWordId) || null) : null,
      activeDueEntry: activeDueWordId !== null ? (intradaySchedule[activeDueWordId] || null) : null
    };
  }, [intradaySchedule, allWords, nowMs, activeDueWordId]);

  const dueReviewCount = useMemo(
    () => getDueReviewQueue(allWords, srsRecords, nowMs).length,
    [allWords, srsRecords, nowMs]
  );

  const newTodayCount = useMemo(
    () => getNewWordsForToday(allWords, srsRecords, { newPerDay, startUnit: currentUnit || 1 }, nowMs).length,
    [allWords, srsRecords, newPerDay, currentUnit, nowMs]
  );

  // Bấm "Ôn ngay" trên thanh đếm ngược để ôn thẻ đang chờ mà không cần đợi hết giờ
  const handleReviewScheduledNow = useCallback((targetWordId) => {
    setActiveDue(targetWordId);
    setIsFlipped(false);
    setIsSessionCompleted(false);
    stopSpeech();
  }, [setActiveDue]);

  // Bắt đầu "Học hôm nay": mọi thẻ đến hạn của cấp độ, sau đó là từ mới của ngày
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
  }, [studyMode, exerciseType]);

  // Reset flip state when navigating word
  useEffect(() => {
    setIsFlipped(false);
  }, [currentIndex]);

  const handleToggleFlip = useCallback(() => {
    setIsFlipped(prev => !prev);
  }, []);

  const handleShuffle = useCallback(() => {
    stopSpeech();
    setIsShuffled(prev => !prev);
    setShuffleSeed(Date.now());
    setCurrentIndex(0);
    setIsFlipped(false);
    setIsSessionCompleted(false);
    sessionInitialRecordsRef.current = {};
  }, []);

  const handleRestartSession = useCallback(() => {
    stopSpeech();
    setCurrentIndex(0);
    setIsFlipped(false);
    setIsSessionCompleted(false);
    sessionInitialRecordsRef.current = {};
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
      prevRecord?.nextReview && getDueTime(prevRecord) <= nowTime
    );
    if (isCurrentlyDue) {
      sessionInitialRecordsRef.current[wordId] = prevRecord;
    } else if (sessionInitialRecordsRef.current[wordId] === undefined) {
      sessionInitialRecordsRef.current[wordId] = prevRecord;
    }

    // CHỐNG SPAM CHU KỲ: bấm nhiều lần trên cùng 1 từ thì luôn tính từ bản ghi gốc của phiên học
    const updated = calculateNextReview(sessionInitialRecordsRef.current[wordId], rating, nowTime, { wordId });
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
      if (finishedDueSession) showToast('✅ Đã xong phần học hôm nay! Thẻ hẹn giờ sẽ tự hiện lại.');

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
    const updated = applyQuizResult(currentRecord, isCorrect, new Date(), { wordId });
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

    // 3. Phát tín hiệu đồng bộ cho các tab khác
    tabSyncRef.current?.broadcastDataUpdate(currentLevel, 'restore');
  }, [currentLevel, handleSelectLevel, reloadFromStorage]);

  // Sau khi đặt lại tiến độ: nạp lại dữ liệu trống và quay về đầu Unit 1
  const handleResetDone = useCallback(() => {
    reloadFromStorage(currentLevel);
    restoreIndexRef.current = { level: currentLevel, unit: 1, index: 0 };
    setCurrentUnit(1);
    setCurrentIndex(0);
    setIsFlipped(false);
    setIsSessionCompleted(false);
    setIsShuffled(false);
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
    // Thẻ đến hạn vừa bật ra: bỏ qua lần bấm chuyển thẻ lặp liền tay để nó không bị coi là "Để sau"
    if (activeDueWordIdRef.current !== null && justPoppedDueRef.current) return;
    stopSpeech();
    setIsFlipped(false);
    // Đang hiện thẻ đến hạn: chuyển thẻ nghĩa là "Để sau", không đổi vị trí thẻ bị che bên dưới
    if (activeDueWordIdRef.current !== null) {
      handleDeferDue();
      return;
    }
    // Đứng ở thẻ đầu/cuối mà bấm ra ngoài thì thẻ không đổi, nên thẻ đến hạn tiếp tục chờ
    const targetIndex = currentIndexRef.current + direction;
    const isMoving = (targetIndex >= 0 && targetIndex < activeWords.length) || isSessionCompletedRef.current;
    setIsSessionCompleted(false);
    setCurrentIndex(prev => {
      const next = prev + direction;
      if (next >= 0 && next < activeWords.length) return next;
      return prev;
    });
    // Chuyển thẻ là lúc thẻ đến hạn đang chờ được hiện ra
    if (!isMoving) return;
    const dueId = findNextDueWordId(srsRecordsRef.current, Date.now());
    if (dueId !== null) popDueCard(dueId);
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
      if (isModalOpen && e.key !== 'Escape' && e.key !== '?') return;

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
        setIsSettingsOpen(false);
      } else if (e.key === 'ArrowLeft') {
        if (studyMode !== 'flashcard') return;
        e.preventDefault();
        handleNavigate(-1);
      } else if (e.key === 'ArrowRight') {
        if (studyMode !== 'flashcard') return;
        e.preventDefault();
        handleNavigate(1);
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        if (studyMode !== 'flashcard') return;
        e.preventDefault();
        scrollCardRef.current?.(e.key === 'ArrowDown' ? 1 : -1);
      } else if (e.key === 'Enter') {
        // Enter đọc câu ví dụ (giọng sách); Space lật thẻ, A đọc từ
        if (studyMode !== 'flashcard') return;
        e.preventDefault();
        speakFrontRef.current?.('sentence');
      } else if (e.key === 'f' || e.key === 'F') {
        handleToggleFurigana();
      } else if (e.key === 's' || e.key === 'S') {
        if (studyMode !== 'flashcard') return;
        const curWord = activeDueWord || activeWords[currentIndex];
        if (curWord) handleToggleStar(curWord.id);
      } else if (e.key === 'a' || e.key === 'A') {
        if (studyMode !== 'flashcard') return;
        speakFrontRef.current?.('word');
      } else if (['1', '2', '3', '4'].includes(e.key)) {
        const curWord = activeDueWord || activeWords[currentIndex];
        if (curWord && studyMode === 'flashcard' && (!isSessionCompleted || activeDueWord)) {
          handleRateSRS(curWord.id, Number(e.key));
        }
      } else if (e.key === 'q' || e.key === 'Q') {
        setStudyMode(prev => {
          const modes = ['flashcard', 'exercise', 'dictionary'];
          const nextIdx = (modes.indexOf(prev) + 1) % modes.length;
          return modes[nextIdx];
        });
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeWords, activeDueWord, currentIndex, soundSpeed, studyMode, isTabLocked, isModalOpen, isSessionCompleted, handleNavigate, handleToggleFlip, handleToggleFurigana, handleToggleStar, handleRateSRS, handleUndo]);

  // Learned count
  const learnedCount = useMemo(() => {
    return Object.values(srsRecords).filter(isMastered).length;
  }, [srsRecords]);
  const learningCount = useMemo(() => {
    return Object.values(srsRecords).filter(r => r.state !== 'new' && !isMastered(r)).length;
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
        onSelectMode={setStudyMode}
        furiganaMode={furiganaMode}
        onToggleFurigana={handleToggleFurigana}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onOpenStats={() => setIsStatsOpen(true)}
        learnedCount={learnedCount}
        learningCount={learningCount}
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
            speakFrontRef={speakFrontRef}
            scrollCardRef={scrollCardRef}
            onShuffle={handleShuffle}
            isShuffled={isShuffled}
            isSessionCompleted={isSessionCompleted}
            onRestartSession={handleRestartSession}
            onSwitchToQuiz={() => handleSelectExercise('meaning')}
            onUndo={handleUndo}
            canUndo={canUndo}
            activeDueWord={activeDueWord}
            activeDueEntry={activeDueEntry}
            pendingLearningList={pendingLearningList}
            heldDueList={heldDueList}
            dueReviewCount={dueReviewCount}
            newTodayCount={newTodayCount}
            onStartDueReview={handleStartDueReview}
            onDeferDue={handleDeferDue}
            onReviewScheduledNow={handleReviewScheduledNow}
          />
        )}

        {studyMode === 'exercise' && (
          <ExerciseTabs type={exerciseType} onChange={handleSelectExercise} />
        )}

        {(isQuizVisible || openedExercises.quiz) && (
          <div className={isQuizVisible ? 'contents' : 'hidden'}>
          <QuizMode
            direction={quizDirection}
            onChangeType={handleSelectExercise}
            isActive={isQuizVisible && !isTabLocked && !isModalOpen}
            allWords={allWords}
            currentUnit={currentUnit}
            furiganaMode={furiganaMode}
            soundSpeed={soundSpeed}
            onQuizSRSSync={handleQuizSRSSync}
          />
          </div>
        )}

        {(isClozeVisible || openedExercises.cloze) && (
          <div className={isClozeVisible ? 'contents' : 'hidden'}>
          <ClozeQuiz
            isActive={isClozeVisible && !isTabLocked && !isModalOpen}
            allWords={allWords}
            currentUnit={currentUnit}
            furiganaMode={furiganaMode}
            soundSpeed={soundSpeed}
            onQuizSRSSync={handleQuizSRSSync}
          />
          </div>
        )}

        {studyMode === 'dictionary' && (
          <DictionaryView
            allWords={allWords}
            currentUnit={currentUnit}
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
      />

      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        currentLevel={currentLevel}
        allWords={allWords}
        srsRecords={srsRecords}
        starredSet={starredSet}
        soundSpeed={soundSpeed}
        onChangeSoundSpeed={setSoundSpeed}
        newPerDay={newPerDay}
        onChangeNewPerDay={setNewPerDay}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode(prev => !prev)}
        onOpenShortcuts={() => {
          setIsSettingsOpen(false);
          setIsShortcutOpen(true);
        }}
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
          Mimikara Oboeru JLPT (N3 • N2 • N1) Flashcard App • Đang học cấp độ <strong className="text-indigo-600 dark:text-indigo-400">{currentLevel}</strong> ({allWords.length} từ vựng, {unitSummaries.length} Unit) • Nhấn <kbd className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 font-mono text-xs">?</kbd> xem phím tắt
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
