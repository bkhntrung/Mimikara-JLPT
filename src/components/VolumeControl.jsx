import React, { useRef, useState } from 'react';
import { Volume2, Volume1, VolumeX } from 'lucide-react';
import { getVolume, setVolume } from '../utils/audio.js';

// Nút loa trên thanh trên cùng: bấm để tắt/bật tiếng, rê chuột hoặc focus để kéo thanh âm lượng.
export default function VolumeControl() {
  const [volume, setVolumeState] = useState(getVolume);
  const lastVolumeRef = useRef(volume > 0 ? volume : 1);

  const change = (v) => {
    const next = setVolume(v);
    if (next > 0) lastVolumeRef.current = next;
    setVolumeState(next);
  };
  const toggleMute = () => change(volume > 0 ? 0 : lastVolumeRef.current);

  const percent = Math.round(volume * 100);
  const Icon = volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2;

  return (
    <div className="relative group">
      <button
        type="button"
        onClick={toggleMute}
        title={volume === 0 ? 'Đang tắt tiếng - bấm để bật lại' : `Âm lượng ${percent}% - bấm để tắt tiếng`}
        aria-label="Âm lượng"
        className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
      >
        <Icon className={`w-4 h-4 ${volume === 0 ? 'text-rose-500' : 'text-indigo-500'}`} />
      </button>
      {/* pt-2 nối liền nút và bảng để rê chuột xuống không bị đóng */}
      <div className="absolute right-0 top-full pt-2 hidden group-hover:block group-focus-within:block z-50">
        <div className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg">
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={percent}
            onChange={(e) => change(Number(e.target.value) / 100)}
            aria-label="Âm lượng"
            className="w-28 accent-indigo-500 cursor-pointer"
          />
          <span className="w-9 text-right text-xs font-semibold tabular-nums text-slate-600 dark:text-slate-300">{percent}%</span>
        </div>
      </div>
    </div>
  );
}
