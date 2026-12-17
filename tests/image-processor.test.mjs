import test from 'node:test';
import assert from 'node:assert/strict';
import { fitDimensions, MAX_FILE_SIZE_BYTES, validateImageFile } from '../js/image-processor.js';

test('validateImageFile accepts JPG, JPEG, PNG, and WEBP files', () => {
  for (const [name, type] of [
    ['portrait.jpg', 'image/jpeg'],
    ['portrait.jpeg', 'image/jpeg'],
    ['portrait.png', 'image/png'],
    ['portrait.webp', 'image/webp'],
  ]) {
    const res = validateImageFile({ name, type, size: 1024 });
    assert.equal(res.valid, true);
  }
});

test('validateImageFile rejects unsupported, empty, and oversized files cleanly', () => {
  const txt = validateImageFile({ name: 'notes.txt', type: 'text/plain', size: 200 });
  assert.equal(txt.valid, false);
  assert.match(txt.error, /Unsupported file/);

  const empty = validateImageFile({ name: 'empty.png', type: 'image/png', size: 0 });
  assert.equal(empty.valid, false);
  assert.match(empty.error, /empty/);

  const huge = validateImageFile({
    name: 'huge.png',
    type: 'image/png',
    size: MAX_FILE_SIZE_BYTES + 10,
  });
  assert.equal(huge.valid, false);
  assert.match(huge.error, /exceeds/);
});

test('fitDimensions preserves aspect ratio while bounding max dimension', () => {
  const scaled = fitDimensions(4000, 3000, 1400);
  assert.equal(scaled.width, 1400);
  assert.equal(scaled.height, 1050);

  const untouched = fitDimensions(720, 960, 1400);
  assert.deepEqual(untouched, { width: 720, height: 960 });
});
