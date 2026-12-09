'use client';

import { useState, useEffect, useMemo } from 'react';
import {
  X,
  MonitorSmartphone,
  History,
  SlidersHorizontal,
  ChevronRight,
  ShieldCheck,
} from 'lucide-react';
import { getDeviceId } from '@/lib/storage';
import { subscribeToAllDevices } from '@/lib/deviceFleet';
import { formatTime } from '@/lib/youtube';
import DeviceControlPanel from '@/components/admin/DeviceControlPanel';
import TransferLogsView from '@/components/admin/TransferLogsView';
import PlaylistManager from '@/components/curator/PlaylistManager';

function formatLastSeen(ts, online) {
  if (online) return 'Online now';
  if (!ts) return 'Offline';
  const diffMin = Math.max(1, Math.floor((Date.now() - Number(ts)) / 60000));
  if (diffMin < 60) return `${diffMin}m ago`;
  const hrs = Math.floor(diffMin / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export default function AdminControlCenter({
  isOpen,
  onClose,
  playlists = [],
  activeSession,
  unfinishedEpisodes = [],
  onSelectEpisode,
  onStateChanged,
}) {
  const [tab, setTab] = useState('devices'); // 'devices' | 'logs' | 'local'
  const [devices, setDevices] = useState([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState(null);
  const [showArchived, setShowArchived] = useState(false);

  const thisDeviceId = useMemo(() => getDeviceId(), []);

  useEffect(() => {
    if (!isOpen) return;
    const unsub = subscribeToAllDevices((list) => {
      setDevices(list);
    });
    return () => unsub();
  }, [isOpen]);

  if (!isOpen) return null;

  // If user switched to "This Device" local curator tab, render existing PlaylistManager cleanly
  if (tab === 'local') {
    return (
      <PlaylistManager
        isOpen={true}
        onClose={() => setTab('devices')}
        playlists={playlists}
        activeSession={activeSession}
        unfinishedEpisodes={unfinishedEpisodes}
        onSelectEpisode={(playlistId, episodeIndex, videoId, seconds) => {
          onSelectEpisode(playlistId, episodeIndex, videoId, seconds);
          onClose();
        }}
        onStateChanged={onStateChanged}
      />
    );
  }

  const visibleDevices = devices.filter((d) =>
    showArchived ? true : !d.meta?.archived
  );
  const selectedDevice = devices.find((d) => d.deviceId === selectedDeviceId) || null;
  const archivedCount = devices.filter((d) => d.meta?.archived).length;

  return (
    <div className="fixed inset-0 z-50 darshan-surface-overlay flex items-center justify-center p-2 sm:p-5 overflow-y-auto">
      <div className="w-full max-w-3xl max-h-[92dvh] flex flex-col rounded-3xl bg-surface border border-border-subtle shadow-2xl overflow-hidden my-auto">
        {/* Header */}
        <div className="px-5 py-4 border-b border-border-subtle flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="w-10 h-10 rounded-xl bg-diya-muted/70 text-diya flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </span>
            <div>
              <h2 className="font-display text-lg sm:text-xl font-bold text-ivory">
                অ্যাডমিন কন্ট্রোল · Admin Control Center
              </h2>
              <p className="text-xs text-moonstone">
                Manage every Darshan device independently &amp; view transfer logs
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Admin Control Center"
            className="w-11 h-11 rounded-xl bg-surface-elevated hover:bg-surface-hover text-moonstone hover:text-ivory flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 3-Tab Navigation */}
        <div className="px-5 pt-4 pb-3 border-b border-border-subtle/70 shrink-0">
          <div className="grid grid-cols-3 gap-2 p-1 rounded-2xl bg-canvas border border-border-subtle">
            <button
              type="button"
              onClick={() => {
                setTab('devices');
                setSelectedDeviceId(null);
              }}
              className={`min-h-[44px] rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer ${
                tab === 'devices'
                  ? 'bg-diya text-canvas'
                  : 'text-moonstone hover:text-ivory'
              }`}
            >
              <MonitorSmartphone className="w-4 h-4" />
              <span>ডিভাইস ({visibleDevices.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setTab('logs')}
              className={`min-h-[44px] rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer ${
                tab === 'logs'
                  ? 'bg-peacock text-ivory'
                  : 'text-moonstone hover:text-ivory'
              }`}
            >
              <History className="w-4 h-4" />
              <span>কপি লগ · Logs</span>
            </button>

            <button
              type="button"
              onClick={() => setTab('local')}
              className="min-h-[44px] rounded-xl text-xs sm:text-sm font-semibold text-moonstone hover:text-ivory inline-flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer"
            >
              <SlidersHorizontal className="w-4 h-4" />
              <span>এই ডিভাইস</span>
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {tab === 'logs' ? (
            <TransferLogsView />
          ) : selectedDevice ? (
            <DeviceControlPanel
              device={selectedDevice}
              allDevices={devices}
              isThisDevice={selectedDevice.deviceId === thisDeviceId}
              onBack={() => setSelectedDeviceId(null)}
            />
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs text-moonstone">
                  Tap any device to rename or control its playlists, episode &amp; timeline live.
                </p>
                {archivedCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowArchived((v) => !v)}
                    className="text-xs text-diya hover:underline cursor-pointer shrink-0"
                  >
                    {showArchived ? 'Hide Archived' : `Show Archived (${archivedCount})`}
                  </button>
                )}
              </div>

              {visibleDevices.length === 0 ? (
                <div className="rounded-2xl bg-surface-elevated border border-border-subtle p-8 text-center text-sm text-moonstone">
                  No devices registered yet.
                </div>
              ) : (
                visibleDevices.map((d) => {
                  const m = d.meta || {};
                  const isSelf = d.deviceId === thisDeviceId;
                  return (
                    <button
                      key={d.deviceId}
                      type="button"
                      onClick={() => setSelectedDeviceId(d.deviceId)}
                      className="darshan-list-item w-full rounded-2xl bg-surface-elevated hover:bg-surface-hover border border-border-subtle p-4 flex items-center justify-between gap-3 text-left transition-colors duration-150 cursor-pointer"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                              m.online ? 'bg-emerald-400' : 'bg-moonstone/40'
                            }`}
                          />
                          <span className="font-display text-base font-bold text-ivory">
                            {m.name || `Device ${d.deviceId.slice(-4).toUpperCase()}`}
                          </span>
                          {isSelf && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-peacock/30 text-peacock-bright">
                              This Device
                            </span>
                          )}
                          {m.archived && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-canvas text-moonstone">
                              Archived
                            </span>
                          )}
                        </div>

                        <p className="text-xs text-moonstone truncate">
                          {m.activePlaylistTitle
                            ? `${m.activePlaylistTitle} · পর্ব ${(m.episodeIndex || 0) + 1} (${formatTime(
                                m.seconds || 0
                              )})`
                            : 'Welcome screen (0 playlists)'}
                        </p>

                        <p className="text-[11px] font-mono text-moonstone/80">
                          {m.deviceInfo || 'Device'} · {formatLastSeen(m.lastSeen, m.online)} ·{' '}
                          {d.playlists?.length || 0} playlist(s)
                        </p>
                      </div>

                      <ChevronRight className="w-5 h-5 text-moonstone shrink-0" />
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}