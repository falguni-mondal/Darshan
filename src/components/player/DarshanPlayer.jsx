'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { AlertTriangle, SkipForward, ExternalLink, Volume2, VolumeX } from 'lucide-react';
import { usePlayerPrefs } from '@/hooks/usePlayerPrefs';
import { useFullscreenLock } from '@/hooks/useFullscreenLock';
import { useWakeLock } from '@/hooks/useWakeLock';
import { getBufferedResumeTime } from '@/lib/youtube';
import ResumeCurtain from '@/components/player/ResumeCurtain';
import ControlDock from '@/components/player/ControlDock';
import SettingsDrawer from '@/components/player/SettingsDrawer';
import TouchShield from '@/components/player/TouchShield';

let ytApiPromise = null;
function loadYouTubeIframeAPI() {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve) => {
    const existingCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof existingCallback === 'function') existingCallback();
      resolve(window.YT);
    };

    if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      document.head.appendChild(tag);
    }
  });

  return ytApiPromise;
}

export default function DarshanPlayer({
  playlist,
  episode,
  initialSeconds = 0,
  autoPlayOnChange = false,
  overlayContent = null,
  remoteControlRef = null,
  onSaveProgress,
  onPlaybackStatusChange,
  onRequestPrev,
  onRequestNext,
  onEpisodeEnded,
}) {
  const containerRef = useRef(null);
  const playerHostRef = useRef(null);
  const playerRef = useRef(null);
  const hideTimerRef = useRef(null);
  const volumeToastTimerRef = useRef(null);
  const captionEnforceTimerRef = useRef(null);
  const lastLoadedVideoRef = useRef(null);

  const {
    prefs,
    prefsLoaded,
    setVolume,
    adjustVolume,
    toggleMute,
    setQuality,
    toggleCaptions,
  } = usePlayerPrefs();

  const { isFullscreen, isCssFullscreen, toggleFullscreen } = useFullscreenLock(containerRef);

  const [isPlayerReady, setIsPlayerReady] = useState(false);
  const [hasInteracted, setHasInteracted] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(initialSeconds);
  const [duration, setDuration] = useState(episode?.durationSeconds || 0);
  const [actualQuality, setActualQuality] = useState('hd720');
  const [availableQualities, setAvailableQualities] = useState([]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [touchLocked, setTouchLocked] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [playerError, setPlayerError] = useState('');
  const [volumeToast, setVolumeToast] = useState('');

  const wakeLockActive = useWakeLock(isPlaying);

  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  const availableQualitiesRef = useRef(availableQualities);
  availableQualitiesRef.current = availableQualities;
  const onSaveProgressRef = useRef(onSaveProgress);
  onSaveProgressRef.current = onSaveProgress;
  const onPlaybackStatusRef = useRef(onPlaybackStatusChange);
  onPlaybackStatusRef.current = onPlaybackStatusChange;
  const onEpisodeEndedRef = useRef(onEpisodeEnded);
  onEpisodeEndedRef.current = onEpisodeEnded;
  const episodeRef = useRef(episode);
  episodeRef.current = episode;

  const syncQualityLevels = useCallback((ytPlayer) => {
    if (!ytPlayer) return;
    try {
      const levels = ytPlayer.getAvailableQualityLevels?.();
      if (Array.isArray(levels) && levels.length > 0) {
        setAvailableQualities(levels);
      }
      const q = ytPlayer.getPlaybackQuality?.();
      if (q) setActualQuality(q);
    } catch {
      // Ignore transient reads
    }
  }, []);

  // Strong, multi-layer enforcement for Captions (CC)
  const enforceCaptions = useCallback((ytPlayer, enableCaptions) => {
    if (!ytPlayer) return;
    try {
      if (enableCaptions) {
        ytPlayer.loadModule?.('captions');
        const tracks = ytPlayer.getOption?.('captions', 'tracklist');
        if (Array.isArray(tracks) && tracks.length > 0) {
          ytPlayer.setOption?.('captions', 'track', tracks[0]);
        }
      } else {
        // Explicitly clear active track first, then unload both caption modules
        ytPlayer.setOption?.('captions', 'track', {});
        ytPlayer.setOption?.('cc', 'track', {});
        ytPlayer.unloadModule?.('captions');
        ytPlayer.unloadModule?.('cc');
      }
    } catch {
      // Captions module not active on this video
    }
  }, []);

  const applyPreferencesToPlayer = useCallback(
    (ytPlayer, forceQualityFlush = false) => {
      if (!ytPlayer) return;
      const currentPrefs = prefsRef.current;

      // 1. Player Audio Volume (always unMute before setVolume when > 0)
      try {
        if (currentPrefs.muted || currentPrefs.volume === 0) {
          ytPlayer.mute?.();
          ytPlayer.setVolume?.(0);
        } else {
          ytPlayer.unMute?.();
          ytPlayer.setVolume?.(currentPrefs.volume);
        }
      } catch {
        // Ignore if player not ready
      }

      // 2. Video Quality Hint + Range Enforcement
      try {
        if (currentPrefs.quality && currentPrefs.quality !== 'default') {
          ytPlayer.setPlaybackQualityRange?.(currentPrefs.quality, currentPrefs.quality);
          ytPlayer.setPlaybackQuality?.(currentPrefs.quality);
          if (forceQualityFlush) {
            const nowSec = ytPlayer.getCurrentTime?.() || 0;
            if (nowSec > 0) {
              ytPlayer.seekTo?.(nowSec, true);
            }
          }
        } else if (forceQualityFlush) {
          ytPlayer.setPlaybackQualityRange?.('tiny', 'highres');
          ytPlayer.setPlaybackQuality?.('default');
        }
        syncQualityLevels(ytPlayer);
      } catch {
        // Ignore if quality hint not available
      }

      // 3. Captions / CC Enforcement
      enforceCaptions(ytPlayer, currentPrefs.captions);
    },
    [syncQualityLevels, enforceCaptions]
  );

  const bumpControlsVisibility = useCallback(() => {
    setControlsVisible(true);
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    if (isFullscreen && isPlaying) {
      hideTimerRef.current = setTimeout(() => {
        setControlsVisible(false);
      }, 4000);
    }
  }, [isFullscreen, isPlaying]);

  useEffect(() => {
    if (!isFullscreen || !isPlaying) {
      setControlsVisible(true);
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      return;
    }
    bumpControlsVisibility();
    return () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, [isFullscreen, isPlaying, bumpControlsVisibility]);

  // Expose live imperative commands for Curator Remote Control
  useEffect(() => {
    if (!remoteControlRef) return;
    remoteControlRef.current = {
      play: () => {
        setHasInteracted(true);
        try {
          applyPreferencesToPlayer(playerRef.current);
          playerRef.current?.playVideo?.();
        } catch {
          // Ignore
        }
      },
      pause: () => {
        try {
          playerRef.current?.pauseVideo?.();
        } catch {
          // Ignore
        }
      },
      seekTo: (targetSec) => {
        const safeSec = Math.max(0, Math.floor(Number(targetSec) || 0));
        setCurrentTime(safeSec);
        try {
          playerRef.current?.seekTo?.(safeSec, true);
          onSaveProgressRef.current?.(
            safeSec,
            duration,
            isPlaying,
            prefsRef.current,
            availableQualitiesRef.current
          );
        } catch {
          // Ignore
        }
      },
      applyRemotePrefs: (nextPrefs) => {
        if (!nextPrefs || typeof nextPrefs !== 'object') return;
        if (typeof nextPrefs.volume === 'number') setVolume(nextPrefs.volume);
        if (typeof nextPrefs.muted === 'boolean' && nextPrefs.muted !== prefsRef.current.muted) {
          toggleMute();
        }
        if (typeof nextPrefs.quality === 'string') setQuality(nextPrefs.quality);
        if (
          typeof nextPrefs.captions === 'boolean' &&
          nextPrefs.captions !== prefsRef.current.captions
        ) {
          toggleCaptions();
        }
      },
    };
  }, [
    remoteControlRef,
    duration,
    isPlaying,
    applyPreferencesToPlayer,
    setVolume,
    toggleMute,
    setQuality,
    toggleCaptions,
  ]);

  useEffect(() => {
    if (!prefsLoaded) return;
    onPlaybackStatusRef.current?.({
      isPlaying,
      seconds: currentTime,
      duration,
      prefs,
      availableQualities,
    });
  }, [isPlaying, prefs, prefsLoaded, duration, currentTime, availableQualities]);

  // Mount YouTube IFrame Player once
  useEffect(() => {
    if (!prefsLoaded || !episode?.videoId) return;
    let disposed = false;

    loadYouTubeIframeAPI().then((YT) => {
      if (disposed || !YT || !playerHostRef.current || playerRef.current) return;

      const startSec = getBufferedResumeTime(initialSeconds);
      lastLoadedVideoRef.current = episode.videoId;

      playerRef.current = new YT.Player(playerHostRef.current, {
        videoId: episode.videoId,
        width: '100%',
        height: '100%',
        playerVars: {
          autoplay: 0,
          controls: 0,
          disablekb: 1,
          fs: 0,
          iv_load_policy: 3,
          modestbranding: 1,
          playsinline: 1,
          rel: 0,
          cc_load_policy: prefsRef.current.captions ? 1 : 0,
          vq: prefsRef.current.quality === 'default' ? undefined : prefsRef.current.quality,
          start: startSec,
          enablejsapi: 1,
          origin: typeof window !== 'undefined' ? window.location.origin : undefined,
        },
        events: {
          onReady: (event) => {
            if (disposed) return;
            setIsPlayerReady(true);
            setPlayerError('');
            applyPreferencesToPlayer(event.target);

            const dur = event.target.getDuration?.() || episodeRef.current?.durationSeconds || 0;
            if (dur > 0) setDuration(dur);
          },
          onApiChange: (event) => {
            if (disposed) return;
            applyPreferencesToPlayer(event.target);
          },
          onPlaybackQualityChange: (event) => {
            if (disposed) return;
            if (event.data) setActualQuality(event.data);
            syncQualityLevels(event.target);
          },
          onStateChange: (event) => {
            if (disposed) return;
            const state = event.data;

            if (state === YT.PlayerState.BUFFERING) {
              applyPreferencesToPlayer(event.target);
            } else if (state === YT.PlayerState.PLAYING) {
              setIsPlaying(true);
              setHasInteracted(true);
              setPlayerError('');
              applyPreferencesToPlayer(event.target);

              // Re-enforce captions 600ms after playback begins (after YouTube lazy-loads CC module)
              if (captionEnforceTimerRef.current) clearTimeout(captionEnforceTimerRef.current);
              captionEnforceTimerRef.current = setTimeout(() => {
                if (!disposed && playerRef.current) {
                  enforceCaptions(playerRef.current, prefsRef.current.captions);
                  syncQualityLevels(playerRef.current);
                }
              }, 600);

              const dur = event.target.getDuration?.() || episodeRef.current?.durationSeconds || 0;
              if (dur > 0) setDuration(dur);
            } else if (state === YT.PlayerState.PAUSED) {
              setIsPlaying(false);
              const sec = Math.floor(event.target.getCurrentTime?.() || 0);
              const dur = Math.floor(
                event.target.getDuration?.() || episodeRef.current?.durationSeconds || 0
              );
              setCurrentTime(sec);
              onSaveProgressRef.current?.(
                sec,
                dur,
                false,
                prefsRef.current,
                availableQualitiesRef.current
              );
            } else if (state === YT.PlayerState.ENDED) {
              setIsPlaying(false);
              const dur = Math.floor(
                event.target.getDuration?.() || episodeRef.current?.durationSeconds || 0
              );
              onEpisodeEndedRef.current?.(dur, dur);
            }
          },
          onError: (event) => {
            if (disposed) return;
            setIsPlaying(false);
            if (event.data === 101 || event.data === 150) {
              setPlayerError('The video uploader has disabled embedded playback for this episode.');
            } else if (event.data === 100) {
              setPlayerError('This episode is no longer available on YouTube.');
            } else {
              setPlayerError('Could not load this episode. Check your internet connection or try Next Episode.');
            }
          },
        },
      });
    });

    return () => {
      disposed = true;
      if (captionEnforceTimerRef.current) clearTimeout(captionEnforceTimerRef.current);
      if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch {
          // Ignore teardown errors
        }
        playerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefsLoaded]);

  // Switch videos cleanly without destroying the iframe
  useEffect(() => {
    if (!isPlayerReady || !playerRef.current || !episode?.videoId) return;
    if (lastLoadedVideoRef.current === episode.videoId) return;

    lastLoadedVideoRef.current = episode.videoId;
    setPlayerError('');
    setAvailableQualities([]);
    const startSec = getBufferedResumeTime(initialSeconds);
    setCurrentTime(startSec);
    setDuration(episode.durationSeconds || 0);

    try {
      if (hasInteracted || autoPlayOnChange) {
        setHasInteracted(true);
        playerRef.current.loadVideoById({
          videoId: episode.videoId,
          startSeconds: startSec,
        });
      } else {
        playerRef.current.cueVideoById({
          videoId: episode.videoId,
          startSeconds: startSec,
        });
      }
      applyPreferencesToPlayer(playerRef.current);
    } catch {
      // Ignore transient iframe state
    }
  }, [
    episode?.videoId,
    episode?.durationSeconds,
    initialSeconds,
    isPlayerReady,
    hasInteracted,
    autoPlayOnChange,
    applyPreferencesToPlayer,
  ]);

  // Re-apply prefs immediately whenever user adjusts Volume, Quality, or Captions
  useEffect(() => {
    if (!isPlayerReady || !playerRef.current) return;
    applyPreferencesToPlayer(playerRef.current, false);
  }, [prefs.volume, prefs.muted, prefs.captions, isPlayerReady, applyPreferencesToPlayer]);

  // Flush buffer when user explicitly switches Quality
  useEffect(() => {
    if (!isPlayerReady || !playerRef.current) return;
    applyPreferencesToPlayer(playerRef.current, true);
  }, [prefs.quality, isPlayerReady, applyPreferencesToPlayer]);

  // 1-second UI clock + 3-second persistent heartbeat while playing
  useEffect(() => {
    if (!isPlaying || !playerRef.current) return;

    let tickCount = 0;
    const interval = setInterval(() => {
      try {
        const sec = Math.floor(playerRef.current?.getCurrentTime?.() || 0);
        const dur = Math.floor(
          playerRef.current?.getDuration?.() || episodeRef.current?.durationSeconds || 0
        );
        setCurrentTime(sec);
        if (dur > 0) setDuration(dur);

        tickCount += 1;
        if (tickCount % 3 === 0) {
          onSaveProgressRef.current?.(
            sec,
            dur,
            true,
            prefsRef.current,
            availableQualitiesRef.current
          );
        }
      } catch {
        // Ignore transient reads
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [isPlaying]);

  useEffect(() => {
    function flushCurrentTimestamp() {
      if (!playerRef.current) return;
      try {
        const sec = Math.floor(playerRef.current.getCurrentTime?.() || 0);
        const dur = Math.floor(
          playerRef.current.getDuration?.() || episodeRef.current?.durationSeconds || 0
        );
        onSaveProgressRef.current?.(
          sec,
          dur,
          false,
          prefsRef.current,
          availableQualitiesRef.current
        );
      } catch {
        // Ignore
      }
    }

    function onVisChange() {
      if (document.visibilityState === 'hidden') {
        flushCurrentTimestamp();
      }
    }

    document.addEventListener('visibilitychange', onVisChange);
    window.addEventListener('pagehide', flushCurrentTimestamp);
    return () => {
      document.removeEventListener('visibilitychange', onVisChange);
      window.removeEventListener('pagehide', flushCurrentTimestamp);
    };
  }, []);

  function flashVolumeHud(label) {
    setVolumeToast(label);
    if (volumeToastTimerRef.current) clearTimeout(volumeToastTimerRef.current);
    volumeToastTimerRef.current = setTimeout(() => setVolumeToast(''), 1200);
  }

  function handleStartFromCurtain() {
    setHasInteracted(true);
    if (!playerRef.current) return;
    try {
      applyPreferencesToPlayer(playerRef.current);
      const startSec = getBufferedResumeTime(initialSeconds);
      if (startSec > 0) {
        playerRef.current.seekTo(startSec, true);
      }
      playerRef.current.playVideo();
    } catch {
      // Ignore
    }
  }

  function handleTogglePlay() {
    bumpControlsVisibility();
    if (!playerRef.current) return;
    if (!hasInteracted) {
      handleStartFromCurtain();
      return;
    }
    try {
      if (isPlaying) {
        playerRef.current.pauseVideo();
      } else {
        playerRef.current.playVideo();
      }
    } catch {
      // Ignore
    }
  }

  function handleSeek(targetSec) {
    bumpControlsVisibility();
    setCurrentTime(targetSec);
    if (!playerRef.current) return;
    try {
      playerRef.current.seekTo(targetSec, true);
      onSaveProgressRef.current?.(
        targetSec,
        duration,
        isPlaying,
        prefsRef.current,
        availableQualitiesRef.current
      );
    } catch {
      // Ignore
    }
  }

  function handleVolumeStep(delta) {
    bumpControlsVisibility();
    const base = prefs.muted ? 0 : prefs.volume;
    const next = Math.min(100, Math.max(0, base + delta));
    adjustVolume(delta);
    flashVolumeHud(next === 0 ? 'Muted' : `Player Volume ${next}%`);
  }

  function handleMuteToggle() {
    bumpControlsVisibility();
    const willMute = !prefs.muted;
    toggleMute();
    flashVolumeHud(willMute ? 'Muted' : `Player Volume ${prefs.volume || 50}%`);
  }

  function getLiveTimes() {
    try {
      const sec = Math.floor(playerRef.current?.getCurrentTime?.() || currentTime);
      const dur = Math.floor(
        playerRef.current?.getDuration?.() || duration || episode?.durationSeconds || 0
      );
      return { sec, dur };
    } catch {
      return { sec: currentTime, dur: duration };
    }
  }

  const hasPrev = (episode?.episodeIndex ?? 0) > 0;
  const hasNext =
    playlist?.episodes && (episode?.episodeIndex ?? 0) < playlist.episodes.length - 1;

  const outerContainerClass = isCssFullscreen
    ? 'fixed inset-0 z-50 bg-black flex flex-col justify-center'
    : isFullscreen
      ? 'w-screen h-dvh bg-black flex flex-col justify-center relative'
      : 'rounded-3xl bg-surface border border-border-subtle overflow-hidden shadow-2xl';

  return (
    <section
      ref={containerRef}
      onMouseMove={bumpControlsVisibility}
      className={outerContainerClass}
    >
      <div
        className={`relative w-full bg-black overflow-hidden ${
          isFullscreen ? 'flex-1 h-full' : 'aspect-video'
        }`}
      >
        <div ref={playerHostRef} className="w-full h-full" />

        {hasInteracted && !playerError && !touchLocked && !overlayContent && (
          <div
            onClick={() => {
              if (isFullscreen) {
                if (controlsVisible) {
                  setControlsVisible(false);
                } else {
                  bumpControlsVisibility();
                }
              } else {
                handleTogglePlay();
              }
            }}
            className="absolute inset-0 z-10 cursor-pointer"
            aria-hidden="true"
          />
        )}

        {volumeToast && (
          <div className="absolute top-4 left-1/2 -translate-x-1/2 z-30 rounded-2xl bg-canvas/90 border border-diya/40 px-4 py-2 text-sm font-mono tabular-nums-strict text-ivory inline-flex items-center gap-2 shadow-xl pointer-events-none">
            {volumeToast === 'Muted' ? (
              <VolumeX className="w-4 h-4 text-moonstone" />
            ) : (
              <Volume2 className="w-4 h-4 text-diya" />
            )}
            <span>{volumeToast}</span>
          </div>
        )}

        {!hasInteracted && !playerError && !overlayContent && (
          <ResumeCurtain
            playlistTitle={playlist?.title}
            episode={episode}
            totalEpisodes={playlist?.episodeCount || 0}
            savedSeconds={initialSeconds}
            isReady={isPlayerReady}
            onStartPlayback={handleStartFromCurtain}
          />
        )}

        {overlayContent}

        {playerError && !overlayContent && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-canvas/95 p-6 text-center">
            <div className="max-w-md space-y-4">
              <AlertTriangle className="w-10 h-10 text-diya mx-auto" />
              <h3 className="font-display text-xl font-bold text-ivory">
                Episode Cannot Play Here
              </h3>
              <p className="text-sm text-moonstone">{playerError}</p>
              <div className="flex flex-wrap justify-center gap-3 pt-1">
                {hasNext && (
                  <button
                    type="button"
                    onClick={() => {
                      const { sec, dur } = getLiveTimes();
                      onRequestNext?.(sec, dur);
                    }}
                    className="min-h-[52px] px-5 rounded-2xl bg-diya hover:bg-diya-hover text-canvas font-semibold text-sm inline-flex items-center gap-2 cursor-pointer"
                  >
                    <SkipForward className="w-4 h-4" />
                    <span>পরের পর্ব · Skip to Next</span>
                  </button>
                )}
                {episode?.videoId && (
                  <a
                    href={`https://www.youtube.com/watch?v=${episode.videoId}`}
                    target="_blank"
                    rel="noreferrer"
                    className="min-h-[52px] px-5 rounded-2xl bg-surface-elevated hover:bg-surface-hover border border-border-subtle text-ivory font-medium text-sm inline-flex items-center gap-2"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>Open on YouTube</span>
                  </a>
                )}
              </div>
            </div>
          </div>
        )}

        <TouchShield isLocked={touchLocked} onUnlock={() => setTouchLocked(false)} />

        {isFullscreen && hasInteracted && !overlayContent && (
          <div
            className={`absolute inset-x-0 top-0 z-20 px-5 py-4 bg-gradient-to-b from-canvas/90 to-transparent pointer-events-none transition-opacity duration-200 ${
              controlsVisible ? 'opacity-100' : 'opacity-0'
            }`}
          >
            <p className="text-xs font-medium text-diya">
              {playlist?.title} · পর্ব {(episode?.episodeIndex ?? 0) + 1} /{' '}
              {playlist?.episodeCount}
            </p>
            <h2 className="font-display text-lg font-bold text-ivory truncate">
              {episode?.title}
            </h2>
          </div>
        )}

        {isFullscreen && !overlayContent && (
          <ControlDock
            isPlaying={isPlaying}
            currentTime={currentTime}
            duration={duration}
            prefs={prefs}
            isFullscreen={true}
            controlsVisible={controlsVisible}
            hasPrev={hasPrev}
            hasNext={hasNext}
            onTogglePlay={handleTogglePlay}
            onSeek={handleSeek}
            onPrev={() => {
              const { sec, dur } = getLiveTimes();
              onRequestPrev?.(sec, dur);
            }}
            onNext={() => {
              const { sec, dur } = getLiveTimes();
              onRequestNext?.(sec, dur);
            }}
            onVolumeDown={() => handleVolumeStep(-10)}
            onVolumeUp={() => handleVolumeStep(10)}
            onToggleMute={handleMuteToggle}
            onToggleCaptions={toggleCaptions}
            onOpenSettings={() => setSettingsOpen(true)}
            onToggleFullscreen={toggleFullscreen}
            onInteract={bumpControlsVisibility}
          />
        )}
      </div>

      {!isFullscreen && (
        <>
          <div className="px-4 sm:px-5 pt-4 pb-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-medium text-diya truncate">
                {playlist?.title} · পর্ব {(episode?.episodeIndex ?? 0) + 1} /{' '}
                {playlist?.episodeCount}
              </p>
              <h1 className="font-display text-lg sm:text-2xl font-bold text-ivory leading-snug line-clamp-2 mt-0.5">
                {episode?.title}
              </h1>
            </div>
          </div>

          <ControlDock
            isPlaying={isPlaying}
            currentTime={currentTime}
            duration={duration}
            prefs={prefs}
            isFullscreen={false}
            controlsVisible={true}
            hasPrev={hasPrev}
            hasNext={hasNext}
            onTogglePlay={handleTogglePlay}
            onSeek={handleSeek}
            onPrev={() => {
              const { sec, dur } = getLiveTimes();
              onRequestPrev?.(sec, dur);
            }}
            onNext={() => {
              const { sec, dur } = getLiveTimes();
              onRequestNext?.(sec, dur);
            }}
            onVolumeDown={() => handleVolumeStep(-10)}
            onVolumeUp={() => handleVolumeStep(10)}
            onToggleMute={handleMuteToggle}
            onToggleCaptions={toggleCaptions}
            onOpenSettings={() => setSettingsOpen(true)}
            onToggleFullscreen={toggleFullscreen}
            onInteract={bumpControlsVisibility}
          />
        </>
      )}

      <SettingsDrawer
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        prefs={prefs}
        actualQuality={actualQuality}
        availableQualities={availableQualities}
        wakeLockActive={wakeLockActive}
        onChangeQuality={setQuality}
        onToggleCaptions={toggleCaptions}
        onEnableTouchShield={() => setTouchLocked(true)}
      />
    </section>
  );
}