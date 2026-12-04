'use client';

import { useState, useEffect, useCallback } from 'react';
import { Lock, X, Delete, ShieldCheck } from 'lucide-react';

const EXPECTED_PIN = (process.env.NEXT_PUBLIC_CURATOR_PIN || '1080').trim();

export default function CuratorGate({ isOpen, onClose, onUnlocked }) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) {
      setPin('');
      setError('');
    }
  }, [isOpen]);

  const handleDigit = useCallback(
    (digit) => {
      setError('');
      setPin((prev) => {
        if (prev.length >= 4) return prev;
        const next = prev + digit;
        if (next.length === 4) {
          if (next === EXPECTED_PIN) {
            setTimeout(() => {
              onUnlocked();
            }, 120);
          } else {
            setTimeout(() => {
              setError('Incorrect PIN. Please try again.');
              setPin('');
            }, 180);
          }
        }
        return next;
      });
    },
    [onUnlocked]
  );

  const handleBackspace = useCallback(() => {
    setError('');
    setPin((prev) => prev.slice(0, -1));
  }, []);

  // Support keyboard number entry on desktop
  useEffect(() => {
    if (!isOpen) return;
    function onKeyDown(e) {
      if (e.key === 'Escape') {
        onClose();
      } else if (/^[0-9]$/.test(e.key)) {
        handleDigit(e.key);
      } else if (e.key === 'Backspace') {
        handleBackspace();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose, handleDigit, handleBackspace]);

  if (!isOpen) return null;

  const digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-canvas/85 backdrop-blur-md p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="curator-gate-title"
    >
      <div className="w-full max-w-sm rounded-3xl bg-surface border border-border-subtle p-6 shadow-2xl space-y-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-diya-muted/70 border border-diya/30 flex items-center justify-center text-diya shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="curator-gate-title"
                className="font-display text-xl font-bold text-ivory"
              >
                Curator Mode
              </h2>
              <p className="text-sm text-moonstone">
                Enter your 4-digit PIN to manage playlists
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close PIN modal"
            className="w-11 h-11 rounded-xl bg-surface-elevated hover:bg-surface-hover text-moonstone hover:text-ivory flex items-center justify-center transition-colors duration-200 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 4-dot PIN indicator */}
        <div className="flex flex-col items-center gap-2 py-2">
          <div className="flex items-center gap-4">
            {[0, 1, 2, 3].map((slot) => {
              const filled = pin.length > slot;
              return (
                <div
                  key={slot}
                  className={`w-4 h-4 rounded-full border-2 transition-colors duration-150 ${
                    filled
                      ? 'bg-diya border-diya'
                      : 'bg-surface-elevated border-border-subtle'
                  }`}
                />
              );
            })}
          </div>
          <div className="h-5 text-sm text-center">
            {error ? (
              <span className="text-red-400 font-medium">{error}</span>
            ) : (
              <span className="text-moonstone text-xs flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-peacock-bright" />
                Protected from accidental taps
              </span>
            )}
          </div>
        </div>

        {/* Touch-friendly 56px numeric keypad */}
        <div className="grid grid-cols-3 gap-3">
          {digits.map((num) => (
            <button
              key={num}
              type="button"
              onClick={() => handleDigit(num)}
              className="min-h-[56px] rounded-2xl bg-surface-elevated hover:bg-surface-hover active:bg-diya active:text-canvas border border-border-subtle font-mono text-xl font-semibold text-ivory transition-colors duration-150 cursor-pointer"
            >
              {num}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setPin('');
              setError('');
            }}
            className="min-h-[56px] rounded-2xl bg-surface-elevated hover:bg-surface-hover border border-border-subtle text-sm font-medium text-moonstone hover:text-ivory transition-colors duration-150 cursor-pointer"
          >
            Clear
          </button>
          <button
            type="button"
            onClick={() => handleDigit('0')}
            className="min-h-[56px] rounded-2xl bg-surface-elevated hover:bg-surface-hover active:bg-diya active:text-canvas border border-border-subtle font-mono text-xl font-semibold text-ivory transition-colors duration-150 cursor-pointer"
          >
            0
          </button>
          <button
            type="button"
            onClick={handleBackspace}
            aria-label="Delete last digit"
            className="min-h-[56px] rounded-2xl bg-surface-elevated hover:bg-surface-hover border border-border-subtle text-moonstone hover:text-ivory flex items-center justify-center transition-colors duration-150 cursor-pointer"
          >
            <Delete className="w-5 h-5" />
          </button>
        </div>
      </div>
    </div>
  );
}