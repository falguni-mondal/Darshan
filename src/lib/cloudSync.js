import {
  ref,
  set,
  onValue,
  onDisconnect,
  serverTimestamp,
} from 'firebase/database';
import { getRealtimeDb, getRoomPath, isCloudSyncEnabled } from '@/lib/firebase';

// Unique per-tab sender ID so a phone never re-executes commands it issued itself
let cachedDeviceId = null;
export function getDeviceId() {
  if (cachedDeviceId) return cachedDeviceId;
  cachedDeviceId = `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  return cachedDeviceId;
}

/**
 * Registers live Online/Offline presence for the viewer device.
 * Automatically switches to { online: false, lastSeen } if Firefox closes or drops signal.
 */
export function initViewerPresence() {
  if (!isCloudSyncEnabled()) return () => {};
  const rtdb = getRealtimeDb();
  if (!rtdb) return () => {};

  const connectedRef = ref(rtdb, '.info/connected');
  const presenceRef = ref(rtdb, getRoomPath('presence'));

  const unsubscribe = onValue(connectedRef, (snap) => {
    if (snap.val() !== true) return;

    onDisconnect(presenceRef)
      .set({
        online: false,
        lastSeen: serverTimestamp(),
        deviceId: getDeviceId(),
      })
      .catch(() => {});

    set(presenceRef, {
      online: true,
      lastSeen: serverTimestamp(),
      deviceId: getDeviceId(),
    }).catch(() => {});
  });

  return () => {
    unsubscribe();
    set(presenceRef, {
      online: false,
      lastSeen: serverTimestamp(),
      deviceId: getDeviceId(),
    }).catch(() => {});
  };
}

/**
 * Publishes live playback state (playlist, episode, timeline, prefs, playing status).
 */
export function publishViewerState(statePacket) {
  if (!isCloudSyncEnabled() || !statePacket) return;
  const rtdb = getRealtimeDb();
  if (!rtdb) return;

  const stateRef = ref(rtdb, getRoomPath('state'));
  set(stateRef, {
    ...statePacket,
    deviceId: getDeviceId(),
    updatedAt: Date.now(),
  }).catch(() => {});
}

/**
 * Publishes a lightweight index of saved playlists (metadata only; full episodes cache locally in Dexie).
 */
export function publishPlaylistsIndex(playlists) {
  if (!isCloudSyncEnabled() || !Array.isArray(playlists)) return;
  const rtdb = getRealtimeDb();
  if (!rtdb) return;

  const compact = playlists.map((p) => ({
    id: p.id,
    title: p.title || 'Untitled Playlist',
    channelTitle: p.channelTitle || '',
    thumbnailUrl: p.thumbnailUrl || '',
    episodeCount: p.episodeCount || (p.episodes?.length ?? 0),
    addedAt: p.addedAt || Date.now(),
  }));

  const listRef = ref(rtdb, getRoomPath('playlists'));
  set(listRef, compact).catch(() => {});
}

/**
 * Publishes the cross-playlist Unfinished Episodes queue.
 */
export function publishUnfinishedQueue(items) {
  if (!isCloudSyncEnabled() || !Array.isArray(items)) return;
  const rtdb = getRealtimeDb();
  if (!rtdb) return;

  const queueRef = ref(rtdb, getRoomPath('unfinishedQueue'));
  set(queueRef, items).catch(() => {});
}

/**
 * Sends a remote command from Curator Remote (your phone) to the Viewer (her phone).
 */
export async function sendRemoteCommand(type, payload = {}) {
  if (!isCloudSyncEnabled()) {
    throw new Error('Cloud sync is not configured in .env.local.');
  }
  const rtdb = getRealtimeDb();
  if (!rtdb) {
    throw new Error('Realtime Database unavailable.');
  }

  const cmdRef = ref(rtdb, getRoomPath('command'));
  const command = {
    id: `cmd_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    type,
    payload,
    senderId: getDeviceId(),
    issuedAt: Date.now(),
  };

  await set(cmdRef, command);
  return command;
}

/**
 * Subscribes live to the entire household room (presence, state, playlists, unfinishedQueue, command).
 */
export function subscribeToRoom(onRoomUpdate) {
  if (!isCloudSyncEnabled()) return () => {};
  const rtdb = getRealtimeDb();
  if (!rtdb) return () => {};

  const roomRef = ref(rtdb, getRoomPath(''));
  const unsubscribe = onValue(roomRef, (snapshot) => {
    onRoomUpdate(snapshot.val() || null);
  });

  return () => unsubscribe();
}