/**
 * Pure ASCII Portrait Conversion Engine (no DOM dependencies).
 * Handles luminance calculation, brightness/contrast shaping, edge preservation,
 * aspect-ratio-correct grid sizing, palette mapping, and facial-region estimation.
 */

export const ASCII_PALETTES = {
  standard: {
    label: 'Standard',
    display: '@#S%?*+;:,. ',
    // Dark -> Bright ramp for dark canvas rendering
    ramp: ' .,:;+*?%S#@',
  },
  dense: {
    label: 'Dense',
    display: '$@B%8&WM#*oahkbdpq',
    ramp: ' qpdbkhao*#MW&8%B@$',
  },
  minimal: {
    label: 'Minimal',
    display: '.:-=+*#%@',
    ramp: ' .:-=+*#%@',
  },
  blocks: {
    label: 'Blocks',
    display: '░▒▓█',
    ramp: ' ░▒▓█',
  },
};

export const DEFAULT_CHAR_ASPECT = 0.56; // Monospace width / height ratio

/**
 * Clamp a number between min and max.
 */
export function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

/**
 * Compute Rec.709 perceptual luminance in [0, 255].
 */
export function rgbToLuminance(r, g, b) {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Apply brightness [-100, 100] and contrast [-100, 100] to a luminance value [0, 255].
 */
export function adjustLuminance(lum, brightness = 0, contrast = 0) {
  const b = clamp(brightness, -100, 100) * 1.4;
  const c = clamp(contrast, -99, 100) * 1.8;
  const factor = (259 * (c + 255)) / (255 * (259 - c));
  const adjusted = factor * (lum + b - 128) + 128;
  return clamp(adjusted, 0, 255);
}

/**
 * Compute ASCII grid dimensions (cols, rows) that preserve image proportions
 * given monospace cell width/height ratio.
 *
 * @param {number} imgWidth
 * @param {number} imgHeight
 * @param {number} targetCols
 * @param {number} charAspect - width / height of a single monospace cell (~0.55)
 * @returns {{ cols: number, rows: number }}
 */
export function calculateGridDimensions(
  imgWidth,
  imgHeight,
  targetCols = 140,
  charAspect = DEFAULT_CHAR_ASPECT
) {
  const safeW = Math.max(1, imgWidth);
  const safeH = Math.max(1, imgHeight);
  const cols = clamp(Math.round(targetCols), 24, 240);
  const aspect = safeH / safeW;
  const rows = clamp(Math.round(cols * aspect * charAspect), 16, 260);
  return { cols, rows };
}

/**
 * Map normalized luminance [0, 1] to a character from the selected palette ramp.
 */
export function mapLuminanceToChar(normLum, paletteKey = 'standard', invert = false) {
  const palette = ASCII_PALETTES[paletteKey] || ASCII_PALETTES.standard;
  const ramp = palette.ramp;
  const effective = invert ? 1 - clamp(normLum, 0, 1) : clamp(normLum, 0, 1);
  const index = Math.min(ramp.length - 1, Math.floor(effective * (ramp.length - 0.0001)));
  return ramp[index];
}

/**
 * Estimate portrait anatomical regions (face core, eye clusters, hair perimeter, torso)
 * so organic animations never randomly distort facial features.
 *
 * @param {Float32Array} lumGrid - normalized [0, 1] luminance values, length cols * rows
 * @param {Float32Array} edgeGrid - normalized [0, 1] edge magnitudes
 * @param {number} cols
 * @param {number} rows
 */
export function analyzePortraitRegions(lumGrid, edgeGrid, cols, rows) {
  const total = cols * rows;
  const regionMask = new Uint8Array(total); // 0=bg, 1=torso, 2=hair, 3=face, 4=leftEye, 5=rightEye

  // Estimate subject centroid and bounding box from active pixels above dark threshold
  let sumX = 0;
  let sumY = 0;
  let weightSum = 0;
  let minX = cols;
  let maxX = 0;
  let minY = rows;
  let maxY = 0;

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      const w = Math.max(0, lumGrid[i] - 0.09) + edgeGrid[i] * 0.45;
      if (w > 0.06) {
        sumX += x * w;
        sumY += y * w;
        weightSum += w;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const hasSubject = weightSum > cols * rows * 0.02;
  const subjW = hasSubject ? Math.max(cols * 0.25, maxX - minX + 1) : cols * 0.65;
  const subjH = hasSubject ? Math.max(rows * 0.35, maxY - minY + 1) : rows * 0.8;
  const cx = hasSubject ? sumX / weightSum : cols * 0.5;
  const faceCenterY = hasSubject ? minY + subjH * 0.40 : rows * 0.42;
  const faceRx = subjW * 0.29;
  const faceRy = subjH * 0.27;

  // Search for symmetric eye-pair dark/contrast pockets inside the upper face core
  const eyeBandMinY = Math.max(1, Math.floor(faceCenterY - faceRy * 0.35));
  const eyeBandMaxY = Math.min(rows - 2, Math.ceil(faceCenterY + faceRy * 0.08));
  const eyeBandMinX = Math.max(1, Math.floor(cx - faceRx * 0.78));
  const eyeBandMaxX = Math.min(cols - 2, Math.ceil(cx + faceRx * 0.78));

  let bestLeft = null;
  let bestRight = null;
  let bestLeftScore = -Infinity;
  let bestRightScore = -Infinity;

  for (let y = eyeBandMinY; y <= eyeBandMaxY; y++) {
    for (let x = eyeBandMinX; x <= eyeBandMaxX; x++) {
      const dx = x - cx;
      if (Math.abs(dx) < faceRx * 0.14 || Math.abs(dx) > faceRx * 0.72) continue;

      const idx = y * cols + x;
      // Eyes have crisp local contrast (edges) coupled with darker iris/pupil center
      const score = edgeGrid[idx] * 0.9 + (0.65 - lumGrid[idx]) * 0.55;
      if (dx < 0 && score > bestLeftScore) {
        bestLeftScore = score;
        bestLeft = { x, y };
      } else if (dx > 0 && score > bestRightScore) {
        bestRightScore = score;
        bestRight = { x, y };
      }
    }
  }

  let eyeDetection = {
    reliable: false,
    left: { x: cx - faceRx * 0.38, y: faceCenterY - faceRy * 0.12 },
    right: { x: cx + faceRx * 0.38, y: faceCenterY - faceRy * 0.12 },
    rx: Math.max(2, Math.round(faceRx * 0.22)),
    ry: Math.max(1.5, Math.round(faceRy * 0.13)),
  };

  if (bestLeft && bestRight) {
    const dyDiff = Math.abs(bestLeft.y - bestRight.y);
    const symmetryDist = Math.abs((cx - bestLeft.x) - (bestRight.x - cx));
    const eyeSpan = bestRight.x - bestLeft.x;
    const isBalanced =
      dyDiff <= Math.max(3, rows * 0.04) &&
      symmetryDist <= Math.max(4, cols * 0.06) &&
      eyeSpan >= faceRx * 0.4 &&
      bestLeftScore > 0.22 &&
      bestRightScore > 0.22;

    if (isBalanced) {
      eyeDetection = {
        reliable: true,
        left: bestLeft,
        right: bestRight,
        rx: Math.max(2, Math.round(eyeSpan * 0.16)),
        ry: Math.max(1.5, Math.round(eyeSpan * 0.095)),
      };
    }
  }

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      const lum = lumGrid[i];
      const edge = edgeGrid[i];

      if (lum < 0.06 && edge < 0.08) {
        regionMask[i] = 0;
        continue;
      }

      const ldx = (x - eyeDetection.left.x) / eyeDetection.rx;
      const ldy = (y - eyeDetection.left.y) / eyeDetection.ry;
      if (eyeDetection.reliable && ldx * ldx + ldy * ldy <= 1.0) {
        regionMask[i] = 4;
        continue;
      }

      const rdx = (x - eyeDetection.right.x) / eyeDetection.rx;
      const rdy = (y - eyeDetection.right.y) / eyeDetection.ry;
      if (eyeDetection.reliable && rdx * rdx + rdy * rdy <= 1.0) {
        regionMask[i] = 5;
        continue;
      }

      const fdx = (x - cx) / Math.max(1, faceRx * 0.92);
      const fdy = (y - faceCenterY) / Math.max(1, faceRy * 0.95);
      const faceNorm = fdx * fdx + fdy * fdy;

      if (faceNorm <= 0.72) {
        regionMask[i] = 3; // Protected inner facial core
      } else if (y > faceCenterY + faceRy * 0.98) {
        regionMask[i] = 1; // Neck / shoulders / torso
      } else if (faceNorm <= 2.35 && y <= faceCenterY + faceRy * 1.15) {
        regionMask[i] = 2; // Hair / outer head contour
      } else {
        regionMask[i] = 1;
      }
    }
  }

  return {
    centerX: cx,
    faceCenterY,
    faceRx,
    faceRy,
    eyeDetection,
    regionMask,
  };
}

/**
 * Convert raw RGBA pixel buffer (length = cols * rows * 4) into a structured
 * ASCII portrait grid with cached cell data for real-time Canvas animation.
 *
 * @param {Uint8ClampedArray|number[]} rgbaData
 * @param {number} cols
 * @param {number} rows
 * @param {object} options
 */
export function buildAsciiGrid(rgbaData, cols, rows, options = {}) {
  const {
    palette = 'standard',
    brightness = 0,
    contrast = 15,
    invert = false,
    detailBoost = 0.16,
  } = options;

  const total = cols * rows;
  if (!rgbaData || rgbaData.length < total * 4) {
    throw new Error(`Invalid pixel buffer: expected at least ${total * 4} bytes.`);
  }

  const rawLum = new Float32Array(total);
  const adjustedLum = new Float32Array(total);
  const edgeGrid = new Float32Array(total);
  const colors = new Uint8ClampedArray(total * 3);

  // Pass 1: perceptual luminance & adjusted brightness/contrast
  for (let i = 0; i < total; i++) {
    const p = i * 4;
    const r = rgbaData[p];
    const g = rgbaData[p + 1];
    const b = rgbaData[p + 2];
    const a = rgbaData[p + 3] / 255;

    colors[i * 3] = r;
    colors[i * 3 + 1] = g;
    colors[i * 3 + 2] = b;

    const lum = rgbToLuminance(r, g, b) * a;
    rawLum[i] = lum / 255;
    adjustedLum[i] = adjustLuminance(lum, brightness, contrast) / 255;
  }

  // Pass 2: lightweight Sobel-style gradient & subtle local contrast sharpening
  const finalLum = new Float32Array(total);
  for (let y = 0; y < rows; y++) {
    const ym1 = Math.max(0, y - 1);
    const yp1 = Math.min(rows - 1, y + 1);

    for (let x = 0; x < cols; x++) {
      const xm1 = Math.max(0, x - 1);
      const xp1 = Math.min(cols - 1, x + 1);

      const idx = y * cols + x;
      const gx = adjustedLum[y * cols + xp1] - adjustedLum[y * cols + xm1];
      const gy = adjustedLum[yp1 * cols + x] - adjustedLum[ym1 * cols + x];
      const edge = clamp(Math.sqrt(gx * gx + gy * gy) * 1.6, 0, 1);
      edgeGrid[idx] = edge;

      const avgNeighbor =
        (adjustedLum[ym1 * cols + x] +
          adjustedLum[yp1 * cols + x] +
          adjustedLum[y * cols + xm1] +
          adjustedLum[y * cols + xp1]) *
        0.25;

      const sharpened = adjustedLum[idx] + (adjustedLum[idx] - avgNeighbor) * detailBoost;
      finalLum[idx] = clamp(sharpened, 0, 1);
    }
  }

  const regions = analyzePortraitRegions(finalLum, edgeGrid, cols, rows);

  // Pass 3: character assignment & deterministic per-cell shimmer/reveal seeds
  const chars = new Array(total);
  const revealOrder = new Float32Array(total);
  const shimmerSeed = new Float32Array(total);
  const lines = new Array(rows);

  const cx = regions.centerX;
  const cy = regions.faceCenterY;
  const maxDist = Math.max(1, Math.hypot(cols * 0.6, rows * 0.6));

  for (let y = 0; y < rows; y++) {
    let rowStr = '';
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      const ch = mapLuminanceToChar(finalLum[i], palette, invert);
      chars[i] = ch;
      rowStr += ch;

      // Deterministic pseudo-random seed in [0, 1)
      const hash = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
      const rand = hash - Math.floor(hash);
      shimmerSeed[i] = rand;

      // Controlled cinematic reveal: center facial features & vertical scan + organic jitter
      const distNorm = Math.hypot(x - cx, y - cy) / maxDist;
      const verticalNorm = y / Math.max(1, rows - 1);
      revealOrder[i] = clamp(verticalNorm * 0.42 + distNorm * 0.36 + rand * 0.22, 0, 1);
    }
    lines[y] = rowStr;
  }

  return {
    cols,
    rows,
    chars,
    lines,
    luminance: finalLum,
    edges: edgeGrid,
    colors,
    revealOrder,
    shimmerSeed,
    regions,
    text: lines.join('\n'),
  };
}
