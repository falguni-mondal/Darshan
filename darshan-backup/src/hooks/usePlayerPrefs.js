'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  DEFAULT_PLAYER_PREFS,
  getPlayerPrefs,
  savePlayerPrefs,
} from '@/lib/storage';

export function usePlayerPrefs() {
  const [prefs, setPrefs] = useState(DEFAULT_PLAYER_PREFS);
  const [prefsLoaded, setPrefsLoaded] = useState(false);

  useEffect(() => {
    setPrefs(getPlayerPrefs());
    setPrefsLoaded(true);
  }, []);

  const updatePrefs = useCallback((partial) => {
    setPrefs((prev) => {
      const merged = savePlayerPrefs({ ...prev, ...partial });
      return merged;
    });
  }, []);

  const setVolume = useCallback(
    (nextVolume) => {
      const clamped = Math.min(100, Math.max(0, Math.round(Number(nextVolume) || 0)));
      updatePrefs({ volume: clamped, muted: clamped === 0 });
    },
    [updatePrefs]
  );

  const adjustVolume = useCallback(
    (delta) => {
      setPrefs((prev) => {
        const base = prev.muted ? 0 : prev.volume;
        const clamped = Math.min(100, Math.max(0, Math.round(base + delta)));
        return savePlayerPrefs({ ...prev, volume: clamped, muted: clamped === 0 });
      });
    },
    []
  );

  const toggleMute = useCallback(() => {
    setPrefs((prev) => {
      const nextMuted = !prev.muted;
      const nextVol = !nextMuted && prev.volume === 0 ? 50 : prev.volume;
      return savePlayerPrefs({ ...prev, muted: nextMuted, volume: nextVol });
    });
  }, []);

  const setQuality = useCallback(
    (quality) => {
      updatePrefs({ quality });
    },
    [updatePrefs]
  );

  const toggleCaptions = useCallback(() => {
    setPrefs((prev) => savePlayerPrefs({ ...prev, captions: !prev.captions }));
  }, []);

  return {
    prefs,
    prefsLoaded,
    setVolume,
    adjustVolume,
    toggleMute,
    setQuality,
    toggleCaptions,
  };
}