'use client';

import { useState, useMemo } from 'react';
import {
  X,
  Plus,
  RefreshCw,
  Trash2,
  Play,
  Search,
  AlertTriangle,
  CheckCircle2,
  QrCode,
  RotateCcw,
  Loader2,
  ListVideo,
  Radio,
} from 'lucide-react';
import {
  savePlaylistToDb,
  deletePlaylistFromDb,
  removeUnfinishedEpisode,
  clearUnfinishedEpisodes,
} from '@/lib/db';
import {
  saveActiveSession,
  clearActiveSession,
  clearLastWatchedSnapshot,
} from '@/lib/storage';
import { sendRemoteCommand } from '@/lib/cloudSync';
import { formatTime } from '@/lib/youtube';
import BackupModal from '@/components/curator/BackupModal';
import RemoteControlPanel from '@/components/curator/RemoteControlPanel';

export default function PlaylistManager({
  isOpen,
  onClose,
  playlists,
  activeSession,
  unfinishedEpisodes,
  roomData,
  cloudEnabled,
  onSelectEpisode,
  onStateChanged,
}) {
  const [activeTab, setActiveTab] = useState(cloudEnabled ? 'remote' : 'playlists');
  const [urlInput, setUrlInput] = useState('');
  const [isFetching, setIsFetching] = useState(false);
  const [refreshingId, setRefreshingId] = useState('');
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [inspectPlaylistId, setInspectPlaylistId] = useState('');
  const [episodeSearch, setEpisodeSearch] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState('');
  const [backupOpen, setBackupOpen] = useState(false);

  const selectedPlaylist = useMemo(() => {
    if (!playlists?.length) return null;
    const targetId = inspectPlaylistId || activeSession?.playlistId || playlists[0].id;
    return playlists.find((p) => p.id === targetId) || playlists[0];
  }, [playlists, inspectPlaylistId, activeSession?.playlistId]);

  const filteredEpisodes = useMemo(() => {
    if (!selectedPlaylist?.episodes) return [];
    const q = episodeSearch.trim().toLowerCase();
    if (!q) return selectedPlaylist.episodes;
    return selectedPlaylist.episodes.filter(
      (ep) =>
        ep.title.toLowerCase().includes(q) ||
        String(ep.episodeIndex + 1).includes(q)
    );
  }, [selectedPlaylist, episodeSearch]);

  if (!isOpen) return null;

  async function fetchAndSavePlaylist(inputUrl, isRefresh = false) {
    setError('');
    setSuccessMsg('');
    if (isRefresh) {
      setRefreshingId(inputUrl);
    } else {
      setIsFetching(true);
    }

    try {
      const res = await fetch(`/api/playlist?url=${encodeURIComponent(inputUrl)}`);
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Could not fetch playlist.');
      }

      const saved = await savePlaylistToDb(data);
      setInspectPlaylistId(saved.id);

      // Push new playlist to the connected viewer phone automatically
      if (cloudEnabled) {
        sendRemoteCommand('ADD_PLAYLIST', { playlistId: saved.id }).catch(() => {});
      }

      if (!activeSession && saved.episodes.length > 0) {
        const firstEp = saved.episodes[0];
        saveActiveSession({
          playlistId: saved.id,
          episodeIndex: 0,
          videoId: firstEp.videoId,
          seconds: 0,
          mode: 'main',
        });
      }

      setUrlInput('');
      setSuccessMsg(
        isRefresh
          ? `Refreshed "${saved.title}" (${saved.episodeCount} episodes).`
          : `Added "${saved.title}" (${saved.episodeCount} episodes) and synced to cloud.`
      );
      if (onStateChanged) onStateChanged();
    } catch (err) {
      setError(err.message || 'Something went wrong while fetching.');
    } finally {
      setIsFetching(false);
      setRefreshingId('');
    }
  }

  async function handleAddSubmit(e) {
    e.preventDefault();
    if (!urlInput.trim()) return;
    await fetchAndSavePlaylist(urlInput.trim(), false);
  }

  async function handleDeletePlaylist(playlistId) {
    await deletePlaylistFromDb(playlistId);
    if (cloudEnabled) {
      sendRemoteCommand('DELETE_PLAYLIST', { playlistId }).catch(() => {});
    }
    if (activeSession?.playlistId === playlistId) {
      clearActiveSession();
      clearLastWatchedSnapshot();
    }
    setConfirmDeleteId('');
    if (inspectPlaylistId === playlistId) setInspectPlaylistId('');
    setSuccessMsg('Playlist removed.');
    if (onStateChanged) onStateChanged();
  }

  function handleJumpToEpisode(playlist, episode, sendToRemote = true) {
    if (sendToRemote && cloudEnabled) {
      sendRemoteCommand('SELECT_EPISODE', {
        playlistId: playlist.id,
        episodeIndex: episode.episodeIndex,
        videoId: episode.videoId,
        seconds: 0,
        mode: 'main',
      }).catch(() => {});
    }
    if (onSelectEpisode) {
      onSelectEpisode(playlist.id, episode.episodeIndex, episode.videoId, 0);
    }
    onClose();
  }

  function handleResetProgress() {
    clearActiveSession();
    clearLastWatchedSnapshot();
    setSuccessMsg('Active watch progress reset.');
    if (onStateChanged) onStateChanged();
  }

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-canvas/85 backdrop-blur-md sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="curator-panel-title"
      >
        <div className="w-full max-w-4xl h-[92dvh] sm:h-auto sm:max-h-[90dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-surface border border-border-subtle shadow-2xl overflow-hidden">
          {/* Header */}
          <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-border-subtle shrink-0">
            <div>
              <h2
                id="curator-panel-title"
                className="font-display text-xl sm:text-2xl font-bold text-ivory"
              >
                Curator Studio
              </h2>
              <p className="text-xs sm:text-sm text-moonstone">
                Live remote control, playlists, and watch progress
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setBackupOpen(true)}
                className="min-h-[44px] px-3.5 rounded-xl bg-surface-elevated hover:bg-surface-hover border border-border-subtle text-ivory text-xs sm:text-sm font-medium inline-flex items-center gap-2 transition-colors duration-200 cursor-pointer"
              >
                <QrCode className="w-4 h-4 text-diya" />
                <span className="hidden sm:inline">Backup / QR</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Curator Studio"
                className="w-11 h-11 rounded-xl bg-surface-elevated hover:bg-surface-hover text-moonstone hover:text-ivory flex items-center justify-center transition-colors duration-200 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* 2-Tab Switcher (Live Remote vs Playlists & Episodes) */}
          <div className="px-5 pt-3 border-b border-border-subtle/70 flex gap-2 shrink-0" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'remote'}
              onClick={() => setActiveTab('remote')}
              className={`min-h-[46px] px-4 rounded-t-xl text-sm font-semibold inline-flex items-center gap-2 border-b-2 transition-colors duration-150 cursor-pointer ${
                activeTab === 'remote'
                  ? 'border-diya text-diya bg-surface-elevated/50'
                  : 'border-transparent text-moonstone hover:text-ivory'
              }`}
            >
              <Radio className="w-4 h-4" />
              <span>Live Remote</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'playlists'}
              onClick={() => setActiveTab('playlists')}
              className={`min-h-[46px] px-4 rounded-t-xl text-sm font-semibold inline-flex items-center gap-2 border-b-2 transition-colors duration-150 cursor-pointer ${
                activeTab === 'playlists'
                  ? 'border-diya text-diya bg-surface-elevated/50'
                  : 'border-transparent text-moonstone hover:text-ivory'
              }`}
            >
              <ListVideo className="w-4 h-4" />
              <span>Playlists &amp; Episodes ({playlists.length})</span>
            </button>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto p-5 space-y-6">
            {activeTab === 'remote' ? (
              <RemoteControlPanel
                roomData={roomData}
                playlists={playlists}
                cloudEnabled={cloudEnabled}
              />
            ) : (
              <>
                {/* Add Playlist Form */}
                <form
                  onSubmit={handleAddSubmit}
                  className="rounded-2xl bg-surface-elevated border border-border-subtle p-4 space-y-3"
                >
                  <label
                    htmlFor="playlist-url-input"
                    className="block font-display text-base font-semibold text-ivory"
                  >
                    Add a YouTube Playlist
                  </label>
                  <div className="flex flex-col sm:flex-row gap-3">
                    <input
                      id="playlist-url-input"
                      type="text"
                      value={urlInput}
                      onChange={(e) => setUrlInput(e.target.value)}
                      placeholder="Paste YouTube playlist URL (e.g., https://www.youtube.com/playlist?list=...)"
                      className="flex-1 min-h-[52px] rounded-xl bg-canvas border border-border-subtle px-4 text-sm sm:text-base text-ivory placeholder:text-moonstone/60 focus:border-diya focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={isFetching || !urlInput.trim()}
                      className="min-h-[52px] px-6 rounded-xl bg-diya hover:bg-diya-hover disabled:opacity-50 text-canvas font-semibold text-sm sm:text-base inline-flex items-center justify-center gap-2 transition-colors duration-200 cursor-pointer shrink-0"
                    >
                      {isFetching ? (
                        <>
                          <Loader2 className="w-5 h-5 animate-spin" />
                          <span>Fetching...</span>
                        </>
                      ) : (
                        <>
                          <Plus className="w-5 h-5" />
                          <span>Fetch Playlist</span>
                        </>
                      )}
                    </button>
                  </div>
                  {error && <p className="text-sm text-red-400 font-medium">{error}</p>}
                  {successMsg && <p className="text-sm text-peacock-bright font-medium">{successMsg}</p>}
                </form>

                {/* Saved Playlists List */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-lg font-semibold text-ivory">
                      Saved Playlists ({playlists.length})
                    </h3>
                    {activeSession && (
                      <button
                        type="button"
                        onClick={handleResetProgress}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-moonstone hover:text-ivory transition-colors duration-150 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Reset active timestamp</span>
                      </button>
                    )}
                  </div>

                  {playlists.length === 0 ? (
                    <div className="rounded-2xl bg-surface-elevated/60 border border-dashed border-border-subtle p-6 text-center space-y-2">
                      <ListVideo className="w-8 h-8 text-moonstone mx-auto" />
                      <p className="text-sm text-moonstone">
                        No playlists added yet. Paste a YouTube playlist link above to load all its episodes.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {playlists.map((pl) => {
                        const isActive = activeSession?.playlistId === pl.id;
                        const isSelected = selectedPlaylist?.id === pl.id;
                        const nonEmbeddable = (pl.episodes || []).filter((e) => e.embeddable === false).length;

                        return (
                          <div
                            key={pl.id}
                            className={`rounded-2xl border p-4 space-y-3 transition-colors duration-150 ${
                              isSelected
                                ? 'bg-surface-elevated border-diya/60'
                                : 'bg-surface-elevated/60 border-border-subtle'
                            }`}
                          >
                            <div className="flex gap-3">
                              {pl.thumbnailUrl && (
                                <img
                                  src={pl.thumbnailUrl}
                                  alt={pl.title}
                                  className="w-20 h-14 rounded-lg object-cover bg-canvas shrink-0"
                                />
                              )}
                              <div className="min-w-0 flex-1">
                                <h4 className="font-display font-semibold text-ivory text-sm sm:text-base truncate">
                                  {pl.title}
                                </h4>
                                <p className="text-xs text-moonstone truncate">
                                  {pl.channelTitle || 'YouTube'} ·{' '}
                                  <span className="font-mono tabular-nums-strict">
                                    {pl.episodeCount} eps
                                  </span>
                                  {isActive ? ' · Active' : ''}
                                </p>
                                <div className="mt-1 flex items-center gap-1.5 text-xs">
                                  {nonEmbeddable > 0 ? (
                                    <span className="text-amber-400 inline-flex items-center gap-1">
                                      <AlertTriangle className="w-3.5 h-3.5" />
                                      {nonEmbeddable} blocked from embed
                                    </span>
                                  ) : (
                                    <span className="text-peacock-bright inline-flex items-center gap-1">
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                      All embeddable
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setInspectPlaylistId(pl.id)}
                                className="flex-1 min-h-[40px] px-3 rounded-xl bg-surface hover:bg-surface-hover border border-border-subtle text-xs font-medium text-ivory transition-colors duration-150 cursor-pointer"
                              >
                                Browse Episodes
                              </button>

                              {!isActive && pl.episodes?.[0] && (
                                <button
                                  type="button"
                                  onClick={() => handleJumpToEpisode(pl, pl.episodes[0], true)}
                                  className="min-h-[40px] px-3 rounded-xl bg-diya hover:bg-diya-hover text-canvas text-xs font-semibold inline-flex items-center gap-1.5 transition-colors duration-150 cursor-pointer"
                                >
                                  <Play className="w-3.5 h-3.5" />
                                  <span>Start</span>
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => fetchAndSavePlaylist(pl.id, true)}
                                disabled={refreshingId === pl.id}
                                aria-label="Refresh playlist"
                                className="w-10 h-10 rounded-xl bg-surface hover:bg-surface-hover border border-border-subtle text-moonstone hover:text-ivory flex items-center justify-center transition-colors duration-150 cursor-pointer"
                              >
                                <RefreshCw
                                  className={`w-4 h-4 ${refreshingId === pl.id ? 'animate-spin text-diya' : ''}`}
                                />
                              </button>

                              {confirmDeleteId === pl.id ? (
                                <button
                                  type="button"
                                  onClick={() => handleDeletePlaylist(pl.id)}
                                  className="min-h-[40px] px-3 rounded-xl bg-red-500/20 hover:bg-red-500/30 border border-red-500/40 text-red-300 text-xs font-semibold transition-colors duration-150 cursor-pointer"
                                >
                                  Confirm Delete
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(pl.id)}
                                  aria-label="Delete playlist"
                                  className="w-10 h-10 rounded-xl bg-surface hover:bg-red-500/15 border border-border-subtle text-moonstone hover:text-red-400 flex items-center justify-center transition-colors duration-150 cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Episode Explorer */}
                {selectedPlaylist && (
                  <div className="space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <h3 className="font-display text-lg font-semibold text-ivory truncate">
                        Episodes — {selectedPlaylist.title}
                      </h3>
                      <div className="relative w-full sm:w-64">
                        <Search className="w-4 h-4 text-moonstone absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={episodeSearch}
                          onChange={(e) => setEpisodeSearch(e.target.value)}
                          placeholder="Filter by # or title..."
                          className="w-full min-h-[42px] rounded-xl bg-canvas border border-border-subtle pl-10 pr-3 text-sm text-ivory placeholder:text-moonstone/60 focus:border-diya focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="max-h-72 overflow-y-auto rounded-2xl bg-canvas border border-border-subtle divide-y divide-border-subtle/60">
                      {filteredEpisodes.map((ep) => {
                        const isCurrent =
                          activeSession?.playlistId === selectedPlaylist.id &&
                          activeSession?.videoId === ep.videoId;

                        return (
                          <div
                            key={`${ep.videoId}-${ep.episodeIndex}`}
                            className={`flex items-center justify-between gap-3 p-3 transition-colors duration-150 ${
                              isCurrent ? 'bg-diya-muted/30' : 'hover:bg-surface-elevated/60'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span className="font-mono tabular-nums-strict text-xs text-moonstone w-8 shrink-0 text-right">
                                #{ep.episodeIndex + 1}
                              </span>
                              <img
                                src={ep.thumbnailUrl}
                                alt=""
                                loading="lazy"
                                className="w-16 h-10 rounded-md object-cover bg-surface shrink-0"
                              />
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-ivory truncate">
                                  {ep.title}
                                </p>
                                <p className="font-mono tabular-nums-strict text-xs text-moonstone">
                                  {ep.durationSeconds > 0 ? formatTime(ep.durationSeconds) : '—'}
                                  {ep.embeddable === false && (
                                    <span className="text-amber-400 font-sans ml-2">
                                      · Embed disabled by uploader
                                    </span>
                                  )}
                                </p>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => handleJumpToEpisode(selectedPlaylist, ep, true)}
                              className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold shrink-0 transition-colors duration-150 cursor-pointer ${
                                isCurrent
                                  ? 'bg-peacock text-ivory'
                                  : 'bg-surface-elevated hover:bg-diya hover:text-canvas text-ivory border border-border-subtle'
                              }`}
                            >
                              {isCurrent ? 'Current' : cloudEnabled ? 'Play on Both' : 'Jump Here'}
                            </button>
                          </div>
                        );
                      })}
                      {filteredEpisodes.length === 0 && (
                        <p className="p-5 text-center text-sm text-moonstone">
                          No episodes match &ldquo;{episodeSearch}&rdquo;.
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* Local Unfinished Queue Hygiene */}
                {unfinishedEpisodes?.length > 0 && (
                  <div className="rounded-2xl bg-surface-elevated border border-border-subtle p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-base font-semibold text-ivory">
                        Unfinished Queue ({unfinishedEpisodes.length})
                      </h3>
                      <button
                        type="button"
                        onClick={async () => {
                          await clearUnfinishedEpisodes();
                          if (cloudEnabled) {
                            sendRemoteCommand('CLEAR_UNFINISHED', {}).catch(() => {});
                          }
                          if (onStateChanged) onStateChanged();
                        }}
                        className="text-xs text-red-400 hover:text-red-300 font-medium cursor-pointer"
                      >
                        Clear All
                      </button>
                    </div>
                    <div className="space-y-2">
                      {unfinishedEpisodes.map((item) => (
                        <div
                          key={item.videoId}
                          className="flex items-center justify-between gap-3 rounded-xl bg-canvas/80 px-3 py-2"
                        >
                          <div className="min-w-0">
                            <p className="text-sm text-ivory truncate">{item.title}</p>
                            <p className="text-xs text-moonstone font-mono tabular-nums-strict">
                              {item.playlistTitle} · {formatTime(item.seconds)} / {formatTime(item.duration)}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              await removeUnfinishedEpisode(item.videoId);
                              if (cloudEnabled) {
                                sendRemoteCommand('REMOVE_UNFINISHED', {
                                  videoId: item.videoId,
                                }).catch(() => {});
                              }
                              if (onStateChanged) onStateChanged();
                            }}
                            className="text-xs font-medium text-peacock-bright hover:underline shrink-0 cursor-pointer"
                          >
                            Mark Finished
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      <BackupModal
        isOpen={backupOpen}
        onClose={() => setBackupOpen(false)}
        onRestored={() => {
          if (onStateChanged) onStateChanged();
        }}
      />
    </>
  );
}