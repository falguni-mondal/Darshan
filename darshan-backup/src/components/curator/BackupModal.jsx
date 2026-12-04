'use client';

import { useState, useEffect } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { X, Copy, Check, Download, Upload, QrCode } from 'lucide-react';
import { exportDarshanBackup, importDarshanBackup } from '@/lib/db';

export default function BackupModal({ isOpen, onClose, onRestored }) {
  const [backupJson, setBackupJson] = useState('');
  const [importText, setImportText] = useState('');
  const [copied, setCopied] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setStatusMessage('');
    setErrorMessage('');
    setImportText('');

    exportDarshanBackup()
      .then((data) => {
        setBackupJson(JSON.stringify(data));
      })
      .catch(() => {
        setErrorMessage('Could not generate backup data.');
      });
  }, [isOpen]);

  if (!isOpen) return null;

  const qrSafe = backupJson.length > 0 && backupJson.length <= 2200;

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(backupJson);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setErrorMessage('Clipboard copy blocked by browser. Use Download JSON instead.');
    }
  }

  function handleDownload() {
    const blob = new Blob([backupJson], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `darshan-backup-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function handleRestoreFromText(rawText) {
    setErrorMessage('');
    setStatusMessage('');
    try {
      const parsed = JSON.parse(rawText);
      await importDarshanBackup(parsed);
      setStatusMessage('Progress restored cleanly.');
      if (onRestored) onRestored();
    } catch (err) {
      setErrorMessage(err.message || 'Invalid backup JSON.');
    }
  }

  function handleFileUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      setImportText(text);
      handleRestoreFromText(text);
    };
    reader.readAsText(file);
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-canvas/90 backdrop-blur-md p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="backup-modal-title"
    >
      <div className="w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-3xl bg-surface border border-border-subtle p-6 space-y-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-peacock/20 border border-peacock/40 flex items-center justify-center text-peacock-bright">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <h2 id="backup-modal-title" className="font-display text-xl font-bold text-ivory">
                Backup &amp; Restore Progress
              </h2>
              <p className="text-xs text-moonstone">
                Transfer watch position, unfinished queue, and preferences
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close backup modal"
            className="w-11 h-11 rounded-xl bg-surface-elevated hover:bg-surface-hover text-moonstone hover:text-ivory flex items-center justify-center transition-colors duration-200 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Export Section */}
        <div className="rounded-2xl bg-surface-elevated border border-border-subtle p-4 space-y-4">
          <h3 className="font-display text-base font-semibold text-ivory">Export Current State</h3>
          {qrSafe ? (
            <div className="flex flex-col items-center gap-2 bg-ivory p-4 rounded-2xl w-fit mx-auto">
              <QRCodeSVG value={backupJson} size={180} bgColor="#F5EFE6" fgColor="#0A0D14" />
            </div>
          ) : (
            <p className="text-xs text-moonstone">
              Backup payload is larger than a standard QR code. Use Copy JSON or Download JSON below.
            </p>
          )}

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={handleCopy}
              className="flex-1 min-h-[48px] px-4 rounded-xl bg-surface hover:bg-surface-hover border border-border-subtle text-ivory text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors duration-200 cursor-pointer"
            >
              {copied ? <Check className="w-4 h-4 text-peacock-bright" /> : <Copy className="w-4 h-4" />}
              <span>{copied ? 'Copied JSON' : 'Copy JSON'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="flex-1 min-h-[48px] px-4 rounded-xl bg-diya hover:bg-diya-hover text-canvas text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors duration-200 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Download .json</span>
            </button>
          </div>
        </div>

        {/* Restore Section */}
        <div className="rounded-2xl bg-surface-elevated border border-border-subtle p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-base font-semibold text-ivory">Restore from Backup</h3>
            <label className="inline-flex items-center gap-1.5 text-xs font-medium text-diya hover:text-diya-hover cursor-pointer">
              <Upload className="w-4 h-4" />
              <span>Upload .json</span>
              <input type="file" accept="application/json" onChange={handleFileUpload} className="sr-only" />
            </label>
          </div>

          <textarea
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            rows={4}
            placeholder="Paste exported Darshan backup JSON here..."
            className="w-full rounded-xl bg-canvas border border-border-subtle p-3 font-mono text-xs text-ivory placeholder:text-moonstone/60 focus:border-diya focus:outline-none"
          />

          <button
            type="button"
            disabled={!importText.trim()}
            onClick={() => handleRestoreFromText(importText)}
            className="w-full min-h-[48px] rounded-xl bg-peacock hover:bg-peacock-bright disabled:opacity-40 text-ivory font-semibold text-sm transition-colors duration-200 cursor-pointer"
          >
            Restore Pasted Backup
          </button>

          {statusMessage && <p className="text-sm text-peacock-bright font-medium">{statusMessage}</p>}
          {errorMessage && <p className="text-sm text-red-400 font-medium">{errorMessage}</p>}
        </div>
      </div>
    </div>
  );
}