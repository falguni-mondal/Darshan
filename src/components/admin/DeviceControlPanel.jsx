'use client';

import { useState, useMemo } from 'react';
import {
  ArrowLeft,
  Play,
  Pause,
  Pencil,
  Check,
  Trash2,
  Archive,
  Plus,
  Send,
  Clock,
  ListVideo,
  Copy,
  Loader2,
  AlertCircle,
  Subtitles,
} from 'lucide-react';
import {
  sendCommandToDevice,
  renameDeviceInCloud,
  archiveDeviceInCloud,
  deleteDeviceInCloud,
  publishCatalog,
  logTransferEvent,
} from '@/lib/deviceFleet';
import { extractPlaylistId, formatTime } from '@/lib/youtube';

function parseTimestampToSeconds(str) {
  const clean = String(str || '').trim();
  if (!clean) return null;
  if (/^\d+$/.test(clean)) return Math.max(0, parseInt(clean, 10));
  const parts = clean.split(':').map((p) => parseInt(p, 10));
  if (parts.some((n) => Number.isNaN(n) || n < 0)) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

export default function DeviceControlPanel({
  device,
  allDevices = [],
  isThisDevice = false,
  onBack,
}) {
  const meta = device?.meta || {};
  const devicePlaylists = useMemo(
    () => (Array.isArray(device?.playlists) ? device.playlists : []),
    [device]
  );
  const unfinished = useMemo(
    () => (Array.isArray(device?.unfinished) ? device.unfinished : []),
    [device]
  );

  // Rename state
  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState(meta.name || '');

  // Episode & Timestamp jump state
  const [jumpEpisodeNum, setJumpEpisodeNum] = useState(String((meta.episodeIndex || 0) + 1));
  const [jumpTimeStr, setJumpTimeStr] = useState(formatTime(meta.seconds || 0));

  // Add Playlist by URL directly to this device
  const [newUrl, setNewUrl] = useState('');
  const [addingPlaylist, setAddingPlaylist] = useState(false);

  // Direct Push / Clone from another device
  const otherDevices = allDevices.filter(
    (d) => d.deviceId !== device.deviceId && (d.playlists?.length || 0) > 0
  );
  const [sourceDeviceId, setSourceDeviceId] = useState(otherDevices[0]?.deviceId || '');
  const [pushCopyRecord, setPushCopyRecord] = useState(true);
  const [pushing, setPushing] = useState(false);

  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  function flashStatus(msg) {
    setErrorMsg('');
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(''), 2600);
  }

  async function handleSaveName(e) {
    e.preventDefault();
    if (!nameInput.trim()) return;
    await renameDeviceInCloud(device.deviceId, nameInput.trim());
    setEditingName(false);
    flashStatus(`Device renamed to "${nameInput.trim()}"`);
  }

  async function handleJumpAndSeek(e) {
    e.preventDefault();
    if (!meta.activePlaylistId) {
      setErrorMsg('No active playlist on this device yet.');
      return;
    }
    const epNum = Math.max(1, parseInt(jumpEpisodeNum, 10) || 1);
    const maxEp = Math.max(1, Number(meta.episodeCount) || epNum);
    const clampedIndex = Math.min(epNum, maxEp) - 1;
    const secs = parseTimestampToSeconds(jumpTimeStr);
    if (secs === null) {
      setErrorMsg('Enter time like 12:30 or 1:05:10 (or seconds).');
      return;
    }

    await sendCommandToDevice(device.deviceId, 'JUMP_EPISODE', {
      playlistId: meta.activePlaylistId,
      episodeIndex: clampedIndex,
      seconds: secs,
      autoPlay: true,
    });
    flashStatus(`Sent: পর্ব ${clampedIndex + 1} at ${formatTime(secs)}`);
  }

  async function handleAddPlaylistToDevice(e) {
    e.preventDefault();
    const plId = extractPlaylistId(newUrl);
    if (!plId) {
      setErrorMsg('Paste a valid YouTube playlist link or playlist ID.');
      return;
    }
    setAddingPlaylist(true);
    setErrorMsg('');
    try {
      const res = await fetch(`/api/playlist?id=${encodeURIComponent(plId)}`);
      if (!res.ok) throw new Error('Could not fetch playlist from YouTube.');
      const catalog = await res.json();
      await publishCatalog(catalog);
      await sendCommandToDevice(device.deviceId, 'ADD_PLAYLIST', {
        playlistId: catalog.id,
        copyProgress: false,
      });
      setNewUrl('');
      flashStatus(`Added "${catalog.title}" to ${meta.name}`);
    } catch (err) {
      setErrorMsg(err?.message || 'Failed to add playlist.');
    } finally {
      setAddingPlaylist(false);
    }
  }

  async function handleDirectPush() {
    const src = otherDevices.find((d) => d.deviceId === sourceDeviceId);
    if (!src || !src.playlists?.length) return;

    setPushing(true);
    setErrorMsg('');
    try {
      const copiedLogs = [];
      for (const pl of src.playlists) {
        const targetIndex = pushCopyRecord ? Number(pl.episodeIndex) || 0 : 0;
        const targetSecs = pushCopyRecord ? Number(pl.seconds) || 0 : 0;

        await sendCommandToDevice(device.deviceId, 'ADD_PLAYLIST', {
          playlistId: pl.id,
          copyProgress: pushCopyRecord,
          episodeIndex: targetIndex,
          seconds: targetSecs,
        });

        copiedLogs.push({
          playlistId: pl.id,
          playlistTitle: pl.title || pl.id,
          copiedRecord: pushCopyRecord,
          episodeIndex: targetIndex,
          seconds: targetSecs,
        });
      }

      // Immediately switch target device to the source's first/active playlist
      const firstPl =
        src.playlists.find((p) => p.id === src.meta?.activePlaylistId) || src.playlists[0];
      if (firstPl) {
        await sendCommandToDevice(device.deviceId, 'SWITCH_PLAYLIST', {
          playlistId: firstPl.id,
          episodeIndex: pushCopyRecord ? Number(firstPl.episodeIndex) || 0 : 0,
          seconds: pushCopyRecord ? Number(firstPl.seconds) || 0 : 0,
          autoPlay: false,
        });
      }

      await logTransferEvent({
        method: 'admin-push',
        fromDeviceId: src.deviceId,
        fromDeviceName: src.meta?.name || src.deviceId,
        toDeviceId: device.deviceId,
        toDeviceName: meta.name || device.deviceId,
        copiedPlaylists: copiedLogs,
      });

      flashStatus(`Pushed ${copiedLogs.length} playlist(s) from ${src.meta?.name} → ${meta.name}`);
    } catch (err) {
      setErrorMsg(err?.message || 'Failed to push playlists.');
    } finally {
      setPushing(false);
    }
  }

  const currentPrefs = meta.prefs || { volume: 85, muted: false, captions: false, quality: 'hd720' };

  return (
    <div className="space-y-5">
      {/* Top Bar: Back + Device Identity + Rename */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[42px] px-3 rounded-xl bg-surface-elevated hover:bg-surface-hover border border-border-subtle text-sm text-ivory inline-flex items-center gap-1.5 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>সব ডিভাইস · All Devices</span>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={async () => {
              await archiveDeviceInCloud(device.deviceId, !meta.archived);
              flashStatus(meta.archived ? 'Device restored' : 'Device archived');
            }}
            className="min-h-[40px] px-3 rounded-xl bg-surface-elevated hover:bg-surface-hover border border-border-subtle text-xs text-moonstone hover:text-ivory inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Archive className="w-3.5 h-3.5" />
            <span>{meta.archived ? 'Unarchive' : 'Archive'}</span>
          </button>

          {!isThisDevice && (
            <button
              type="button"
              onClick={async () => {
                if (window.confirm(`Remove "${meta.name}" from Admin Fleet list?`)) {
                  await deleteDeviceInCloud(device.deviceId);
                  onBack();
                }
              }}
              className="min-h-[40px] px-3 rounded-xl bg-red-950/60 hover:bg-red-900/70 border border-red-500/40 text-xs text-red-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Remove</span>
            </button>
          )}
        </div>
      </div>

      {/* Device Header Card */}
      <div className="rounded-2xl bg-surface-elevated border border-border-subtle p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {editingName ? (
            <form onSubmit={handleSaveName} className="flex items-center gap-2 flex-1">
              <input
                type="text"
                maxLength={40}
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="e.g. Maa, Baba, Bhai"
                className="flex-1 min-h-[42px] px-3 rounded-xl bg-canvas border border-diya text-sm text-ivory focus:outline-none"
                autoFocus
              />
              <button
                type="submit"
                className="min-h-[42px] px-3.5 rounded-xl bg-diya text-canvas font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
              >
                <Check className="w-4 h-4" /> Save
              </button>
            </form>
          ) : (
            <div className="flex items-center gap-2.5">
              <span
                className={`w-3 h-3 rounded-full shrink-0 ${
                  meta.online ? 'bg-emerald-400' : 'bg-moonstone/40'
                }`}
              />
              <h3 className="font-display text-lg font-bold text-ivory">
                {meta.name || device.deviceId}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setNameInput(meta.name || '');
                  setEditingName(true);
                }}
                aria-label="Rename device"
                className="p-1.5 rounded-lg hover:bg-surface-hover text-moonstone hover:text-diya cursor-pointer"
              >
                <Pencil className="w-4 h-4" />
              </button>
            </div>
          )}

          <span className="text-xs text-moonstone font-mono">
            {meta.deviceInfo || 'Unknown'} · {meta.online ? 'Online' : 'Offline'}
          </span>
        </div>

        <div className="rounded-xl bg-canvas/80 px-3.5 py-2.5 text-xs space-y-1">
          <p className="text-moonstone truncate">
            Now on:{' '}
            <span className="text-ivory font-semibold">
              {meta.activePlaylistTitle || 'No active playlist'}
            </span>
          </p>
          {meta.activePlaylistId && (
            <p className="font-mono tabular-nums-strict text-diya">
              পর্ব {(meta.episodeIndex || 0) + 1} / {meta.episodeCount || '?'} ·{' '}
              {formatTime(meta.seconds || 0)} / {formatTime(meta.duration || 0)} ·{' '}
              {meta.isPlaying ? 'Playing' : 'Paused'}
            </p>
          )}
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-xl bg-peacock/20 border border-peacock-bright/40 px-3.5 py-2.5 text-xs text-ivory font-medium">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl bg-red-950/60 border border-red-500/40 px-3.5 py-2.5 text-xs text-red-200 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Live Remote Playback & Episode/Timestamp Control */}
      <div className="rounded-2xl bg-surface-elevated border border-border-subtle p-4 space-y-4">
        <p className="text-xs font-bold uppercase tracking-wider text-moonstone">
          Live Control (Targets ONLY {meta.name})
        </p>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <button
            type="button"
            onClick={async () => {
              await sendCommandToDevice(device.deviceId, 'PLAY');
              flashStatus('Sent: Play');
            }}
            className="min-h-[46px] rounded-xl bg-diya hover:bg-diya-hover text-canvas font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" /> Play
          </button>

          <button
            type="button"
            onClick={async () => {
              await sendCommandToDevice(device.deviceId, 'PAUSE');
              flashStatus('Sent: Pause');
            }}
            className="min-h-[46px] rounded-xl bg-surface hover:bg-surface-hover border border-border-subtle text-ivory font-semibold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Pause className="w-4 h-4" /> Pause
          </button>

          <button
            type="button"
            onClick={async () => {
              const nextCc = !currentPrefs.captions;
              await sendCommandToDevice(device.deviceId, 'SET_PREFS', {
                prefs: { captions: nextCc },
              });
              flashStatus(`Sent: Captions ${nextCc ? 'ON' : 'OFF'}`);
            }}
            className="min-h-[46px] rounded-xl bg-surface hover:bg-surface-hover border border-border-subtle text-ivory font-semibold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Subtitles className="w-4 h-4 text-peacock-bright" />
            CC: {currentPrefs.captions ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            onClick={async () => {
              const nextSec = Math.max(0, (meta.seconds || 0) + 30);
              await sendCommandToDevice(device.deviceId, 'SEEK', { seconds: nextSec });
              flashStatus(`Sent: Seek to ${formatTime(nextSec)}`);
            }}
            className="min-h-[46px] rounded-xl bg-surface hover:bg-surface-hover border border-border-subtle text-ivory font-semibold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Clock className="w-4 h-4 text-diya" /> +30s
          </button>
        </div>

        {/* Exact Episode + Exact Timestamp Jump */}
        <form onSubmit={handleJumpAndSeek} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-border-subtle/70">
          <div>
            <label className="block text-[11px] text-moonstone mb-1">Episode # (পর্ব)</label>
            <input
              type="number"
              min={1}
              max={meta.episodeCount || 9999}
              value={jumpEpisodeNum}
              onChange={(e) => setJumpEpisodeNum(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-canvas border border-border-subtle text-sm font-mono text-ivory"
            />
          </div>
          <div>
            <label className="block text-[11px] text-moonstone mb-1">Time (MM:SS)</label>
            <input
              type="text"
              value={jumpTimeStr}
              onChange={(e) => setJumpTimeStr(e.target.value)}
              placeholder="e.g. 14:20"
              className="w-full min-h-[44px] px-3 rounded-xl bg-canvas border border-border-subtle text-sm font-mono text-ivory"
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl bg-peacock hover:bg-peacock-bright text-ivory font-semibold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>Apply Now</span>
            </button>
          </div>
        </form>
      </div>

      {/* Playlists on This Device */}
      <div className="rounded-2xl bg-surface-elevated border border-border-subtle p-4 space-y-3">
        <div className="flex items-center justify-between">
          <p className="text-xs font-bold uppercase tracking-wider text-moonstone inline-flex items-center gap-1.5">
            <ListVideo className="w-4 h-4 text-diya" />
            Playlists on {meta.name} ({devicePlaylists.length})
          </p>
        </div>

        {devicePlaylists.length === 0 ? (
          <p className="text-xs text-moonstone">No playlists on this device yet.</p>
        ) : (
          <div className="space-y-2">
            {devicePlaylists.map((pl) => {
              const isActive = pl.id === meta.activePlaylistId;
              return (
                <div
                  key={pl.id}
                  className={`rounded-xl border p-3 flex flex-wrap items-center justify-between gap-2 ${
                    isActive
                      ? 'bg-canvas border-diya/60'
                      : 'bg-canvas/60 border-border-subtle'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-xs sm:text-sm font-semibold text-ivory truncate">
                      {pl.title}
                    </p>
                    <p className="text-[11px] font-mono text-moonstone">
                      পর্ব {(pl.episodeIndex || 0) + 1} / {pl.episodeCount} ·{' '}
                      {formatTime(pl.seconds || 0)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={async () => {
                        await sendCommandToDevice(device.deviceId, 'SWITCH_PLAYLIST', {
                          playlistId: pl.id,
                          autoPlay: true,
                        });
                        flashStatus(`Switched ${meta.name} to "${pl.title}"`);
                      }}
                      className="min-h-[36px] px-3 rounded-lg bg-diya hover:bg-diya-hover text-canvas text-xs font-bold cursor-pointer"
                    >
                      {isActive ? 'Playing' : 'Switch'}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await sendCommandToDevice(device.deviceId, 'REMOVE_PLAYLIST', {
                          playlistId: pl.id,
                        });
                        flashStatus(`Removed "${pl.title}" from ${meta.name}`);
                      }}
                      aria-label="Remove playlist from device"
                      className="w-9 h-9 rounded-lg bg-surface hover:bg-red-950/70 text-moonstone hover:text-red-300 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Add New YouTube Playlist URL Directly to This Device */}
        <form onSubmit={handleAddPlaylistToDevice} className="flex items-center gap-2 pt-2 border-t border-border-subtle/70">
          <input
            type="text"
            value={newUrl}
            onChange={(e) => setNewUrl(e.target.value)}
            placeholder="Paste YouTube playlist URL to send to this device..."
            className="flex-1 min-h-[44px] px-3 rounded-xl bg-canvas border border-border-subtle text-xs sm:text-sm text-ivory"
          />
          <button
            type="submit"
            disabled={addingPlaylist || !newUrl.trim()}
            className="min-h-[44px] px-4 rounded-xl bg-peacock hover:bg-peacock-bright disabled:opacity-40 text-ivory text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            {addingPlaylist ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            <span>Add</span>
          </button>
        </form>
      </div>

      {/* Admin Direct Push / Clone From Another Device */}
      {otherDevices.length > 0 && (
        <div className="rounded-2xl bg-surface-elevated border border-border-subtle p-4 space-y-3">
          <p className="text-xs font-bold uppercase tracking-wider text-moonstone inline-flex items-center gap-1.5">
            <Copy className="w-4 h-4 text-peacock-bright" />
            Direct Push From Another Device
          </p>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <select
              value={sourceDeviceId}
              onChange={(e) => setSourceDeviceId(e.target.value)}
              className="flex-1 min-h-[44px] px-3 rounded-xl bg-canvas border border-border-subtle text-xs sm:text-sm text-ivory"
            >
              {otherDevices.map((d) => (
                <option key={d.deviceId} value={d.deviceId}>
                  From: {d.meta?.name || d.deviceId} ({d.playlists.length} playlists)
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setPushCopyRecord((v) => !v)}
              className={`min-h-[44px] px-3 rounded-xl text-xs font-semibold border cursor-pointer ${
                pushCopyRecord
                  ? 'bg-peacock/30 border-peacock-bright text-ivory'
                  : 'bg-canvas border-border-subtle text-moonstone'
              }`}
            >
              Copy Progress: {pushCopyRecord ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              disabled={pushing}
              onClick={handleDirectPush}
              className="min-h-[44px] px-4 rounded-xl bg-diya hover:bg-diya-hover disabled:opacity-40 text-canvas font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {pushing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              <span>Push Now</span>
            </button>
          </div>
        </div>
      )}

      {/* Unfinished Episodes on This Device */}
      <div className="rounded-2xl bg-surface-elevated border border-border-subtle p-4 space-y-2.5">
        <div className="flex items-center justify-between">
          <p className="text-xs font-bold uppercase tracking-wider text-moonstone">
            Unfinished Episodes ({unfinished.length})
          </p>
          {unfinished.length > 0 && (
            <button
              type="button"
              onClick={async () => {
                await sendCommandToDevice(device.deviceId, 'CLEAR_UNFINISHED');
                flashStatus(`Cleared unfinished queue on ${meta.name}`);
              }}
              className="text-xs text-red-300 hover:text-red-200 cursor-pointer"
            >
              Clear All
            </button>
          )}
        </div>
        {unfinished.length === 0 ? (
          <p className="text-xs text-moonstone">No unfinished episodes on this device.</p>
        ) : (
          <div className="space-y-1.5">
            {unfinished.map((u) => (
              <div
                key={u.videoId}
                className="rounded-xl bg-canvas/70 px-3 py-2 flex items-center justify-between gap-2 text-xs"
              >
                <span className="text-ivory truncate">
                  পর্ব {(u.episodeIndex || 0) + 1}: {u.title}
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    await sendCommandToDevice(device.deviceId, 'JUMP_EPISODE', {
                      playlistId: u.playlistId,
                      episodeIndex: u.episodeIndex,
                      seconds: u.seconds || 0,
                      autoPlay: true,
                    });
                    flashStatus(`Resumed পর্ব ${(u.episodeIndex || 0) + 1} on ${meta.name}`);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-peacock text-ivory font-mono shrink-0 cursor-pointer"
                >
                  Play {formatTime(u.seconds || 0)}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}