'use client';

import { useEffect, useRef } from 'react';

type UseBarcodeScannerOptions = {
  enabled?: boolean;
  minLength?: number;
  maxKeystrokeGapMs?: number;
};

export function useBarcodeScanner(
  onScan: (code: string) => void,
  options: UseBarcodeScannerOptions = {}
) {
  const { enabled = true, minLength = 4, maxKeystrokeGapMs = 50 } = options;

  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  useEffect(() => {
    if (!enabled) return;

    let buffer = '';
    let lastKeyTime = 0;

    const handleKeyDown = (e: KeyboardEvent) => {
      // Do not intercept typing inside form controls unless explicitly opted in
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable) &&
        !target.dataset.allowGlobalScan
      ) {
        return;
      }

      if (e.ctrlKey || e.altKey || e.metaKey) return;

      const now = Date.now();
      if (now - lastKeyTime > maxKeystrokeGapMs) {
        buffer = '';
      }
      lastKeyTime = now;

      if (e.key === 'Enter') {
        const scanned = buffer.trim();
        buffer = '';
        if (scanned.length >= minLength) {
          e.preventDefault();
          onScanRef.current(scanned);
        }
        return;
      }

      if (e.key.length === 1) {
        buffer += e.key;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enabled, minLength, maxKeystrokeGapMs]);
}