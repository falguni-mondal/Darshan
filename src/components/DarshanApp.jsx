'use client';

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import dynamic from 'next/dynamic';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  SlidersHorizontal,
  Sparkles,
  RotateCcw,
  SkipForward,
  QrCode,
  ScanLine,
  ListVideo,
  Plus,
} from 'lucide-react';
import {
  db,
  savePlaylistToDb,
  deletePlaylistFromDb,
  upsertUnfinishedEpisode,
  removeUnfinishedEpisode,
  clearUnfinishedEpisodes,
} from '@/lib/db';
import {
  getActiveSession,
  saveActiveSession,
  getLastWatchedSnapshot,
  saveLastWatchedSnapshot,
  clearLastWatchedSnapshot,
  getAllPlaylistProgress,
  getPlaylistProgress,
  savePlaylistProgress,
  deletePlaylistProgress,
  getPlayerPrefs,
  savePlayerPrefs,
} from '@/lib/storage';
import {
  getWatchQueue,
  addToWatchQueue,
  removeFromWatchQueue,
  moveQueueItemUp,
  shiftWatchQueue,
  clearWatchQueue,
} from '@/lib/watchQueue';
import {
  registerDevicePresence,
  publishCatalog,
  fetchCatalog,
  syncDeviceStateToCloud,
  subscribeToDeviceCommands,
} from '@/lib/deviceFleet';
import { qualifiesAsUnfinished, formatTime } from '@/lib/youtube';
import DarshanPlayer from '@/components/player/DarshanPlayer';
import UnfinishedTeaser from '@/components/unfinished/UnfinishedTeaser';

// Lazy-load ALL secondary drawers/modals so 2017-2018 phones parse ZERO modal/QR/Admin JS on startup
const CompletionChoice = dynamic(() => import('@/components/player/CompletionChoice'), {
  ssr: false,
});
const UnfinishedList = dynamic(() => import('@/components/unfinished/UnfinishedList'), {
  ssr: false,
});
const CuratorGate = dynamic(() => import('@/components/curator/CuratorGate'), {
  ssr: false,
});
const AdminControlCenter = dynamic(() => import('@/components/admin/AdminControlCenter'), {
  ssr: false,
});
const QrTransferModal = dynamic(() => import('@/components/transfer/QrTransferModal'), {
  ssr: false,
});
const ViewerLibraryDrawer = dynamic(() => import('@/components/library/ViewerLibraryDrawer'), {
  ssr: false,
});

const LONG_PRESS_MS = 3000;

function DiyaCrestIcon() {
  return (
    <span className="w-9 h-9 rounded-full bg-surface-elevated border border-border-subtle flex items-center justify-center shrink-0">
      <svg viewBox="0 0 32 32" className="w-5 h-5" aria-hidden="true">
        <path
          d="M16 4c2.4 3.4 4.2 6 4.2 8.7A4.2 4.2 0 0 1 16 17a4.2 4.2 0 0 1-4.2-4.3C11.8 10 13.6 7.4 16 4Z"
          fill="#E6A832"
        />
        <path
          d="M7 19.5c0 4 4 7.5 9 7.5s9-3.5 9-7.5H7Z"
          fill="#1E7E7A"
          stroke="#28A39E"
          strokeWidth="1.2"
        />
      </svg>
    </span>
  );
}

export default function DarshanApp() {
  const [activeSession, setActiveSession] = useState(null);
  const [lastSnapshot, setLastSnapshot] = useState(null);
  const [watchQueue, setWatchQueue] = useState([]);
  const [hydrated, setHydrated] = useState(false);
  const [autoPlayNext, setAutoPlayNext] = useState(false);

  const [unfinishedListOpen, setUnfinishedListOpen] = useState(false);
  const [completionPrompt, setCompletionPrompt] = useState(null);

  // Viewer Library & QR Transfer modals
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [libraryInitialTab, setLibraryInitialTab] = useState('browse');
  const [qrOpen, setQrOpen] = useState(false);
  const [qrInitialTab, setQrInitialTab] = useState('share');

  // Admin Gate & Control Center
  const [gateOpen, setGateOpen] = useState(false);
  const [curatorOpen, setCuratorOpen] = useState(false);
  const [holdProgress, setHoldProgress] = useState(0);
  const holdStartRef = useRef(null);
  const holdFrameRef = useRef(null);

  const remoteControlRef = useRef(null);
  const livePlaybackRef = useRef({ seconds: 0, duration: 0, isPlaying: false });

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
    setWatchQueue(getWatchQueue());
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
  const plannedNext = watchQueue[0] || null;
  const serialNextEpisode = activePlaylist?.episodes?.[activeEpisodeIndex + 1] || null;
  const isUnfinishedMode = activeSession?.mode === 'unfinished';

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

  useEffect(() => {
    let unsubPresence = () => {};
    registerDevicePresence().then((fn) => {
      unsubPresence = fn;
    });
    return () => {
      unsubPresence();
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    playlists.forEach((pl) => {
      publishCatalog(pl);
    });
    syncDeviceStateToCloud(
      {
        activeSession,
        activePlaylist,
        activeEpisode,
        isPlaying: livePlaybackRef.current.isPlaying,
        seconds: livePlaybackRef.current.seconds || activeSession?.seconds || 0,
        duration: livePlaybackRef.current.duration || activeEpisode?.durationSeconds || 0,
        prefs: getPlayerPrefs(),
        playlists,
        playlistProgress: getAllPlaylistProgress(),
        unfinished: unfinishedEpisodes,
      },
      { force: true }
    );
  }, [hydrated, playlists, unfinishedEpisodes, activePlaylist?.id, activeEpisode?.videoId]);

  const handleSelectEpisode = useCallback(
    (playlistId, episodeIndex, videoId, seconds = 0, shouldAutoPlay = true, mode = 'main') => {
      setCompletionPrompt(null);
      setAutoPlayNext(shouldAutoPlay);
      livePlaybackRef.current = { seconds, duration: 0, isPlaying: shouldAutoPlay };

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

  const handleSwitchPlaylist = useCallback(
    (playlist, explicitIndex = null, explicitSeconds = null, shouldAutoPlay = true) => {
      if (!playlist?.episodes?.length) return;
      const saved = getPlaylistProgress(playlist.id);
      const targetIdx = Math.min(
        Math.max(0, explicitIndex !== null ? explicitIndex : saved?.episodeIndex ?? 0),
        playlist.episodes.length - 1
      );
      const targetEp = playlist.episodes[targetIdx];
      const targetSec =
        explicitSeconds !== null
          ? Math.max(0, Number(explicitSeconds) || 0)
          : saved?.videoId === targetEp.videoId
          ? saved.seconds || 0
          : 0;

      handleSelectEpisode(playlist.id, targetIdx, targetEp.videoId, targetSec, shouldAutoPlay, 'main');
    },
    [handleSelectEpisode]
  );

  // Listen ONLY to commands addressed to THIS specific deviceId
  useEffect(() => {
    const unsub = subscribeToDeviceCommands(async (cmd) => {
      const { type, payload = {} } = cmd;

      if (type === 'PLAY') {
        remoteControlRef.current?.play?.();
        return;
      }

      if (type === 'PAUSE') {
        remoteControlRef.current?.pause?.();
        return;
      }

      if (type === 'SEEK' && typeof payload.seconds === 'number') {
        remoteControlRef.current?.seekTo?.(payload.seconds);
        return;
      }

      if (type === 'SET_PREFS' && payload.prefs) {
        savePlayerPrefs(payload.prefs);
        remoteControlRef.current?.applyRemotePrefs?.(payload.prefs);
        return;
      }

      if (type === 'SWITCH_PLAYLIST' || type === 'JUMP_EPISODE') {
        let targetPl = playlists.find((p) => p.id === payload.playlistId);
        if (!targetPl && payload.playlistId) {
          const catalog = await fetchCatalog(payload.playlistId);
          if (catalog) {
            targetPl = await savePlaylistToDb(catalog);
          }
        }
        if (targetPl?.episodes?.length) {
          const idx = typeof payload.episodeIndex === 'number' ? payload.episodeIndex : null;
          const sec = typeof payload.seconds === 'number' ? payload.seconds : null;
          handleSwitchPlaylist(targetPl, idx, sec, payload.autoPlay !== false);
        }
        return;
      }

      if (type === 'ADD_PLAYLIST' && payload.playlistId) {
        let catalog = await fetchCatalog(payload.playlistId);
        if (!catalog) {
          try {
            const res = await fetch(`/api/playlist?id=${encodeURIComponent(payload.playlistId)}`);
            if (res.ok) catalog = await res.json();
          } catch {
            // ignore
          }
        }
        if (catalog) {
          await savePlaylistToDb(catalog);
          if (payload.copyProgress && typeof payload.episodeIndex === 'number') {
            const ep = catalog.episodes?.[payload.episodeIndex];
            if (ep) {
              savePlaylistProgress(catalog.id, {
                episodeIndex: payload.episodeIndex,
                videoId: ep.videoId,
                seconds: Number(payload.seconds) || 0,
              });
            }
          }
        }
        return;
      }

      if (type === 'REMOVE_PLAYLIST' && payload.playlistId) {
        await deletePlaylistFromDb(payload.playlistId);
        deletePlaylistProgress(payload.playlistId);
        return;
      }

      if (type === 'CLEAR_UNFINISHED') {
        await clearUnfinishedEpisodes();
      }
    });

    return () => unsub();
  }, [playlists, handleSwitchPlaylist]);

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

  const handleSaveProgress = useCallback(
    (seconds, duration) => {
      livePlaybackRef.current = {
        ...livePlaybackRef.current,
        seconds,
        duration,
      };
      if (!activePlaylist || !activeEpisode) return;

      saveActiveSession({
        playlistId: activePlaylist.id,
        episodeIndex: activeEpisode.episodeIndex,
        videoId: activeEpisode.videoId,
        seconds,
        mode: isUnfinishedMode ? 'unfinished' : 'main',
      });

      const effectiveDur = duration || activeEpisode.durationSeconds || 0;
      if (effectiveDur > 0 && seconds / effectiveDur >= 0.9) {
        removeUnfinishedEpisode(activeEpisode.videoId);
      }

      syncDeviceStateToCloud({
        activeSession: {
          playlistId: activePlaylist.id,
          episodeIndex: activeEpisode.episodeIndex,
          videoId: activeEpisode.videoId,
          seconds,
        },
        activePlaylist,
        activeEpisode,
        isPlaying: livePlaybackRef.current.isPlaying,
        seconds,
        duration: effectiveDur,
        prefs: getPlayerPrefs(),
        playlists,
        playlistProgress: getAllPlaylistProgress(),
        unfinished: unfinishedEpisodes,
      });
    },
    [activePlaylist, activeEpisode, isUnfinishedMode, playlists, unfinishedEpisodes]
  );

  const handlePlaybackStatusChange = useCallback(
    (status) => {
      if (!status) return;
      const prevPlaying = livePlaybackRef.current.isPlaying;
      livePlaybackRef.current = {
        seconds: status.seconds ?? livePlaybackRef.current.seconds,
        duration: status.duration ?? livePlaybackRef.current.duration,
        isPlaying: Boolean(status.isPlaying),
      };

      // Force immediate cloud sync whenever Play/Pause state flips
      const flipped = prevPlaying !== Boolean(status.isPlaying);
      syncDeviceStateToCloud(
        {
          activeSession,
          activePlaylist,
          activeEpisode,
          isPlaying: Boolean(status.isPlaying),
          seconds: livePlaybackRef.current.seconds,
          duration: livePlaybackRef.current.duration,
          prefs: status.prefs || getPlayerPrefs(),
          playlists,
          playlistProgress: getAllPlaylistProgress(),
          unfinished: unfinishedEpisodes,
        },
        { force: flipped }
      );
    },
    [activeSession, activePlaylist, activeEpisode, playlists, unfinishedEpisodes]
  );

  const handlePrevEpisode = useCallback(
    async (currentSeconds, duration) => {
      if (!activePlaylist || activeEpisodeIndex <= 0) return;
      await maybeRecordUnfinished(currentSeconds, duration);
      const prevEp = activePlaylist.episodes[activeEpisodeIndex - 1];
      if (prevEp) {
        handleSelectEpisode(activePlaylist.id, prevEp.episodeIndex, prevEp.videoId, 0, true, 'main');
      }
    },
    [activePlaylist, activeEpisodeIndex, maybeRecordUnfinished, handleSelectEpisode]
  );

  const handleNextEpisode = useCallback(
    async (currentSeconds, duration) => {
      await maybeRecordUnfinished(currentSeconds, duration);

      // If user planned an episode in their Watch Queue, play it next!
      const { nextItem, remaining } = shiftWatchQueue();
      if (nextItem) {
        setWatchQueue(remaining);
        handleSelectEpisode(nextItem.playlistId, nextItem.episodeIndex, nextItem.videoId, 0, true, 'main');
        return;
      }

      if (!activePlaylist || activeEpisodeIndex >= activePlaylist.episodes.length - 1) return;
      const nextEp = activePlaylist.episodes[activeEpisodeIndex + 1];
      if (nextEp) {
        handleSelectEpisode(activePlaylist.id, nextEp.episodeIndex, nextEp.videoId, 0, true, 'main');
      }
    },
    [activePlaylist, activeEpisodeIndex, maybeRecordUnfinished, handleSelectEpisode]
  );

  const handleEpisodeEnded = useCallback(async () => {
    if (!activePlaylist || !activeEpisode) return;
    await removeUnfinishedEpisode(activeEpisode.videoId);

    const { nextItem, remaining } = shiftWatchQueue();
    if (nextItem) {
      setWatchQueue(remaining);
      handleSelectEpisode(nextItem.playlistId, nextItem.episodeIndex, nextItem.videoId, 0, true, 'main');
      return;
    }

    const nextEp = activePlaylist.episodes[activeEpisodeIndex + 1] || null;
    const isCrossPlaylistUnfinished =
      isUnfinishedMode && lastWatchedInfo && lastWatchedInfo.videoId !== activeEpisode.videoId;

    if (isCrossPlaylistUnfinished) {
      setCompletionPrompt({
        completedEpisode: activeEpisode,
        nextEpisode: nextEp
          ? {
              playlistId: activePlaylist.id,
              playlistTitle: activePlaylist.title,
              episodeIndex: nextEp.episodeIndex,
              videoId: nextEp.videoId,
              title: nextEp.title,
            }
          : null,
        lastWatchedInfo,
      });
      return;
    }

    if (nextEp) {
      handleSelectEpisode(activePlaylist.id, nextEp.episodeIndex, nextEp.videoId, 0, true, 'main');
    }
  }, [activePlaylist, activeEpisode, activeEpisodeIndex, isUnfinishedMode, lastWatchedInfo, handleSelectEpisode]);

  const handleResumeUnfinished = useCallback(
    async (item) => {
      if (activePlaylist && activeEpisode && !isUnfinishedMode) {
        const snapSec = livePlaybackRef.current.seconds || activeSession?.seconds || 0;
        const snapDur = livePlaybackRef.current.duration || activeEpisode.durationSeconds || 0;

        saveLastWatchedSnapshot({
          playlistId: activePlaylist.id,
          episodeIndex: activeEpisode.episodeIndex,
          videoId: activeEpisode.videoId,
          seconds: snapSec,
        });

        await maybeRecordUnfinished(snapSec, snapDur);
      }

      setUnfinishedListOpen(false);
      handleSelectEpisode(
        item.playlistId,
        item.episodeIndex,
        item.videoId,
        item.seconds || 0,
        true,
        'unfinished'
      );
    },
    [activePlaylist, activeEpisode, isUnfinishedMode, activeSession, maybeRecordUnfinished, handleSelectEpisode]
  );

  const handleReturnToLastWatched = useCallback(async () => {
    if (!lastWatchedInfo) return;
    const snapSec = livePlaybackRef.current.seconds || 0;
    const snapDur = livePlaybackRef.current.duration || activeEpisode?.durationSeconds || 0;
    await maybeRecordUnfinished(snapSec, snapDur);

    handleSelectEpisode(
      lastWatchedInfo.playlistId,
      lastWatchedInfo.episodeIndex,
      lastWatchedInfo.videoId,
      lastWatchedInfo.seconds,
      true,
      'main'
    );
  }, [lastWatchedInfo, activeEpisode, maybeRecordUnfinished, handleSelectEpisode]);

  const completionOverlay = completionPrompt ? (
    <CompletionChoice
      completedEpisode={completionPrompt.completedEpisode}
      nextEpisode={completionPrompt.nextEpisode}
      lastWatched={completionPrompt.lastWatchedInfo}
      onContinueNext={() => {
        if (!completionPrompt.nextEpisode) return;
        const n = completionPrompt.nextEpisode;
        handleSelectEpisode(n.playlistId, n.episodeIndex, n.videoId, 0, true, 'main');
      }}
      onReturnToLastWatched={() => {
        if (!completionPrompt.lastWatchedInfo) return;
        const l = completionPrompt.lastWatchedInfo;
        handleSelectEpisode(l.playlistId, l.episodeIndex, l.videoId, l.seconds, true, 'main');
      }}
    />
  ) : null;

  const upNextDisplay = plannedNext || serialNextEpisode;

  return (
    <main className="min-h-dvh bg-canvas text-ivory">
      {/* GPU-Safe Midnight Sanctum Top Bar */}
      <header className="sticky top-0 z-30 bg-canvas border-b border-border-subtle">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2.5">
          <button
            type="button"
            onPointerDown={startCrestHold}
            onPointerUp={cancelCrestHold}
            onPointerLeave={cancelCrestHold}
            onPointerCancel={cancelCrestHold}
            onContextMenu={(e) => e.preventDefault()}
            title="Hold for 3 seconds to open Admin Control Center"
            className="relative flex items-center gap-2.5 text-left select-none py-1 focus:outline-none cursor-pointer"
          >
            <DiyaCrestIcon />
            <div>
              <span className="font-display text-xl sm:text-2xl font-bold tracking-tight text-ivory">
                Darshan <span className="text-diya font-semibold">দর্শন</span>
              </span>
              <span
                className="block h-0.5 rounded-full bg-diya transition-opacity duration-150 mt-0.5"
                style={{
                  width: `${holdProgress}%`,
                  opacity: holdProgress > 0 ? 1 : 0,
                }}
              />
            </div>
          </button>

          <div className="flex items-center gap-2 min-w-0">
            {activePlaylist && activeEpisode && (
              <div className="hidden lg:flex items-center gap-2 text-sm text-moonstone truncate max-w-xs mr-1">
                <span className="truncate text-ivory/90 font-medium">{activePlaylist.title}</span>
                <span>·</span>
                <span className="font-mono tabular-nums-strict text-diya shrink-0">
                  পর্ব {activeEpisode.episodeIndex + 1} / {activePlaylist.episodeCount}
                </span>
              </div>
            )}

            {/* Calm PIN-Free Shows & Episodes Button */}
            <button
              type="button"
              onClick={() => {
                setLibraryInitialTab(playlists.length > 0 ? 'browse' : 'add');
                setLibraryOpen(true);
              }}
              aria-label="Open Playlists and Episodes"
              className="min-h-[42px] px-3 rounded-xl bg-surface-elevated hover:bg-surface-hover border border-border-subtle text-ivory text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 transition-colors duration-150 cursor-pointer shrink-0"
            >
              <ListVideo className="w-4 h-4 text-peacock-bright" />
              <span className="hidden sm:inline">প্লেলিস্ট</span>
              {watchQueue.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-peacock text-ivory">
                  {watchQueue.length}
                </span>
              )}
            </button>

            {/* Calm QR Share & Scan Button */}
            <button
              type="button"
              onClick={() => {
                setQrInitialTab(playlists.length > 0 ? 'share' : 'scan');
                setQrOpen(true);
              }}
              aria-label="Share or Scan QR Code"
              className="min-h-[42px] px-3 rounded-xl bg-surface-elevated hover:bg-surface-hover border border-border-subtle text-ivory text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 transition-colors duration-150 cursor-pointer shrink-0"
            >
              <QrCode className="w-4 h-4 text-diya" />
              <span className="hidden sm:inline">QR শেয়ার</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Viewer Stage */}
      <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-5 sm:py-7 space-y-5">
        {isUnfinishedMode && lastWatchedInfo && (
          <div className="rounded-2xl bg-surface border border-peacock/50 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-sm">
              <span className="text-peacock-bright font-semibold">অসম্পূর্ণ পর্ব চলছে</span>
              <span className="text-moonstone"> · Finishing an unfinished episode</span>
            </div>
            <button
              type="button"
              onClick={handleReturnToLastWatched}
              className="min-h-[44px] px-4 rounded-xl bg-peacock hover:bg-peacock-bright text-ivory text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors duration-150 cursor-pointer shrink-0"
            >
              <RotateCcw className="w-4 h-4" />
              <span>আগের দেখায় ফিরুন ({formatTime(lastWatchedInfo.seconds)})</span>
            </button>
          </div>
        )}

        {!hydrated ? (
          <div className="aspect-video w-full rounded-3xl bg-surface border border-border-subtle" />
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
                Add any YouTube playlist directly, or scan a QR code from another family phone to
                copy shows and progress.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setLibraryInitialTab('add');
                  setLibraryOpen(true);
                }}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 min-h-[56px] px-7 rounded-2xl bg-diya hover:bg-diya-hover text-canvas font-bold text-base transition-colors duration-200 cursor-pointer"
              >
                <Plus className="w-5 h-5" />
                <span>প্লেলিস্ট যোগ করুন · Add Playlist</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setQrInitialTab('scan');
                  setQrOpen(true);
                }}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 min-h-[56px] px-7 rounded-2xl bg-peacock hover:bg-peacock-bright text-ivory font-semibold text-base transition-colors duration-200 cursor-pointer"
              >
                <ScanLine className="w-5 h-5" />
                <span>QR স্ক্যান করুন · Scan QR</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => setGateOpen(true)}
              className="inline-flex items-center gap-1.5 text-xs text-moonstone hover:text-ivory cursor-pointer pt-1"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Admin Control Center</span>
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
              remoteControlRef={remoteControlRef}
              onPlaybackStatusChange={handlePlaybackStatusChange}
              onSaveProgress={handleSaveProgress}
              onRequestPrev={handlePrevEpisode}
              onRequestNext={handleNextEpisode}
              onEpisodeEnded={handleEpisodeEnded}
            />

            {/* Up Next Strip (Shows Planned Queue item first, otherwise next serial episode) */}
            {upNextDisplay && (
              <button
                type="button"
                onClick={() =>
                  handleNextEpisode(
                    livePlaybackRef.current.seconds,
                    livePlaybackRef.current.duration
                  )
                }
                className="w-full rounded-2xl bg-surface hover:bg-surface-elevated border border-border-subtle p-3 flex items-center gap-3 text-left transition-colors duration-150 cursor-pointer"
              >
                {upNextDisplay.thumbnailUrl && (
                  <img
                    src={upNextDisplay.thumbnailUrl.replace('hqdefault.jpg', 'mqdefault.jpg')}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="w-20 h-12 rounded-lg object-cover bg-canvas shrink-0"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-peacock-bright">
                    {plannedNext
                      ? `পরিকল্পিত পর্ব · Planned Next (পর্ব ${plannedNext.episodeIndex + 1})`
                      : `পরের পর্ব · Up Next (পর্ব ${serialNextEpisode.episodeIndex + 1})`}
                  </p>
                  <p className="text-sm font-medium text-ivory truncate">{upNextDisplay.title}</p>
                </div>
                <SkipForward className="w-5 h-5 text-moonstone shrink-0" />
              </button>
            )}

            <UnfinishedTeaser
              unfinishedEpisodes={unfinishedEpisodes}
              onOpenList={() => setUnfinishedListOpen(true)}
            />
          </>
        )}
      </div>

      {libraryOpen && (
        <ViewerLibraryDrawer
          isOpen={libraryOpen}
          initialTab={libraryInitialTab}
          playlists={playlists}
          activeSession={activeSession}
          watchQueue={watchQueue}
          onClose={() => setLibraryOpen(false)}
          onSwitchPlaylist={(pl) => handleSwitchPlaylist(pl, null, null, true)}
          onPlayEpisode={(playlistId, episodeIndex, videoId, seconds) =>
            handleSelectEpisode(playlistId, episodeIndex, videoId, seconds, true, 'main')
          }
          onAddToQueue={(entry) => setWatchQueue(addToWatchQueue(entry))}
          onRemoveFromQueue={(videoId) => setWatchQueue(removeFromWatchQueue(videoId))}
          onMoveQueueUp={(idx) => setWatchQueue(moveQueueItemUp(idx))}
          onClearQueue={() => setWatchQueue(clearWatchQueue())}
          onPlaylistAdded={syncSessionFromStorage}
        />
      )}

      {qrOpen && (
        <QrTransferModal
          isOpen={qrOpen}
          initialTab={qrInitialTab}
          playlists={playlists}
          onClose={() => setQrOpen(false)}
          onTransferComplete={syncSessionFromStorage}
        />
      )}

      {unfinishedListOpen && (
        <UnfinishedList
          isOpen={unfinishedListOpen}
          onClose={() => setUnfinishedListOpen(false)}
          unfinishedEpisodes={unfinishedEpisodes}
          activeVideoId={activeEpisode?.videoId}
          onResume={handleResumeUnfinished}
        />
      )}

      {gateOpen && (
        <CuratorGate
          isOpen={gateOpen}
          onClose={() => setGateOpen(false)}
          onUnlocked={() => {
            setGateOpen(false);
            setCuratorOpen(true);
          }}
        />
      )}

      {curatorOpen && (
        <AdminControlCenter
          isOpen={curatorOpen}
          onClose={() => setCuratorOpen(false)}
          playlists={playlists}
          activeSession={activeSession}
          unfinishedEpisodes={unfinishedEpisodes}
          onSelectEpisode={(playlistId, episodeIndex, videoId, seconds) => {
            handleSelectEpisode(playlistId, episodeIndex, videoId, seconds, false, 'main');
          }}
          onStateChanged={syncSessionFromStorage}
        />
      )}
    </main>
  );
}