# Automated & Browser QA Tests

## Running Automated Unit Tests

### JavaScript Core Tests (`node --test`)

Tests pure ASCII conversion logic (`rgbToLuminance`, `adjustLuminance`, `calculateGridDimensions`, `mapLuminanceToChar`, `buildAsciiGrid`, `analyzePortraitRegions`), visual effect math (`computeRevealState`, `computeHairOffset`, `computeEyeTransform`, `computeBlinkAmount`, `computeBreathingOffset`, `computeShimmerFactor`, `computeCursorDisplacement`, `resolveCellColor`), and file validation (`validateImageFile`, `fitDimensions`):

```bash
node --test tests/*.test.mjs
```

### Python CLI Preprocessor Tests (`unittest`)

Tests `python/process_image.py` across JPG, PNG, and WEBP inputs, all 4 palettes, aspect-ratio calculation, JSON export structure, and missing-file error handling:

```bash
python -m unittest discover -s tests -p "test_*.py" -v
```

## Browser QA Verification Scope

Verified in headless Google Chrome against a local HTTP server (`python -m http.server`):

1. Default studio portrait load (`720 × 960 px`), ASCII grid generation (`140 × 105 chars`), and Canvas pixel rendering.
2. Live switching across all 4 palettes (`standard`, `dense`, `minimal`, `blocks`), density, brightness, contrast, animation speed, glow intensity, and color profiles.
3. Playback controls (Play/Pause, Replay Reveal, Cinematic Zoom, Reset View) and all 6 living-effect toggles.
4. Mouse movement and click ripple interaction on the canvas.
5. Valid uploads (`JPG`, `PNG`, `WEBP`, and large `2800 × 3400` PNG) plus friendly error handling for invalid `.txt` uploads.
6. High-resolution PNG (`2x`) and ASCII `.txt` downloads.
7. Mobile responsive layout (`390 × 844`) with collapsible left and right drawers.
8. Zero browser console errors, zero uncaught exceptions, and zero failed network requests.
