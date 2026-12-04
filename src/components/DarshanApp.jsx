'use client';

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { SlidersHorizontal, RotateCcw, SkipForward } from 'lucide-react';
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
  getPlayerPrefs,
} from '@/lib/storage';
import { qualifiesAsUnfinished, formatTime } from '@/lib/youtube';
import { isCloudSyncEnabled } from '@/lib/firebase';
import {
  getDeviceId,
  initViewerPresence,
  publishViewerState,
  publishPlaylistsIndex,
  publishUnfinishedQueue,
  subscribeToRoom,
} from '@/lib/cloudSync';
import DiyaMark from '@/components/DiyaMark';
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

  const [cloudEnabled, setCloudEnabled] = useState(false);
  const [roomData, setRoomData] = useState(null);

  const [unfinishedListOpen, setUnfinishedListOpen] = useState(false);
  const [completionPrompt, setCompletionPrompt] = useState(null);

  const [gateOpen, setGateOpen] = useState(false);
  const [curatorOpen, setCuratorOpen] = useState(false);
  const [holdProgress, setHoldProgress] = useState(0);
  const holdStartRef = useRef(null);
  const holdFrameRef = useRef(null);

  const remoteControlRef = useRef(null);
  const lastHandledCommandIdRef = useRef(null);
  const syncedCloudPlaylistsRef = useRef(new Set());
  const livePlaybackRef = useRef({
    seconds: 0,
    duration: 0,
    isPlaying: false,
    availableQualities: [],
  });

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
    setCloudEnabled(isCloudSyncEnabled());
    setHydrated(true);
  }, [syncSessionFromStorage]);

  const activePlaylist =
    playlists.find((p) => p.id === activeSession?.playlistId) || playlists[0] || null;

  const activeEpisodeIndex = Math.min(
    Math.max(0, activeSession?.episodeIndex ?? 0),
    Math.max(0, (activePlaylist?.episodes?.length || 1) - 1)
  );

  const activeEpisode = activePlaylist?.episodes?.[activeEpisodeIndex] || null;
  const upNextEpisode = activePlaylist?.episodes?.[activeEpisodeIndex + 1] || null;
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

  const handleSelectEpisode = useCallback(
    (playlistId, episodeIndex, videoId, seconds = 0, shouldAutoPlay = true, mode = 'main') => {
      setCompletionPrompt(null);
      setAutoPlayNext(shouldAutoPlay);
      livePlaybackRef.current = {
        ...livePlaybackRef.current,
        seconds,
        isPlaying: shouldAutoPlay,
      };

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

  const pushLiveCloudState = useCallback(
    (seconds, duration, isPlaying, prefsOverride, qualitiesOverride) => {
      if (!cloudEnabled || !activePlaylist || !activeEpisode) return;
      publishViewerState({
        playlistId: activePlaylist.id,
        playlistTitle: activePlaylist.title,
        episodeIndex: activeEpisode.episodeIndex,
        episodeCount: activePlaylist.episodeCount,
        videoId: activeEpisode.videoId,
        episodeTitle: activeEpisode.title,
        thumbnailUrl: activeEpisode.thumbnailUrl || '',
        seconds: Math.max(0, Math.floor(seconds || 0)),
        duration: Math.max(0, Math.floor(duration || activeEpisode.durationSeconds || 0)),
        isPlaying: Boolean(isPlaying),
        mode: activeSession?.mode || 'main',
        playerPrefs: prefsOverride || getPlayerPrefs(),
        availableQualities:
          qualitiesOverride || livePlaybackRef.current.availableQualities || [],
      });
    },
    [cloudEnabled, activePlaylist, activeEpisode, activeSession?.mode]
  );

  useEffect(() => {
    if (!cloudEnabled || !hydrated) return;
    if (playlists.length > 0) {
      publishPlaylistsIndex(playlists);
    }
  }, [cloudEnabled, hydrated, playlists]);

  useEffect(() => {
    if (!cloudEnabled || !hydrated) return;
    publishUnfinishedQueue(unfinishedEpisodes);
  }, [cloudEnabled, hydrated, unfinishedEpisodes]);

  // Auto-pull any playlists listed in cloud room that aren't in this device's local Dexie yet
  useEffect(() => {
    if (!cloudEnabled || !Array.isArray(roomData?.playlists) || !db) return;

    roomData.playlists.forEach(async (plMeta) => {
      if (!plMeta?.id || syncedCloudPlaylistsRef.current.has(plMeta.id)) return;
      syncedCloudPlaylistsRef.current.add(plMeta.id);

      const exists = await db.playlists.get(plMeta.id);
      if (exists) return;

      try {
        const res = await fetch(`/api/playlist?id=${encodeURIComponent(plMeta.id)}`);
        if (res.ok) {
          const fullPl = await res.json();
          await savePlaylistToDb(fullPl);
        }
      } catch {
        syncedCloudPlaylistsRef.current.delete(plMeta.id);
      }
    });
  }, [cloudEnabled, roomData?.playlists]);

  // Presence + Live Room Subscription + Incoming Remote Command Executor
  useEffect(() => {
    if (!cloudEnabled) return;

    const stopPresence = initViewerPresence();
    const stopRoom = subscribeToRoom(async (data) => {
      setRoomData(data);

      const cmd = data?.command;
      if (!cmd || !cmd.id) return;
      if (cmd.id === lastHandledCommandIdRef.current) return;
      if (cmd.senderId === getDeviceId()) {
        lastHandledCommandIdRef.current = cmd.id;
        return;
      }

      const isFresh = Date.now() - (cmd.issuedAt || 0) < 120000;
      lastHandledCommandIdRef.current = cmd.id;
      if (!isFresh) return;

      const payload = cmd.payload || {};

      switch (cmd.type) {
        case 'PLAY':
          remoteControlRef.current?.play?.();
          break;
        case 'PAUSE':
          remoteControlRef.current?.pause?.();
          break;
        case 'SEEK':
          remoteControlRef.current?.seekTo?.(payload.seconds ?? 0);
          break;
        case 'SET_PREFS':
          remoteControlRef.current?.applyRemotePrefs?.(payload);
          break;
        case 'SELECT_EPISODE':
          if (payload.playlistId && payload.videoId) {
            const existing = await db?.playlists.get(payload.playlistId);
            if (!existing) {
              try {
                const res = await fetch(
                  `/api/playlist?id=${encodeURIComponent(payload.playlistId)}`
                );
                if (res.ok) {
                  const plData = await res.json();
                  await savePlaylistToDb(plData);
                }
              } catch {
                // Ignore
              }
            }
            handleSelectEpisode(
              payload.playlistId,
              payload.episodeIndex ?? 0,
              payload.videoId,
              payload.seconds ?? 0,
              true,
              payload.mode || 'main'
            );
          }
          break;
        case 'ADD_PLAYLIST':
          if (payload.playlistId) {
            try {
              const res = await fetch(
                `/api/playlist?id=${encodeURIComponent(payload.playlistId)}`
              );
              if (res.ok) {
                const plData = await res.json();
                await savePlaylistToDb(plData);
              }
            } catch {
              // Ignore
            }
          }
          break;
        case 'DELETE_PLAYLIST':
          if (payload.playlistId) {
            await deletePlaylistFromDb(payload.playlistId);
          }
          break;
        case 'REMOVE_UNFINISHED':
          if (payload.videoId) {
            await removeUnfinishedEpisode(payload.videoId);
          }
          break;
        case 'CLEAR_UNFINISHED':
          await clearUnfinishedEpisodes();
          break;
        default:
          break;
      }
    });

    return () => {
      stopPresence();
      stopRoom();
    };
  }, [cloudEnabled, handleSelectEpisode]);

  const handleSaveProgress = useCallback(
    (seconds, duration, isPlaying = false, prefsOverride = null, qualitiesOverride = null) => {
      livePlaybackRef.current = {
        seconds,
        duration,
        isPlaying,
        availableQualities:
          qualitiesOverride || livePlaybackRef.current.availableQualities,
      };
      if (!activePlaylist || !activeEpisode) return;

      saveActiveSession({
        playlistId: activePlaylist.id,
        episodeIndex: activeEpisode.episodeIndex,
        videoId: activeEpisode.videoId,
        seconds,
        mode: activeSession?.mode || 'main',
      });

      pushLiveCloudState(seconds, duration, isPlaying, prefsOverride, qualitiesOverride);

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
    [activePlaylist, activeEpisode, activeSession?.mode, pushLiveCloudState]
  );

  const handlePlaybackStatusChange = useCallback(
    ({ isPlaying, seconds, duration, prefs, availableQualities }) => {
      livePlaybackRef.current = {
        seconds,
        duration,
        isPlaying,
        availableQualities: availableQualities || [],
      };
      pushLiveCloudState(seconds, duration, isPlaying, prefs, availableQualities);
    },
    [pushLiveCloudState]
  );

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

  const handleResumeUnfinished = useCallback(
    async (item) => {
      if (activePlaylist && activeEpisode) {
        const liveSec = livePlaybackRef.current.seconds || activeSession?.seconds || 0;
        const liveDur = livePlaybackRef.current.duration || activeEpisode.durationSeconds || 0;

        if (activeSession?.mode === 'unfinished') {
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

  const handleEpisodeEnded = useCallback(async () => {
    if (!activePlaylist || !activeEpisode) return;

    await removeUnfinishedEpisode(activeEpisode.videoId);
    const nextEp = activePlaylist.episodes[activeEpisodeIndex + 1] || null;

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

    if (nextEp) {
      handleSelectEpisode(activePlaylist.id, nextEp.episodeIndex, nextEp.videoId, 0, true, 'main');
    }
  }, [
    activePlaylist,
    activeEpisode,
    activeEpisodeIndex,
    activeSession?.mode,
    lastWatchedInfo,
    handleSelectEpisode,
  ]);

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
    <div className="min-h-dvh flex flex-col text-ivory">
      <header className="sticky top-0 z-30 bg-canvas/85 backdrop-blur-md border-b border-border-subtle/50">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 h-16 sm:h-[72px] flex items-center justify-between gap-4">
          <button
            type="button"
            onPointerDown={startCrestHold}
            onPointerUp={cancelCrestHold}
            onPointerLeave={cancelCrestHold}
            onPointerCancel={cancelCrestHold}
            onContextMenu={(e) => e.preventDefault()}
            title="Hold for 3 seconds to open Curator Mode"
            className="group relative flex items-center gap-3 text-left select-none py-1 focus:outline-none cursor-pointer"
          >
            <DiyaMark className="w-9 h-9 sm:w-10 sm:h-10 shrink-0" />
            <div>
              <span className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-ivory leading-none block">
                Darshan <span className="text-diya font-semibold">দর্শন</span>
              </span>
              <span
                className="block h-0.5 rounded-full bg-diya transition-opacity duration-150 mt-1"
                style={{
                  width: `${holdProgress}%`,
                  opacity: holdProgress > 0 ? 1 : 0,
                }}
              />
            </div>
          </button>

          {activePlaylist && activeEpisode && (
            <div className="flex items-center gap-2.5 text-sm text-moonstone min-w-0">
              <span className="hidden sm:inline truncate max-w-[260px] text-ivory/90 font-medium">
                {activePlaylist.title}
              </span>
              <span className="hidden sm:inline text-border-subtle">·</span>
              <span className="font-mono tabular-nums-strict text-diya font-medium shrink-0">
                পর্ব {activeEpisode.episodeIndex + 1} / {activePlaylist.episodeCount}
              </span>
            </div>
          )}
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-5xl px-4 sm:px-6 lg:px-8 py-5 sm:py-8 space-y-6 sm:space-y-8">
        {isUnfinishedMode && lastWatchedInfo && (
          <div className="rounded-2xl bg-surface/95 border border-peacock/50 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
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
          <div className="aspect-video w-full rounded-3xl bg-surface border border-border-subtle animate-pulse" />
        ) : !activePlaylist || !activeEpisode ? (
          <section className="relative overflow-hidden rounded-3xl bg-surface/90 border border-border-subtle px-6 py-12 sm:px-12 sm:py-16 text-center shadow-2xl">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[420px] h-[220px] rounded-full bg-diya/12 blur-3xl"
            />
            <div className="relative z-10 max-w-lg mx-auto flex flex-col items-center space-y-6">
              <DiyaMark className="w-20 h-20 shadow-xl" />
              <div className="space-y-2.5">
                <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-ivory">
                  দর্শনে স্বাগতম
                </h1>
                <p className="text-base text-moonstone leading-relaxed">
                  Add your first serial playlist inside Curator Studio. Once added, Darshan opens
                  directly to the current episode with zero ads or clutter.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGateOpen(true)}
                className="inline-flex items-center justify-center gap-2.5 min-h-[56px] px-8 rounded-2xl bg-diya hover:bg-diya-hover active:scale-[0.98] text-canvas font-bold text-base shadow-lg transition-transform duration-150 cursor-pointer"
              >
                <SlidersHorizontal className="w-5 h-5" />
                <span>Open Curator Setup</span>
              </button>
            </div>
          </section>
        ) : (
          <>
            <div className="relative">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -inset-x-4 -top-6 h-40 rounded-full bg-diya/8 blur-3xl"
              />
              <div className="relative">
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
                  onSaveProgress={handleSaveProgress}
                  onPlaybackStatusChange={handlePlaybackStatusChange}
                  onRequestPrev={handlePrevEpisode}
                  onRequestNext={handleNextEpisode}
                  onEpisodeEnded={handleEpisodeEnded}
                />
              </div>
            </div>

            <UnfinishedTeaser
              unfinishedEpisodes={unfinishedEpisodes}
              onOpenList={() => setUnfinishedListOpen(true)}
            />

            {upNextEpisode && (
              <section aria-label="Up next episode" className="pt-1">
                <button
                  type="button"
                  onClick={() =>
                    handleNextEpisode(
                      livePlaybackRef.current.seconds || activeSession?.seconds || 0,
                      livePlaybackRef.current.duration || activeEpisode.durationSeconds || 0
                    )
                  }
                  className="group w-full text-left rounded-2xl bg-surface/65 hover:bg-surface border border-border-subtle/70 hover:border-peacock/50 px-4 py-3.5 flex items-center gap-4 transition-colors duration-200 cursor-pointer"
                >
                  {upNextEpisode.thumbnailUrl && (
                    <img
                      src={upNextEpisode.thumbnailUrl}
                      alt=""
                      className="w-24 sm:w-28 aspect-video rounded-xl object-cover bg-canvas shrink-0 opacity-85 group-hover:opacity-100 transition-opacity duration-200"
                    />
                  )}
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="text-xs sm:text-sm font-medium text-peacock-bright">
                      পরের পর্ব · Up Next (পর্ব {upNextEpisode.episodeIndex + 1})
                    </p>
                    <p className="font-display text-sm sm:text-base font-semibold text-ivory truncate">
                      {upNextEpisode.title}
                    </p>
                    {upNextEpisode.durationSeconds > 0 && (
                      <p className="font-mono tabular-nums-strict text-xs text-moonstone">
                        {formatTime(upNextEpisode.durationSeconds)}
                      </p>
                    )}
                  </div>
                  <div className="w-11 h-11 rounded-xl bg-surface-elevated group-hover:bg-peacock text-ivory flex items-center justify-center shrink-0 transition-colors duration-200">
                    <SkipForward className="w-5 h-5" />
                  </div>
                </button>
              </section>
            )}
          </>
        )}
      </main>

      <footer className="mx-auto w-full max-w-5xl px-4 sm:px-6 lg:px-8 py-6 text-center text-xs text-moonstone/70">
        Darshan দর্শন · Hold the emblem at top-left for 3 seconds to open Curator Studio
        {cloudEnabled && (
          <span className="text-peacock-bright"> · Cloud Sync Connected</span>
        )}
      </footer>

      <UnfinishedList
        isOpen={unfinishedListOpen}
        onClose={() => setUnfinishedListOpen(false)}
        unfinishedEpisodes={unfinishedEpisodes}
        activeVideoId={activeEpisode?.videoId}
        onResumeUnfinished={handleResumeUnfinished}
      />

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
        roomData={roomData}
        cloudEnabled={cloudEnabled}
        onSelectEpisode={(plId, idx, vid, sec) =>
          handleSelectEpisode(plId, idx, vid, sec, true, 'main')
        }
        onStateChanged={syncSessionFromStorage}
      />
    </div>
  );
}