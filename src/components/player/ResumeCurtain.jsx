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

  return (
    <button
      type="button"
      onClick={onStartPlayback}
      className="group absolute inset-0 z-20 w-full h-full flex flex-col items-center justify-center bg-canvas/80 text-center px-5 py-6 cursor-pointer focus:outline-none"
      aria-label={hasSavedProgress ? 'Tap to resume episode' : 'Tap to play episode'}
    >
      {episode.thumbnailUrl && (
        <img
          src={episode.thumbnailUrl}
          alt=""
          className="absolute inset-0 w-full h-full object-cover opacity-30 group-hover:opacity-35 transition-opacity duration-200 pointer-events-none"
        />
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-canvas via-canvas/75 to-canvas/45 pointer-events-none" />

      <div className="relative z-10 flex flex-col items-center max-w-lg space-y-4">
        <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-diya group-hover:bg-diya-hover group-active:scale-95 text-canvas flex items-center justify-center shadow-2xl transition-transform duration-200">
          <Play className="w-10 h-10 sm:w-11 sm:h-11 fill-current ml-1" />
        </div>

        <div className="space-y-1.5">
          <p className="text-xs sm:text-sm font-medium text-diya">
            {playlistTitle} · পর্ব {episode.episodeIndex + 1} / {totalEpisodes}
          </p>
          <h2 className="font-display text-lg sm:text-2xl font-bold text-ivory leading-snug line-clamp-2">
            {episode.title}
          </h2>
          <p className="font-mono tabular-nums-strict text-sm text-moonstone">
            {hasSavedProgress
              ? `Resume at ${formatTime(savedSeconds)} / ${formatTime(episode.durationSeconds)}`
              : episode.durationSeconds > 0
                ? `Start Episode · ${formatTime(episode.durationSeconds)}`
                : 'Tap anywhere to begin'}
          </p>
        </div>

        <span className="inline-flex items-center justify-center min-h-[48px] px-6 rounded-2xl bg-diya/15 border border-diya/50 text-ivory font-semibold text-sm sm:text-base">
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