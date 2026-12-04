'use client';

import { ChevronRight, History } from 'lucide-react';
import { formatTime, formatRemainingTime } from '@/lib/youtube';

export default function UnfinishedTeaser({ unfinishedEpisodes, onOpenList }) {
  if (!unfinishedEpisodes || unfinishedEpisodes.length === 0) return null;

  const first = unfinishedEpisodes[0];
  const count = unfinishedEpisodes.length;
  const pct =
    first.duration > 0
      ? Math.min(100, Math.max(4, Math.round((first.seconds / first.duration) * 100)))
      : 0;

  return (
    <section aria-label="Unfinished episodes" className="space-y-3">
      <div className="flex items-baseline justify-between gap-3 px-1">
        <h2 className="font-display text-lg sm:text-xl font-bold text-ivory">
          অসম্পূর্ণ পর্বগুলি দেখুন
        </h2>
        <span className="font-mono tabular-nums-strict text-xs sm:text-sm text-diya">
          {count} {count === 1 ? 'episode' : 'episodes'} waiting
        </span>
      </div>

      <button
        type="button"
        onClick={onOpenList}
        className="group w-full text-left rounded-3xl bg-surface/90 hover:bg-surface-elevated border border-border-subtle hover:border-diya/45 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-4 shadow-xl transition-colors duration-200 cursor-pointer"
      >
        {/* 1st Unfinished Episode Thumbnail */}
        <div className="relative w-full sm:w-48 aspect-video rounded-2xl overflow-hidden bg-canvas shrink-0 border border-border-subtle/70">
          {first.thumbnailUrl ? (
            <img
              src={first.thumbnailUrl}
              alt={first.title}
              className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-moonstone">
              <History className="w-8 h-8" />
            </div>
          )}
          <div className="absolute inset-x-0 bottom-0 h-1.5 bg-canvas/85">
            <div className="h-full bg-diya" style={{ width: `${pct}%` }} />
          </div>
        </div>

        {/* Context & Remaining Time */}
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-xs sm:text-sm font-medium text-diya truncate">
            {first.playlistTitle} · পর্ব {first.episodeIndex + 1}
          </p>
          <p className="font-display text-base sm:text-lg font-bold text-ivory leading-snug line-clamp-2">
            {first.title}
          </p>
          <p className="text-sm text-moonstone">
            Finish your unfinished episodes
          </p>
          <p className="font-mono tabular-nums-strict text-xs sm:text-sm text-peacock-bright pt-0.5">
            Paused at {formatTime(first.seconds)}
            {first.duration > 0 ? ` · ${formatRemainingTime(first.seconds, first.duration)}` : ''}
          </p>
        </div>

        {/* Tap Affordance */}
        <div className="hidden sm:flex w-12 h-12 rounded-2xl bg-surface-elevated group-hover:bg-diya group-hover:text-canvas text-ivory items-center justify-center shrink-0 transition-colors duration-200">
          <ChevronRight className="w-6 h-6" />
        </div>
      </button>
    </section>
  );
}