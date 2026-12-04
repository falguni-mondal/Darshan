'use client';

import { X, Play, Clock } from 'lucide-react';
import { formatTime, formatRemainingTime } from '@/lib/youtube';

export default function UnfinishedList({
  isOpen,
  onClose,
  unfinishedEpisodes,
  activeVideoId,
  onResumeUnfinished,
}) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-canvas/85 backdrop-blur-md sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="unfinished-list-title"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[88dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-surface border border-border-subtle shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-border-subtle shrink-0">
          <div>
            <h2
              id="unfinished-list-title"
              className="font-display text-xl sm:text-2xl font-bold text-ivory"
            >
              অসম্পূর্ণ পর্বগুলি · Unfinished Episodes
            </h2>
            <p className="text-xs sm:text-sm text-moonstone">
              Tap any episode to resume right where you paused
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close unfinished episodes"
            className="w-12 h-12 rounded-2xl bg-surface-elevated hover:bg-surface-hover text-moonstone hover:text-ivory flex items-center justify-center transition-colors duration-150 cursor-pointer shrink-0"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        {/* Episode Cards */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
          {unfinishedEpisodes.length === 0 ? (
            <div className="rounded-2xl bg-surface-elevated/60 border border-border-subtle p-8 text-center space-y-2">
              <Clock className="w-8 h-8 text-moonstone mx-auto" />
              <p className="text-base text-ivory font-medium">
                কোনো অসম্পূর্ণ পর্ব নেই
              </p>
              <p className="text-sm text-moonstone">
                All caught up — no unfinished episodes right now.
              </p>
            </div>
          ) : (
            unfinishedEpisodes.map((item) => {
              const pct =
                item.duration > 0
                  ? Math.min(100, Math.max(4, Math.round((item.seconds / item.duration) * 100)))
                  : 0;
              const isCurrentlyPlaying = activeVideoId === item.videoId;

              return (
                <button
                  key={item.videoId}
                  type="button"
                  onClick={() => {
                    onResumeUnfinished(item);
                    onClose();
                  }}
                  className={`group w-full text-left rounded-2xl border p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-3.5 transition-colors duration-150 cursor-pointer ${
                    isCurrentlyPlaying
                      ? 'bg-diya-muted/25 border-diya/60'
                      : 'bg-surface-elevated hover:bg-surface-hover border-border-subtle'
                  }`}
                >
                  {/* Thumbnail + progress bar */}
                  <div className="relative w-full sm:w-36 aspect-video rounded-xl overflow-hidden bg-canvas shrink-0">
                    {item.thumbnailUrl && (
                      <img
                        src={item.thumbnailUrl}
                        alt={item.title}
                        className="w-full h-full object-cover"
                      />
                    )}
                    <div className="absolute inset-0 bg-canvas/25 flex items-center justify-center">
                      <div className="w-10 h-10 rounded-full bg-diya/95 text-canvas flex items-center justify-center shadow-lg">
                        <Play className="w-5 h-5 fill-current ml-0.5" />
                      </div>
                    </div>
                    <div className="absolute inset-x-0 bottom-0 h-1.5 bg-canvas/80">
                      <div className="h-full bg-diya" style={{ width: `${pct}%` }} />
                    </div>
                  </div>

                  {/* Episode Info */}
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-xs sm:text-sm font-medium text-diya truncate">
                      {item.playlistTitle} · পর্ব {item.episodeIndex + 1}
                    </p>
                    <h3 className="font-display text-base sm:text-lg font-bold text-ivory leading-snug line-clamp-2">
                      {item.title}
                    </h3>
                    <p className="font-mono tabular-nums-strict text-xs sm:text-sm text-moonstone">
                      {formatTime(item.seconds)} / {formatTime(item.duration)}
                      {item.duration > 0 ? (
                        <span className="text-peacock-bright font-sans ml-2">
                          · {formatRemainingTime(item.seconds, item.duration)}
                        </span>
                      ) : null}
                    </p>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}