/**
 * Image validation, safe decoding, aspect-preserving downscaling,
 * and pixel sampling for Living ASCII Portrait Studio.
 */

export const SUPPORTED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export const SUPPORTED_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'];
export const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB safeguard
export const MAX_WORKING_DIMENSION = 1400; // Prevent excessive memory usage on huge images

/**
 * Validate an uploaded File object before attempting to decode it.
 * @param {File} file
 * @returns {{ valid: boolean, error?: string }}
 */
export function validateImageFile(file) {
  if (!file) {
    return { valid: false, error: 'No file selected.' };
  }

  const name = (file.name || '').toLowerCase();
  const hasSupportedExt = SUPPORTED_EXTENSIONS.some((ext) => name.endsWith(ext));
  const hasSupportedMime = SUPPORTED_MIME_TYPES.has((file.type || '').toLowerCase());

  if (!hasSupportedExt && !hasSupportedMime) {
    return {
      valid: false,
      error: `Unsupported file "${file.name}". Please upload a JPG, JPEG, PNG, or WEBP portrait.`,
    };
  }

  if (typeof file.size === 'number' && file.size === 0) {
    return {
      valid: false,
      error: `The file "${file.name}" is empty (0 bytes).`,
    };
  }

  if (typeof file.size === 'number' && file.size > MAX_FILE_SIZE_BYTES) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
    return {
      valid: false,
      error: `File "${file.name}" is ${sizeMb} MB, which exceeds the 25 MB browser memory limit.`,
    };
  }

  return { valid: true };
}

/**
 * Compute target dimensions while preserving aspect ratio within maxDim.
 * @param {number} width
 * @param {number} height
 * @param {number} maxDim
 * @returns {{ width: number, height: number }}
 */
export function fitDimensions(width, height, maxDim = MAX_WORKING_DIMENSION) {
  if (width <= 0 || height <= 0) {
    return { width: 1, height: 1 };
  }
  const scale = Math.min(1, maxDim / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export class ImageProcessor {
  constructor() {
    this._sampleCanvas = document.createElement('canvas');
    this._sampleCtx = this._sampleCanvas.getContext('2d', { willReadFrequently: true });
    this._workingCanvas = document.createElement('canvas');
    this._workingCtx = this._workingCanvas.getContext('2d', { willReadFrequently: true });
    this._currentSource = null;
  }

  /**
   * Load an image from a File object via object URL (revoked immediately after load).
   * @param {File} file
   * @returns {Promise<{ canvas: HTMLCanvasElement, naturalWidth: number, naturalHeight: number, name: string }>}
   */
  async loadFromFile(file) {
    const check = validateImageFile(file);
    if (!check.valid) {
      throw new Error(check.error);
    }

    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await this._decodeImageUrl(objectUrl, file.name);
      return this._prepareWorkingSurface(img, file.name);
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  /**
   * Load an image from a local asset URL (e.g., default portrait).
   * @param {string} url
   * @param {string} label
   * @returns {Promise<{ canvas: HTMLCanvasElement, naturalWidth: number, naturalHeight: number, name: string }>}
   */
  async loadFromUrl(url, label = 'Default Portrait') {
    const img = await this._decodeImageUrl(url, label);
    return this._prepareWorkingSurface(img, label);
  }

  /**
   * Prepare a safe fallback procedural portrait if an external asset fails to load.
   * @returns {{ canvas: HTMLCanvasElement, naturalWidth: number, naturalHeight: number, name: string }}
   */
  createFallbackPortrait() {
    const w = 480;
    const h = 640;
    this._workingCanvas.width = w;
    this._workingCanvas.height = h;
    const ctx = this._workingCtx;

    ctx.fillStyle = '#0c0f15';
    ctx.fillRect(0, 0, w, h);

    const halo = ctx.createRadialGradient(w * 0.5, h * 0.42, 30, w * 0.5, h * 0.45, w * 0.52);
    halo.addColorStop(0, '#30394a');
    halo.addColorStop(1, '#090b10');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, w, h);

    // Sculpted silhouette fallback
    ctx.fillStyle = '#9aa6b8';
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.42, w * 0.22, h * 0.23, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#202633';
    ctx.beginPath();
    ctx.ellipse(w * 0.42, h * 0.39, 22, 11, 0, 0, Math.PI * 2);
    ctx.ellipse(w * 0.58, h * 0.39, 22, 11, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#eef2f7';
    ctx.beginPath();
    ctx.arc(w * 0.415, h * 0.388, 4, 0, Math.PI * 2);
    ctx.arc(w * 0.575, h * 0.388, 4, 0, Math.PI * 2);
    ctx.fill();

    this._currentSource = {
      canvas: this._workingCanvas,
      naturalWidth: w,
      naturalHeight: h,
      name: 'Procedural Fallback Portrait',
    };
    return this._currentSource;
  }

  /**
   * Sample the current working portrait down to exact ASCII grid dimensions (cols x rows).
   * Using high-quality browser interpolation in two steps preserves smooth facial gradients.
   * @param {number} cols
   * @param {number} rows
   * @returns {ImageData|null}
   */
  sampleGridPixels(cols, rows) {
    if (!this._currentSource) return null;

    const safeCols = Math.max(1, Math.round(cols));
    const safeRows = Math.max(1, Math.round(rows));

    this._sampleCanvas.width = safeCols;
    this._sampleCanvas.height = safeRows;

    const ctx = this._sampleCtx;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.clearRect(0, 0, safeCols, safeRows);
    ctx.drawImage(this._currentSource.canvas, 0, 0, safeCols, safeRows);

    return ctx.getImageData(0, 0, safeCols, safeRows);
  }

  getSourceMetadata() {
    if (!this._currentSource) return null;
    return {
      naturalWidth: this._currentSource.naturalWidth,
      naturalHeight: this._currentSource.naturalHeight,
      workingWidth: this._workingCanvas.width,
      workingHeight: this._workingCanvas.height,
      name: this._currentSource.name,
    };
  }

  dispose() {
    this._sampleCanvas.width = 0;
    this._sampleCanvas.height = 0;
    this._workingCanvas.width = 0;
    this._workingCanvas.height = 0;
    this._currentSource = null;
  }

  _decodeImageUrl(url, label) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        if (!img.naturalWidth || !img.naturalHeight) {
          reject(new Error(`Unable to read dimensions from "${label}".`));
          return;
        }
        resolve(img);
      };
      img.onerror = () => {
        reject(new Error(`Could not decode "${label}". The file may be corrupted or not a valid image.`));
      };
      img.src = url;
    });
  }

  _prepareWorkingSurface(img, name) {
    const naturalWidth = img.naturalWidth;
    const naturalHeight = img.naturalHeight;
    const fitted = fitDimensions(naturalWidth, naturalHeight, MAX_WORKING_DIMENSION);

    this._workingCanvas.width = fitted.width;
    this._workingCanvas.height = fitted.height;
    this._workingCtx.imageSmoothingEnabled = true;
    this._workingCtx.imageSmoothingQuality = 'high';
    this._workingCtx.clearRect(0, 0, fitted.width, fitted.height);
    this._workingCtx.drawImage(img, 0, 0, fitted.width, fitted.height);

    // Probe readback early so tainted canvas errors fail cleanly
    this._workingCtx.getImageData(0, 0, 1, 1);

    this._currentSource = {
      canvas: this._workingCanvas,
      naturalWidth,
      naturalHeight,
      name,
    };
    return this._currentSource;
  }
}
