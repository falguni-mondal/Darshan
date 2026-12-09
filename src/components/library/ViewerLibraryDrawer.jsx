'use client';

import { useState, useMemo } from 'react';
import {
  X,
  ListVideo,
  Plus,
  Search,
  Play,
  ListPlus,
  Check,
  Clock,
  ArrowUp,
  Trash2,
  Loader2,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { savePlaylistToDb } from '@/lib/db';
import { getAllPlaylistProgress, saveActiveSession } from '@/lib/storage';
import { publishCatalog } from '@/lib/deviceFleet';
import { formatTime } from '@/lib/youtube';

export default function ViewerLibraryDrawer({
  isOpen,
  initialTab = 'browse',
  playlists = [],
  activeSession,
  watchQueue = [],
  onClose,
  onSwitchPlaylist,
  onPlayEpisode,
  onAddToQueue,
  onRemoveFromQueue,
  onMoveQueueUp,
  onClearQueue,
  onPlaylistAdded,
}) {
  const [tab, setTab] = useState(initialTab); // 'browse' | 'queue' | 'add'
  const [selectedPlaylistId, setSelectedPlaylistId] = useState('');
  const [searchText, setSearchText] = useState('');
  const [visibleCount, setVisibleCount] = useState(30);

  // Add Playlist form state
  const [urlInput, setUrlInput] = useState('');
  const [fetching, setFetching] = useState(false);
  const [addError, setAddError] = useState('');
  const [addedPlaylist, setAddedPlaylist] = useState(null);

  const progressMap = useMemo(() => (isOpen ? getAllPlaylistProgress() : {}), [isOpen]);

  const currentPlaylist = useMemo(() => {
    if (!playlists.length) return null;
    const id = selectedPlaylistId || activeSession?.playlistId || playlists[0].id;
    return playlists.find((p) => p.id === id) || playlists[0];
  }, [playlists, selectedPlaylistId, activeSession?.playlistId]);

  const filteredEpisodes = useMemo(() => {
    if (!currentPlaylist?.episodes) return [];
    const q = searchText.trim().toLowerCase();
    if (!q) return currentPlaylist.episodes;
    return currentPlaylist.episodes.filter(
      (ep) =>
        ep.title.toLowerCase().includes(q) || String(ep.episodeIndex + 1).includes(q)
    );
  }, [currentPlaylist, searchText]);

  const queuedVideoIds = useMemo(
    () => new Set(watchQueue.map((item) => item.videoId)),
    [watchQueue]
  );

  if (!isOpen) return null;

  async function handleAddPlaylist(e) {
    e.preventDefault();
    if (!urlInput.trim()) return;
    setFetching(true);
    setAddError('');
    setAddedPlaylist(null);

    try {
      const res = await fetch(`/api/playlist?url=${encodeURIComponent(urlInput.trim())}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not load that YouTube playlist.');
      }

      const saved = await savePlaylistToDb(data);
      publishCatalog(saved);

      if (!activeSession && saved.episodes?.length > 0) {
        saveActiveSession({
          playlistId: saved.id,
          episodeIndex: 0,
          videoId: saved.episodes[0].videoId,
          seconds: 0,
          mode: 'main',
        });
      }

      setUrlInput('');
      setSelectedPlaylistId(saved.id);
      setVisibleCount(30);
      setAddedPlaylist(saved);
      onPlaylistAdded?.();
    } catch (err) {
      setAddError(err?.message || 'Failed to add playlist. Check the link and try again.');
    } finally {
      setFetching(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 darshan-surface-overlay flex items-end sm:items-center justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="viewer-library-title"
    >
      <div className="w-full max-w-3xl h-[92dvh] sm:h-auto sm:max-h-[90dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-surface border border-border-subtle shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-border-subtle flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-diya-muted/70 text-diya flex items-center justify-center">
              <ListVideo className="w-5 h-5" />
            </span>
            <div>
              <h2
                id="viewer-library-title"
                className="font-display text-lg sm:text-xl font-bold text-ivory"
              >
                প্লেলিস্ট ও পর্ব · Shows &amp; Episodes
              </h2>
              <p className="text-xs text-moonstone">
                Play any episode, plan your watch queue, or add a new playlist
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Library"
            className="w-11 h-11 rounded-xl bg-surface-elevated hover:bg-surface-hover text-moonstone hover:text-ivory flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 3-Tab Switcher */}
        <div className="px-5 pt-3.5 pb-3 border-b border-border-subtle/70 shrink-0">
          <div className="grid grid-cols-3 gap-2 p-1 rounded-2xl bg-canvas border border-border-subtle">
            <button
              type="button"
              onClick={() => setTab('browse')}
              className={`min-h-[44px] rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer ${
                tab === 'browse' ? 'bg-diya text-canvas' : 'text-moonstone hover:text-ivory'
              }`}
            >
              <ListVideo className="w-4 h-4" />
              <span>পর্ব · Episodes</span>
            </button>

            <button
              type="button"
              onClick={() => setTab('queue')}
              className={`min-h-[44px] rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer ${
                tab === 'queue' ? 'bg-peacock text-ivory' : 'text-moonstone hover:text-ivory'
              }`}
            >
              <Clock className="w-4 h-4" />
              <span>পরে দেখব ({watchQueue.length})</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setTab('add');
                setAddError('');
                setAddedPlaylist(null);
              }}
              className={`min-h-[44px] rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer ${
                tab === 'add' ? 'bg-diya text-canvas' : 'text-moonstone hover:text-ivory'
              }`}
            >
              <Plus className="w-4 h-4" />
              <span>যোগ করুন · Add</span>
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {tab === 'add' ? (
            <div className="space-y-4">
              <form
                onSubmit={handleAddPlaylist}
                className="rounded-2xl bg-surface-elevated border border-border-subtle p-4 sm:p-5 space-y-3.5"
              >
                <label
                  htmlFor="viewer-add-url"
                  className="block font-display text-base font-bold text-ivory"
                >
                  নতুন YouTube প্লেলিস্ট যোগ করুন · Add a YouTube Playlist
                </label>
                <p className="text-xs text-moonstone leading-relaxed">
                  Paste any YouTube serial or bhajan playlist link. It will be added only to this
                  device without affecting other family members.
                </p>
                <input
                  id="viewer-add-url"
                  type="text"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://www.youtube.com/playlist?list=..."
                  className="w-full min-h-[52px] rounded-xl bg-canvas border border-border-subtle px-4 text-sm text-ivory placeholder:text-moonstone/60 focus:border-diya focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={fetching || !urlInput.trim()}
                  className="w-full min-h-[52px] rounded-xl bg-diya hover:bg-diya-hover disabled:opacity-45 text-canvas font-bold text-sm sm:text-base inline-flex items-center justify-center gap-2 transition-colors duration-150 cursor-pointer"
                >
                  {fetching ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      <span>লোড হচ্ছে · Loading Episodes...</span>
                    </>
                  ) : (
                    <>
                      <Plus className="w-5 h-5" />
                      <span>প্লেলিস্ট যোগ করুন · Add Playlist</span>
                    </>
                  )}
                </button>

                {addError && (
                  <div className="rounded-xl bg-red-950/60 border border-red-500/40 px-3.5 py-2.5 text-xs text-red-200 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{addError}</span>
                  </div>
                )}
              </form>

              {addedPlaylist && (
                <div className="rounded-2xl bg-peacock/20 border border-peacock-bright/40 p-4 space-y-3">
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-5 h-5 text-peacock-bright shrink-0 mt-0.5" />
                    <div>
                      <p className="text-sm font-bold text-ivory">
                        যোগ হয়েছে · Added &ldquo;{addedPlaylist.title}&rdquo;
                      </p>
                      <p className="text-xs text-moonstone mt-0.5">
                        {addedPlaylist.episodeCount} episodes ready to watch.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onSwitchPlaylist(addedPlaylist);
                        onClose();
                      }}
                      className="min-h-[44px] px-4 rounded-xl bg-diya hover:bg-diya-hover text-canvas font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      <span>এখনই দেখুন · Watch Now</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab('browse')}
                      className="min-h-[44px] px-4 rounded-xl bg-surface-elevated hover:bg-surface-hover border border-border-subtle text-ivory font-semibold text-xs cursor-pointer"
                    >
                      পর্ব বাছাই করুন · Browse Episodes
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : tab === 'queue' ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-moonstone">
                  বর্তমান পর্ব শেষ হলে নিচের পর্বগুলো একের পর এক চলবে · Plays automatically after the
                  current episode.
                </p>
                {watchQueue.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearQueue}
                    className="text-xs text-red-300 hover:text-red-200 font-medium shrink-0 cursor-pointer"
                  >
                    Clear All
                  </button>
                )}
              </div>

              {watchQueue.length === 0 ? (
                <div className="rounded-2xl bg-surface-elevated border border-border-subtle p-8 text-center space-y-2">
                  <Clock className="w-8 h-8 text-moonstone mx-auto" />
                  <p className="text-sm font-semibold text-ivory">
                    কোনো পর্ব পরিকল্পনা করা নেই · Your Watch Queue Is Empty
                  </p>
                  <p className="text-xs text-moonstone max-w-sm mx-auto">
                    Open the <strong>Episodes</strong> tab and tap <strong>+ পরে দেখব</strong> on
                    any episode to plan what plays next.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {watchQueue.map((item, idx) => (
                    <div
                      key={item.videoId}
                      className="darshan-list-item rounded-2xl bg-surface-elevated border border-border-subtle p-3 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-7 h-7 rounded-lg bg-peacock/30 text-peacock-bright font-mono text-xs font-bold flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-ivory truncate">{item.title}</p>
                          <p className="text-xs text-moonstone truncate">
                            {item.playlistTitle} · পর্ব {item.episodeIndex + 1}
                            {item.durationSeconds > 0
                              ? ` · ${formatTime(item.durationSeconds)}`
                              : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {idx > 0 && (
                          <button
                            type="button"
                            onClick={() => onMoveQueueUp(idx)}
                            aria-label="Move up in queue"
                            className="w-9 h-9 rounded-lg bg-canvas hover:bg-surface-hover text-moonstone hover:text-ivory flex items-center justify-center cursor-pointer"
                          >
                            <ArrowUp className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            onRemoveFromQueue(item.videoId);
                            onPlayEpisode(item.playlistId, item.episodeIndex, item.videoId, 0);
                            onClose();
                          }}
                          className="min-h-[36px] px-3 rounded-lg bg-diya hover:bg-diya-hover text-canvas text-xs font-bold cursor-pointer"
                        >
                          Play
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveFromQueue(item.videoId)}
                          aria-label="Remove from queue"
                          className="w-9 h-9 rounded-lg bg-canvas hover:bg-red-950/60 text-moonstone hover:text-red-300 flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : playlists.length === 0 ? (
            <div className="rounded-2xl bg-surface-elevated border border-border-subtle p-8 text-center space-y-4">
              <p className="text-sm text-moonstone">
                এই ডিভাইসে এখনো কোনো প্লেলিস্ট নেই · No playlists on this device yet.
              </p>
              <button
                type="button"
                onClick={() => setTab('add')}
                className="min-h-[48px] px-6 rounded-xl bg-diya hover:bg-diya-hover text-canvas font-bold text-sm inline-flex items-center gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>প্রথম প্লেলিস্ট যোগ করুন · Add First Playlist</span>
              </button>
            </div>
          ) : (
            <>
              {/* Playlist Switcher Strip */}
              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-moonstone">
                  আপনার প্লেলিস্ট · Your Shows ({playlists.length})
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {playlists.map((pl) => {
                    const isSelected = currentPlaylist?.id === pl.id;
                    const isActive = activeSession?.playlistId === pl.id;
                    const prog = progressMap[pl.id];
                    const savedEpNum = (prog?.episodeIndex ?? 0) + 1;
                    const savedSec = prog?.seconds || 0;

                    return (
                      <div
                        key={pl.id}
                        className={`rounded-2xl border p-3 flex items-center justify-between gap-2.5 transition-colors duration-150 ${
                          isSelected
                            ? 'bg-surface-elevated border-diya/60'
                            : 'bg-canvas/70 border-border-subtle'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedPlaylistId(pl.id);
                            setSearchText('');
                            setVisibleCount(30);
                          }}
                          className="min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <p className="text-sm font-semibold text-ivory truncate">{pl.title}</p>
                          <p className="text-xs font-mono tabular-nums-strict text-moonstone mt-0.5">
                            পর্ব {savedEpNum} / {pl.episodeCount}
                            {savedSec > 0 ? ` · ${formatTime(savedSec)}` : ''}
                            {isActive ? ' · Active' : ''}
                          </p>
                        </button>

                        {!isActive && (
                          <button
                            type="button"
                            onClick={() => {
                              onSwitchPlaylist(pl);
                              onClose();
                            }}
                            className="min-h-[38px] px-3 rounded-xl bg-diya hover:bg-diya-hover text-canvas text-xs font-bold shrink-0 cursor-pointer"
                          >
                            চালান
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Episode Search + 30-Item Chunked Episode List */}
              {currentPlaylist && (
                <div className="space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <h3 className="font-display text-base font-bold text-ivory truncate">
                      {currentPlaylist.title} ({currentPlaylist.episodeCount} পর্ব)
                    </h3>
                    <div className="relative w-full sm:w-64">
                      <Search className="w-4 h-4 text-moonstone absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={searchText}
                        onChange={(e) => {
                          setSearchText(e.target.value);
                          setVisibleCount(30);
                        }}
                        placeholder="পর্ব নম্বর বা নাম লিখুন..."
                        className="w-full min-h-[42px] rounded-xl bg-canvas border border-border-subtle pl-10 pr-3 text-sm text-ivory placeholder:text-moonstone/60 focus:border-diya focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="rounded-2xl bg-canvas border border-border-subtle divide-y divide-border-subtle/60">
                    {filteredEpisodes.slice(0, visibleCount).map((ep) => {
                      const isCurrent =
                        activeSession?.playlistId === currentPlaylist.id &&
                        activeSession?.videoId === ep.videoId;
                      const isQueued = queuedVideoIds.has(ep.videoId);

                      return (
                        <div
                          key={`${ep.videoId}-${ep.episodeIndex}`}
                          className={`darshan-list-item p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                            isCurrent ? 'bg-diya-muted/25' : ''
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="font-mono tabular-nums-strict text-xs text-diya font-semibold w-9 shrink-0">
                              #{ep.episodeIndex + 1}
                            </span>
                            {ep.thumbnailUrl && (
                              <img
                                src={ep.thumbnailUrl.replace('hqdefault.jpg', 'mqdefault.jpg')}
                                alt=""
                                loading="lazy"
                                decoding="async"
                                className="w-16 h-10 rounded-md object-cover bg-surface shrink-0"
                              />
                            )}
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-ivory truncate">{ep.title}</p>
                              <p className="font-mono tabular-nums-strict text-xs text-moonstone">
                                {ep.durationSeconds > 0 ? formatTime(ep.durationSeconds) : '—'}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                            <button
                              type="button"
                              onClick={() =>
                                isQueued
                                  ? onRemoveFromQueue(ep.videoId)
                                  : onAddToQueue({
                                      playlistId: currentPlaylist.id,
                                      playlistTitle: currentPlaylist.title,
                                      episodeIndex: ep.episodeIndex,
                                      videoId: ep.videoId,
                                      title: ep.title,
                                      thumbnailUrl: ep.thumbnailUrl,
                                      durationSeconds: ep.durationSeconds,
                                    })
                              }
                              className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1 border transition-colors duration-150 cursor-pointer ${
                                isQueued
                                  ? 'bg-peacock/25 border-peacock-bright text-peacock-bright'
                                  : 'bg-surface-elevated hover:bg-surface-hover border-border-subtle text-moonstone hover:text-ivory'
                              }`}
                            >
                              {isQueued ? (
                                <>
                                  <Check className="w-3.5 h-3.5" />
                                  <span>Queued</span>
                                </>
                              ) : (
                                <>
                                  <ListPlus className="w-3.5 h-3.5" />
                                  <span>পরে দেখব</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                onPlayEpisode(currentPlaylist.id, ep.episodeIndex, ep.videoId, 0);
                                onClose();
                              }}
                              className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1 transition-colors duration-150 cursor-pointer ${
                                isCurrent
                                  ? 'bg-peacock text-ivory'
                                  : 'bg-diya hover:bg-diya-hover text-canvas'
                              }`}
                            >
                              <Play className="w-3.5 h-3.5 fill-current" />
                              <span>{isCurrent ? 'চলছে' : 'চালান'}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}

                    {filteredEpisodes.length > visibleCount && (
                      <div className="p-3 text-center">
                        <button
                          type="button"
                          onClick={() => setVisibleCount((c) => c + 30)}
                          className="min-h-[42px] px-5 rounded-xl bg-surface-elevated hover:bg-surface-hover border border-border-subtle text-xs font-semibold text-diya cursor-pointer"
                        >
                          আরও ৩০টি পর্ব দেখুন · Load 30 More (
                          {filteredEpisodes.length - visibleCount} left)
                        </button>
                      </div>
                    )}

                    {filteredEpisodes.length === 0 && (
                      <p className="p-5 text-center text-sm text-moonstone">
                        কোনো পর্ব পাওয়া যায়নি · No episodes match &ldquo;{searchText}&rdquo;.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}