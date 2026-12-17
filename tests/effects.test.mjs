import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeBlinkAmount,
  computeBreathingOffset,
  computeCursorDisplacement,
  computeEyeTransform,
  computeHairOffset,
  computeRevealState,
  computeShimmerFactor,
  resolveCellColor,
} from '../js/effects.js';

test('computeRevealState transitions smoothly from hidden to fully visible', () => {
  assert.deepEqual(computeRevealState(0.5, 0), { alpha: 0, flash: 0 });
  assert.deepEqual(computeRevealState(0.5, 1), { alpha: 1, flash: 0 });
  const mid = computeRevealState(0.4, 0.42);
  assert.ok(mid.alpha > 0 && mid.alpha <= 1);
  assert.ok(mid.flash >= 0);
});

test('computeHairOffset affects only hair region (code 2) and leaves face core (code 3) untouched', () => {
  const faceDelta = computeHairOffset(1.5, 20, 15, 3, 8);
  assert.deepEqual(faceDelta, { dx: 0, dy: 0 });

  const hairDelta = computeHairOffset(1.5, 20, 15, 2, 8);
  assert.ok(Math.abs(hairDelta.dx) > 0 || Math.abs(hairDelta.dy) > 0);
});

test('computeEyeTransform respects eyeDetection.reliable for gaze and blinks safely', () => {
  const eyeDetectionReliable = {
    reliable: true,
    left: { x: 16, y: 12 },
    right: { x: 24, y: 12 },
    rx: 3,
    ry: 2,
  };
  const eyeDetectionUnreliable = { ...eyeDetectionReliable, reliable: false };

  // Non-eye cell should never move
  const nonEye = computeEyeTransform(3, 20, 14, eyeDetectionReliable, 0.8, { active: true, nx: 1, ny: 0 }, 8);
  assert.deepEqual(nonEye, { dx: 0, dy: 0, alphaScale: 1, overrideChar: null });

  // Reliable gaze moves subtly toward pointer
  const gaze = computeEyeTransform(4, 16, 12, eyeDetectionReliable, 0, { active: true, nx: 1, ny: 0 }, 8);
  assert.ok(gaze.dx > 0);

  // Unreliable eye detection never moves eyes with cursor
  const noGaze = computeEyeTransform(4, 16, 12, eyeDetectionUnreliable, 0, { active: true, nx: 1, ny: 0 }, 8);
  assert.equal(noGaze.dx, 0);
  assert.equal(noGaze.dy, 0);

  // Blink at peak triggers eyelid glyph or alpha fade
  const blink = computeEyeTransform(4, 16, 12, eyeDetectionReliable, 0.9, { active: false, nx: 0, ny: 0 }, 8);
  assert.equal(blink.overrideChar, '-');
});

test('computeBlinkAmount stays 0 outside blink window and peaks inside it', () => {
  assert.equal(computeBlinkAmount(1.0), 0);
  assert.ok(computeBlinkAmount(3.69) > 0.8);
});

test('computeBreathingOffset and computeShimmerFactor stay bounded', () => {
  const b = computeBreathingOffset(1.0, 1, 0.9, 10);
  assert.ok(Math.abs(b.dy) <= 3);
  const s = computeShimmerFactor(2.0, 5, 5, 0.4, 0.7, true);
  assert.ok(s >= 0.7 && s <= 1.3);
  assert.equal(computeShimmerFactor(2.0, 5, 5, 0.4, 0.7, false), 1);
});

test('computeCursorDisplacement pushes nearby glyphs and ripples outward', () => {
  const disp = computeCursorDisplacement(120, 100, { active: true, x: 100, y: 100, vx: 0, vy: 0 }, [], 8);
  assert.ok(disp.dx > 0);
  assert.ok(disp.boost > 0);
});

test('resolveCellColor produces valid 0..255 RGB values for portrait and tint profiles', () => {
  const src = new Uint8ClampedArray([120, 180, 210]);
  const p = resolveCellColor('portrait', null, src, 0, 0.8, 0.1);
  assert.ok(p.r >= 0 && p.r <= 255 && p.g >= 0 && p.g <= 255 && p.b >= 0 && p.b <= 255);

  const c = resolveCellColor('cyan', null, null, 0, 0.6, 0);
  assert.ok(c.b >= c.r);
});
