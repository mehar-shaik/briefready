import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Check, ImageUp, RefreshCw, RotateCcw, X } from 'lucide-react';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';

interface CameraCaptureModalProps {
  open: boolean;
  onClose: () => void;
  onCaptureDataUrl: (dataUrl: string) => void;
  onFallbackFileSelected: (file: File) => void;
}

const MAX_CAPTURE_DIM = 1600;

export function CameraCaptureModal({
  open,
  onClose,
  onCaptureDataUrl,
  onFallbackFileSelected,
}: CameraCaptureModalProps) {
  useBodyScrollLock(open);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraState, setCameraState] = useState<'starting' | 'ready' | 'error'>('starting');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [capturedPreview, setCapturedPreview] = useState<string | null>(null);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      stopStream();
      setCameraState('starting');
      setCameraError(null);

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        setCameraState('error');
        setCameraError(
          'Live camera preview is not available in this browser. Use your device camera or choose a photo below.',
        );
        return;
      }

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: mode },
              width: { ideal: 1600 },
              height: { ideal: 1200 },
            },
            audio: false,
          });
        } catch {
          // Retry without facingMode constraint for single-webcam desktops
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {
            // Autoplay promise handled gracefully
          });
        }
        setCameraState('ready');
      } catch (err) {
        const name = (err as { name?: string })?.name ?? '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setCameraError(
            'Camera access was denied. Allow camera permission in your browser, or pick a photo directly below.',
          );
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setCameraError(
            'No camera was detected on this device. You can still upload a screenshot or photo below.',
          );
        } else {
          setCameraError(
            'Could not open live camera preview here. Use your phone camera or upload a photo below.',
          );
        }
        setCameraState('error');
      }
    },
    [stopStream],
  );

  useEffect(() => {
    if (!open) {
      stopStream();
      setCapturedPreview(null);
      return;
    }

    if (!capturedPreview) {
      void startCamera(facingMode);
    }

    return () => {
      stopStream();
    };
  }, [open, facingMode, capturedPreview, startCamera, stopStream]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        stopStream();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, stopStream]);

  if (!open) return null;

  const handleCaptureFrame = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    const scale = Math.min(1, MAX_CAPTURE_DIM / Math.max(video.videoWidth, video.videoHeight));
    const width = Math.max(1, Math.round(video.videoWidth * scale));
    const height = Math.max(1, Math.round(video.videoHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    stopStream();
    setCapturedPreview(dataUrl);
  };

  const handleConfirmPhoto = () => {
    if (!capturedPreview) return;
    const chosen = capturedPreview;
    setCapturedPreview(null);
    stopStream();
    onClose();
    onCaptureDataUrl(chosen);
  };

  const handleRetake = () => {
    setCapturedPreview(null);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="camera-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          stopStream();
          onClose();
        }
      }}
    >
      <div className="w-full max-w-xl overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-hairline)] px-5 py-3.5">
          <div>
            <h2
              id="camera-modal-title"
              className="font-display text-sm font-bold text-[var(--ink-primary)]"
            >
              Take a photo of the client message
            </h2>
            <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
              Point at a phone screen, notebook, or printed brief — we will read the message text.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              stopStream();
              onClose();
            }}
            aria-label="Close camera"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-hairline)] text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-surface-hover)] hover:text-[var(--ink-primary)] shrink-0"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Camera Viewfinder / Preview Area */}
        <div className="relative aspect-[4/3] w-full overflow-hidden bg-[var(--bg-code)]">
          {capturedPreview ? (
            <img
              src={capturedPreview}
              alt="Captured client message preview"
              className="h-full w-full object-contain"
            />
          ) : cameraState === 'error' ? (
            <div className="flex h-full flex-col items-center justify-center px-6 text-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-full border border-[var(--border-code)] bg-[var(--bg-code-hover)] text-[var(--ink-code-muted)]">
                <Camera className="h-5 w-5" aria-hidden="true" />
              </div>
              <p className="mt-3 max-w-sm text-xs leading-relaxed text-[var(--ink-code)]">
                {cameraError}
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => nativeCameraInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)] whitespace-nowrap"
                >
                  <ImageUp className="h-3.5 w-3.5" aria-hidden="true" />
                  Open camera / pick photo
                </button>
                <button
                  type="button"
                  onClick={() => void startCamera(facingMode)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-code)] bg-[var(--bg-code-hover)] px-3.5 py-2 text-xs font-medium text-[var(--ink-code)] transition-colors hover:opacity-90 whitespace-nowrap"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Retry camera
                </button>
              </div>
            </div>
          ) : (
            <>
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                className="h-full w-full object-cover"
              />
              {cameraState === 'starting' && (
                <div className="absolute inset-0 flex items-center justify-center bg-[var(--bg-code)]/80 text-xs text-[var(--ink-code-muted)]">
                  Starting camera…
                </div>
              )}
              {/* Subtle architectural corner frame guides */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-6 rounded-lg border border-white/20"
              />
            </>
          )}
        </div>

        {/* Hidden native camera/photo fallback input for mobile OS camera */}
        <input
          ref={nativeCameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) {
              stopStream();
              onClose();
              onFallbackFileSelected(file);
            }
          }}
        />

        {/* Modal Footer Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] bg-[var(--bg-inset)] px-5 py-3.5">
          {capturedPreview ? (
            <>
              <button
                type="button"
                onClick={handleRetake}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-surface-hover)] whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
                Retake
              </button>
              <button
                type="button"
                onClick={handleConfirmPhoto}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)] whitespace-nowrap"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Read message from photo
              </button>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => nativeCameraInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-surface-hover)] hover:text-[var(--ink-primary)] whitespace-nowrap"
                >
                  <ImageUp className="h-3.5 w-3.5" aria-hidden="true" />
                  Upload photo
                </button>
                {cameraState === 'ready' && (
                  <button
                    type="button"
                    onClick={() =>
                      setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-surface-hover)] hover:text-[var(--ink-primary)] whitespace-nowrap"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    Flip
                  </button>
                )}
              </div>

              <button
                type="button"
                disabled={cameraState !== 'ready'}
                onClick={handleCaptureFrame}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
              >
                <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                Capture photo
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
