// Unfinished episode rules from the Darshan blueprint
export const UNFINISHED_MIN_SECONDS = 15;
export const UNFINISHED_MAX_RATIO = 0.9;
export const RESUME_CONTEXT_BUFFER_SECONDS = 3;
export const UNFINISHED_QUEUE_CAP = 10;

/**
 * Extracts a YouTube playlist ID from any YouTube URL or raw playlist ID string.
 * Supports:
 * - https://www.youtube.com/playlist?list=PLxxxx
 * - https://www.youtube.com/watch?v=xxxx&list=PLxxxx
 * - https://m.youtube.com/playlist?list=PLxxxx
 * - https://youtu.be/xxxx?list=PLxxxx
 * - Raw playlist IDs like PLxxxx, UUxxxx, OLAK5uy_xxxx
 */
export function extractPlaylistId(input) {
  if (!input || typeof input !== 'string') return null;

  const trimmed = input.trim();
  if (!trimmed) return null;

  // If user pasted a raw playlist ID directly
  if (/^[A-Za-z0-9_-]{13,64}$/.test(trimmed) && !trimmed.includes('.')) {
    return trimmed;
  }

  try {
    const normalized = trimmed.startsWith('http') ? trimmed : `https://${trimmed}`;
    const url = new URL(normalized);
    const listParam = url.searchParams.get('list');
    if (listParam && /^[A-Za-z0-9_-]{13,64}$/.test(listParam)) {
      return listParam;
    }
  } catch {
    // Fallback regex for malformed strings containing list=
    const match = trimmed.match(/[?&]list=([A-Za-z0-9_-]{13,64})/);
    if (match?.[1]) return match[1];
  }

  return null;
}

/**
 * Determines whether a partially watched episode qualifies for the Unfinished Queue.
 * Must be watched past 15 seconds AND less than 90% complete.
 */
export function qualifiesAsUnfinished(seconds, duration) {
  const safeSeconds = Number(seconds) || 0;
  const safeDuration = Number(duration) || 0;

  if (safeSeconds <= UNFINISHED_MIN_SECONDS) return false;
  if (safeDuration <= 0) return safeSeconds > UNFINISHED_MIN_SECONDS;

  const ratio = safeSeconds / safeDuration;
  return ratio < UNFINISHED_MAX_RATIO;
}

/**
 * Applies the 3-second context rewind buffer when resuming an episode.
 */
export function getBufferedResumeTime(seconds) {
  const safeSeconds = Math.floor(Number(seconds) || 0);
  if (safeSeconds <= RESUME_CONTEXT_BUFFER_SECONDS) return 0;
  return safeSeconds - RESUME_CONTEXT_BUFFER_SECONDS;
}

/**
 * Formats seconds as MM:SS or H:MM:SS (e.g., 14:22 or 1:05:10).
 */
export function formatTime(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;

  const pad = (n) => String(n).padStart(2, '0');

  if (hours > 0) {
    return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${minutes}:${pad(seconds)}`;
}

/**
 * Formats remaining time in a friendly bilingual-ready short string (e.g., "14 min left").
 */
export function formatRemainingTime(currentSeconds, durationSeconds) {
  const remaining = Math.max(0, Math.floor((Number(durationSeconds) || 0) - (Number(currentSeconds) || 0)));
  if (remaining <= 0) return 'Almost done';

  const mins = Math.ceil(remaining / 60);
  if (mins < 60) return `${mins} min left`;

  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hrs}h ${remMins}m left` : `${hrs}h left`;
}

/**
 * Parses YouTube Data API v3 ISO-8601 duration strings (e.g., "PT24M10S", "PT1H2M5S") into seconds.
 */
export function parseIsoDuration(isoString) {
  if (!isoString || typeof isoString !== 'string') return 0;
  const match = isoString.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return 0;

  const hours = parseInt(match[1] || '0', 10);
  const minutes = parseInt(match[2] || '0', 10);
  const seconds = parseInt(match[3] || '0', 10);

  return hours * 3600 + minutes * 60 + seconds;
}

/**
 * Builds the best reliable YouTube thumbnail URL for a video ID.
 */
export function getFallbackThumbnail(videoId) {
  if (!videoId) return '';
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}