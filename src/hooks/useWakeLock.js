'use client';

import { useState, useEffect, useRef } from 'react';

export function useWakeLock(isActive) {
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const sentinelRef = useRef(null);

  useEffect(() => {
    let cancelled = false;

    async function requestLock() {
      if (!isActive || typeof navigator === 'undefined' || !('wakeLock' in navigator)) {
        return;
      }
      try {
        const sentinel = await navigator.wakeLock.request('screen');
        if (cancelled) {
          await sentinel.release();
          return;
        }
        sentinelRef.current = sentinel;
        setWakeLockActive(true);
        sentinel.addEventListener('release', () => {
          setWakeLockActive(false);
        });
      } catch {
        setWakeLockActive(false);
      }
    }

    async function releaseLock() {
      if (sentinelRef.current) {
        try {
          await sentinelRef.current.release();
        } catch {
          // Already released
        }
        sentinelRef.current = null;
      }
      setWakeLockActive(false);
    }

    if (isActive) {
      requestLock();
    } else {
      releaseLock();
    }

    function handleVisibility() {
      if (document.visibilityState === 'visible' && isActive) {
        requestLock();
      }
    }

    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      releaseLock();
    };
  }, [isActive]);

  return wakeLockActive;
}