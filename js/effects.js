/**
 * Living Portrait Visual Effects (pure, deterministic math helpers).
 * Handles color profiles, cinematic reveal, breathing, localized hair wave,
 * eye blinking & safe gaze tracking, shimmer modulation, and cursor ripple fields.
 */

import { clamp } from './ascii-engine.js';

export const COLOR_PROFILES = {
  cyan: { label: 'Cyber Cyan', hex: '#7dd3fc', secondaryHex: '#a78bfa' },
  ice: { label: 'Monochrome Ice', hex: '#e2e8f0', secondaryHex: '#94a3b8' },
  violet: { label: 'Ultraviolet', hex: '#c4b5fd', secondaryHex: '#38bdf8' },
  amber: { label: 'Amber Phosphor', hex: '#fcd34d', secondaryHex: '#fb923c' },
  portrait: { label: 'Original Portrait Tint', hex: '#f8fafc', secondaryHex: '#7dd3fc' },
  custom: { label: 'Custom Tint', hex: '#7dd3fc', secondaryHex: '#a78bfa' },
};

/**
 * Parse a #RRGGBB hex string into { r, g, b }.
 */
export function hexToRgb(hex) {
  const clean = (hex || '#7dd3fc').replace('#', '');
  if (clean.length !== 6) return { r: 125, g: 211, b: 252 };
  const num = Number.parseInt(clean, 16);
  if (Number.isNaN(num)) return { r: 125, g: 211, b: 252 };
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

/**
 * Resolve cell RGB color string/components given color profile and luminance.
 */
export function resolveCellColor(colorMode, customTintRgb, srcColors, cellIdx, lum, flash = 0) {
  if (colorMode === 'portrait' && srcColors) {
    const base = cellIdx * 3;
    const boost = 0.68 + lum * 0.55 + flash * 0.35;
    const r = clamp(Math.round(srcColors[base] * boost + 18 * lum), 0, 255);
    const g = clamp(Math.round(srcColors[base + 1] * boost + 18 * lum), 0, 255);
    const b = clamp(Math.round(srcColors[base + 2] * boost + 18 * lum), 0, 255);
    return { r, g, b };
  }

  const profile = COLOR_PROFILES[colorMode] || COLOR_PROFILES.cyan;
  const primary = colorMode === 'custom' && customTintRgb ? customTintRgb : hexToRgb(profile.hex);
  const secondary = hexToRgb(profile.secondaryHex);

  // Subtle shadow-to-highlight color grading for depth
  const mix = clamp(lum * 1.15, 0, 1);
  const r = clamp(Math.round(secondary.r * (1 - mix) * 0.55 + primary.r * (0.45 + 0.55 * mix) + 95 * flash), 0, 255);
  const g = clamp(Math.round(secondary.g * (1 - mix) * 0.55 + primary.g * (0.45 + 0.55 * mix) + 95 * flash), 0, 255);
  const b = clamp(Math.round(secondary.b * (1 - mix) * 0.55 + primary.b * (0.45 + 0.55 * mix) + 95 * flash), 0, 255);
  return { r, g, b };
}

/**
 * Compute alpha [0, 1] and materialization glint [0, 1] for cinematic reveal.
 */
export function computeRevealState(revealOrderVal, revealProgress) {
  if (revealProgress >= 1) {
    return { alpha: 1, flash: 0 };
  }
  if (revealProgress <= 0) {
    return { alpha: 0, flash: 0 };
  }

  const windowWidth = 0.18;
  const scaled = revealProgress * (1 + windowWidth);
  const delta = scaled - revealOrderVal;

  if (delta <= 0) {
    return { alpha: 0, flash: 0 };
  }

  const alpha = clamp(delta / windowWidth, 0, 1);
  // Smooth bell flash right as the glyph locks in
  const flash = alpha < 1 ? Math.sin(alpha * Math.PI) * 0.85 : 0;
  return { alpha, flash };
}

/**
 * Subtle periodic breathing displacement (never distorts face proportions).
 */
export function computeBreathingOffset(timeSec, regionCode, normY, cellSize) {
  const phase = Math.sin(timeSec * 1.55);
  const chestWeight = regionCode === 1 ? clamp((normY - 0.45) * 1.6, 0.25, 1.0) : 0.22;
  return {
    dx: Math.cos(timeSec * 0.78) * cellSize * 0.04 * chestWeight,
    dy: phase * cellSize * 0.24 * chestWeight,
  };
}

/**
 * Localized wave-like displacement restricted strictly to the hair contour (regionCode === 2).
 */
export function computeHairOffset(timeSec, x, y, regionCode, cellSize) {
  if (regionCode !== 2) {
    return { dx: 0, dy: 0 };
  }
  const waveA = Math.sin(y * 0.22 - timeSec * 2.1 + x * 0.05);
  const waveB = Math.cos(y * 0.11 + timeSec * 1.35);
  return {
    dx: (waveA * 0.26 + waveB * 0.1) * cellSize,
    dy: waveB * 0.09 * cellSize,
  };
}

/**
 * Compute natural blinking closure [0, 1] on a ~4.4s organic cycle.
 */
export function computeBlinkAmount(timeSec) {
  const cycle = 4.4;
  const t = timeSec % cycle;
  // Primary blink at 3.6s..3.78s
  if (t >= 3.6 && t <= 3.78) {
    const p = (t - 3.6) / 0.18;
    return Math.sin(p * Math.PI);
  }
  return 0;
}

/**
 * Safe eye animation: blinking + subtle gaze offset ONLY when facial-region detection is reliable.
 */
export function computeEyeTransform(
  regionCode,
  x,
  y,
  eyeDetection,
  blinkAmount,
  pointerNorm,
  cellSize
) {
  if (regionCode !== 4 && regionCode !== 5) {
    return { dx: 0, dy: 0, alphaScale: 1, overrideChar: null };
  }

  const eyeCenter = regionCode === 4 ? eyeDetection.left : eyeDetection.right;
  const relY = (y - eyeCenter.y) / Math.max(1, eyeDetection.ry);

  // Subtle gaze shift toward cursor only if detection is reliable
  let dx = 0;
  let dy = 0;
  if (eyeDetection.reliable && pointerNorm && pointerNorm.active) {
    dx = clamp(pointerNorm.nx, -1, 1) * cellSize * 0.16;
    dy = clamp(pointerNorm.ny, -1, 1) * cellSize * 0.1;
  }

  // Eyelid closure during blink
  if (blinkAmount > 0.15) {
    if (blinkAmount > 0.65 && Math.abs(relY) <= 0.35) {
      return { dx, dy: dy - relY * cellSize * 0.25, alphaScale: 0.9, overrideChar: '-' };
    }
    const openThreshold = 1.0 - blinkAmount * 0.92;
    if (Math.abs(relY) > openThreshold * 0.35) {
      return { dx, dy, alphaScale: clamp(1 - blinkAmount * 0.85, 0.15, 1), overrideChar: null };
    }
  }

  return { dx, dy, alphaScale: 1, overrideChar: null };
}

/**
 * Subtle brightness shimmer wave across portrait glyphs.
 */
export function computeShimmerFactor(timeSec, x, y, seed, lum, shimmerEnabled) {
  if (!shimmerEnabled) return 1;
  const wave = Math.sin(timeSec * 2.4 + seed * 6.283 + (x + y) * 0.08);
  // Keep darker background glyphs quiet; gently pulse midtones & highlights
  const strength = 0.05 + lum * 0.14;
  return 1 + wave * strength;
}

/**
 * Cursor displacement + expanding ripple ring influence at grid coordinate (px, py).
 */
export function computeCursorDisplacement(px, py, pointerState, ripples, cellSize) {
  let dx = 0;
  let dy = 0;
  let boost = 0;

  if (pointerState && pointerState.active) {
    const vx = px - pointerState.x;
    const vy = py - pointerState.y;
    const dist = Math.hypot(vx, vy);
    const radius = cellSize * 12;

    if (dist > 0.001 && dist < radius) {
      const falloff = (1 - dist / radius) ** 2;
      const push = falloff * cellSize * 0.85;
      dx += (vx / dist) * push + pointerState.vx * falloff * 0.18;
      dy += (vy / dist) * push + pointerState.vy * falloff * 0.18;
      boost += falloff * 0.35;
    }
  }

  if (ripples && ripples.length > 0) {
    for (let i = 0; i < ripples.length; i++) {
      const rp = ripples[i];
      const vx = px - rp.x;
      const vy = py - rp.y;
      const dist = Math.hypot(vx, vy);
      const band = Math.abs(dist - rp.radius);
      const bandWidth = cellSize * 4.5;

      if (dist > 0.001 && band < bandWidth) {
        const envelope = (1 - band / bandWidth) * rp.strength;
        const wave = Math.sin((1 - band / bandWidth) * Math.PI);
        dx += (vx / dist) * wave * envelope * cellSize * 0.9;
        dy += (vy / dist) * wave * envelope * cellSize * 0.9;
        boost += envelope * 0.45;
      }
    }
  }

  return { dx, dy, boost };
}
