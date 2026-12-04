'use client';

import { useState, useRef } from 'react';
import { Lock } from 'lucide-react';

const UNLOCK_HOLD_MS = 2000;

export default function TouchShield({ isLocked, onUnlock }) {
  const [showHint, setShowHint] = useState(false);
  const [holdPct, setHoldPct] = useState(0);
  const startRef = useRef(null);
  const frameRef = useRef(null);
  const hintTimerRef = useRef(null);

  if (!isLocked) return null;

  function triggerHint() {
    setShowHint(true);
    if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
    hintTimerRef.current = setTimeout(() => setShowHint(false), 3000);
  }

  function startHold(e) {
    e.stopPropagation();
    triggerHint();
    startRef.current = performance.now();

    function step(now) {
      const elapsed = now - startRef.current;
      const pct = Math.min(100, (elapsed / UNLOCK_HOLD_MS) * 100);
      setHoldPct(pct);

      if (elapsed >= UNLOCK_HOLD_MS) {
        cancelHold();
        onUnlock();
        return;
      }
      frameRef.current = requestAnimationFrame(step);
    }

    frameRef.current = requestAnimationFrame(step);
  }

  function cancelHold() {
    if (frameRef.current) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }
    startRef.current = null;
    setHoldPct(0);
  }

  return (
    <div
      onClick={triggerHint}
      className="absolute inset-0 z-30 flex items-start justify-end p-4 bg-transparent"
      role="region"
      aria-label="Screen touch lock active"
    >
      <div className="flex flex-col items-end gap-2">
        <button
          type="button"
          onPointerDown={startHold}
          onPointerUp={cancelHold}
          onPointerLeave={cancelHold}
          onPointerCancel={cancelHold}
          onContextMenu={(e) => e.preventDefault()}
          className="relative overflow-hidden min-h-[56px] px-4 rounded-2xl bg-canvas/85 border border-diya/60 text-ivory inline-flex items-center gap-2.5 shadow-xl select-none cursor-pointer"
        >
          <span
            className="absolute inset-y-0 left-0 bg-diya/30 pointer-events-none"
            style={{ width: `${holdPct}%` }}
          />
          <Lock className="w-5 h-5 text-diya relative z-10" />
          <span className="text-sm font-semibold relative z-10">
            ২ সেকেন্ড ধরে রাখুন · Unlock
          </span>
        </button>

        {showHint && (
          <p className="rounded-xl bg-canvas/85 border border-border-subtle px-3 py-1.5 text-xs text-moonstone">
            স্ক্রিন লক করা আছে · Screen locked against accidental taps
          </p>
        )}
      </div>
    </div>
  );
}