import React, { useMemo, useState, useRef } from 'react';
import {
  X,
  Settings,
  Keyboard,
  Download,
  Upload,
  Database,
  CheckCircle2,
  AlertCircle,
  FileSpreadsheet
} from 'lucide-react';
import { exportAllUserData, importAllUserData, getAllUserDataSummary } from '../utils/srs';
import { downloadAnkiTSV } from '../utils/ankiExport';
import ResetProgress from './ResetProgress';

export default function SettingsModal({
  isOpen,
  onClose,
  currentLevel = 'N1',
  allWords = [],
  srsRecords = {},
  starredSet = new Set(),
  soundSpeed,
  onChangeSoundSpeed,
  newPerDay,
  onChangeNewPerDay,
  darkMode,
  onToggleDarkMode,
  onOpenShortcuts,
  onRestoreData,
  onResetDone
}) {
  const [backupStatus, setBackupStatus] = useState(null);
  const [mergeMode, setMergeMode] = useState(true); // true: Gộp thông minh, false: Ghi đè
  const fileInputRef = useRef(null);

  // Thống kê tổng hợp toàn bộ 3 cấp độ N3 + N2 + N1
  const allLevelsSummary = useMemo(() => {
    return getAllUserDataSummary();
  }, [srsRecords, starredSet, isOpen]);

  // Export JSON Backup toàn bộ 3 cấp độ (N3 + N2 + N1) Version 2. Trả về true nếu xuất được file
  const handleExportBackupAll = () => {
    try {
      const backupData = exportAllUserData();
      const jsonStr = JSON.stringify(backupData, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const dateStr = new Date().toISOString().slice(0, 10);
      const fileName = `mimikara_backup_all_${dateStr}.json`;

      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      setBackupStatus({
        type: 'success',
        message: `Đã xuất thành công file sao lưu toàn diện ${fileName} (${backupData.summary.totalSRS} từ SRS, ${backupData.summary.totalStarred} từ ⭐)!`
      });
      setTimeout(() => setBackupStatus(null), 5000);
      return true;
    } catch (err) {
      console.error('Export error:', err);
      setBackupStatus({
        type: 'error',
        message: 'Có lỗi xảy ra khi tạo file sao lưu: ' + err.message
      });
      setTimeout(() => setBackupStatus(null), 5000);
      return false;
    }
  };

  // Export JSON Backup riêng cấp độ hiện tại (Tương thích Version 1)
  const handleExportBackupCurrentLevel = () => {
    try {
      const backupData = {
        version: 1,
        app: 'Mimikara Oboeru JLPT',
        level: currentLevel,
        backupDate: new Date().toISOString(),
        totalSRS: Object.keys(srsRecords).length,
        totalStarred: starredSet.size,
        srsRecords: srsRecords,
        starredList: Array.from(starredSet)
      };

      const jsonStr = JSON.stringify(backupData, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const dateStr = new Date().toISOString().slice(0, 10);
      const fileName = `mimikara_backup_${currentLevel.toLowerCase()}_${dateStr}.json`;

      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      setBackupStatus({
        type: 'success',
        message: `Đã xuất file sao lưu ${fileName} thành công!`
      });
      setTimeout(() => setBackupStatus(null), 4000);
    } catch (err) {
      console.error('Export error:', err);
      setBackupStatus({
        type: 'error',
        message: 'Có lỗi xảy ra khi tạo file sao lưu!'
      });
      setTimeout(() => setBackupStatus(null), 4000);
    }
  };

  // Export thẻ từ vựng sang Anki (.tsv)
  const handleExportAnkiCurrentLevel = () => {
    try {
      downloadAnkiTSV(allWords, currentLevel);
      setBackupStatus({
        type: 'success',
        message: `Đã xuất thành công file thẻ Anki mimikara_${currentLevel.toLowerCase()}_anki.tsv (${allWords.length} từ vựng)!`
      });
      setTimeout(() => setBackupStatus(null), 5000);
    } catch (err) {
      console.error('Anki export error:', err);
      setBackupStatus({
        type: 'error',
        message: 'Có lỗi xảy ra khi xuất thẻ Anki: ' + err.message
      });
      setTimeout(() => setBackupStatus(null), 5000);
    }
  };

  // Trigger file dialog
  const handleImportClick = () => {
    fileInputRef.current?.click();
  };

  // Xử lý nạp file JSON (Hỗ trợ v2 đa cấp độ & v1, tôn trọng mergeMode)
  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const text = event.target?.result;
        const result = importAllUserData(text, { merge: mergeMode });

        if (onRestoreData) {
          onRestoreData(result);
        }

        const modeText = mergeMode ? 'Gộp thông minh' : 'Ghi đè toàn bộ';
        setBackupStatus({
          type: 'success',
          message: `Khôi phục thành công (${modeText})! N3: ${result.summary.N3.srsCount} từ | N2: ${result.summary.N2.srsCount} từ | N1: ${result.summary.N1.srsCount} từ.`
        });
        setTimeout(() => setBackupStatus(null), 6000);
      } catch (err) {
        console.error('Import error:', err);
        setBackupStatus({
          type: 'error',
          message: 'Không thể đọc file sao lưu. Vui lòng kiểm tra định dạng file .json! (' + err.message + ')'
        });
        setTimeout(() => setBackupStatus(null), 5000);
      }
      if (e.target) e.target.value = '';
    };
    reader.onerror = () => {
      setBackupStatus({
        type: 'error',
        message: 'Lỗi khi đọc file từ máy tính!'
      });
      setTimeout(() => setBackupStatus(null), 5000);
      if (e.target) e.target.value = '';
    };
    reader.readAsText(file);
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl p-6 sm:p-8 space-y-5 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4">
          <h2 className="flex items-center gap-2.5 text-lg font-bold text-slate-800 dark:text-slate-100">
            <Settings className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            Cài đặt
          </h2>
          <button
            onClick={onClose}
            title="Đóng"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-3 text-sm text-slate-700 dark:text-slate-300">
          <label className="flex items-center justify-between gap-3">
            <span>
              Từ mới mỗi ngày
              <span className="block text-xs text-slate-500">Số lượt ôn mỗi ngày về sau thường gấp 7–10 lần số này</span>
            </span>
            <select
              value={newPerDay}
              onChange={(e) => onChangeNewPerDay(Number(e.target.value))}
              className="bg-slate-100 dark:bg-slate-800 rounded-lg px-2.5 py-1.5 border border-slate-200 dark:border-slate-700"
            >
              <option value={0}>0 (chỉ ôn)</option>
              {[5, 10, 15, 20, 30, 50].map(n => <option key={n} value={n}>{n} từ</option>)}
            </select>
          </label>
          <label className="flex items-center justify-between gap-3">
            <span>Tốc độ đọc</span>
            <select
              value={soundSpeed}
              onChange={(e) => onChangeSoundSpeed(Number(e.target.value))}
              className="bg-slate-100 dark:bg-slate-800 rounded-lg px-2.5 py-1.5 border border-slate-200 dark:border-slate-700"
            >
              <option value={0.8}>0.8x (Chậm)</option>
              <option value={1.0}>1.0x (Chuẩn)</option>
              <option value={1.2}>1.2x (Nhanh)</option>
            </select>
          </label>
          <label className="flex items-center justify-between gap-3">
            <span>Giao diện</span>
            <select
              value={darkMode ? 'dark' : 'light'}
              onChange={(e) => (e.target.value === 'dark') !== darkMode && onToggleDarkMode()}
              className="bg-slate-100 dark:bg-slate-800 rounded-lg px-2.5 py-1.5 border border-slate-200 dark:border-slate-700"
            >
              <option value="light">Sáng</option>
              <option value="dark">Tối</option>
            </select>
          </label>
          <button
            type="button"
            onClick={onOpenShortcuts}
            className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400 font-semibold hover:underline"
          >
            <Keyboard className="w-4 h-4" />
            Xem bảng phím tắt (?)
          </button>
        </div>

        {/* Backup & Restore Section (N3 • N2 • N1 All Levels) */}
        <div className="p-4 sm:p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/80 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-indigo-500" />
              <h3 className="text-xs sm:text-sm font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                Sao lưu
              </h3>
            </div>
          </div>

          {/* All Levels Summary Card */}
          <div className="grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-white dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-700/60 text-center">
            <div className="p-1.5 rounded-lg bg-emerald-50/60 dark:bg-emerald-950/30">
              <div className="text-xs font-bold text-emerald-600 dark:text-emerald-400 uppercase">Khóa N3</div>
              <div className="text-xs sm:text-sm font-black text-slate-800 dark:text-slate-100">
                {allLevelsSummary.N3.srsCount} <span className="text-xs font-normal text-slate-400">từ</span>
              </div>
              <div className="text-xs text-slate-400">{allLevelsSummary.N3.starredCount} ⭐</div>
            </div>

            <div className="p-1.5 rounded-lg bg-indigo-50/60 dark:bg-indigo-950/30">
              <div className="text-xs font-bold text-indigo-600 dark:text-indigo-400 uppercase">Khóa N2</div>
              <div className="text-xs sm:text-sm font-black text-slate-800 dark:text-slate-100">
                {allLevelsSummary.N2.srsCount} <span className="text-xs font-normal text-slate-400">từ</span>
              </div>
              <div className="text-xs text-slate-400">{allLevelsSummary.N2.starredCount} ⭐</div>
            </div>

            <div className="p-1.5 rounded-lg bg-rose-50/60 dark:bg-rose-950/30">
              <div className="text-xs font-bold text-rose-600 dark:text-rose-400 uppercase">Khóa N1</div>
              <div className="text-xs sm:text-sm font-black text-slate-800 dark:text-slate-100">
                {allLevelsSummary.N1.srsCount} <span className="text-xs font-normal text-slate-400">từ</span>
              </div>
              <div className="text-xs text-slate-400">{allLevelsSummary.N1.starredCount} ⭐</div>
            </div>
          </div>

          {/* Import Merge Mode Options */}
          <div className="space-y-1.5 p-2.5 rounded-xl bg-slate-100/70 dark:bg-slate-900/60 border border-slate-200/50 dark:border-slate-800 text-xs">
            <div className="font-semibold text-slate-700 dark:text-slate-300 text-xs uppercase tracking-wide">
              Chế độ khi nạp file sao lưu:
            </div>
            <div className="flex flex-col sm:flex-row gap-2 pt-0.5">
              <label className="flex items-center gap-1.5 cursor-pointer text-slate-700 dark:text-slate-300">
                <input
                  type="radio"
                  name="mergeMode"
                  checked={mergeMode === true}
                  onChange={() => setMergeMode(true)}
                  className="text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                />
                <span className="font-medium">Gộp thông minh (Khuyên dùng)</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer text-slate-500 dark:text-slate-400">
                <input
                  type="radio"
                  name="mergeMode"
                  checked={mergeMode === false}
                  onChange={() => setMergeMode(false)}
                  className="text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                />
                <span>Ghi đè toàn bộ</span>
              </label>
            </div>
          </div>

          {backupStatus && (
            <div className={`p-2.5 rounded-xl text-xs flex items-center gap-2 transition-all animate-fadeIn ${
              backupStatus.type === 'success' 
                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
            }`}>
              {backupStatus.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 flex-shrink-0 text-emerald-500" />
              ) : (
                <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-500" />
              )}
              <span>{backupStatus.message}</span>
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex flex-col sm:flex-row items-stretch gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleExportBackupAll}
              className="flex-1 flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-md shadow-indigo-500/20 transition-all hover:scale-[1.02] active:scale-[0.98]"
            >
              <Download className="w-4 h-4" />
              <span>📥 Xuất Sao Lưu Toàn Bộ (N3•N2•N1 .json)</span>
            </button>

            <button
              type="button"
              onClick={handleImportClick}
              className="flex-1 flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-semibold shadow-sm transition-all hover:scale-[1.02] active:scale-[0.98]"
            >
              <Upload className="w-4 h-4 text-indigo-500" />
              <span>📤 Nhập Dữ Liệu Từ File (.json)</span>
            </button>

            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileChange}
              accept=".json"
              className="hidden"
            />
          </div>

          <div className="text-center pt-1">
            <button
              type="button"
              onClick={handleExportBackupCurrentLevel}
              className="text-xs text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 underline underline-offset-2 transition-colors"
            >
              Hoặc chỉ xuất riêng file sao lưu cho cấp độ {currentLevel} (.json)
            </button>
          </div>

          {/* Anki Deck Export */}
          <div className="pt-3 border-t border-slate-200/80 dark:border-slate-700/80 space-y-2">
            <button
              type="button"
              onClick={handleExportAnkiCurrentLevel}
              className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-slate-800 dark:bg-slate-700 hover:bg-slate-900 dark:hover:bg-slate-600 text-white text-xs font-semibold shadow-md transition-all hover:scale-[1.01] active:scale-[0.99]"
            >
              <FileSpreadsheet className="w-4 h-4 text-sky-400" />
              <span>🃏 Xuất Thẻ Sang Anki Cấp Độ {currentLevel} ({allWords.length} từ .tsv)</span>
            </button>
            <p className="text-xs text-center text-slate-500 dark:text-slate-400">
              Định dạng chuẩn Anki với đầy đủ chữ Hán, Furigana Ruby, Hán Việt, Nghĩa, Ví dụ và Tag phân cấp Unit.
            </p>
          </div>
        </div>

        <ResetProgress
          summary={allLevelsSummary}
          onBackup={handleExportBackupAll}
          onResetDone={onResetDone}
          onStatus={setBackupStatus}
        />

      </div>
    </div>
  );
}
