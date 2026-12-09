const WATCH_QUEUE_KEY = 'darshan_watch_queue_v1';
const MAX_QUEUE_ITEMS = 30;

function isBrowser() {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

export function getWatchQueue() {
  if (!isBrowser()) return [];
  try {
    const raw = window.localStorage.getItem(WATCH_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveWatchQueue(items) {
  if (!isBrowser()) return [];
  const clean = Array.isArray(items) ? items.slice(0, MAX_QUEUE_ITEMS) : [];
  try {
    window.localStorage.setItem(WATCH_QUEUE_KEY, JSON.stringify(clean));
  } catch {
    // ignore storage errors
  }
  return clean;
}

export function addToWatchQueue(entry) {
  if (!entry?.videoId || !entry?.playlistId) return getWatchQueue();
  const current = getWatchQueue();
  if (current.some((item) => item.videoId === entry.videoId)) {
    return current;
  }
  const next = [
    ...current,
    {
      playlistId: entry.playlistId,
      playlistTitle: entry.playlistTitle || 'Playlist',
      episodeIndex: Number(entry.episodeIndex) || 0,
      videoId: entry.videoId,
      title: entry.title || `Episode ${(Number(entry.episodeIndex) || 0) + 1}`,
      thumbnailUrl: entry.thumbnailUrl || '',
      durationSeconds: Number(entry.durationSeconds) || 0,
      addedAt: Date.now(),
    },
  ];
  return saveWatchQueue(next);
}

export function removeFromWatchQueue(videoId) {
  const next = getWatchQueue().filter((item) => item.videoId !== videoId);
  return saveWatchQueue(next);
}

export function moveQueueItemUp(index) {
  if (index <= 0) return getWatchQueue();
  const list = [...getWatchQueue()];
  if (index >= list.length) return list;
  const temp = list[index - 1];
  list[index - 1] = list[index];
  list[index] = temp;
  return saveWatchQueue(list);
}

export function shiftWatchQueue() {
  const list = getWatchQueue();
  if (list.length === 0) return { nextItem: null, remaining: [] };
  const [nextItem, ...remaining] = list;
  saveWatchQueue(remaining);
  return { nextItem, remaining };
}

export function clearWatchQueue() {
  return saveWatchQueue([]);
}