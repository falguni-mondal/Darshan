'use client';

import { useRef, useState } from 'react';
import { Scanner } from '@yudiel/react-qr-scanner';
import { CameraOff } from 'lucide-react';

export default function CameraQrScanner({ onDetected }) {
  const lockedRef = useRef(false);
  const [cameraError, setCameraError] = useState('');

  function handleScan(detectedCodes) {
    if (lockedRef.current || !Array.isArray(detectedCodes) || detectedCodes.length === 0) {
      return;
    }
    const raw = detectedCodes[0]?.rawValue;
    if (!raw) return;

    lockedRef.current = true;
    onDetected(raw);
  }

  function handleError(err) {
    const msg =
      err?.name === 'NotAllowedError'
        ? 'Camera permission was denied. Allow camera access or use the 6-digit code below.'
        : typeof window !== 'undefined' &&
          window.location.protocol !== 'https:' &&
          window.location.hostname !== 'localhost'
        ? 'Mobile browsers require HTTPS for live camera scanning. Use the 6-digit code below (or open your Vercel HTTPS link).'
        : 'Camera unavailable on this device. Use the 6-digit backup code below.';
    setCameraError(msg);
  }

  if (cameraError) {
    return (
      <div className="rounded-2xl bg-surface-elevated border border-border-subtle p-6 text-center space-y-3">
        <div className="w-12 h-12 rounded-2xl bg-diya-muted/60 text-diya flex items-center justify-center mx-auto">
          <CameraOff className="w-6 h-6" />
        </div>
        <p className="text-sm text-ivory font-medium">ক্যামেরা চালু করা যায়নি · Camera Unavailable</p>
        <p className="text-xs text-moonstone leading-relaxed max-w-sm mx-auto">{cameraError}</p>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-border-subtle bg-canvas aspect-square max-w-[300px] mx-auto relative">
      <Scanner
        onScan={handleScan}
        onError={handleError}
        formats={['qr_code']}
        scanDelay={350}
        components={{
          audio: false,
          finder: true,
          torch: true,
        }}
        styles={{
          container: { width: '100%', height: '100%' },
          video: { width: '100%', height: '100%', objectFit: 'cover' },
        }}
      />
    </div>
  );
}