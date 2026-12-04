import Dexie from 'dexie';
import { UNFINISHED_QUEUE_CAP } from '@/lib/youtube';
import {
  getActiveSession,
  saveActiveSession,
  getLastWatchedSnapshot,
  saveLastWatchedSnapshot,
  getPlayerPrefs,
  savePlayerPrefs,
  getFallbackUnfinishedQueue,
  saveFallbackUnfinishedQueue,
} from '@/lib/storage';

class DarshanDatabase extends Dexie {
  constructor() {
    super('DarshanCinemaDB');

    this.version(1).stores({
      // id = YouTube playlistId
      playlists: 'id, addedAt, fetchedAt',
      // videoId = primary key for automatic in-place deduplication
      unfinishedQueue: 'videoId, playlistId, savedAt',
    });
  }
}

export const db = typeof window !== 'undefined' ? new DarshanDatabase() : null;

/* ---------- Playlist Storage ---------- */

export async function savePlaylistToDb(playlist) {
  if (!db || !playlist?.id) return null;
  const existing = await db.playlists.get(playlist.id);
  const record = {
    id: playlist.id,
    title: playlist.title || 'Untitled Playlist',
    channelTitle: playlist.channelTitle || '',
    thumbnailUrl: playlist.thumbnailUrl || '',
    episodeCount: Array.isArray(playlist.episodes) ? playlist.episodes.length : 0,
    episodes: Array.isArray(playlist.episodes) ? playlist.episodes : [],
    fetchedAt: playlist.fetchedAt || Date.now(),
    addedAt: existing?.addedAt || Date.now(),
  };
  await db.playlists.put(record);
  return record;
}

export async function getPlaylistFromDb(playlistId) {
  if (!db || !playlistId) return null;
  try {
    return (await db.playlists.get(playlistId)) || null;
  } catch {
    return null;
  }
}

export async function getAllPlaylistsFromDb() {
  if (!db) return [];
  try {
    return await db.playlists.orderBy('addedAt').reverse().toArray();
  } catch {
    return [];
  }
}

export async function deletePlaylistFromDb(playlistId) {
  if (!db || !playlistId) return;
  await db.playlists.delete(playlistId);
  // Also clean up any unfinished episodes belonging to the deleted playlist
  await db.unfinishedQueue.where('playlistId').equals(playlistId).delete();
}

/* ---------- Unfinished Episodes Queue ---------- */

export async function upsertUnfinishedEpisode(entry) {
  if (!entry?.videoId || !entry?.playlistId) return null;

  const record = {
    videoId: entry.videoId,
    playlistId: entry.playlistId,
    playlistTitle: entry.playlistTitle || 'Playlist',
    episodeIndex: Number(entry.episodeIndex) || 0,
    title: entry.title || `Episode ${(Number(entry.episodeIndex) || 0) + 1}`,
    thumbnailUrl: entry.thumbnailUrl || '',
    seconds: Math.max(0, Math.floor(Number(entry.seconds) || 0)),
    duration: Math.max(0, Math.floor(Number(entry.duration) || 0)),
    savedAt: Date.now(),
  };

  try {
    if (!db) throw new Error('IndexedDB unavailable');

    await db.unfinishedQueue.put(record);

    // Enforce Automatic Queue Hygiene: cap at 10 most recent items
    const allSorted = await db.unfinishedQueue.orderBy('savedAt').reverse().toArray();
    if (allSorted.length > UNFINISHED_QUEUE_CAP) {
      const toRemove = allSorted.slice(UNFINISHED_QUEUE_CAP).map((item) => item.videoId);
      await db.unfinishedQueue.bulkDelete(toRemove);
    }

    const capped = allSorted.slice(0, UNFINISHED_QUEUE_CAP);
    saveFallbackUnfinishedQueue(capped);
    return record;
  } catch {
    // Graceful localStorage fallback if IndexedDB is blocked
    const current = getFallbackUnfinishedQueue().filter((item) => item.videoId !== record.videoId);
    const next = [record, ...current].slice(0, UNFINISHED_QUEUE_CAP);
    saveFallbackUnfinishedQueue(next);
    return record;
  }
}

export async function removeUnfinishedEpisode(videoId) {
  if (!videoId) return;
  try {
    if (db) {
      await db.unfinishedQueue.delete(videoId);
    }
  } finally {
    const next = getFallbackUnfinishedQueue().filter((item) => item.videoId !== videoId);
    saveFallbackUnfinishedQueue(next);
  }
}

export async function getUnfinishedEpisodes() {
  try {
    if (!db) return getFallbackUnfinishedQueue();
    return await db.unfinishedQueue.orderBy('savedAt').reverse().toArray();
  } catch {
    return getFallbackUnfinishedQueue();
  }
}

export async function clearUnfinishedEpisodes() {
  try {
    if (db) {
      await db.unfinishedQueue.clear();
    }
  } finally {
    saveFallbackUnfinishedQueue([]);
  }
}

/* ---------- Progress Backup & Restore (Curator Mode) ---------- */

export async function exportDarshanBackup() {
  const playlists = await getAllPlaylistsFromDb();
  const unfinishedQueue = await getUnfinishedEpisodes();

  return {
    version: 1,
    exportedAt: Date.now(),
    activeSession: getActiveSession(),
    lastWatchedSnapshot: getLastWatchedSnapshot(),
    playerPrefs: getPlayerPrefs(),
    playlistIds: playlists.map((p) => ({ id: p.id, title: p.title })),
    unfinishedQueue,
  };
}

export async function importDarshanBackup(payload) {
  if (!payload || typeof payload !== 'object' || payload.version !== 1) {
    throw new Error('Invalid Darshan backup format.');
  }

  if (payload.activeSession) {
    saveActiveSession(payload.activeSession);
  }
  if (payload.lastWatchedSnapshot) {
    saveLastWatchedSnapshot(payload.lastWatchedSnapshot);
  }
  if (payload.playerPrefs) {
    savePlayerPrefs(payload.playerPrefs);
  }
  if (Array.isArray(payload.unfinishedQueue) && db) {
    await db.unfinishedQueue.clear();
    const capped = payload.unfinishedQueue.slice(0, UNFINISHED_QUEUE_CAP);
    if (capped.length > 0) {
      await db.unfinishedQueue.bulkPut(capped);
    }
    saveFallbackUnfinishedQueue(capped);
  }

  return true;
}