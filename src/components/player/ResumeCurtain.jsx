'use client';

import { Play } from 'lucide-react';
import { formatTime } from '@/lib/youtube';

export default function ResumeCurtain({
  playlistTitle,
  episode,
  totalEpisodes,
  savedSeconds,
  isReady,
  onStartPlayback,
}) {
  if (!episode) return null;

  const hasSavedProgress = (savedSeconds || 0) > 5;
  const lightThumb = episode.thumbnailUrl
    ? episode.thumbnailUrl.replace('hqdefault.jpg', 'mqdefault.jpg')
    : '';

  return (
    <button
      type="button"
      onClick={onStartPlayback}
      className="group absolute inset-0 z-20 w-full h-full flex flex-col items-center justify-center bg-canvas/85 text-center px-4 py-3 sm:px-6 sm:py-6 cursor-pointer focus:outline-none overflow-hidden"
      aria-label={hasSavedProgress ? 'Tap to resume episode' : 'Tap to play episode'}
    >
      {lightThumb && (
        <img
          src={lightThumb}
          alt=""
          decoding="async"
          className="absolute inset-0 w-full h-full object-cover opacity-25 pointer-events-none"
        />
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-canvas via-canvas/75 to-canvas/50 pointer-events-none" />

      <div className="relative z-10 flex flex-col items-center max-w-lg space-y-2 sm:space-y-3.5">
        <div className="w-14 h-14 sm:w-20 sm:h-20 rounded-full bg-diya group-hover:bg-diya-hover group-active:scale-95 text-canvas flex items-center justify-center shadow-lg transition-transform duration-150 shrink-0">
          <Play className="w-7 h-7 sm:w-10 sm:h-10 fill-current ml-0.5 sm:ml-1" />
        </div>

        <div className="space-y-0.5 sm:space-y-1.5">
          <p className="text-[11px] sm:text-sm font-medium text-diya line-clamp-1">
            {playlistTitle} · পর্ব {episode.episodeIndex + 1} / {totalEpisodes}
          </p>
          <h2 className="font-display text-sm sm:text-xl font-bold text-ivory leading-snug line-clamp-1 sm:line-clamp-2">
            {episode.title}
          </h2>
          <p className="font-mono tabular-nums-strict text-xs sm:text-sm text-moonstone">
            {hasSavedProgress
              ? `Resume at ${formatTime(savedSeconds)} / ${formatTime(episode.durationSeconds)}`
              : episode.durationSeconds > 0
                ? `Start Episode · ${formatTime(episode.durationSeconds)}`
                : 'Tap anywhere to begin'}
          </p>
        </div>

        <span className="inline-flex items-center justify-center min-h-[36px] sm:min-h-[46px] px-4 sm:px-6 rounded-xl sm:rounded-2xl bg-diya/15 border border-diya/50 text-ivory font-semibold text-xs sm:text-sm">
          {isReady
            ? hasSavedProgress
              ? 'আবার দেখুন · Tap to Resume'
              : 'দেখুন · Tap to Watch'
            : 'লোড হচ্ছে...'}
        </span>
      </div>
    </button>
  );
}