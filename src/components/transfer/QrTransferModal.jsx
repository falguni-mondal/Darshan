'use client';

import { useState, useEffect, useCallback } from 'react';
import dynamic from 'next/dynamic';
import { QRCodeSVG } from 'qrcode.react';
import {
  X,
  QrCode,
  ScanLine,
  Copy,
  Check,
  RefreshCw,
  Loader2,
  AlertCircle,
  ArrowRight,
} from 'lucide-react';
import { getAllPlaylistProgress } from '@/lib/storage';
import { createTransferSnapshot, readTransferSnapshot } from '@/lib/deviceFleet';
import SelectiveCopyView from '@/components/transfer/SelectiveCopyView';

// Lazy-load the camera scanner ONLY when the user opens the Scan tab
const CameraQrScanner = dynamic(
  () => import('@/components/transfer/CameraQrScanner'),
  {
    ssr: false,
    loading: () => (
      <div className="rounded-2xl bg-surface-elevated border border-border-subtle aspect-square max-w-[300px] mx-auto flex items-center justify-center text-moonstone text-sm">
        ক্যামেরা চালু হচ্ছে...
      </div>
    ),
  }
);

export default function QrTransferModal({
  isOpen,
  initialTab = 'share',
  playlists = [],
  onClose,
  onTransferComplete,
}) {
  const [tab, setTab] = useState(initialTab);
  const [shareState, setShareState] = useState({
    loading: false,
    code: '',
    count: 0,
    error: '',
  });
  const [copiedCode, setCopiedCode] = useState(false);

  const [manualCode, setManualCode] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [incomingSnapshot, setIncomingSnapshot] = useState(null);
  const [incomingMethod, setIncomingMethod] = useState('qr');

  const generateShareQr = useCallback(async () => {
    if (!playlists.length) {
      setShareState({
        loading: false,
        code: '',
        count: 0,
        error: 'এই ডিভাইসে এখনো কোনো প্লেলিস্ট নেই · No playlists on this device yet to share.',
      });
      return;
    }

    setShareState((s) => ({ ...s, loading: true, error: '' }));
    try {
      const res = await createTransferSnapshot({
        playlists,
        playlistProgress: getAllPlaylistProgress(),
      });
      setShareState({
        loading: false,
        code: res.code,
        count: res.count,
        error: '',
      });
    } catch (err) {
      setShareState({
        loading: false,
        code: '',
        count: 0,
        error: err?.message || 'Could not create QR code. Check internet connection.',
      });
    }
  }, [playlists]);

  useEffect(() => {
    if (!isOpen) return;
    setTab(initialTab);
    setIncomingSnapshot(null);
    setLookupError('');
    setManualCode('');
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (isOpen && tab === 'share' && !shareState.code && !shareState.loading) {
      generateShareQr();
    }
  }, [isOpen, tab, shareState.code, shareState.loading, generateShareQr]);

  async function handleLookup(rawValue, method) {
    setLookupLoading(true);
    setLookupError('');
    try {
      const snap = await readTransferSnapshot(rawValue);
      setIncomingMethod(method);
      setIncomingSnapshot(snap);
    } catch (err) {
      setLookupError(err?.message || 'Invalid or expired code.');
    } finally {
      setLookupLoading(false);
    }
  }

  function handleCopyCode() {
    if (!shareState.code || typeof navigator === 'undefined') return;
    navigator.clipboard?.writeText(shareState.code);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  }

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 darshan-surface-overlay flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="w-full max-w-lg rounded-3xl bg-surface border border-border-subtle shadow-2xl overflow-hidden my-auto">
        {/* Header */}
        <div className="px-5 py-4 border-b border-border-subtle flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-diya-muted/70 text-diya flex items-center justify-center">
              <QrCode className="w-5 h-5" />
            </span>
            <div>
              <h2 className="font-display text-lg font-bold text-ivory">
                QR শেয়ার ও স্ক্যান · Share &amp; Copy
              </h2>
              <p className="text-xs text-moonstone">Copy playlists &amp; progress between devices</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close QR Transfer"
            className="w-11 h-11 rounded-xl bg-surface-elevated hover:bg-surface-hover text-moonstone hover:text-ivory flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Show Selective Copy View once a QR or 6-digit code is resolved */}
          {incomingSnapshot ? (
            <SelectiveCopyView
              snapshot={incomingSnapshot}
              method={incomingMethod}
              onCancel={() => setIncomingSnapshot(null)}
              onCompleted={() => {
                onTransferComplete?.();
                onClose();
              }}
            />
          ) : (
            <>
              {/* 2-Tab Switcher */}
              <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-canvas border border-border-subtle">
                <button
                  type="button"
                  onClick={() => setTab('share')}
                  className={`min-h-[46px] rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors duration-150 cursor-pointer ${
                    tab === 'share'
                      ? 'bg-diya text-canvas'
                      : 'text-moonstone hover:text-ivory'
                  }`}
                >
                  <QrCode className="w-4 h-4" />
                  <span>শেয়ার · Show QR</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('scan')}
                  className={`min-h-[46px] rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors duration-150 cursor-pointer ${
                    tab === 'scan'
                      ? 'bg-peacock text-ivory'
                      : 'text-moonstone hover:text-ivory'
                  }`}
                >
                  <ScanLine className="w-4 h-4" />
                  <span>স্ক্যান · Scan QR</span>
                </button>
              </div>

              {tab === 'share' ? (
                <div className="space-y-4 text-center">
                  {shareState.loading ? (
                    <div className="py-12 flex flex-col items-center gap-3 text-moonstone">
                      <Loader2 className="w-8 h-8 animate-spin text-diya" />
                      <p className="text-sm">QR কোড তৈরি হচ্ছে...</p>
                    </div>
                  ) : shareState.error ? (
                    <div className="rounded-2xl bg-surface-elevated border border-border-subtle p-6 space-y-2">
                      <p className="text-sm text-ivory">{shareState.error}</p>
                    </div>
                  ) : shareState.code ? (
                    <>
                      <div className="inline-block p-4 rounded-2xl bg-white shadow-lg">
                        <QRCodeSVG
                          value={`darshan://t/${shareState.code}`}
                          size={210}
                          level="M"
                          bgColor="#FFFFFF"
                          fgColor="#0A0D14"
                        />
                      </div>

                      <div className="space-y-2">
                        <p className="text-xs text-moonstone">
                          অন্য ফোনে QR স্ক্যান করুন অথবা এই ৬-অক্ষরের কোড দিন ({shareState.count}{' '}
                          playlist{shareState.count > 1 ? 's' : ''})
                        </p>
                        <div className="inline-flex items-center gap-2 rounded-2xl bg-canvas border border-border-subtle px-4 py-2.5">
                          <span className="font-mono text-2xl font-bold tracking-[0.22em] text-diya">
                            {shareState.code}
                          </span>
                          <button
                            type="button"
                            onClick={handleCopyCode}
                            aria-label="Copy 6-digit code"
                            className="w-10 h-10 rounded-xl bg-surface-elevated hover:bg-surface-hover text-ivory flex items-center justify-center cursor-pointer"
                          >
                            {copiedCode ? (
                              <Check className="w-4 h-4 text-peacock-bright" />
                            ) : (
                              <Copy className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={generateShareQr}
                        className="inline-flex items-center gap-1.5 text-xs text-moonstone hover:text-ivory cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>নতুন QR তৈরি করুন · Regenerate Code (Valid 15 min)</span>
                      </button>
                    </>
                  ) : null}
                </div>
              ) : (
                <div className="space-y-4">
                  <CameraQrScanner onDetected={(raw) => handleLookup(raw, 'qr')} />

                  {/* 6-Digit Backup Code Form */}
                  <div className="pt-2 border-t border-border-subtle space-y-2">
                    <label
                      htmlFor="darshan-transfer-code"
                      className="block text-xs font-medium text-moonstone text-center"
                    >
                      অথবা ৬-অক্ষরের কোড লিখুন · Or enter 6-character code
                    </label>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (manualCode.trim()) handleLookup(manualCode, 'code');
                      }}
                      className="flex items-center gap-2"
                    >
                      <input
                        id="darshan-transfer-code"
                        type="text"
                        maxLength={6}
                        value={manualCode}
                        onChange={(e) => setManualCode(e.target.value.toUpperCase())}
                        placeholder="e.g. K7M4P2"
                        className="flex-1 min-h-[52px] px-4 rounded-xl bg-canvas border border-border-subtle focus:border-diya focus:outline-none font-mono text-lg tracking-[0.2em] text-center text-ivory uppercase"
                      />
                      <button
                        type="submit"
                        disabled={lookupLoading || manualCode.trim().length < 6}
                        className="min-h-[52px] px-5 rounded-xl bg-peacock hover:bg-peacock-bright disabled:opacity-40 text-ivory font-semibold text-sm inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        {lookupLoading ? (
                          <Loader2 className="w-5 h-5 animate-spin" />
                        ) : (
                          <>
                            <span>খুলুন</span>
                            <ArrowRight className="w-4 h-4" />
                          </>
                        )}
                      </button>
                    </form>
                  </div>

                  {lookupError && (
                    <div className="rounded-xl bg-red-950/60 border border-red-500/40 px-3.5 py-2.5 text-xs text-red-200 flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{lookupError}</span>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}