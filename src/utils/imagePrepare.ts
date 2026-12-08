const BLOCKED_INPUT_TYPES = new Set(['image/svg+xml', 'text/html', 'application/xhtml+xml']);
const IMAGE_FILENAME_REGEX = /\.(?:png|jpe?g|webp|gif|bmp|avif|heic|heif)$/i;

const MAX_PREVIEW_DIM = 1600;
const MIN_OCR_WIDTH = 1200;
const MAX_OCR_DIM = 1800;
const MAX_DATA_URL_CHARS = 3_200_000; // ~2.4 MB binary, comfortably under server limits

export interface PreparedOcrImage {
  /** Clean color image for UI thumbnail & multimodal Vision LLMs */
  previewDataUrl: string;
  /** High-contrast black-on-white image optimized for Tesseract OCR (auto-inverts dark mode screenshots) */
  ocrDataUrl: string;
  wasDarkMode: boolean;
}

export function isLikelyImageFile(file: File | Blob): boolean {
  const mime = (file.type || '').toLowerCase().trim();
  if (BLOCKED_INPUT_TYPES.has(mime)) return false;
  if (mime.startsWith('image/')) return true;
  if (!mime && 'name' in file && typeof file.name === 'string') {
    return IMAGE_FILENAME_REGEX.test(file.name);
  }
  return false;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () =>
      reject(
        new Error(
          'This file could not be decoded as an image. Please use a PNG, JPEG, or WebP screenshot.',
        ),
      );
    image.src = src;
  });
}

function encodeCanvasBounded(
  canvas: HTMLCanvasElement,
  preferPng: boolean,
): string {
  if (preferPng) {
    const png = canvas.toDataURL('image/png');
    if (png.length <= MAX_DATA_URL_CHARS) return png;
  }
  const highJpeg = canvas.toDataURL('image/jpeg', 0.92);
  if (highJpeg.length <= MAX_DATA_URL_CHARS) return highJpeg;
  return canvas.toDataURL('image/jpeg', 0.8);
}

/**
 * Produces both a clean preview image and a high-contrast black-on-white OCR image.
 * Dark-mode screenshots (WhatsApp/Slack/iMessage dark themes) are automatically inverted
 * and contrast-stretched so OCR reads small UI text accurately.
 */
async function buildPreparedPairFromDataUrl(rawDataUrl: string): Promise<PreparedOcrImage> {
  const img = await loadImageElement(rawDataUrl);
  const width = img.naturalWidth || img.width;
  const height = img.naturalHeight || img.height;

  if (!width || !height) {
    throw new Error('The image appears to be empty.');
  }

  // 1. Build clean color preview image (max 1600px)
  const previewScale = Math.min(1, MAX_PREVIEW_DIM / Math.max(width, height));
  const previewW = Math.max(1, Math.round(width * previewScale));
  const previewH = Math.max(1, Math.round(height * previewScale));

  const previewCanvas = document.createElement('canvas');
  previewCanvas.width = previewW;
  previewCanvas.height = previewH;
  const previewCtx = previewCanvas.getContext('2d');
  if (!previewCtx) {
    return { previewDataUrl: rawDataUrl, ocrDataUrl: rawDataUrl, wasDarkMode: false };
  }

  previewCtx.fillStyle = '#ffffff';
  previewCtx.fillRect(0, 0, previewW, previewH);
  previewCtx.imageSmoothingEnabled = true;
  previewCtx.imageSmoothingQuality = 'high';
  previewCtx.drawImage(img, 0, 0, previewW, previewH);
  const previewDataUrl = encodeCanvasBounded(previewCanvas, true);

  // 2. Build OCR-optimized canvas (upscale small mobile screenshots so text glyphs are crisp)
  let ocrScale = 1;
  const longest = Math.max(width, height);
  if (longest > MAX_OCR_DIM) {
    ocrScale = MAX_OCR_DIM / longest;
  } else if (width < MIN_OCR_WIDTH && longest < MAX_OCR_DIM) {
    ocrScale = Math.min(2, MIN_OCR_WIDTH / width, MAX_OCR_DIM / longest);
  }

  const ocrW = Math.max(1, Math.round(width * ocrScale));
  const ocrH = Math.max(1, Math.round(height * ocrScale));

  const ocrCanvas = document.createElement('canvas');
  ocrCanvas.width = ocrW;
  ocrCanvas.height = ocrH;
  const ocrCtx = ocrCanvas.getContext('2d', { willReadFrequently: true });
  if (!ocrCtx) {
    return { previewDataUrl, ocrDataUrl: previewDataUrl, wasDarkMode: false };
  }

  ocrCtx.fillStyle = '#ffffff';
  ocrCtx.fillRect(0, 0, ocrW, ocrH);
  ocrCtx.imageSmoothingEnabled = true;
  ocrCtx.imageSmoothingQuality = 'high';
  ocrCtx.drawImage(img, 0, 0, ocrW, ocrH);

  let wasDarkMode = false;
  try {
    const imageData = ocrCtx.getImageData(0, 0, ocrW, ocrH);
    const pixels = imageData.data;
    const totalPixels = ocrW * ocrH;

    // Measure average luminance & dynamic range
    let lumaSum = 0;
    const histogram = new Uint32Array(256);
    const lumaValues = new Uint8Array(totalPixels);

    for (let i = 0, p = 0; i < pixels.length; i += 4, p += 1) {
      const luma = Math.round(0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2]);
      lumaValues[p] = luma;
      lumaSum += luma;
      histogram[luma] += 1;
    }

    const avgLuma = lumaSum / Math.max(1, totalPixels);
    wasDarkMode = avgLuma < 122;

    // Find 2nd and 98th percentile bounds for gentle contrast stretch
    const lowTarget = Math.floor(totalPixels * 0.02);
    const highTarget = Math.floor(totalPixels * 0.98);
    let acc = 0;
    let pLow = 0;
    let pHigh = 255;
    for (let v = 0; v < 256; v++) {
      acc += histogram[v];
      if (acc >= lowTarget) {
        pLow = v;
        break;
      }
    }
    acc = 0;
    for (let v = 0; v < 256; v++) {
      acc += histogram[v];
      if (acc >= highTarget) {
        pHigh = v;
        break;
      }
    }

    const span = Math.max(24, pHigh - pLow);

    for (let i = 0, p = 0; i < pixels.length; i += 4, p += 1) {
      const raw = lumaValues[p];
      const stretched = Math.max(0, Math.min(255, Math.round(((raw - pLow) * 255) / span)));
      const finalVal = wasDarkMode ? 255 - stretched : stretched;
      pixels[i] = finalVal;
      pixels[i + 1] = finalVal;
      pixels[i + 2] = finalVal;
      pixels[i + 3] = 255;
    }

    ocrCtx.putImageData(imageData, 0, 0);
  } catch {
    // If canvas pixel access fails for any reason, fall back cleanly to preview image
    return { previewDataUrl, ocrDataUrl: previewDataUrl, wasDarkMode: false };
  }

  const ocrDataUrl = encodeCanvasBounded(ocrCanvas, true);
  return { previewDataUrl, ocrDataUrl, wasDarkMode };
}

/**
 * Reads an uploaded/pasted/dropped image File or Blob and prepares both a clean preview
 * and an OCR-optimized high-contrast image (auto-inverting dark-mode screenshots).
 */
export async function prepareImageFileForOcr(file: File | Blob): Promise<PreparedOcrImage> {
  const mime = (file.type || '').toLowerCase().trim();
  if (BLOCKED_INPUT_TYPES.has(mime)) {
    throw new Error('SVG files are not supported. Please upload a PNG, JPEG, or WebP screenshot.');
  }
  if (mime && !mime.startsWith('image/')) {
    throw new Error('Please choose a valid photo or screenshot (PNG, JPEG, or WebP).');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read the selected image.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.readAsDataURL(file);
  });

  return buildPreparedPairFromDataUrl(rawDataUrl);
}

/**
 * Prepares a captured camera data URL with the same dark-screen inversion & contrast boost.
 */
export async function prepareDataUrlForOcr(dataUrl: string): Promise<PreparedOcrImage> {
  return buildPreparedPairFromDataUrl(dataUrl);
}
