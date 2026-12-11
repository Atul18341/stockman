'use client';

import { useEffect, useRef, useState } from 'react';
import { Camera, Flashlight, FlashlightOff, X, AlertCircle, CheckCircle2 } from 'lucide-react';
import { playScanBeep } from '@/lib/scannerAudio';

const RETAIL_FORMATS = [
  'ean_13',
  'ean_8',
  'upc_a',
  'upc_e',
  'code_128',
  'code_39',
  'itf',
] as const;

const SCAN_INTERVAL_MS = 120;
const CLEAR_FRAMES_REQUIRED = 4; // ~480ms without the barcode in frame to unlock re-scan
const MIN_RESCAN_DELAY_MS = 700; // Extra guard against brief camera autofocus stutter

type DetectedCode = { rawValue: string; format?: string };
type DetectorInstance = {
  detect: (source: HTMLVideoElement | HTMLCanvasElement) => Promise<DetectedCode[]>;
};

type TorchCapabilities = MediaTrackCapabilities & { torch?: boolean };
type TorchConstraintSet = MediaTrackConstraintSet & { torch?: boolean };

type BarcodeScannerModalProps = {
  open: boolean;
  onClose: () => void;
  onScan: (code: string) => void;
  continuous?: boolean;
  title?: string;
  feedbackText?: string | null;
  feedbackTone?: 'success' | 'error';
};

let zxingPrepared = false;

async function createOfflineDetector(): Promise<DetectorInstance> {
  // Prefer native hardware-accelerated BarcodeDetector (Android Chrome) when it supports EAN-13
  const nativeCtor = (
    window as unknown as {
      BarcodeDetector?: {
        getSupportedFormats?: () => Promise<string[]>;
        new (opts: { formats: readonly string[] }): DetectorInstance;
      };
    }
  ).BarcodeDetector;

  if (nativeCtor) {
    try {
      const supported = (await nativeCtor.getSupportedFormats?.()) ?? [];
      const matching = RETAIL_FORMATS.filter((f) => supported.includes(f));
      if (matching.includes('ean_13')) {
        return new nativeCtor({ formats: matching });
      }
    } catch {
      // Fall through to WASM ponyfill
    }
  }

  // Fallback: ZXing-C++ WASM loaded from local /public/wasm/ (100% offline)
  const { BarcodeDetector, prepareZXingModule } = await import('barcode-detector/ponyfill');

  if (!zxingPrepared) {
    prepareZXingModule({
      overrides: {
        locateFile: (path: string, prefix: string) =>
          path.endsWith('.wasm') ? `/wasm/${path}` : prefix + path,
      },
    });
    zxingPrepared = true;
  }

  return new BarcodeDetector({ formats: [...RETAIL_FORMATS] });
}

export default function BarcodeScannerModal({
  open,
  onClose,
  onScan,
  continuous = false,
  title = 'Scan Barcode',
  feedbackText = null,
  feedbackTone = 'success',
}: BarcodeScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const onScanRef = useRef(onScan);
  const onCloseRef = useRef(onClose);

  onScanRef.current = onScan;
  onCloseRef.current = onClose;

  const [error, setError] = useState<string | null>(null);
  const [initializing, setInitializing] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [awaitingRemoval, setAwaitingRemoval] = useState(false);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    let stream: MediaStream | null = null;
    let timerId: number | null = null;
    let lockedCode: string | null = null;
    let missedFrames = 0;
    let lastScanTime = 0;

    setError(null);
    setInitializing(true);
    setTorchOn(false);
    setTorchSupported(false);
    setAwaitingRemoval(false);

    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError(
          'Camera access is unavailable. Make sure the app is opened over HTTPS (or localhost) in a supported browser.'
        );
        setInitializing(false);
        return;
      }

      try {
        const [detector, mediaStream] = await Promise.all([
          createOfflineDetector(),
          navigator.mediaDevices.getUserMedia({
            audio: false,
            video: {
              facingMode: { ideal: 'environment' },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
          }),
        ]);

        if (cancelled) {
          mediaStream.getTracks().forEach((t) => t.stop());
          return;
        }

        stream = mediaStream;
        const videoTrack = mediaStream.getVideoTracks()[0] ?? null;
        trackRef.current = videoTrack;

        if (videoTrack && typeof videoTrack.getCapabilities === 'function') {
          const caps = videoTrack.getCapabilities() as TorchCapabilities;
          if (caps.torch) {
            setTorchSupported(true);
          }
        }

        const videoEl = videoRef.current;
        if (!videoEl) return;

        videoEl.srcObject = mediaStream;
        await videoEl.play();
        setInitializing(false);

        const scanFrame = async () => {
          if (cancelled || !videoRef.current) return;

          if (videoRef.current.readyState >= 2) {
            try {
              const results = await detector.detect(videoRef.current);
              const raw = results[0]?.rawValue?.trim() ?? '';

              if (raw) {
                missedFrames = 0;

                // Trigger immediately for any new barcode; ignore while the same barcode stays in frame
                if (raw !== lockedCode) {
                  lockedCode = raw;
                  lastScanTime = Date.now();
                  playScanBeep(true);
                  onScanRef.current(raw);

                  if (!continuous) {
                    onCloseRef.current();
                    return;
                  }
                  setAwaitingRemoval(true);
                }
              } else if (lockedCode !== null) {
                missedFrames += 1;
                if (
                  missedFrames >= CLEAR_FRAMES_REQUIRED &&
                  Date.now() - lastScanTime >= MIN_RESCAN_DELAY_MS
                ) {
                  lockedCode = null;
                  missedFrames = 0;
                  setAwaitingRemoval(false);
                }
              }
            } catch {
              // Skip transient decode errors on blurry frames without unlocking prematurely
            }
          }

          if (!cancelled) {
            timerId = window.setTimeout(() => {
              void scanFrame();
            }, SCAN_INTERVAL_MS);
          }
        };

        void scanFrame();
      } catch (err) {
        if (cancelled) return;
        const message =
          err instanceof DOMException && err.name === 'NotAllowedError'
            ? 'Camera permission denied. Allow camera access in browser settings and retry.'
            : 'Unable to start camera scanner. Check that no other app is using the camera.';
        setError(message);
        setInitializing(false);
      }
    })();

    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
      trackRef.current = null;
    };
  }, [open, continuous]);

  const toggleTorch = async () => {
    const track = trackRef.current;
    if (!track || !torchSupported) return;

    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as TorchConstraintSet],
      });
      setTorchOn(next);
    } catch {
      // Ignore if device refuses torch toggle
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-slate-900 text-white rounded-2xl overflow-hidden shadow-2xl border border-slate-700">
        {/* Modal Header */}
        <div className="px-4 py-3 flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center gap-2 font-bold text-sm">
            <Camera className="w-4 h-4 text-emerald-400" />
            <span>{title}</span>
          </div>

          <div className="flex items-center gap-1.5">
            {torchSupported && (
              <button
                type="button"
                onClick={toggleTorch}
                className={`p-2 rounded-lg transition cursor-pointer ${
                  torchOn
                    ? 'bg-amber-400 text-slate-900'
                    : 'bg-slate-800 text-slate-300 hover:text-white'
                }`}
                title={torchOn ? 'Turn off flashlight' : 'Turn on flashlight'}
                aria-label="Toggle flashlight"
              >
                {torchOn ? (
                  <FlashlightOff className="w-4 h-4" />
                ) : (
                  <Flashlight className="w-4 h-4" />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg bg-slate-800 text-slate-300 hover:text-white transition cursor-pointer"
              aria-label="Close scanner"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Camera Viewfinder */}
        <div className="relative bg-black aspect-[4/3] w-full overflow-hidden">
          <video ref={videoRef} muted playsInline className="w-full h-full object-cover" />

          {/* Aim Guide Overlay */}
          {!error && (
            <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center gap-2">
              {continuous && awaitingRemoval && (
                <span className="px-2.5 py-1 rounded-full bg-amber-500/95 text-slate-950 text-[11px] font-extrabold shadow">
                  Move item away to scan same barcode again
                </span>
              )}
              <div
                className={`w-4/5 h-28 border-2 rounded-xl shadow-[0_0_0_9999px_rgba(0,0,0,0.45)] relative transition-colors ${
                  awaitingRemoval ? 'border-amber-400' : 'border-emerald-400/90'
                }`}
              >
                <div
                  className={`absolute inset-x-3 top-1/2 h-0.5 ${
                    awaitingRemoval ? 'bg-amber-400/80' : 'bg-red-500/80 animate-pulse'
                  }`}
                />
              </div>
            </div>
          )}

          {initializing && !error && (
            <div className="absolute inset-0 bg-slate-950/70 flex items-center justify-center text-xs font-bold text-slate-300">
              Starting camera...
            </div>
          )}

          {error && (
            <div className="absolute inset-0 bg-slate-950/90 flex flex-col items-center justify-center p-6 text-center gap-2">
              <AlertCircle className="w-8 h-8 text-red-400" />
              <p className="text-xs text-slate-200 leading-relaxed">{error}</p>
            </div>
          )}

          {/* Live Scan Result Banner */}
          {feedbackText && (
            <div
              className={`absolute bottom-3 inset-x-3 px-3 py-2 rounded-lg text-xs font-bold flex items-center gap-2 shadow-lg ${
                feedbackTone === 'success'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-red-600 text-white'
              }`}
            >
              {feedbackTone === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span className="truncate">{feedbackText}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 bg-slate-900 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
          <span>
            {continuous
              ? 'Continuous mode: move item away between repeat scans, tap Done when finished.'
              : 'Align the barcode lines inside the green box.'}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="ml-3 px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-white font-bold rounded-lg transition cursor-pointer shrink-0"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}