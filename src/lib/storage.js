export const STORAGE_KEYS = {
  ACTIVE_SESSION: 'darshan_active_session_v1',
  LAST_WATCHED_SNAPSHOT: 'darshan_last_watched_snapshot_v1',
  PLAYER_PREFS: 'darshan_player_prefs_v1',
  UNFINISHED_FALLBACK: 'darshan_unfinished_fallback_v1',
  DEVICE_ID: 'darshan_device_id_v1',
  DEVICE_LABEL: 'darshan_device_label_v1',
  PLAYLIST_PROGRESS: 'darshan_playlist_progress_v1',
  LAST_COMMAND_ID: 'darshan_last_command_id_v1',
};

export const DEFAULT_PLAYER_PREFS = {
  volume: 85,
  muted: false,
  quality: 'hd720',
  captions: false,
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

/* ---------- Permanent Per-Device Identity ---------- */

export function getDeviceId() {
  if (!isBrowser()) return 'ssr_device';
  try {
    let id = window.localStorage.getItem(STORAGE_KEYS.DEVICE_ID);
    if (!id) {
      const rand =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
          : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      id = `dev_${rand}`;
      window.localStorage.setItem(STORAGE_KEYS.DEVICE_ID, id);
    }
    return id;
  } catch {
    return `dev_${Date.now().toString(36)}`;
  }
}

export function detectDeviceInfo() {
  if (typeof navigator === 'undefined') return 'Unknown Device';
  const ua = navigator.userAgent || '';

  let os = 'Device';
  if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Macintosh|Mac OS X/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = 'Browser';
  if (/Firefox|FxiOS/i.test(ua)) browser = 'Firefox';
  else if (/Edg/i.test(ua)) browser = 'Edge';
  else if (/Brave/i.test(ua)) browser = 'Brave';
  else if (/Chrome|CriOS/i.test(ua)) browser = 'Chrome';
  else if (/Safari/i.test(ua)) browser = 'Safari';

  return `${os} · ${browser}`;
}

export function getDeviceLabel() {
  if (!isBrowser()) return '';
  try {
    return window.localStorage.getItem(STORAGE_KEYS.DEVICE_LABEL) || '';
  } catch {
    return '';
  }
}

export function saveDeviceLabel(label) {
  if (!isBrowser()) return;
  try {
    const clean = String(label || '').trim().slice(0, 40);
    if (clean) {
      window.localStorage.setItem(STORAGE_KEYS.DEVICE_LABEL, clean);
    } else {
      window.localStorage.removeItem(STORAGE_KEYS.DEVICE_LABEL);
    }
  } catch {
    // ignore storage errors
  }
}

export function getLastHandledCommandId() {
  if (!isBrowser()) return '';
  try {
    return window.localStorage.getItem(STORAGE_KEYS.LAST_COMMAND_ID) || '';
  } catch {
    return '';
  }
}

export function saveLastHandledCommandId(cmdId) {
  if (!isBrowser() || !cmdId) return;
  try {
    window.localStorage.setItem(STORAGE_KEYS.LAST_COMMAND_ID, String(cmdId));
  } catch {
    // ignore
  }
}

/* ---------- Independent Per-Playlist Progress Memory ---------- */
// Shape: { [playlistId]: { episodeIndex, videoId, seconds, updatedAt } }

export function getAllPlaylistProgress() {
  const map = safeRead(STORAGE_KEYS.PLAYLIST_PROGRESS, {});
  return map && typeof map === 'object' ? map : {};
}

export function getPlaylistProgress(playlistId) {
  if (!playlistId) return null;
  const all = getAllPlaylistProgress();
  return all[playlistId] || null;
}

export function savePlaylistProgress(playlistId, progress) {
  if (!playlistId || !progress) return false;
  const all = getAllPlaylistProgress();
  all[playlistId] = {
    episodeIndex: Math.max(0, Number(progress.episodeIndex) || 0),
    videoId: progress.videoId || '',
    seconds: Math.max(0, Math.floor(Number(progress.seconds) || 0)),
    updatedAt: Date.now(),
  };
  return safeWrite(STORAGE_KEYS.PLAYLIST_PROGRESS, all);
}

export function deletePlaylistProgress(playlistId) {
  if (!playlistId) return false;
  const all = getAllPlaylistProgress();
  if (all[playlistId]) {
    delete all[playlistId];
    return safeWrite(STORAGE_KEYS.PLAYLIST_PROGRESS, all);
  }
  return true;
}

/* ---------- Active Session ---------- */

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

  // Also mirror into per-playlist progress memory when watching in main mode
  if (payload.mode === 'main') {
    savePlaylistProgress(payload.playlistId, {
      episodeIndex: payload.episodeIndex,
      videoId: payload.videoId,
      seconds: payload.seconds,
    });
  }

  return safeWrite(STORAGE_KEYS.ACTIVE_SESSION, payload);
}

export function clearActiveSession() {
  return safeWrite(STORAGE_KEYS.ACTIVE_SESSION, null);
}

/* ---------- Last Watched Snapshot (for Cross-Playlist Return) ---------- */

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