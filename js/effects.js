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

export const DEFAULT_ASSEMBLY_DURATION = 7.2; // Seconds (target 6-8s window)

/**
 * Compute alpha [0, 1] and materialization glint [0, 1] for scalar reveal progress.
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
  const flash = alpha < 1 ? Math.sin(alpha * Math.PI) * 0.85 : 0;
  return { alpha, flash };
}

/**
 * Pixel-to-ASCII Assembly trajectory & finishing-glow calculator.
 * Mutates and returns `out` to avoid per-cell allocations inside rAF loops.
 *
 * @param {number} start - cell appearance time in [0, 1]
 * @param {number} span - cell travel duration in [0, 1]
 * @param {number} originDx - starting horizontal offset in cell units
 * @param {number} originDy - starting vertical offset in cell units
 * @param {number} curveAmp - perpendicular curved arc amplitude in cell units
 * @param {number} mode - 0 diagonal glide, 1 curved arc, 2 micro-orbital settle
 * @param {number} emphasis - facial detail emphasis in [0, 1]
 * @param {number} distNorm - normalized radial distance from face center
 * @param {number} progress - global assembly timeline progress in [0, 1]
 * @param {{ alpha: number, flash: number, dx: number, dy: number }} out
 */
export function computeAssemblyState(
  start,
  span,
  originDx,
  originDy,
  curveAmp,
  mode,
  emphasis,
  distNorm,
  progress,
  out = { alpha: 0, flash: 0, dx: 0, dy: 0 }
) {
  if (progress >= 1) {
    out.alpha = 1;
    out.flash = 0;
    out.dx = 0;
    out.dy = 0;
    return out;
  }

  if (progress <= start) {
    out.alpha = 0;
    out.flash = 0;
    out.dx = 0;
    out.dy = 0;
    return out;
  }

  const end = start + span;
  if (progress < end) {
    const u = clamp((progress - start) / Math.max(0.001, span), 0, 1);
    const smooth = u * u * (3 - 2 * u);
    const cubicOut = 1 - (1 - u) ** 3;
    const posEase = 0.35 * smooth + 0.65 * cubicOut;
    const rem = 1 - posEase;

    // Dim scattered arrival -> full clarity as character locks into target cell
    const dimFloor = 0.14 + emphasis * 0.14;
    out.alpha = clamp(dimFloor + (1 - dimFloor) * smooth, 0, 1);
    out.flash = Math.sin(u * Math.PI) * (0.22 + emphasis * 0.38);

    let dx = originDx * rem;
    let dy = originDy * rem;

    const len = Math.hypot(originDx, originDy) || 1;
    const px = -originDy / len;
    const py = originDx / len;

    if (mode === 1) {
      // Gentle curved trajectory bowing laterally before converging cleanly at u = 1
      const arc = curveAmp * Math.sin(u * Math.PI) * (1 - u * 0.35);
      dx += px * arc;
      dy += py * arc;
    } else if (mode === 2) {
      // Subtle positional micro-orbital adjustment settling into the grid cell
      const curl = curveAmp * 0.45 * Math.sin(u * Math.PI * 2.5) * (rem * rem);
      dx += px * curl;
      dy += py * curl;
    } else {
      // Short diagonal glide with gentle ease-in-out snap
      const diagPush = 0.12 * Math.sin(u * Math.PI) * rem;
      dx += originDx * diagPush;
      dy += originDy * diagPush;
    }

    out.dx = dx;
    out.dy = dy;
    return out;
  }

  // Settled in exact target cell (dx = 0, dy = 0)
  out.dx = 0;
  out.dy = 0;
  out.alpha = 1;

  // Between 0.90 and 1.0, sweep a subtle radial finishing glow across assembled face
  if (progress >= 0.9) {
    const finishU = clamp((progress - 0.9) / 0.1, 0, 1);
    const waveDist = Math.abs(distNorm - finishU * 1.15);
    const crest = Math.max(0, 1 - waveDist / 0.34) * Math.sin(finishU * Math.PI);
    out.flash = crest * (0.42 + emphasis * 0.36);
  } else {
    // Gentle lingering emphasis on facial contours right after landing
    const postAge = clamp((progress - end) / 0.25, 0, 1);
    out.flash = emphasis * 0.1 * (1 - postAge);
  }

  return out;
}

/**
 * Compute subtle global bloom boost [0, 0.3] during the finishing glow phase (0.90..1.0).
 */
export function computeFinishingBloomBoost(progress) {
  if (progress < 0.9 || progress >= 1) return 0;
  const u = (progress - 0.9) / 0.1;
  return Math.sin(u * Math.PI) * 0.28;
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
