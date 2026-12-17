import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ASCII_PALETTES,
  adjustLuminance,
  buildAsciiGrid,
  calculateGridDimensions,
  mapLuminanceToChar,
  rgbToLuminance,
} from '../js/ascii-engine.js';

test('rgbToLuminance computes Rec.709 perceptual luminance', () => {
  assert.equal(rgbToLuminance(0, 0, 0), 0);
  assert.equal(Math.round(rgbToLuminance(255, 255, 255)), 255);
  const greenLum = rgbToLuminance(0, 255, 0);
  const redLum = rgbToLuminance(255, 0, 0);
  const blueLum = rgbToLuminance(0, 0, 255);
  assert.ok(greenLum > redLum && redLum > blueLum);
});

test('adjustLuminance handles brightness, contrast, and clamping', () => {
  assert.equal(adjustLuminance(128, 0, 0), 128);
  assert.ok(adjustLuminance(100, 30, 0) > 100);
  assert.ok(adjustLuminance(100, -30, 0) < 100);
  assert.equal(adjustLuminance(250, 80, 50), 255);
  assert.equal(adjustLuminance(5, -80, 50), 0);
  assert.ok(adjustLuminance(200, 0, 40) > 200);
  assert.ok(adjustLuminance(50, 0, 40) < 50);
});

test('calculateGridDimensions preserves image proportions with monospace cell aspect', () => {
  const portrait = calculateGridDimensions(720, 960, 120, 0.56);
  assert.equal(portrait.cols, 120);
  assert.equal(portrait.rows, Math.round(120 * (960 / 720) * 0.56));

  const landscape = calculateGridDimensions(1920, 1080, 160, 0.56);
  assert.equal(landscape.cols, 160);
  assert.ok(landscape.rows < landscape.cols);

  const clampedMin = calculateGridDimensions(500, 500, 4, 0.56);
  assert.equal(clampedMin.cols, 24);
  assert.ok(clampedMin.rows >= 16);
});

test('mapLuminanceToChar supports all required palettes and invert polarity', () => {
  for (const key of Object.keys(ASCII_PALETTES)) {
    const ramp = ASCII_PALETTES[key].ramp;
    assert.equal(mapLuminanceToChar(0, key, false), ramp[0]);
    assert.equal(mapLuminanceToChar(1, key, false), ramp[ramp.length - 1]);
    assert.equal(mapLuminanceToChar(0, key, true), ramp[ramp.length - 1]);
    assert.equal(mapLuminanceToChar(1, key, true), ramp[0]);
  }
});

test('buildAsciiGrid generates accurate grid, text, and reliable eye region detection on synthetic portrait', () => {
  const cols = 40;
  const rows = 30;
  const rgba = new Uint8ClampedArray(cols * rows * 4);

  // Paint a bright centered face oval with two symmetric dark eyes against dark background
  const cx = 20;
  const cy = 14;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const idx = (y * cols + x) * 4;
      const faceDist = ((x - cx) / 10) ** 2 + ((y - cy) / 9) ** 2;
      let val = 8;
      if (faceDist <= 1.0) {
        val = 205;
      }
      // Symmetric dark eye pupils at (16, 12) and (24, 12)
      const leftEyeDist = (x - 16) ** 2 + (y - 12) ** 2;
      const rightEyeDist = (x - 24) ** 2 + (y - 12) ** 2;
      if (leftEyeDist <= 1.5 || rightEyeDist <= 1.5) {
        val = 18;
      }
      rgba[idx] = val;
      rgba[idx + 1] = val;
      rgba[idx + 2] = val;
      rgba[idx + 3] = 255;
    }
  }

  const grid = buildAsciiGrid(rgba, cols, rows, {
    palette: 'standard',
    brightness: 0,
    contrast: 15,
  });

  assert.equal(grid.cols, cols);
  assert.equal(grid.rows, rows);
  assert.equal(grid.lines.length, rows);
  assert.equal(grid.lines[0].length, cols);
  assert.equal(grid.chars.length, cols * rows);
  assert.equal(grid.regions.eyeDetection.reliable, true);

  // Background corner should be space, bright forehead should be dense glyph
  assert.equal(grid.chars[0], ' ');
  const foreheadIdx = 9 * cols + 20;
  assert.ok(['@', '#', 'S', '%'].includes(grid.chars[foreheadIdx]));

  // Blocks palette produces block glyphs
  const blocksGrid = buildAsciiGrid(rgba, cols, rows, { palette: 'blocks' });
  assert.ok(blocksGrid.text.includes('█'));

  // Pixel-to-ASCII Assembly metadata checks
  const asm = grid.assembly;
  assert.ok(asm);
  assert.equal(asm.start.length, cols * rows);
  assert.equal(asm.span.length, cols * rows);
  const modesSeen = new Set();
  for (let i = 0; i < cols * rows; i++) {
    assert.ok(asm.start[i] >= 0 && asm.start[i] <= 0.65);
    assert.ok(asm.start[i] + asm.span[i] <= 0.901);
    assert.ok(Math.hypot(asm.originDx[i], asm.originDy[i]) >= 3.0);
    modesSeen.add(asm.mode[i]);
  }
  assert.equal(modesSeen.size, 3);

  // Eye cells receive higher visual emphasis than background corner
  const eyeX = Math.round(grid.regions.eyeDetection.left.x);
  const eyeY = Math.round(grid.regions.eyeDetection.left.y);
  const eyeIdx = eyeY * cols + eyeX;
  assert.ok(asm.emphasis[eyeIdx] > asm.emphasis[0]);
});

test('buildAsciiGrid throws cleanly on invalid pixel buffer', () => {
  assert.throws(() => buildAsciiGrid(new Uint8ClampedArray(10), 20, 20), /Invalid pixel buffer/);
});
