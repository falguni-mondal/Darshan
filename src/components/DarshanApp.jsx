'use client';

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { SlidersHorizontal, Sparkles, RotateCcw } from 'lucide-react';
import {
  db,
  upsertUnfinishedEpisode,
  removeUnfinishedEpisode,
} from '@/lib/db';
import {
  getActiveSession,
  saveActiveSession,
  getLastWatchedSnapshot,
  saveLastWatchedSnapshot,
  clearLastWatchedSnapshot,
} from '@/lib/storage';
import { qualifiesAsUnfinished, formatTime } from '@/lib/youtube';
import DarshanPlayer from '@/components/player/DarshanPlayer';
import CompletionChoice from '@/components/player/CompletionChoice';
import UnfinishedTeaser from '@/components/unfinished/UnfinishedTeaser';
import UnfinishedList from '@/components/unfinished/UnfinishedList';
import CuratorGate from '@/components/curator/CuratorGate';
import PlaylistManager from '@/components/curator/PlaylistManager';

const LONG_PRESS_MS = 3000;

export default function DarshanApp() {
  const [activeSession, setActiveSession] = useState(null);
  const [lastSnapshot, setLastSnapshot] = useState(null);
  const [hydrated, setHydrated] = useState(false);
  const [autoPlayNext, setAutoPlayNext] = useState(false);

  // Unfinished Episodes UI & Completion Choice state
  const [unfinishedListOpen, setUnfinishedListOpen] = useState(false);
  const [completionPrompt, setCompletionPrompt] = useState(null);

  // Curator Mode state
  const [gateOpen, setGateOpen] = useState(false);
  const [curatorOpen, setCuratorOpen] = useState(false);
  const [holdProgress, setHoldProgress] = useState(0);
  const holdStartRef = useRef(null);
  const holdFrameRef = useRef(null);

  // Track live playback seconds so switching to an unfinished episode snapshots the exact second
  const livePlaybackRef = useRef({ seconds: 0, duration: 0 });

  const playlists = useLiveQuery(
    async () => {
      if (!db) return [];
      return db.playlists.orderBy('addedAt').reverse().toArray();
    },
    [],
    []
  );

  const unfinishedEpisodes = useLiveQuery(
    async () => {
      if (!db) return [];
      return db.unfinishedQueue.orderBy('savedAt').reverse().toArray();
    },
    [],
    []
  );

  const syncSessionFromStorage = useCallback(() => {
    setActiveSession(getActiveSession());
    setLastSnapshot(getLastWatchedSnapshot());
  }, []);

  useEffect(() => {
    syncSessionFromStorage();
    setHydrated(true);
  }, [syncSessionFromStorage]);

  const activePlaylist =
    playlists.find((p) => p.id === activeSession?.playlistId) || playlists[0] || null;

  const activeEpisodeIndex = Math.min(
    Math.max(0, activeSession?.episodeIndex ?? 0),
    Math.max(0, (activePlaylist?.episodes?.length || 1) - 1)
  );

  const activeEpisode = activePlaylist?.episodes?.[activeEpisodeIndex] || null;
  const isUnfinishedMode = activeSession?.mode === 'unfinished';

  // Resolve human-readable info for lastWatchedSnapshot
  const lastWatchedInfo = useMemo(() => {
    if (!lastSnapshot) return null;
    const pl = playlists.find((p) => p.id === lastSnapshot.playlistId);
    const ep = pl?.episodes?.[lastSnapshot.episodeIndex];
    if (!pl || !ep) return null;
    return {
      playlistId: pl.id,
      playlistTitle: pl.title,
      episodeIndex: ep.episodeIndex,
      videoId: ep.videoId,
      title: ep.title,
      seconds: lastSnapshot.seconds || 0,
    };
  }, [lastSnapshot, playlists]);

  // 3-second long-press handler on the Darshan crest
  function startCrestHold() {
    holdStartRef.current = performance.now();

    function step(now) {
      const elapsed = now - holdStartRef.current;
      const pct = Math.min(100, (elapsed / LONG_PRESS_MS) * 100);
      setHoldProgress(pct);

      if (elapsed >= LONG_PRESS_MS) {
        cancelCrestHold();
        setGateOpen(true);
        return;
      }
      holdFrameRef.current = requestAnimationFrame(step);
    }

    holdFrameRef.current = requestAnimationFrame(step);
  }

  function cancelCrestHold() {
    if (holdFrameRef.current) {
      cancelAnimationFrame(holdFrameRef.current);
      holdFrameRef.current = null;
    }
    holdStartRef.current = null;
    setHoldProgress(0);
  }

  // Helper: capture current episode to Unfinished Queue if >15s and <90% watched
  const maybeRecordUnfinished = useCallback(
    async (seconds, duration) => {
      if (!activePlaylist || !activeEpisode) return;
      const effectiveDur = duration || activeEpisode.durationSeconds || 0;
      if (!qualifiesAsUnfinished(seconds, effectiveDur)) return;

      await upsertUnfinishedEpisode({
        videoId: activeEpisode.videoId,
        playlistId: activePlaylist.id,
        playlistTitle: activePlaylist.title,
        episodeIndex: activeEpisode.episodeIndex,
        title: activeEpisode.title,
        thumbnailUrl: activeEpisode.thumbnailUrl,
        seconds,
        duration: effectiveDur,
      });
    },
    [activePlaylist, activeEpisode]
  );

  const handleSelectEpisode = useCallback(
    (playlistId, episodeIndex, videoId, seconds = 0, shouldAutoPlay = true, mode = 'main') => {
      setCompletionPrompt(null);
      setAutoPlayNext(shouldAutoPlay);
      livePlaybackRef.current = { seconds, duration: 0 };

      if (mode === 'main') {
        clearLastWatchedSnapshot();
      }

      saveActiveSession({
        playlistId,
        episodeIndex,
        videoId,
        seconds,
        mode,
      });
      syncSessionFromStorage();
    },
    [syncSessionFromStorage]
  );

  // Continuous 3-second heartbeat + pause/visibility save
  const handleSaveProgress = useCallback(
    (seconds, duration) => {
      livePlaybackRef.current = { seconds, duration };
      if (!activePlaylist || !activeEpisode) return;

      saveActiveSession({
        playlistId: activePlaylist.id,
        episodeIndex: activeEpisode.episodeIndex,
        videoId: activeEpisode.videoId,
        seconds,
        mode: activeSession?.mode || 'main',
      });

      // If currently watching an unfinished episode, keep its saved timestamp fresh in-place
      if (activeSession?.mode === 'unfinished' && qualifiesAsUnfinished(seconds, duration)) {
        upsertUnfinishedEpisode({
          videoId: activeEpisode.videoId,
          playlistId: activePlaylist.id,
          playlistTitle: activePlaylist.title,
          episodeIndex: activeEpisode.episodeIndex,
          title: activeEpisode.title,
          thumbnailUrl: activeEpisode.thumbnailUrl,
          seconds,
          duration: duration || activeEpisode.durationSeconds || 0,
        });
      }
    },
    [activePlaylist, activeEpisode, activeSession?.mode]
  );

  // Previous Episode
  const handlePrevEpisode = useCallback(
    async (currentSec, currentDur) => {
      if (!activePlaylist || activeEpisodeIndex <= 0) return;
      await maybeRecordUnfinished(currentSec, currentDur);
      const prevEp = activePlaylist.episodes[activeEpisodeIndex - 1];
      if (!prevEp) return;
      handleSelectEpisode(activePlaylist.id, prevEp.episodeIndex, prevEp.videoId, 0, true, 'main');
    },
    [activePlaylist, activeEpisodeIndex, maybeRecordUnfinished, handleSelectEpisode]
  );

  // Next Episode (checks 15s–90% threshold and saves to Unfinished Queue before advancing)
  const handleNextEpisode = useCallback(
    async (currentSec, currentDur) => {
      if (!activePlaylist) return;
      await maybeRecordUnfinished(currentSec, currentDur);
      const nextEp = activePlaylist.episodes[activeEpisodeIndex + 1];
      if (!nextEp) return;
      handleSelectEpisode(activePlaylist.id, nextEp.episodeIndex, nextEp.videoId, 0, true, 'main');
    },
    [activePlaylist, activeEpisodeIndex, maybeRecordUnfinished, handleSelectEpisode]
  );

  // Open an episode from the Unfinished Episodes List
  const handleResumeUnfinished = useCallback(
    async (item) => {
      // Save current main session into lastWatchedSnapshot so "Continue Last Watched" returns accurately
      if (activePlaylist && activeEpisode) {
        const liveSec = livePlaybackRef.current.seconds || activeSession?.seconds || 0;
        const liveDur = livePlaybackRef.current.duration || activeEpisode.durationSeconds || 0;

        if (activeSession?.mode === 'unfinished') {
          // Update the unfinished episode we're leaving in-place
          await maybeRecordUnfinished(liveSec, liveDur);
        } else if (activeEpisode.videoId !== item.videoId) {
          saveLastWatchedSnapshot({
            playlistId: activePlaylist.id,
            episodeIndex: activeEpisode.episodeIndex,
            videoId: activeEpisode.videoId,
            seconds: liveSec,
          });
        }
      }

      handleSelectEpisode(
        item.playlistId,
        item.episodeIndex,
        item.videoId,
        item.seconds || 0,
        true,
        'unfinished'
      );
    },
    [activePlaylist, activeEpisode, activeSession, maybeRecordUnfinished, handleSelectEpisode]
  );

  // Return manually to Last Watched mid-episode
  const handleReturnToLastWatched = useCallback(async () => {
    if (!lastWatchedInfo) return;
    if (activeSession?.mode === 'unfinished') {
      await maybeRecordUnfinished(
        livePlaybackRef.current.seconds || activeSession?.seconds || 0,
        livePlaybackRef.current.duration || activeEpisode?.durationSeconds || 0
      );
    }
    handleSelectEpisode(
      lastWatchedInfo.playlistId,
      lastWatchedInfo.episodeIndex,
      lastWatchedInfo.videoId,
      lastWatchedInfo.seconds,
      true,
      'main'
    );
  }, [lastWatchedInfo, activeSession, activeEpisode, maybeRecordUnfinished, handleSelectEpisode]);

  // Episode Finished (YT.PlayerState.ENDED)
  const handleEpisodeEnded = useCallback(async () => {
    if (!activePlaylist || !activeEpisode) return;

    // Always remove completed episode from Unfinished Queue if present
    await removeUnfinishedEpisode(activeEpisode.videoId);

    const nextEp = activePlaylist.episodes[activeEpisodeIndex + 1] || null;

    // If this episode was opened from the Unfinished list, show the 2-button Cross-Playlist Choice!
    if (activeSession?.mode === 'unfinished') {
      const nextSame = nextEp
        ? {
            playlistId: activePlaylist.id,
            playlistTitle: activePlaylist.title,
            episodeIndex: nextEp.episodeIndex,
            videoId: nextEp.videoId,
            title: nextEp.title,
          }
        : null;

      if (nextSame || lastWatchedInfo) {
        setCompletionPrompt({
          completedEpisodeTitle: activeEpisode.title,
          nextInSamePlaylist: nextSame,
        });
        return;
      }
    }

    // Normal sequential auto-advance
    if (nextEp) {
      handleSelectEpisode(activePlaylist.id, nextEp.episodeIndex, nextEp.videoId, 0, true, 'main');
    }
  }, [activePlaylist, activeEpisode, activeEpisodeIndex, activeSession?.mode, lastWatchedInfo, handleSelectEpisode]);

  const completionOverlay = completionPrompt ? (
    <CompletionChoice
      completedEpisodeTitle={completionPrompt.completedEpisodeTitle}
      nextInSamePlaylist={completionPrompt.nextInSamePlaylist}
      lastWatchedInfo={lastWatchedInfo}
      onPlayNextInSamePlaylist={() => {
        const target = completionPrompt.nextInSamePlaylist;
        if (!target) return;
        handleSelectEpisode(
          target.playlistId,
          target.episodeIndex,
          target.videoId,
          0,
          true,
          'main'
        );
      }}
      onContinueLastWatched={() => {
        if (!lastWatchedInfo) return;
        handleSelectEpisode(
          lastWatchedInfo.playlistId,
          lastWatchedInfo.episodeIndex,
          lastWatchedInfo.videoId,
          lastWatchedInfo.seconds,
          true,
          'main'
        );
      }}
    />
  ) : null;

  return (
    <main className="min-h-dvh bg-canvas text-ivory">
      {/* Compact Midnight Sanctum Top Bar */}
      <header className="sticky top-0 z-30 bg-canvas/90 backdrop-blur-md border-b border-border-subtle/70">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onPointerDown={startCrestHold}
            onPointerUp={cancelCrestHold}
            onPointerLeave={cancelCrestHold}
            onPointerCancel={cancelCrestHold}
            onContextMenu={(e) => e.preventDefault()}
            title="Hold for 3 seconds to open Curator Mode"
            className="relative text-left select-none py-1 focus:outline-none cursor-pointer"
          >
            <span className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-ivory">
              Darshan <span className="text-diya font-semibold">দর্শন</span>
            </span>
            <span
              className="block h-0.5 rounded-full bg-diya transition-opacity duration-150 mt-0.5"
              style={{
                width: `${holdProgress}%`,
                opacity: holdProgress > 0 ? 1 : 0,
              }}
            />
          </button>

          {activePlaylist && activeEpisode && (
            <div className="hidden sm:flex items-center gap-2 text-sm text-moonstone truncate max-w-md">
              <span className="truncate text-ivory/90 font-medium">{activePlaylist.title}</span>
              <span>·</span>
              <span className="font-mono tabular-nums-strict text-diya shrink-0">
                পর্ব {activeEpisode.episodeIndex + 1} / {activePlaylist.episodeCount}
              </span>
            </div>
          )}
        </div>
      </header>

      {/* Main Viewer Stage */}
      <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-5 sm:py-8 space-y-6">
        {/* Subtle Return Banner when watching an Unfinished Episode */}
        {isUnfinishedMode && lastWatchedInfo && (
          <div className="rounded-2xl bg-surface border border-peacock/50 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-sm">
              <span className="text-peacock-bright font-semibold">অসম্পূর্ণ পর্ব চলছে</span>
              <span className="text-moonstone">
                {' '}
                · Finishing an unfinished episode
              </span>
            </div>
            <button
              type="button"
              onClick={handleReturnToLastWatched}
              className="min-h-[44px] px-4 rounded-xl bg-peacock hover:bg-peacock-bright text-ivory text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors duration-150 cursor-pointer shrink-0"
            >
              <RotateCcw className="w-4 h-4" />
              <span>
                আগের দেখায় ফিরুন ({formatTime(lastWatchedInfo.seconds)})
              </span>
            </button>
          </div>
        )}

        {!hydrated ? (
          <div className="aspect-video w-full rounded-3xl bg-surface border border-border-subtle animate-pulse" />
        ) : !activePlaylist || !activeEpisode ? (
          <section className="rounded-3xl bg-surface border border-border-subtle p-8 sm:p-12 text-center space-y-5">
            <div className="w-16 h-16 rounded-2xl bg-diya-muted/70 border border-diya/30 flex items-center justify-center text-diya mx-auto">
              <Sparkles className="w-8 h-8" />
            </div>
            <div className="space-y-2 max-w-md mx-auto">
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-ivory">
                দর্শনে স্বাগতম · Welcome to Darshan
              </h1>
              <p className="text-base text-moonstone">
                Add your first YouTube serial playlist in Curator Studio. Once added, Darshan opens
                straight to the current episode with zero clutter.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setGateOpen(true)}
              className="inline-flex items-center justify-center gap-2.5 min-h-[56px] px-7 rounded-2xl bg-diya hover:bg-diya-hover text-canvas font-semibold text-base transition-colors duration-200 cursor-pointer"
            >
              <SlidersHorizontal className="w-5 h-5" />
              <span>Open Curator Setup</span>
            </button>
          </section>
        ) : (
          <>
            <DarshanPlayer
              playlist={activePlaylist}
              episode={activeEpisode}
              initialSeconds={
                activeSession?.videoId === activeEpisode.videoId
                  ? activeSession.seconds || 0
                  : 0
              }
              autoPlayOnChange={autoPlayNext}
              overlayContent={completionOverlay}
              onSaveProgress={handleSaveProgress}
              onRequestPrev={handlePrevEpisode}
              onRequestNext={handleNextEpisode}
              onEpisodeEnded={handleEpisodeEnded}
            />

            {/* Landing Page Unfinished Episodes Teaser (Directly Below the Player) */}
            <UnfinishedTeaser
              unfinishedEpisodes={unfinishedEpisodes}
              onOpenList={() => setUnfinishedListOpen(true)}
            />
          </>
        )}
      </div>

      {/* Cross-Playlist Unfinished Episodes List Drawer */}
      <UnfinishedList
        isOpen={unfinishedListOpen}
        onClose={() => setUnfinishedListOpen(false)}
        unfinishedEpisodes={unfinishedEpisodes}
        activeVideoId={activeEpisode?.videoId}
        onResumeUnfinished={handleResumeUnfinished}
      />

      {/* PIN Gate & Curator Studio */}
      <CuratorGate
        isOpen={gateOpen}
        onClose={() => setGateOpen(false)}
        onUnlocked={() => {
          setGateOpen(false);
          setCuratorOpen(true);
        }}
      />

      <PlaylistManager
        isOpen={curatorOpen}
        onClose={() => setCuratorOpen(false)}
        playlists={playlists}
        activeSession={activeSession}
        unfinishedEpisodes={unfinishedEpisodes}
        onSelectEpisode={(plId, idx, vid, sec) =>
          handleSelectEpisode(plId, idx, vid, sec, true, 'main')
        }
        onStateChanged={syncSessionFromStorage}
      />
    </main>
  );
}