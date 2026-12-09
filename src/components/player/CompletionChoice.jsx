'use client';

import { SkipForward, RotateCcw, CheckCircle2 } from 'lucide-react';
import { formatTime } from '@/lib/youtube';

export default function CompletionChoice({
  completedEpisode,
  nextEpisode,
  lastWatched,
  onContinueNext,
  onReturnToLastWatched,
}) {
  return (
    <div
      className="absolute inset-0 z-30 flex items-center justify-center darshan-surface-overlay p-4 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="completion-choice-title"
    >
      <div className="w-full max-w-xl space-y-5 text-center my-auto">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 text-peacock-bright text-sm font-semibold">
            <CheckCircle2 className="w-5 h-5" />
            <span>পর্ব সম্পূর্ণ হয়েছে · Episode Completed</span>
          </div>
          <h2
            id="completion-choice-title"
            className="font-display text-xl sm:text-2xl font-bold text-ivory line-clamp-2"
          >
            {completedEpisode?.title || 'Episode Completed'}
          </h2>
          <p className="text-sm text-moonstone">
            এরপর কী দেখতে চান? · What would you like to watch next?
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
          {nextEpisode && (
            <button
              type="button"
              onClick={onContinueNext}
              className="min-h-[88px] p-4 rounded-2xl bg-diya hover:bg-diya-hover active:scale-[0.98] text-canvas text-left flex flex-col justify-between gap-2 shadow-xl transition-transform duration-150 cursor-pointer"
            >
              <div className="flex items-center gap-2 font-display text-lg font-bold">
                <SkipForward className="w-5 h-5 shrink-0" />
                <span>পরের পর্ব চালান</span>
              </div>
              <div className="space-y-0.5">
                <p className="text-xs font-bold uppercase tracking-wide opacity-80">
                  Play Next Episode
                </p>
                <p className="text-sm font-semibold line-clamp-1">
                  {nextEpisode.playlistTitle} · পর্ব {nextEpisode.episodeIndex + 1}
                </p>
                <p className="text-xs opacity-85 line-clamp-1">{nextEpisode.title}</p>
              </div>
            </button>
          )}

          {lastWatched && (
            <button
              type="button"
              onClick={onReturnToLastWatched}
              className="min-h-[88px] p-4 rounded-2xl bg-peacock hover:bg-peacock-bright active:scale-[0.98] text-ivory text-left flex flex-col justify-between gap-2 shadow-xl transition-transform duration-150 cursor-pointer"
            >
              <div className="flex items-center gap-2 font-display text-lg font-bold">
                <RotateCcw className="w-5 h-5 shrink-0" />
                <span>আগের দেখা চালান</span>
              </div>
              <div className="space-y-0.5">
                <p className="text-xs font-semibold uppercase tracking-wide text-ivory/80">
                  Continue Last Watched
                </p>
                <p className="text-sm font-semibold line-clamp-1">
                  {lastWatched.playlistTitle} · পর্ব {lastWatched.episodeIndex + 1}
                </p>
                <p className="font-mono tabular-nums-strict text-xs text-ivory/85">
                  Resume at {formatTime(lastWatched.seconds)}
                </p>
              </div>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}