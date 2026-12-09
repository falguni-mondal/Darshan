import {
  ref,
  set,
  get,
  update,
  push,
  remove,
  onValue,
  onDisconnect,
  serverTimestamp,
  query,
  orderByChild,
  limitToLast,
} from 'firebase/database';
import { getRealtimeDb } from '@/lib/firebase';
import {
  getDeviceId,
  detectDeviceInfo,
  getDeviceLabel,
  saveDeviceLabel,
  getLastHandledCommandId,
  saveLastHandledCommandId,
  getActiveSession,
} from '@/lib/storage';

const SYNC_THROTTLE_MS = 12000; // 12s normal playback sync for older-device efficiency
const COMMAND_MAX_AGE_MS = 24 * 60 * 60 * 1000; // 24 hours
const TRANSFER_TTL_MS = 15 * 60 * 1000; // 15 minutes

let lastMetaSyncAt = 0;

function getDb() {
  try {
    return getRealtimeDb();
  } catch {
    return null;
  }
}

/* ---------- Shared Episode Catalog (Stored ONCE Globally) ---------- */

export async function publishCatalog(playlist) {
  const rtdb = getDb();
  if (!rtdb || !playlist?.id || !Array.isArray(playlist.episodes)) return false;

  try {
    const metaRef = ref(rtdb, `catalogs/${playlist.id}/fetchedAt`);
    const snap = await get(metaRef);
    const existingFetchedAt = snap.exists() ? Number(snap.val()) || 0 : 0;

    // Skip heavy write if catalog was already uploaded within the last 24 hours
    if (existingFetchedAt && Date.now() - existingFetchedAt < 24 * 60 * 60 * 1000) {
      return true;
    }

    await set(ref(rtdb, `catalogs/${playlist.id}`), {
      id: playlist.id,
      title: playlist.title || 'Untitled Playlist',
      channelTitle: playlist.channelTitle || '',
      thumbnailUrl: playlist.thumbnailUrl || '',
      episodeCount: playlist.episodes.length,
      fetchedAt: playlist.fetchedAt || Date.now(),
      episodes: playlist.episodes.map((ep, idx) => ({
        episodeIndex: typeof ep.episodeIndex === 'number' ? ep.episodeIndex : idx,
        videoId: ep.videoId || '',
        title: ep.title || `Episode ${idx + 1}`,
        thumbnailUrl: ep.thumbnailUrl || '',
        durationSeconds: Number(ep.durationSeconds) || 0,
      })),
    });
    return true;
  } catch {
    return false;
  }
}

export async function fetchCatalog(playlistId) {
  const rtdb = getDb();
  if (!rtdb || !playlistId) return null;

  try {
    const snap = await get(ref(rtdb, `catalogs/${playlistId}`));
    if (!snap.exists()) return null;
    const data = snap.val();
    if (!data || !Array.isArray(data.episodes)) return null;
    return data;
  } catch {
    return null;
  }
}

/* ---------- Per-Device Registration & Online Presence ---------- */

export async function registerDevicePresence() {
  const rtdb = getDb();
  if (!rtdb) return () => {};

  const deviceId = getDeviceId();
  const deviceInfo = detectDeviceInfo();
  const metaRef = ref(rtdb, `devices/${deviceId}/meta`);

  try {
    const existingSnap = await get(metaRef);
    const existing = existingSnap.exists() ? existingSnap.val() : null;

    const existingName = existing?.name || getDeviceLabel() || '';
    if (existingName) {
      saveDeviceLabel(existingName);
    }

    await update(metaRef, {
      deviceId,
      name: existingName || `Device ${deviceId.slice(-4).toUpperCase()}`,
      deviceInfo,
      online: true,
      archived: Boolean(existing?.archived || false),
      firstSeen: existing?.firstSeen || serverTimestamp(),
      lastSeen: serverTimestamp(),
    });

    const disconnectHook = onDisconnect(metaRef);
    await disconnectHook.update({
      online: false,
      isPlaying: false,
      lastSeen: serverTimestamp(),
    });
  } catch {
    // Offline mode: local Darshan continues working seamlessly
  }

  // Listen for Admin renaming this device
  const nameRef = ref(rtdb, `devices/${deviceId}/meta/name`);
  const unsubName = onValue(nameRef, (snap) => {
    const val = snap.val();
    if (typeof val === 'string' && val.trim()) {
      saveDeviceLabel(val.trim());
    }
  });

  return () => {
    unsubName();
  };
}

/* ---------- Throttled Isolated Device State Sync ---------- */

export async function syncDeviceStateToCloud(
  {
    activeSession,
    activePlaylist,
    activeEpisode,
    isPlaying,
    seconds,
    duration,
    prefs,
    playlists,
    playlistProgress,
    unfinished,
  },
  { force = false } = {}
) {
  const rtdb = getDb();
  if (!rtdb) return;

  // Pause background network traffic when tab is hidden unless forced
  if (!force && typeof document !== 'undefined' && document.visibilityState === 'hidden') {
    return;
  }

  const now = Date.now();
  if (!force && now - lastMetaSyncAt < SYNC_THROTTLE_MS) {
    return;
  }
  lastMetaSyncAt = now;

  const deviceId = getDeviceId();

  // Build compact per-device playlist summaries (NO 220-episode arrays here)
  const playlistsMap = {};
  if (Array.isArray(playlists)) {
    for (const pl of playlists) {
      if (!pl?.id) continue;
      const prog = playlistProgress?.[pl.id] || null;
      playlistsMap[pl.id] = {
        id: pl.id,
        title: pl.title || 'Untitled Playlist',
        channelTitle: pl.channelTitle || '',
        thumbnailUrl: pl.thumbnailUrl || '',
        episodeCount: pl.episodeCount || pl.episodes?.length || 0,
        addedAt: pl.addedAt || now,
        episodeIndex: prog ? Number(prog.episodeIndex) || 0 : 0,
        videoId: prog?.videoId || pl.episodes?.[0]?.videoId || '',
        seconds: prog ? Math.max(0, Math.floor(Number(prog.seconds) || 0)) : 0,
        updatedAt: prog?.updatedAt || pl.addedAt || now,
      };
    }
  }

  const safeUnfinished = Array.isArray(unfinished)
    ? unfinished.slice(0, 10).map((u) => ({
        videoId: u.videoId,
        playlistId: u.playlistId,
        playlistTitle: u.playlistTitle || '',
        episodeIndex: Number(u.episodeIndex) || 0,
        title: u.title || '',
        thumbnailUrl: u.thumbnailUrl || '',
        seconds: Math.max(0, Math.floor(Number(u.seconds) || 0)),
        duration: Math.max(0, Math.floor(Number(u.duration) || 0)),
        savedAt: u.savedAt || now,
      }))
    : [];

  try {
    const updates = {};
    updates[`devices/${deviceId}/meta/deviceId`] = deviceId;
    updates[`devices/${deviceId}/meta/deviceInfo`] = detectDeviceInfo();
    updates[`devices/${deviceId}/meta/online`] = true;
    updates[`devices/${deviceId}/meta/lastSeen`] = serverTimestamp();
    updates[`devices/${deviceId}/meta/activePlaylistId`] = activePlaylist?.id || '';
    updates[`devices/${deviceId}/meta/activePlaylistTitle`] = activePlaylist?.title || '';
    updates[`devices/${deviceId}/meta/episodeIndex`] = activeEpisode
      ? Number(activeEpisode.episodeIndex) || 0
      : 0;
    updates[`devices/${deviceId}/meta/episodeCount`] = activePlaylist?.episodeCount || 0;
    updates[`devices/${deviceId}/meta/episodeTitle`] = activeEpisode?.title || '';
    updates[`devices/${deviceId}/meta/videoId`] =
      activeEpisode?.videoId || activeSession?.videoId || '';
    updates[`devices/${deviceId}/meta/seconds`] = Math.max(
      0,
      Math.floor(Number(seconds ?? activeSession?.seconds) || 0)
    );
    updates[`devices/${deviceId}/meta/duration`] = Math.max(
      0,
      Math.floor(Number(duration ?? activeEpisode?.durationSeconds) || 0)
    );
    updates[`devices/${deviceId}/meta/isPlaying`] = Boolean(isPlaying);
    updates[`devices/${deviceId}/meta/playlistCount`] = Array.isArray(playlists)
      ? playlists.length
      : 0;
    updates[`devices/${deviceId}/meta/unfinishedCount`] = safeUnfinished.length;
    if (prefs) {
      updates[`devices/${deviceId}/meta/prefs`] = prefs;
    }

    if (force) {
      updates[`devices/${deviceId}/playlists`] = playlistsMap;
      updates[`devices/${deviceId}/unfinished`] = safeUnfinished;
    }

    await update(ref(rtdb), updates);
  } catch {
    // Silent fallback when offline
  }
}

/* ---------- Isolated Device Command Listener ---------- */

export function subscribeToDeviceCommands(onCommand) {
  const rtdb = getDb();
  if (!rtdb) return () => {};

  const deviceId = getDeviceId();
  const cmdRef = ref(rtdb, `devices/${deviceId}/command`);

  const unsub = onValue(cmdRef, (snap) => {
    if (!snap.exists()) return;
    const cmd = snap.val();
    if (!cmd || !cmd.id || !cmd.type) return;

    // Ignore already-processed commands
    if (cmd.id === getLastHandledCommandId()) return;

    // Ignore commands older than 24 hours
    const issuedAt = Number(cmd.issuedAt) || 0;
    if (issuedAt && Date.now() - issuedAt > COMMAND_MAX_AGE_MS) {
      saveLastHandledCommandId(cmd.id);
      return;
    }

    saveLastHandledCommandId(cmd.id);
    if (typeof onCommand === 'function') {
      onCommand(cmd);
    }
  });

  return unsub;
}

/* ---------- Admin & Transfer Helpers (Used in Steps 2 & 3) ---------- */

export async function sendCommandToDevice(targetDeviceId, type, payload = {}) {
  const rtdb = getDb();
  if (!rtdb || !targetDeviceId || !type) return false;

  const cmdId = `cmd_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  await set(ref(rtdb, `devices/${targetDeviceId}/command`), {
    id: cmdId,
    type,
    payload,
    issuedAt: Date.now(),
    issuedBy: getDeviceId(),
  });
  return true;
}

export async function renameDeviceInCloud(targetDeviceId, newName) {
  const rtdb = getDb();
  if (!rtdb || !targetDeviceId) return false;
  const clean = String(newName || '').trim().slice(0, 40);
  if (!clean) return false;
  await set(ref(rtdb, `devices/${targetDeviceId}/meta/name`), clean);
  return true;
}

export async function archiveDeviceInCloud(targetDeviceId, archived = true) {
  const rtdb = getDb();
  if (!rtdb || !targetDeviceId) return false;
  await set(ref(rtdb, `devices/${targetDeviceId}/meta/archived`), Boolean(archived));
  return true;
}

export async function deleteDeviceInCloud(targetDeviceId) {
  const rtdb = getDb();
  if (!rtdb || !targetDeviceId) return false;
  await remove(ref(rtdb, `devices/${targetDeviceId}`));
  return true;
}

export function subscribeToAllDevices(callback) {
  const rtdb = getDb();
  if (!rtdb) return () => {};
  const devicesRef = ref(rtdb, 'devices');
  return onValue(devicesRef, (snap) => {
    const val = snap.exists() ? snap.val() : {};
    const list = Object.entries(val || {}).map(([id, node]) => ({
      deviceId: id,
      meta: node?.meta || { deviceId: id, name: `Device ${id.slice(-4).toUpperCase()}` },
      playlists: node?.playlists ? Object.values(node.playlists) : [],
      unfinished: Array.isArray(node?.unfinished) ? node.unfinished : [],
    }));
    list.sort((a, b) => {
      if (Boolean(b.meta?.online) !== Boolean(a.meta?.online)) {
        return b.meta?.online ? 1 : -1;
      }
      return (Number(b.meta?.lastSeen) || 0) - (Number(a.meta?.lastSeen) || 0);
    });
    callback(list);
  });
}

function generateShortCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export async function createTransferSnapshot({ playlists, playlistProgress }) {
  const rtdb = getDb();
  if (!rtdb) throw new Error('Cloud database unavailable');

  const deviceId = getDeviceId();
  const deviceName = getDeviceLabel() || `Device ${deviceId.slice(-4).toUpperCase()}`;
  const code = generateShortCode();
  const active = getActiveSession();

  const items = [];
  for (const pl of playlists || []) {
    if (!pl?.id) continue;
    await publishCatalog(pl);

    const savedProg = playlistProgress?.[pl.id] || null;
    const isActivePl = active && active.playlistId === pl.id;
    const useActive =
      isActivePl &&
      (!savedProg || (Number(active.updatedAt) || 0) >= (Number(savedProg.updatedAt) || 0));
    const prog = useActive ? active : savedProg;

    items.push({
      id: pl.id,
      title: pl.title || 'Untitled Playlist',
      channelTitle: pl.channelTitle || '',
      thumbnailUrl: pl.thumbnailUrl || '',
      episodeCount: pl.episodeCount || pl.episodes?.length || 0,
      episodeIndex: prog ? Number(prog.episodeIndex) || 0 : 0,
      videoId: prog?.videoId || pl.episodes?.[0]?.videoId || '',
      seconds: prog ? Math.max(0, Math.floor(Number(prog.seconds) || 0)) : 0,
    });
  }

  const now = Date.now();
  await set(ref(rtdb, `transfers/${code}`), {
    code,
    sourceDeviceId: deviceId,
    sourceDeviceName: deviceName,
    createdAt: now,
    expiresAt: now + TRANSFER_TTL_MS,
    playlists: items,
  });

  return { code, expiresAt: now + TRANSFER_TTL_MS, count: items.length };
}

export async function readTransferSnapshot(rawCode) {
  const rtdb = getDb();
  if (!rtdb) throw new Error('Cloud database unavailable');

  const clean = String(rawCode || '')
    .trim()
    .replace(/^darshan:\/\/t\//i, '')
    .toUpperCase();

  if (!/^[A-Z0-9]{6}$/.test(clean)) {
    throw new Error('Invalid 6-character Darshan transfer code.');
  }

  const snap = await get(ref(rtdb, `transfers/${clean}`));
  if (!snap.exists()) {
    throw new Error('Transfer code not found or expired.');
  }

  const data = snap.val();
  if (data.expiresAt && Date.now() > data.expiresAt) {
    throw new Error('This QR code has expired. Please generate a fresh one.');
  }

  return data;
}

export async function logTransferEvent({
  method,
  fromDeviceId,
  fromDeviceName,
  toDeviceId,
  toDeviceName,
  copiedPlaylists,
}) {
  const rtdb = getDb();
  if (!rtdb) return false;

  try {
    const logsRef = ref(rtdb, 'transferLogs');
    await push(logsRef, {
      timestamp: Date.now(),
      method: method || 'qr',
      fromDeviceId: fromDeviceId || '',
      fromDeviceName: fromDeviceName || 'Unknown',
      toDeviceId: toDeviceId || getDeviceId(),
      toDeviceName: toDeviceName || getDeviceLabel() || 'Unknown',
      copiedPlaylists: Array.isArray(copiedPlaylists) ? copiedPlaylists : [],
    });
    return true;
  } catch {
    return false;
  }
}

export function subscribeToTransferLogs(callback, limit = 100) {
  const rtdb = getDb();
  if (!rtdb) return () => {};
  const q = query(ref(rtdb, 'transferLogs'), orderByChild('timestamp'), limitToLast(limit));
  return onValue(q, (snap) => {
    const val = snap.exists() ? snap.val() : {};
    const rows = Object.entries(val || {}).map(([id, item]) => ({ id, ...item }));
    rows.sort((a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0));
    callback(rows);
  });
}