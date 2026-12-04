import { NextResponse } from 'next/server';
import {
  extractPlaylistId,
  parseIsoDuration,
  getFallbackThumbnail,
} from '@/lib/youtube';

const YT_API_BASE = 'https://www.googleapis.com/youtube/v3';
const MAX_PAGES = 20; // Supports up to 1,000 episodes per playlist (50 per page)
const CACHE_SECONDS = 86400; // 24 hours

function pickBestThumbnail(thumbnails, videoId) {
  return (
    thumbnails?.maxres?.url ||
    thumbnails?.standard?.url ||
    thumbnails?.high?.url ||
    thumbnails?.medium?.url ||
    thumbnails?.default?.url ||
    getFallbackThumbnail(videoId)
  );
}

async function fetchJson(url) {
  const res = await fetch(url, {
    next: { revalidate: CACHE_SECONDS },
  });
  const data = await res.json();
  if (!res.ok) {
    const reason = data?.error?.errors?.[0]?.reason || 'apiError';
    const message = data?.error?.message || 'YouTube API request failed.';
    const error = new Error(message);
    error.status = res.status;
    error.reason = reason;
    throw error;
  }
  return data;
}

export async function GET(request) {
  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey || apiKey === 'paste_your_youtube_api_key_here') {
    return NextResponse.json(
      {
        error:
          'YOUTUBE_API_KEY is missing in .env.local. Add your YouTube Data API v3 key and restart the dev server.',
      },
      { status: 500 }
    );
  }

  const { searchParams } = new URL(request.url);
  const rawInput = searchParams.get('url') || searchParams.get('id') || '';
  const playlistId = extractPlaylistId(rawInput);

  if (!playlistId) {
    return NextResponse.json(
      {
        error:
          'Could not find a valid YouTube playlist ID. Paste a full playlist URL (with ?list=...) or a playlist ID.',
      },
      { status: 400 }
    );
  }

  try {
    // 1. Fetch playlist metadata (title, channel, thumbnail)
    const metaUrl = new URL(`${YT_API_BASE}/playlists`);
    metaUrl.searchParams.set('part', 'snippet,contentDetails');
    metaUrl.searchParams.set('id', playlistId);
    metaUrl.searchParams.set('key', apiKey);

    const metaData = await fetchJson(metaUrl.toString());
    const playlistItem = metaData?.items?.[0];

    if (!playlistItem) {
      return NextResponse.json(
        { error: 'Playlist not found or set to Private on YouTube.' },
        { status: 404 }
      );
    }

    // 2. Paginate through all playlistItems (50 per page)
    const rawEpisodes = [];
    let nextPageToken = '';
    let pageCount = 0;

    do {
      const itemsUrl = new URL(`${YT_API_BASE}/playlistItems`);
      itemsUrl.searchParams.set('part', 'snippet,contentDetails,status');
      itemsUrl.searchParams.set('playlistId', playlistId);
      itemsUrl.searchParams.set('maxResults', '50');
      itemsUrl.searchParams.set('key', apiKey);
      if (nextPageToken) {
        itemsUrl.searchParams.set('pageToken', nextPageToken);
      }

      const pageData = await fetchJson(itemsUrl.toString());
      const items = Array.isArray(pageData.items) ? pageData.items : [];

      for (const item of items) {
        const videoId = item?.contentDetails?.videoId || item?.snippet?.resourceId?.videoId;
        const title = item?.snippet?.title || '';
        const privacyStatus = item?.status?.privacyStatus || 'public';

        // Strip deleted, private, or unavailable videos
        if (
          !videoId ||
          title === 'Deleted video' ||
          title === 'Private video' ||
          privacyStatus === 'private' ||
          privacyStatus === 'privacyStatusUnspecified'
        ) {
          continue;
        }

        rawEpisodes.push({
          videoId,
          title,
          thumbnailUrl: pickBestThumbnail(item?.snippet?.thumbnails, videoId),
          publishedAt: item?.contentDetails?.videoPublishedAt || item?.snippet?.publishedAt || '',
        });
      }

      nextPageToken = pageData.nextPageToken || '';
      pageCount += 1;
    } while (nextPageToken && pageCount < MAX_PAGES);

    if (rawEpisodes.length === 0) {
      return NextResponse.json(
        { error: 'This playlist has no playable public videos.' },
        { status: 404 }
      );
    }

    // 3. Batch-fetch video durations and embeddable status (50 IDs per call)
    const detailsMap = new Map();
    for (let i = 0; i < rawEpisodes.length; i += 50) {
      const chunkIds = rawEpisodes
        .slice(i, i + 50)
        .map((ep) => ep.videoId)
        .join(',');

      const videosUrl = new URL(`${YT_API_BASE}/videos`);
      videosUrl.searchParams.set('part', 'contentDetails,status');
      videosUrl.searchParams.set('id', chunkIds);
      videosUrl.searchParams.set('key', apiKey);

      const videosData = await fetchJson(videosUrl.toString());
      for (const vid of videosData.items || []) {
        detailsMap.set(vid.id, {
          durationSeconds: parseIsoDuration(vid?.contentDetails?.duration),
          embeddable: vid?.status?.embeddable !== false,
        });
      }
    }

    // 4. Assemble clean, sequentially indexed episodes
    const episodes = rawEpisodes.map((ep, idx) => {
      const extra = detailsMap.get(ep.videoId) || {
        durationSeconds: 0,
        embeddable: true,
      };
      return {
        videoId: ep.videoId,
        episodeIndex: idx,
        title: ep.title,
        thumbnailUrl: ep.thumbnailUrl,
        durationSeconds: extra.durationSeconds,
        embeddable: extra.embeddable,
      };
    });

    const nonEmbeddableCount = episodes.filter((ep) => !ep.embeddable).length;

    const payload = {
      id: playlistId,
      title: playlistItem.snippet?.title || 'Untitled Playlist',
      channelTitle: playlistItem.snippet?.channelTitle || '',
      thumbnailUrl: pickBestThumbnail(
        playlistItem.snippet?.thumbnails,
        episodes[0]?.videoId
      ),
      episodeCount: episodes.length,
      nonEmbeddableCount,
      fetchedAt: Date.now(),
      episodes,
    };

    return NextResponse.json(payload, {
      status: 200,
      headers: {
        'Cache-Control': `public, s-maxage=${CACHE_SECONDS}, stale-while-revalidate=3600`,
      },
    });
  } catch (err) {
    if (err.reason === 'quotaExceeded') {
      return NextResponse.json(
        { error: 'YouTube API daily quota exceeded. Try again tomorrow.' },
        { status: 429 }
      );
    }
    if (err.status === 403) {
      return NextResponse.json(
        {
          error:
            'YouTube API rejected the key (403). Confirm YouTube Data API v3 is enabled and API key restrictions allow server requests.',
        },
        { status: 403 }
      );
    }
    return NextResponse.json(
      { error: err.message || 'Failed to fetch YouTube playlist.' },
      { status: err.status || 500 }
    );
  }
}