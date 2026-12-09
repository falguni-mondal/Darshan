'use client';

import { useState, useEffect } from 'react';
import { QrCode, Hash, Send, ArrowRight, Clock, History } from 'lucide-react';
import { subscribeToTransferLogs } from '@/lib/deviceFleet';
import { formatTime } from '@/lib/youtube';

function formatLogDate(ts) {
  if (!ts) return '';
  try {
    return new Date(ts).toLocaleString(undefined, {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function MethodBadge({ method }) {
  if (method === 'admin-push') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-diya-muted/80 text-diya border border-diya/30">
        <Send className="w-3 h-3" />
        Admin Push
      </span>
    );
  }
  if (method === 'code') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-peacock/25 text-peacock-bright border border-peacock/40">
        <Hash className="w-3 h-3" />
        6-Digit Code
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-peacock/25 text-peacock-bright border border-peacock/40">
      <QrCode className="w-3 h-3" />
      QR Scan
    </span>
  );
}

export default function TransferLogsView() {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsub = subscribeToTransferLogs((rows) => {
      setLogs(rows);
      setLoading(false);
    }, 100);
    return () => unsub();
  }, []);

  if (loading) {
    return (
      <div className="py-12 text-center text-sm text-moonstone">
        লগ লোড হচ্ছে · Loading transfer logs...
      </div>
    );
  }

  if (logs.length === 0) {
    return (
      <div className="rounded-2xl bg-surface-elevated border border-border-subtle p-8 text-center space-y-2">
        <History className="w-8 h-8 text-moonstone mx-auto" />
        <p className="text-sm font-semibold text-ivory">
          এখনো কোনো কপি লগ নেই · No Transfer Logs Yet
        </p>
        <p className="text-xs text-moonstone max-w-sm mx-auto">
          Whenever any device copies playlists via QR code, 6-digit code, or Admin Push, a complete
          record will appear here automatically.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {logs.map((log) => (
        <div
          key={log.id}
          className="darshan-list-item rounded-2xl bg-surface-elevated border border-border-subtle p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <MethodBadge method={log.method} />
            <span className="text-xs font-mono text-moonstone">
              {formatLogDate(log.timestamp)}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-semibold text-ivory">{log.fromDeviceName || 'Unknown'}</span>
            <ArrowRight className="w-4 h-4 text-diya shrink-0" />
            <span className="font-semibold text-diya">{log.toDeviceName || 'Unknown'}</span>
          </div>

          {Array.isArray(log.copiedPlaylists) && log.copiedPlaylists.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-border-subtle/70">
              {log.copiedPlaylists.map((pl, idx) => (
                <div
                  key={`${log.id}_${pl.playlistId || idx}`}
                  className="flex flex-wrap items-center justify-between gap-2 text-xs bg-canvas/70 rounded-xl px-3 py-2"
                >
                  <span className="text-ivory font-medium truncate max-w-[260px] sm:max-w-sm">
                    {pl.playlistTitle || pl.playlistId}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 font-mono tabular-nums-strict ${
                      pl.copiedRecord ? 'text-peacock-bright' : 'text-moonstone'
                    }`}
                  >
                    <Clock className="w-3 h-3" />
                    {pl.copiedRecord
                      ? `পর্ব ${(Number(pl.episodeIndex) || 0) + 1} (${formatTime(pl.seconds || 0)})`
                      : 'Fresh Start (পর্ব 1 · 0:00)'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}