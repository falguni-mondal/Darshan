'use client';

import { memo } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  Minus,
  Plus,
  Maximize,
  Minimize,
  Settings,
  Subtitles,
} from 'lucide-react';
import { formatTime } from '@/lib/youtube';

const SeekBar = memo(function SeekBar({ currentTime, duration, onSeek }) {
  const safeDuration = Math.max(1, duration || 0);
  const progressPct = Math.min(100, Math.max(0, (currentTime / safeDuration) * 100));

  return (
    <div className="space-y-2">
      <div className="relative flex items-center py-1">
        <input
          type="range"
          min={0}
          max={safeDuration}
          step={1}
          value={Math.min(currentTime, safeDuration)}
          onChange={(e) => onSeek(Number(e.target.value))}
          aria-label="Seek episode timeline"
          className="darshan-slider w-full h-3 rounded-full appearance-none cursor-pointer"
          style={{
            background: `linear-gradient(to right, #E6A832 ${progressPct}%, #253045 ${progressPct}%)`,
          }}
        />
      </div>
      <div className="flex items-center justify-between font-mono tabular-nums-strict text-xs sm:text-sm text-moonstone">
        <span className="text-ivory">{formatTime(currentTime)}</span>
        <span>{formatTime(duration)}</span>
      </div>
    </div>
  );
});

const ActionButtonsRow = memo(function ActionButtonsRow({
  isPlaying,
  volume,
  muted,
  captions,
  isFullscreen,
  hasPrev,
  hasNext,
  onTogglePlay,
  onPrev,
  onNext,
  onVolumeDown,
  onVolumeUp,
  onToggleMute,
  onToggleCaptions,
  onOpenSettings,
  onToggleFullscreen,
}) {
  const effectiveVolume = muted ? 0 : volume;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      {/* Prev / Play-Pause / Next */}
      <div className="flex items-center gap-2.5 sm:gap-3 flex-1 sm:flex-initial">
        <button
          type="button"
          disabled={!hasPrev}
          onClick={onPrev}
          aria-label="Previous Episode"
          className="min-h-[56px] min-w-[56px] px-3 sm:px-4 rounded-2xl bg-surface-elevated hover:bg-surface-hover disabled:opacity-35 border border-border-subtle text-ivory inline-flex items-center justify-center gap-2 transition-colors duration-150 cursor-pointer"
        >
          <SkipBack className="w-5 h-5" />
          <span className="hidden md:inline text-sm font-medium">আগের পর্ব</span>
        </button>

        <button
          type="button"
          onClick={onTogglePlay}
          aria-label={isPlaying ? 'Pause' : 'Play'}
          className="min-h-[56px] flex-1 sm:flex-initial sm:min-w-[140px] px-5 rounded-2xl bg-diya hover:bg-diya-hover active:scale-[0.98] text-canvas font-bold text-base inline-flex items-center justify-center gap-2.5 shadow-md transition-transform duration-150 cursor-pointer"
        >
          {isPlaying ? (
            <>
              <Pause className="w-6 h-6 fill-current" />
              <span>থামান · Pause</span>
            </>
          ) : (
            <>
              <Play className="w-6 h-6 fill-current ml-0.5" />
              <span>চালান · Play</span>
            </>
          )}
        </button>

        <button
          type="button"
          disabled={!hasNext}
          onClick={onNext}
          aria-label="Next Episode"
          className="min-h-[56px] min-w-[56px] px-3 sm:px-4 rounded-2xl bg-surface-elevated hover:bg-surface-hover disabled:opacity-35 border border-border-subtle text-ivory inline-flex items-center justify-center gap-2 transition-colors duration-150 cursor-pointer"
        >
          <span className="hidden sm:inline text-sm font-medium">পরের পর্ব</span>
          <SkipForward className="w-5 h-5" />
        </button>
      </div>

      {/* Right-side Controls: Volume (-/+), CC, Settings, Fullscreen */}
      <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-between sm:justify-end">
        <div className="flex items-center gap-1 rounded-2xl bg-surface-elevated border border-border-subtle p-1">
          <button
            type="button"
            onClick={onVolumeDown}
            aria-label="Volume Down"
            className="w-12 h-12 rounded-xl hover:bg-surface-hover text-ivory flex items-center justify-center transition-colors duration-150 cursor-pointer"
          >
            <Minus className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute' : 'Mute'}
            className="h-12 px-2.5 rounded-xl hover:bg-surface-hover text-ivory inline-flex items-center gap-1.5 transition-colors duration-150 cursor-pointer"
          >
            {effectiveVolume === 0 ? (
              <VolumeX className="w-5 h-5 text-moonstone" />
            ) : (
              <Volume2 className="w-5 h-5 text-diya" />
            )}
            <span className="font-mono tabular-nums-strict text-xs sm:text-sm w-9 text-center">
              {effectiveVolume}%
            </span>
          </button>

          <button
            type="button"
            onClick={onVolumeUp}
            aria-label="Volume Up"
            className="w-12 h-12 rounded-xl hover:bg-surface-hover text-ivory flex items-center justify-center transition-colors duration-150 cursor-pointer"
          >
            <Plus className="w-5 h-5" />
          </button>
        </div>

        <button
          type="button"
          onClick={onToggleCaptions}
          aria-label="Toggle Captions"
          className={`min-h-[56px] px-3.5 rounded-2xl border text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors duration-150 cursor-pointer ${
            captions
              ? 'bg-peacock text-ivory border-peacock-bright'
              : 'bg-surface-elevated hover:bg-surface-hover text-moonstone hover:text-ivory border-border-subtle'
          }`}
        >
          <Subtitles className="w-5 h-5" />
          <span>{captions ? 'CC: চালু' : 'CC: বন্ধ'}</span>
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Player Settings"
          className="w-14 h-14 rounded-2xl bg-surface-elevated hover:bg-surface-hover border border-border-subtle text-ivory flex items-center justify-center transition-colors duration-150 cursor-pointer"
        >
          <Settings className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={onToggleFullscreen}
          aria-label={isFullscreen ? 'Exit Full Screen' : 'Enter Full Screen'}
          className="min-h-[56px] px-4 rounded-2xl bg-peacock hover:bg-peacock-bright text-ivory font-semibold text-sm inline-flex items-center gap-2 transition-colors duration-150 cursor-pointer"
        >
          {isFullscreen ? (
            <>
              <Minimize className="w-5 h-5" />
              <span className="hidden sm:inline">ছোট স্ক্রিন</span>
            </>
          ) : (
            <>
              <Maximize className="w-5 h-5" />
              <span className="hidden sm:inline">বড় স্ক্রিন</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
});

export default memo(function ControlDock({
  isPlaying,
  currentTime,
  duration,
  prefs,
  isFullscreen,
  controlsVisible,
  hasPrev,
  hasNext,
  onTogglePlay,
  onSeek,
  onPrev,
  onNext,
  onVolumeDown,
  onVolumeUp,
  onToggleMute,
  onToggleCaptions,
  onOpenSettings,
  onToggleFullscreen,
  onInteract,
}) {
  const wrapperClass = isFullscreen
    ? `absolute inset-x-0 bottom-0 z-20 px-4 sm:px-6 pb-4 pt-12 bg-gradient-to-t from-canvas via-canvas/90 to-transparent transition-opacity duration-200 ${
        controlsVisible ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
      }`
    : 'bg-surface border-t border-border-subtle px-4 sm:px-5 py-4';

  return (
    <div className={wrapperClass} onPointerDown={onInteract}>
      <div className="space-y-4">
        <SeekBar currentTime={currentTime} duration={duration} onSeek={onSeek} />
        <ActionButtonsRow
          isPlaying={isPlaying}
          volume={prefs.volume}
          muted={prefs.muted}
          captions={prefs.captions}
          isFullscreen={isFullscreen}
          hasPrev={hasPrev}
          hasNext={hasNext}
          onTogglePlay={onTogglePlay}
          onPrev={onPrev}
          onNext={onNext}
          onVolumeDown={onVolumeDown}
          onVolumeUp={onVolumeUp}
          onToggleMute={onToggleMute}
          onToggleCaptions={onToggleCaptions}
          onOpenSettings={onOpenSettings}
          onToggleFullscreen={onToggleFullscreen}
        />
      </div>
    </div>
  );
});