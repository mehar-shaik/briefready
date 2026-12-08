const DATA_URL_REGEX = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\r\n]+)$/;

export const MAX_IMAGE_DECODED_BYTES = 4.5 * 1024 * 1024; // 4.5 MB

export interface ValidatedImagePayload {
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  base64Data: string;
  approxBytes: number;
}

/**
 * Validates a base64 image data URL against a strict MIME allowlist (JPEG, PNG, WebP)
 * and bounded decoded byte limit. Blocks SVG, HTML, and oversized payloads.
 */
export function validateImageDataUrl(
  rawDataUrl: unknown,
): { ok: true; value: ValidatedImagePayload } | { ok: false; error: string } {
  if (typeof rawDataUrl !== 'string' || rawDataUrl.trim().length < 32) {
    return { ok: false, error: 'Please capture or upload a valid photo or screenshot.' };
  }

  const trimmed = rawDataUrl.trim();
  const match = DATA_URL_REGEX.exec(trimmed);
  if (!match) {
    return {
      ok: false,
      error: 'Unsupported image format. Please use a JPEG, PNG, or WebP photo or screenshot.',
    };
  }

  const rawMime = match[1].toLowerCase();
  const mimeType: ValidatedImagePayload['mimeType'] =
    rawMime === 'image/jpg' ? 'image/jpeg' : (rawMime as ValidatedImagePayload['mimeType']);
  const base64Data = match[2].replace(/\s+/g, '');

  if (base64Data.length < 16) {
    return { ok: false, error: 'The captured photo appears to be empty. Please try again.' };
  }

  const padding = base64Data.endsWith('==') ? 2 : base64Data.endsWith('=') ? 1 : 0;
  const approxBytes = Math.floor((base64Data.length * 3) / 4) - padding;

  if (approxBytes > MAX_IMAGE_DECODED_BYTES) {
    return {
      ok: false,
      error: 'Image is too large (max 4.5 MB). Try taking a closer photo or compressing it.',
    };
  }

  return {
    ok: true,
    value: { mimeType, base64Data, approxBytes },
  };
}
