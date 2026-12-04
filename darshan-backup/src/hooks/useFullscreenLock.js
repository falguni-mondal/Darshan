'use client';

import { useState, useEffect, useCallback } from 'react';

export function useFullscreenLock(containerRef) {
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const [isCssFullscreen, setIsCssFullscreen] = useState(false);

  const isFullscreen = isNativeFullscreen || isCssFullscreen;

  useEffect(() => {
    function handleFsChange() {
      const fsEl =
        document.fullscreenElement ||
        document.webkitFullscreenElement ||
        null;
      const active = Boolean(fsEl);
      setIsNativeFullscreen(active);

      if (!active) {
        try {
          if (screen?.orientation?.unlock) {
            screen.orientation.unlock();
          }
        } catch {
          // Orientation unlock not supported on this device
        }
      }
    }

    document.addEventListener('fullscreenchange', handleFsChange);
    document.addEventListener('webkitfullscreenchange', handleFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFsChange);
      document.removeEventListener('webkitfullscreenchange', handleFsChange);
    };
  }, []);

  // Allow Escape key to exit CSS fallback fullscreen
  useEffect(() => {
    if (!isCssFullscreen) return;
    function onKeyDown(e) {
      if (e.key === 'Escape') {
        setIsCssFullscreen(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isCssFullscreen]);

  const enterFullscreen = useCallback(async () => {
    const el = containerRef?.current;
    if (!el) return;

    try {
      if (el.requestFullscreen) {
        await el.requestFullscreen();
      } else if (el.webkitRequestFullscreen) {
        await el.webkitRequestFullscreen();
      } else {
        setIsCssFullscreen(true);
        return;
      }

      // Request landscape orientation lock on mobile devices
      try {
        if (screen?.orientation?.lock) {
          await screen.orientation.lock('landscape');
        }
      } catch {
        // Desktop browsers and some iOS versions ignore orientation.lock safely
      }
    } catch {
      // Fallback to CSS full-viewport mode if native Fullscreen API is blocked
      setIsCssFullscreen(true);
    }
  }, [containerRef]);

  const exitFullscreen = useCallback(async () => {
    setIsCssFullscreen(false);
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      } else if (document.webkitFullscreenElement && document.webkitExitFullscreen) {
        await document.webkitExitFullscreen();
      }
    } catch {
      // Ignore if already exited
    }

    try {
      if (screen?.orientation?.unlock) {
        screen.orientation.unlock();
      }
    } catch {
      // Ignore unsupported unlock
    }
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (isFullscreen) {
      exitFullscreen();
    } else {
      enterFullscreen();
    }
  }, [isFullscreen, enterFullscreen, exitFullscreen]);

  return {
    isFullscreen,
    isCssFullscreen,
    enterFullscreen,
    exitFullscreen,
    toggleFullscreen,
  };
}