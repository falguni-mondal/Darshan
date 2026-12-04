'use client';

import { X, Subtitles, Sliders, Lock, Sun } from 'lucide-react';

const QUALITY_OPTIONS = [
  { value: 'hd720', label: '720p HD (Default)' },
  { value: 'large', label: '480p Standard' },
  { value: 'medium', label: '360p Data Saver' },
  { value: 'default', label: 'Auto' },
];

const QUALITY_READABLE = {
  highres: '4K / 1440p',
  hd1080: '1080p HD',
  hd720: '720p HD',
  large: '480p',
  medium: '360p',
  small: '240p',
  tiny: '144p',
  default: 'Auto',
};

export default function SettingsDrawer({
  isOpen,
  onClose,
  prefs,
  actualQuality,
  wakeLockActive,
  onChangeQuality,
  onToggleCaptions,
  onEnableTouchShield,
}) {
  if (!isOpen) return null;

  const actualLabel = QUALITY_READABLE[actualQuality] || 'Auto';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-canvas/80 backdrop-blur-sm p-3 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="player-settings-title"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-3xl bg-surface border border-border-subtle p-5 sm:p-6 shadow-2xl space-y-5"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Sliders className="w-5 h-5 text-diya" />
            <h2
              id="player-settings-title"
              className="font-display text-xl font-bold text-ivory"
            >
              সেটিংস · Player Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="w-11 h-11 rounded-xl bg-surface-elevated hover:bg-surface-hover text-moonstone hover:text-ivory flex items-center justify-center transition-colors duration-150 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Video Quality Selector */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-sm">
            <span className="font-medium text-ivory">Video Quality</span>
            <span className="font-mono tabular-nums-strict text-xs text-peacock-bright">
              Active: {actualLabel}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2.5" role="radiogroup" aria-label="Video Quality">
            {QUALITY_OPTIONS.map((opt) => {
              const selected = prefs.quality === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => onChangeQuality(opt.value)}
                  className={`min-h-[52px] px-3 rounded-2xl border text-sm font-semibold transition-colors duration-150 cursor-pointer ${
                    selected
                      ? 'bg-diya text-canvas border-diya'
                      : 'bg-surface-elevated hover:bg-surface-hover text-ivory border-border-subtle'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-moonstone">
            Saved automatically for every episode. YouTube may adjust resolution briefly on slow networks.
          </p>
        </div>

        {/* Captions Toggle */}
        <div className="flex items-center justify-between gap-4 rounded-2xl bg-surface-elevated border border-border-subtle p-4">
          <div className="flex items-center gap-3">
            <Subtitles className="w-5 h-5 text-diya shrink-0" />
            <div>
              <p className="text-sm font-semibold text-ivory">Captions (CC)</p>
              <p className="text-xs text-moonstone">
                {prefs.captions ? 'চালু · Subtitles On' : 'বন্ধ · Off by default'}
              </p>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={prefs.captions}
            onClick={onToggleCaptions}
            className={`min-h-[48px] min-w-[84px] px-4 rounded-xl font-semibold text-sm transition-colors duration-150 cursor-pointer ${
              prefs.captions
                ? 'bg-peacock text-ivory'
                : 'bg-canvas border border-border-subtle text-moonstone hover:text-ivory'
            }`}
          >
            {prefs.captions ? 'ON' : 'OFF'}
          </button>
        </div>

        {/* Touch-Shield Padlock */}
        <button
          type="button"
          onClick={() => {
            onClose();
            onEnableTouchShield();
          }}
          className="w-full min-h-[56px] px-4 rounded-2xl bg-surface-elevated hover:bg-surface-hover border border-border-subtle flex items-center justify-between gap-3 transition-colors duration-150 cursor-pointer"
        >
          <div className="flex items-center gap-3 text-left">
            <Lock className="w-5 h-5 text-peacock-bright shrink-0" />
            <div>
              <p className="text-sm font-semibold text-ivory">
                Touch-Shield · স্ক্রিন লক
              </p>
              <p className="text-xs text-moonstone">
                Prevent accidental screen taps while watching
              </p>
            </div>
          </div>
          <span className="text-xs font-semibold text-diya">Activate</span>
        </button>

        {/* Wake Lock Indicator */}
        <div className="flex items-center gap-2 text-xs text-moonstone pt-1">
          <Sun className="w-4 h-4 text-peacock-bright shrink-0" />
          <span>
            {wakeLockActive
              ? 'Screen Wake Lock active — display stays awake during playback.'
              : 'Screen Wake Lock activates automatically while video plays.'}
          </span>
        </div>
      </div>
    </div>
  );
}