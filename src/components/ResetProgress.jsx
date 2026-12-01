import React, { useState } from 'react';
import { AlertTriangle, Trash2 } from 'lucide-react';
import { resetProgress } from '../utils/srs';

const LEVELS = ['N3', 'N2', 'N1'];

/**
 * Đặt lại tiến độ học về "chưa học từ nào", có bước xác nhận và tự xuất sao lưu trước khi xóa
 */
export default function ResetProgress({ summary, onBackup, onResetDone, onStatus }) {
  const [levels, setLevels] = useState(LEVELS);
  const [includeStarred, setIncludeStarred] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);

  const toggleLevel = (lvl) => {
    setLevels(prev => LEVELS.filter(l => (l === lvl ? !prev.includes(l) : prev.includes(l))));
  };

  const wordCount = levels.reduce((sum, lvl) => sum + summary[lvl].srsCount, 0);
  const starCount = levels.reduce((sum, lvl) => sum + summary[lvl].starredCount, 0);

  const handleConfirm = () => {
    // Không xóa nếu chưa xuất được bản sao lưu
    if (!onBackup()) return;
    const ok = resetProgress(levels, { includeStarred });
    setIsConfirming(false);
    onResetDone();
    onStatus(ok
      ? { type: 'success', message: `Đã đặt lại tiến độ ${levels.join(', ')}. File sao lưu đã được tải xuống, bạn có thể nhập lại nếu đổi ý.` }
      : { type: 'error', message: 'Không đặt lại được tiến độ: trình duyệt từ chối ghi dữ liệu.' });
  };

  return (
    <div className="p-4 sm:p-5 rounded-2xl bg-rose-50/60 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/60 space-y-3 text-xs">
      <div className="flex items-center gap-2 font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300">
        <Trash2 className="w-4 h-4" />
        <h3>Đặt lại tiến độ</h3>
      </div>

      {!isConfirming ? (
        <>
          <p className="text-slate-600 dark:text-slate-400">
            Đưa mọi từ của cấp độ được chọn về "Từ mới" để học lại từ đầu.
          </p>
          <div className="flex flex-wrap gap-x-4 gap-y-2 text-slate-700 dark:text-slate-300">
            {LEVELS.map(lvl => (
              <label key={lvl} className="flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={levels.includes(lvl)} onChange={() => toggleLevel(lvl)} />
                <span>{lvl} ({summary[lvl].srsCount} từ đã học)</span>
              </label>
            ))}
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={includeStarred} onChange={() => setIncludeStarred(prev => !prev)} />
              <span>Xóa cả từ gắn sao ⭐</span>
            </label>
          </div>
          <button
            type="button"
            disabled={levels.length === 0}
            onClick={() => setIsConfirming(true)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-semibold hover:bg-rose-100 dark:hover:bg-rose-900/40 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
          >
            Đặt lại tiến độ...
          </button>
        </>
      ) : (
        <>
          <p className="flex items-start gap-2 text-rose-800 dark:text-rose-200 font-semibold">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              Xóa tiến độ {wordCount} từ{includeStarred ? ` và ${starCount} từ gắn sao` : ''} của {levels.join(', ')}?
              Thao tác này không hoàn tác bằng Ctrl+Z được. Một file sao lưu sẽ tự tải xuống trước khi xóa.
            </span>
          </p>
          <div className="flex gap-2.5">
            <button
              type="button"
              autoFocus
              onClick={() => setIsConfirming(false)}
              className="flex-1 px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              className="flex-1 px-3.5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold"
            >
              Sao lưu rồi xóa
            </button>
          </div>
        </>
      )}
    </div>
  );
}
