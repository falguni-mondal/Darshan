'use client';

import { useState, useMemo } from 'react';
import {
  Check,
  CheckSquare,
  Square,
  Clock,
  Download,
  Loader2,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { savePlaylistToDb } from '@/lib/db';
import {
  getDeviceId,
  getDeviceLabel,
  savePlaylistProgress,
  getActiveSession,
  saveActiveSession,
} from '@/lib/storage';
import { fetchCatalog, logTransferEvent } from '@/lib/deviceFleet';
import { formatTime } from '@/lib/youtube';

export default function SelectiveCopyView({
  snapshot,
  method = 'qr',
  onCompleted,
  onCancel,
}) {
  const sourcePlaylists = useMemo(
    () => (Array.isArray(snapshot?.playlists) ? snapshot.playlists : []),
    [snapshot]
  );

  // Default: ALL playlists selected, and copyRecord = TRUE for every playlist
  const [selections, setSelections] = useState(() => {
    const initial = {};
    for (const pl of sourcePlaylists) {
      initial[pl.id] = {
        selected: true,
        copyRecord: true,
      };
    }
    return initial;
  });

  const [copying, setCopying] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [doneSummary, setDoneSummary] = useState(null);

  const selectedCount = sourcePlaylists.filter((pl) => selections[pl.id]?.selected).length;
  const allSelected = sourcePlaylists.length > 0 && selectedCount === sourcePlaylists.length;

  const allRecordsEnabled =
    sourcePlaylists.length > 0 &&
    sourcePlaylists.every((pl) => selections[pl.id]?.copyRecord !== false);

  function toggleAllPlaylists() {
    const nextVal = !allSelected;
    setSelections((prev) => {
      const updated = {};
      for (const pl of sourcePlaylists) {
        updated[pl.id] = {
          ...(prev[pl.id] || { copyRecord: true }),
          selected: nextVal,
        };
      }
      return updated;
    });
  }

  function toggleAllRecords() {
    const nextVal = !allRecordsEnabled;
    setSelections((prev) => {
      const updated = {};
      for (const pl of sourcePlaylists) {
        updated[pl.id] = {
          ...(prev[pl.id] || { selected: true }),
          copyRecord: nextVal,
        };
      }
      return updated;
    });
  }

  function toggleOnePlaylist(id) {
    setSelections((prev) => ({
      ...prev,
      [id]: {
        ...(prev[id] || { selected: true, copyRecord: true }),
        selected: !prev[id]?.selected,
      },
    }));
  }

  function toggleOneRecord(id) {
    setSelections((prev) => ({
      ...prev,
      [id]: {
        ...(prev[id] || { selected: true, copyRecord: true }),
        copyRecord: !prev[id]?.copyRecord,
      },
    }));
  }

  async function handleCopySelected() {
    const chosen = sourcePlaylists.filter((pl) => selections[pl.id]?.selected);
    if (chosen.length === 0) {
      setErrorMsg('Please select at least one playlist to copy.');
      return;
    }

    setCopying(true);
    setErrorMsg('');
    const copiedLogs = [];
    let firstCopiedSession = null;

    try {
      for (let i = 0; i < chosen.length; i++) {
        const pl = chosen[i];
        const copyRecord = selections[pl.id]?.copyRecord !== false;
        setProgressText(`কপি হচ্ছে (${i + 1}/${chosen.length}): ${pl.title}`);

        // 1. Fetch shared catalog from Firebase first (instant), fallback to YouTube API route
        let catalog = await fetchCatalog(pl.id);
        if (!catalog) {
          const res = await fetch(`/api/playlist?id=${encodeURIComponent(pl.id)}`);
          if (!res.ok) {
            throw new Error(`Could not load episodes for "${pl.title}".`);
          }
          catalog = await res.json();
        }

        const savedPl = await savePlaylistToDb(catalog);
        if (!savedPl?.episodes?.length) continue;

        const targetIndex = copyRecord
          ? Math.min(Math.max(0, Number(pl.episodeIndex) || 0), savedPl.episodes.length - 1)
          : 0;
        const targetEp = savedPl.episodes[targetIndex];
        const targetSeconds = copyRecord ? Math.max(0, Math.floor(Number(pl.seconds) || 0)) : 0;

        savePlaylistProgress(savedPl.id, {
          episodeIndex: targetIndex,
          videoId: targetEp.videoId,
          seconds: targetSeconds,
        });

        if (!firstCopiedSession) {
          firstCopiedSession = {
            playlistId: savedPl.id,
            episodeIndex: targetIndex,
            videoId: targetEp.videoId,
            seconds: targetSeconds,
            mode: 'main',
          };
        }

        copiedLogs.push({
          playlistId: savedPl.id,
          playlistTitle: savedPl.title,
          copiedRecord: copyRecord,
          episodeIndex: targetIndex,
          seconds: targetSeconds,
        });
      }

      // Activate the copied playlist immediately if this device has no session OR is on the same playlist
      const currentSession = getActiveSession();
      if (
        firstCopiedSession &&
        (!currentSession || currentSession.playlistId === firstCopiedSession.playlistId)
      ) {
        saveActiveSession(firstCopiedSession);
      }

      // Record permanent audit log in Firebase for Admin
      const thisDeviceId = getDeviceId();
      await logTransferEvent({
        method,
        fromDeviceId: snapshot.sourceDeviceId || '',
        fromDeviceName: snapshot.sourceDeviceName || 'Unknown Device',
        toDeviceId: thisDeviceId,
        toDeviceName: getDeviceLabel() || `Device ${thisDeviceId.slice(-4).toUpperCase()}`,
        copiedPlaylists: copiedLogs,
      });

      setDoneSummary({
        count: copiedLogs.length,
        fromName: snapshot.sourceDeviceName || 'Source Device',
      });
    } catch (err) {
      setErrorMsg(err?.message || 'Failed to copy playlists. Please try again.');
    } finally {
      setCopying(false);
      setProgressText('');
    }
  }

  if (doneSummary) {
    return (
      <div className="py-6 text-center space-y-5">
        <div className="w-16 h-16 rounded-2xl bg-peacock/20 border border-peacock-bright/40 text-peacock-bright flex items-center justify-center mx-auto">
          <CheckCircle2 className="w-9 h-9" />
        </div>
        <div className="space-y-1.5">
          <h3 className="font-display text-xl font-bold text-ivory">
            কপি সম্পূর্ণ হয়েছে · Copy Complete
          </h3>
          <p className="text-sm text-moonstone">
            Copied <span className="text-ivory font-semibold">{doneSummary.count}</span> playlist
            {doneSummary.count > 1 ? 's' : ''} from{' '}
            <span className="text-diya font-semibold">{doneSummary.fromName}</span> cleanly onto
            this device.
          </p>
        </div>
        <button
          type="button"
          onClick={onCompleted}
          className="w-full min-h-[56px] rounded-2xl bg-diya hover:bg-diya-hover text-canvas font-bold text-base transition-colors duration-150 cursor-pointer"
        >
          দেখা শুরু করুন · Start Watching
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-surface-elevated border border-border-subtle px-4 py-3">
        <p className="text-xs text-moonstone">উৎস ডিভাইস · Source Device</p>
        <p className="text-base font-bold text-diya">
          {snapshot?.sourceDeviceName || 'Darshan Device'}
        </p>
      </div>

      {/* Global Master Toggles */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={toggleAllPlaylists}
          className="min-h-[52px] px-3.5 py-2.5 rounded-xl bg-surface-elevated hover:bg-surface-hover border border-border-subtle flex items-center justify-between gap-2 text-left transition-colors duration-150 cursor-pointer"
        >
          <span className="text-xs sm:text-sm font-semibold text-ivory">
            সব প্লেলিস্ট · Select All ({selectedCount}/{sourcePlaylists.length})
          </span>
          {allSelected ? (
            <CheckSquare className="w-5 h-5 text-diya shrink-0" />
          ) : (
            <Square className="w-5 h-5 text-moonstone shrink-0" />
          )}
        </button>

        <button
          type="button"
          onClick={toggleAllRecords}
          className="min-h-[52px] px-3.5 py-2.5 rounded-xl bg-surface-elevated hover:bg-surface-hover border border-border-subtle flex items-center justify-between gap-2 text-left transition-colors duration-150 cursor-pointer"
        >
          <span className="text-xs sm:text-sm font-semibold text-ivory">
            সব পর্ব ও সময় কপি · All Progress
          </span>
          <span
            className={`px-2.5 py-1 rounded-full text-xs font-bold shrink-0 ${
              allRecordsEnabled
                ? 'bg-peacock text-ivory'
                : 'bg-canvas text-moonstone border border-border-subtle'
            }`}
          >
            {allRecordsEnabled ? 'চালু · ON' : 'বন্ধ · OFF'}
          </span>
        </button>
      </div>

      {/* Per-Playlist Selection List */}
      <div className="space-y-2.5 max-h-[42vh] overflow-y-auto pr-1">
        {sourcePlaylists.map((pl) => {
          const st = selections[pl.id] || { selected: true, copyRecord: true };
          return (
            <div
              key={pl.id}
              className={`rounded-2xl border p-3.5 space-y-3 transition-colors duration-150 ${
                st.selected
                  ? 'bg-surface-elevated border-diya/50'
                  : 'bg-surface border-border-subtle opacity-65'
              }`}
            >
              <button
                type="button"
                onClick={() => toggleOnePlaylist(pl.id)}
                className="w-full flex items-start gap-3 text-left cursor-pointer"
              >
                <span
                  className={`mt-0.5 w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 ${
                    st.selected
                      ? 'bg-diya border-diya text-canvas'
                      : 'bg-canvas border-border-subtle text-transparent'
                  }`}
                >
                  <Check className="w-4 h-4 stroke-[3]" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-ivory line-clamp-2">{pl.title}</p>
                  <p className="text-xs text-moonstone mt-0.5 font-mono tabular-nums-strict">
                    {pl.episodeCount} episodes · Source at পর্ব {(pl.episodeIndex || 0) + 1} (
                    {formatTime(pl.seconds || 0)})
                  </p>
                </div>
              </button>

              {st.selected && (
                <div className="pt-2 border-t border-border-subtle/70 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-1.5 text-xs text-moonstone min-w-0">
                    <Clock className="w-3.5 h-3.5 text-peacock-bright shrink-0" />
                    <span className="truncate">
                      {st.copyRecord
                        ? `পর্ব ${(pl.episodeIndex || 0) + 1} (${formatTime(
                            pl.seconds || 0
                          )}) থেকে কপি হবে`
                        : 'পর্ব 1 (0:00) থেকে নতুন শুরু হবে'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleOneRecord(pl.id)}
                    className={`min-h-[36px] px-3 rounded-xl text-xs font-bold shrink-0 transition-colors duration-150 cursor-pointer ${
                      st.copyRecord
                        ? 'bg-peacock text-ivory'
                        : 'bg-canvas text-moonstone border border-border-subtle'
                    }`}
                  >
                    {st.copyRecord ? 'রেকর্ড কপি: ON' : 'রেকর্ড কপি: OFF'}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {errorMsg && (
        <div className="rounded-xl bg-red-950/60 border border-red-500/40 px-3.5 py-2.5 text-xs text-red-200 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Action Buttons */}
      <div className="flex items-center gap-2.5 pt-1">
        <button
          type="button"
          disabled={copying}
          onClick={onCancel}
          className="min-h-[54px] px-4 rounded-2xl bg-surface-elevated hover:bg-surface-hover text-moonstone font-semibold text-sm transition-colors duration-150 cursor-pointer"
        >
          বাতিল
        </button>
        <button
          type="button"
          disabled={copying || selectedCount === 0}
          onClick={handleCopySelected}
          className="flex-1 min-h-[54px] px-5 rounded-2xl bg-diya hover:bg-diya-hover disabled:opacity-40 text-canvas font-bold text-sm sm:text-base inline-flex items-center justify-center gap-2 transition-colors duration-150 cursor-pointer"
        >
          {copying ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" />
              <span className="truncate">{progressText || 'কপি হচ্ছে...'}</span>
            </>
          ) : (
            <>
              <Download className="w-5 h-5" />
              <span>কপি করুন · Copy Selected ({selectedCount})</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}