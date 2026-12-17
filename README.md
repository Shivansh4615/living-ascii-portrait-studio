# Living ASCII Portrait Studio

An interactive, real-time web studio that converts human portraits into living, animated, interactive ASCII digital art on HTML5 Canvas—built with **HTML5**, **CSS3**, **Vanilla ES6+ JavaScript**, **HTML Canvas API**, and an optional **Python 3 (Pillow + NumPy)** CLI preprocessor.

## Features

- **Local Image-to-ASCII Engine**
  - Upload **JPG, JPEG, PNG, or WEBP** portraits via file picker or drag-and-drop (processed 100% locally in the browser; images are never uploaded to any server).
  - Preserves image proportions using monospace glyph aspect-ratio correction (`charAspect = 0.56`), Rec.709 perceptual luminance, brightness/contrast shaping, and local 4-neighbor detail sharpening.
  - Built-in synthetic studio demonstration portrait (`assets/default/sample-portrait.png`) plus a procedural fallback if opened without an HTTP server.
  - Supports 4 ASCII character palettes:
    - **Standard**: `@#S%?*+;:,. `
    - **Dense**: `$@B%8&WM#*oahkbdpq`
    - **Minimal**: `.:-=+*#%@`
    - **Blocks**: `░▒▓█`
- **Living Animation Engine (Unified `requestAnimationFrame` Loop)**
  - **Pixel-to-ASCII Assembly**: Starts on a dark empty canvas and introduces scattered, dim characters across dynamic spatial clusters and local density zones that glide along individual diagonal, curved, and micro-orbital trajectories (~7.2s) before sweeping a subtle finishing glow across the completed portrait.
  - **Breathing Motion**: Subtle sinusoidal chest/pose drift weighted to avoid facial distortion.
  - **Hair Wave Flow**: Localized multi-harmonic wave restricted to the outer hair/head contour.
  - **Eye Blink & Safe Gaze**: Natural periodic blinking and subtle cursor gaze tracking when symmetric eye detection is reliable.
  - **Character Shimmer & Phosphor Bloom**: Subtle luminance wave plus fast quarter-resolution offscreen bloom.
  - **Cinematic Face Zoom & Manual Zoom**: Smooth camera interpolation centered on the detected facial core.
  - **Tab Visibility Optimization**: Automatically pauses animation frames when the browser tab becomes hidden.
- **Interaction & Export Studio**
  - Pointer and touch interaction with smoothed cursor displacement, expanding ripple rings, and subtle parallax.
  - Color profiles (*Cyber Cyan*, *Monochrome Ice*, *Ultraviolet*, *Amber Phosphor*, *Original Portrait Tint*, and *Custom Tint*) plus adjustable canvas background.
  - Fullscreen preview mode, Play/Pause, Replay Reveal, Reset View, and Reset All Settings.
  - Export high-resolution **PNG** (`1x`, `2x`, `3x`, with or without dark backdrop), download **ASCII `.txt`**, or copy ASCII text to clipboard.
- **Responsive Dark Studio UI**
  - Obsidian and charcoal interface with cyan/violet accents, live status bar (render state, source dimensions, ASCII grid resolution, FPS/motion status), and collapsible side drawers on mobile/tablet screens.

## Project Structure

```text
living-ascii-portrait-studio/
├── index.html
├── styles.css
├── favicon.ico
├── js/
│   ├── app.js
│   ├── ascii-engine.js
│   ├── animation-engine.js
│   ├── interaction-engine.js
│   ├── image-processor.js
│   ├── effects.js
│   └── export.js
├── python/
│   └── process_image.py
├── assets/
│   └── default/
│       └── sample-portrait.png
├── tests/
│   ├── README.md
│   ├── ascii-engine.test.mjs
│   ├── effects.test.mjs
│   ├── image-processor.test.mjs
│   └── test_process_image.py
├── README.md
├── requirements.txt
└── .gitignore
```

## Quick Start (Web Studio)

Because the studio uses native ES modules (`<script type="module">`), serve the directory over a local HTTP server:

```bash
python -m http.server 8080
```

Then open `http://localhost:8080` in Chrome or Edge.

## Optional Python CLI Preprocessor

The optional Python script uses Pillow and NumPy to convert portrait images to aspect-corrected ASCII `.txt` or structured `.json` matrices from the terminal.

### Install Dependencies

```bash
python -m pip install -r requirements.txt
```

### Run CLI

```bash
# Output ASCII text to terminal
python python/process_image.py assets/default/sample-portrait.png --cols 120 --palette standard

# Save structured JSON matrix
python python/process_image.py assets/default/sample-portrait.png --cols 140 --palette dense --format json -o output.json
```

## Running Tests

### JavaScript Unit Tests (Node.js 20+)

```bash
node --test tests/*.test.mjs
```

### Python Unit Tests

```bash
python -m unittest discover -s tests -p "test_*.py" -v
```

## Known Limitations

- **ES Module Origin Requirement**: Opening `index.html` directly via `file://` may be restricted by browser CORS rules for ES modules and canvas pixel readback; use a local HTTP server (`python -m http.server 8080` or VS Code Live Server).
- **Heuristic Region Estimation**: Face and eye regions are estimated deterministically from luminance and local contrast without external ML/AI models. Heavily occluded, side-profile, or non-portrait images automatically fall back to safe non-gaze mode (`eyeDetection.reliable === false`) so facial features are never distorted.
- **Fullscreen Permissions**: Fullscreen toggle relies on browser user-gesture permissions and may be blocked in restricted embedded iframes.
