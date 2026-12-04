export const STORAGE_KEYS = {
  ACTIVE_SESSION: 'darshan_active_session_v1',
  LAST_WATCHED_SNAPSHOT: 'darshan_last_watched_snapshot_v1',
  PLAYER_PREFS: 'darshan_player_prefs_v1',
  UNFINISHED_FALLBACK: 'darshan_unfinished_fallback_v1',
};

export const DEFAULT_PLAYER_PREFS = {
  volume: 85,
  muted: false,
  quality: 'hd720', // 'hd720' | 'large' (480p) | 'medium' (360p) | 'default' (Auto)
  captions: false, // Explicitly OFF by default
};

function isBrowser() {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

function safeRead(key, fallback = null) {
  if (!isBrowser()) return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function safeWrite(key, value) {
  if (!isBrowser()) return false;
  try {
    if (value === null || value === undefined) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, JSON.stringify(value));
    }
    return true;
  } catch {
    return false;
  }
}

/* ---------- Active Session ---------- */
// Shape: { playlistId, episodeIndex, videoId, seconds, updatedAt, mode: 'main' | 'unfinished' }

export function getActiveSession() {
  return safeRead(STORAGE_KEYS.ACTIVE_SESSION, null);
}

export function saveActiveSession(session) {
  if (!session || !session.playlistId || !session.videoId) return false;
  const payload = {
    playlistId: session.playlistId,
    episodeIndex: Number(session.episodeIndex) || 0,
    videoId: session.videoId,
    seconds: Math.max(0, Math.floor(Number(session.seconds) || 0)),
    mode: session.mode === 'unfinished' ? 'unfinished' : 'main',
    updatedAt: Date.now(),
  };
  return safeWrite(STORAGE_KEYS.ACTIVE_SESSION, payload);
}

export function clearActiveSession() {
  return safeWrite(STORAGE_KEYS.ACTIVE_SESSION, null);
}

/* ---------- Last Watched Snapshot (for Cross-Playlist Return) ---------- */
// Saved right before jumping into an Unfinished Episode so "Continue Last Watched" returns accurately.

export function getLastWatchedSnapshot() {
  return safeRead(STORAGE_KEYS.LAST_WATCHED_SNAPSHOT, null);
}

export function saveLastWatchedSnapshot(snapshot) {
  if (!snapshot || !snapshot.playlistId || !snapshot.videoId) return false;
  const payload = {
    playlistId: snapshot.playlistId,
    episodeIndex: Number(snapshot.episodeIndex) || 0,
    videoId: snapshot.videoId,
    seconds: Math.max(0, Math.floor(Number(snapshot.seconds) || 0)),
    updatedAt: Date.now(),
  };
  return safeWrite(STORAGE_KEYS.LAST_WATCHED_SNAPSHOT, payload);
}

export function clearLastWatchedSnapshot() {
  return safeWrite(STORAGE_KEYS.LAST_WATCHED_SNAPSHOT, null);
}

/* ---------- Persistent Player Preferences ---------- */

export function getPlayerPrefs() {
  const stored = safeRead(STORAGE_KEYS.PLAYER_PREFS, null);
  if (!stored || typeof stored !== 'object') {
    return { ...DEFAULT_PLAYER_PREFS };
  }
  return {
    volume:
      typeof stored.volume === 'number'
        ? Math.min(100, Math.max(0, Math.round(stored.volume)))
        : DEFAULT_PLAYER_PREFS.volume,
    muted: typeof stored.muted === 'boolean' ? stored.muted : DEFAULT_PLAYER_PREFS.muted,
    quality: typeof stored.quality === 'string' ? stored.quality : DEFAULT_PLAYER_PREFS.quality,
    captions: typeof stored.captions === 'boolean' ? stored.captions : DEFAULT_PLAYER_PREFS.captions,
  };
}

export function savePlayerPrefs(partialPrefs) {
  const current = getPlayerPrefs();
  const next = {
    ...current,
    ...partialPrefs,
  };
  next.volume = Math.min(100, Math.max(0, Math.round(Number(next.volume) || 0)));
  next.muted = Boolean(next.muted);
  next.captions = Boolean(next.captions);
  safeWrite(STORAGE_KEYS.PLAYER_PREFS, next);
  return next;
}

/* ---------- localStorage Fallback for Unfinished Queue ---------- */

export function getFallbackUnfinishedQueue() {
  const list = safeRead(STORAGE_KEYS.UNFINISHED_FALLBACK, []);
  return Array.isArray(list) ? list : [];
}

export function saveFallbackUnfinishedQueue(items) {
  return safeWrite(STORAGE_KEYS.UNFINISHED_FALLBACK, Array.isArray(items) ? items : []);
}