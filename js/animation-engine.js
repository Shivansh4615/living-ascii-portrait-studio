/**
 * Unified requestAnimationFrame Rendering & Animation Engine.
 * Renders cached ASCII grids onto DPR-scaled HTML5 Canvas with smooth
 * cinematic reveal, breathing, hair flow, eye animation, shimmer/bloom,
 * cursor ripples, and cinematic face zoom.
 */

import { clamp } from './ascii-engine.js';
import {
  DEFAULT_ASSEMBLY_DURATION,
  computeAssemblyState,
  computeBlinkAmount,
  computeBreathingOffset,
  computeCursorDisplacement,
  computeEyeTransform,
  computeFinishingBloomBoost,
  computeHairOffset,
  computeRevealState,
  computeShimmerFactor,
  hexToRgb,
  resolveCellColor,
} from './effects.js';

export class AnimationEngine {
  constructor(canvas, interactionEngine, onStatusUpdate = null) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.interaction = interactionEngine;
    this.onStatusUpdate = onStatusUpdate;

    // Offscreen bloom buffer (drawn at 1/4 resolution for fast 60fps glow)
    this._bloomCanvas = document.createElement('canvas');
    this._bloomCtx = this._bloomCanvas.getContext('2d');

    this.grid = null;
    this.settings = {
      speed: 1.0,
      glowIntensity: 45,
      colorMode: 'cyan',
      tintColor: '#7dd3fc',
      bgColor: '#05070b',
      breathing: true,
      hair: true,
      eyes: true,
      shimmer: true,
      cursor: true,
      cinematicZoom: false,
      manualZoom: 1.0,
    };

    this._playing = true;
    this._tabHidden = document.hidden;
    this._rafId = null;
    this._lastTimestamp = 0;
    this._simTime = 0;
    this._revealProgress = 0;
    this._revealDuration = DEFAULT_ASSEMBLY_DURATION;
    this._assemblyScratch = { alpha: 0, flash: 0, dx: 0, dy: 0 };
    this._currentZoom = 1.0;

    // FPS & status reporting
    this._frameCount = 0;
    this._fpsAccumulator = 0;
    this._currentFps = 60;
    this._lastStatusEmit = 0;

    // Layout metrics
    this._dpr = 1;
    this._viewW = 800;
    this._viewH = 600;
    this._cellW = 8;
    this._cellH = 14;
    this._fontSize = 12;

    this._boundTick = this._tick.bind(this);
    this._boundVisibility = this._handleVisibilityChange.bind(this);
    document.addEventListener('visibilitychange', this._boundVisibility);
  }

  setGrid(grid, triggerReveal = true) {
    this.grid = grid;
    this._computeMetrics();
    if (triggerReveal) {
      this.replayReveal();
    } else if (!this._playing) {
      this.renderFrame(0);
    }
  }

  updateSettings(partial) {
    Object.assign(this.settings, partial);
    if (!this._playing) {
      this.renderFrame(0);
    }
  }

  play() {
    if (this._playing) return;
    this._playing = true;
    this._lastTimestamp = performance.now();
    this._scheduleLoop();
    this._emitStatus(true);
  }

  pause() {
    this._playing = false;
    if (this._rafId !== null) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    this._emitStatus(true);
  }

  isPlaying() {
    return this._playing;
  }

  replayReveal() {
    this._revealProgress = 0;
    this._simTime = 0;
    if (!this._playing) {
      this.play();
    }
  }

  resetView() {
    this.settings.cinematicZoom = false;
    this.settings.manualZoom = 1.0;
    this._currentZoom = 1.0;
    this._simTime = 0;
    this.interaction?.reset();
    if (!this._playing) {
      this.renderFrame(0);
    }
    this._emitStatus(true);
  }

  resize() {
    const rect = this.canvas.parentElement?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;

    this._dpr = clamp(window.devicePixelRatio || 1, 1, 2);
    this._viewW = Math.floor(rect.width);
    this._viewH = Math.floor(rect.height);

    this.canvas.width = Math.floor(this._viewW * this._dpr);
    this.canvas.height = Math.floor(this._viewH * this._dpr);

    this._bloomCanvas.width = Math.max(64, Math.floor(this._viewW * 0.28));
    this._bloomCanvas.height = Math.max(64, Math.floor(this._viewH * 0.28));

    this._computeMetrics();
    if (!this._playing && this.grid) {
      this.renderFrame(0);
    }
  }

  start() {
    this.resize();
    this._lastTimestamp = performance.now();
    this._scheduleLoop();
  }

  destroy() {
    this.pause();
    document.removeEventListener('visibilitychange', this._boundVisibility);
  }

  /**
   * Measure optimal monospace font size & cell dimensions to fit the current canvas cleanly.
   */
  _computeMetrics() {
    if (!this.grid) return;
    const padX = Math.max(24, this._viewW * 0.05);
    const padY = Math.max(24, this._viewH * 0.06);
    const availW = Math.max(120, this._viewW - padX * 2);
    const availH = Math.max(120, this._viewH - padY * 2);

    const charAspect = 0.56;
    const cellWByWidth = availW / this.grid.cols;
    const cellHByHeight = availH / this.grid.rows;
    const cellW = Math.min(cellWByWidth, cellHByHeight * charAspect);
    const cellH = cellW / charAspect;

    this._cellW = Math.max(2.5, cellW);
    this._cellH = Math.max(4.4, cellH);
    this._fontSize = Math.max(4.2, this._cellH * 0.96);
  }

  _handleVisibilityChange() {
    this._tabHidden = document.hidden;
    if (this._tabHidden) {
      if (this._rafId !== null) {
        cancelAnimationFrame(this._rafId);
        this._rafId = null;
      }
      this._emitStatus(true);
    } else if (this._playing) {
      this._lastTimestamp = performance.now();
      this._scheduleLoop();
    }
  }

  _scheduleLoop() {
    if (this._rafId === null && this._playing && !this._tabHidden) {
      this._rafId = requestAnimationFrame(this._boundTick);
    }
  }

  _tick(now) {
    this._rafId = null;
    if (!this._playing || this._tabHidden) return;

    const rawDt = Math.min(0.05, Math.max(0.001, (now - this._lastTimestamp) / 1000));
    this._lastTimestamp = now;

    this._frameCount += 1;
    this._fpsAccumulator += rawDt;
    if (this._fpsAccumulator >= 0.5) {
      this._currentFps = Math.round(this._frameCount / this._fpsAccumulator);
      this._frameCount = 0;
      this._fpsAccumulator = 0;
    }

    this.renderFrame(rawDt);

    if (now - this._lastStatusEmit > 250) {
      this._emitStatus(false);
      this._lastStatusEmit = now;
    }

    this._scheduleLoop();
  }

  renderFrame(dt) {
    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(this._dpr, 0, 0, this._dpr, 0, 0);

    // Clear background
    ctx.fillStyle = this.settings.bgColor || '#05070b';
    ctx.fillRect(0, 0, this._viewW, this._viewH);

    if (!this.grid) {
      ctx.restore();
      return;
    }

    const speed = this.settings.speed;
    this._simTime += dt * speed;
    if (this._revealProgress < 1) {
      this._revealProgress = Math.min(1, this._revealProgress + (dt * speed) / this._revealDuration);
    }

    this.interaction?.step(dt);

    // Target zoom combines manual zoom & optional cinematic face zoom
    const cinematicTarget = this.settings.cinematicZoom ? 1.28 : 1.0;
    const targetZoom = clamp(this.settings.manualZoom * cinematicTarget, 0.75, 2.0);
    this._currentZoom += (targetZoom - this._currentZoom) * Math.min(1, dt * 4.5 + (dt === 0 ? 1 : 0));

    this._drawGridToContext(ctx, this._viewW, this._viewH, this._cellW, this._cellH, this._fontSize, {
      zoom: this._currentZoom,
      animated: true,
    });

    // Fast 1/4-res phosphor bloom pass (enhanced briefly by finishing glow pulse)
    const glowAmount = clamp(this.settings.glowIntensity / 100, 0, 1);
    const finishingBloom = computeFinishingBloomBoost(this._revealProgress);
    if ((glowAmount > 0.02 || finishingBloom > 0.01) && this._bloomCanvas.width > 0 && this._bloomCanvas.height > 0) {
      const bCtx = this._bloomCtx;
      const bw = this._bloomCanvas.width;
      const bh = this._bloomCanvas.height;
      bCtx.clearRect(0, 0, bw, bh);
      bCtx.save();
      bCtx.filter = `blur(${(2 + glowAmount * 5 + finishingBloom * 4).toFixed(1)}px)`;
      bCtx.drawImage(this.canvas, 0, 0, bw, bh);
      bCtx.restore();

      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = clamp(0.22 + glowAmount * 0.48 + finishingBloom, 0, 0.92);
      ctx.drawImage(this._bloomCanvas, 0, 0, this._viewW, this._viewH);
      ctx.restore();
    }

    ctx.restore();
  }

  /**
   * Render a clean high-resolution snapshot onto an arbitrary offscreen canvas for PNG export.
   */
  renderExportSnapshot(targetCanvas, scale = 2, includeBg = true) {
    if (!this.grid) return;

    const exportCellW = Math.max(6, Math.round(this._cellW * scale));
    const exportCellH = Math.round(exportCellW / 0.56);
    const pad = Math.round(28 * scale);
    const w = Math.ceil(this.grid.cols * exportCellW + pad * 2);
    const h = Math.ceil(this.grid.rows * exportCellH + pad * 2);

    targetCanvas.width = w;
    targetCanvas.height = h;
    const eCtx = targetCanvas.getContext('2d');
    eCtx.clearRect(0, 0, w, h);

    if (includeBg) {
      eCtx.fillStyle = this.settings.bgColor || '#05070b';
      eCtx.fillRect(0, 0, w, h);
    }

    this._drawGridToContext(eCtx, w, h, exportCellW, exportCellH, exportCellH * 0.96, {
      zoom: 1,
      animated: false,
    });
  }

  _drawGridToContext(ctx, viewW, viewH, cellW, cellH, fontSize, { zoom, animated }) {
    const grid = this.grid;
    const { cols, rows, chars, luminance, colors, revealOrder, shimmerSeed, regions } = grid;

    const gridPixelW = cols * cellW;
    const gridPixelH = rows * cellH;
    const baseOriginX = (viewW - gridPixelW) * 0.5;
    const baseOriginY = (viewH - gridPixelH) * 0.5;

    // Anchor zoom gently around the detected face center
    const focusX = baseOriginX + regions.centerX * cellW;
    const focusY = baseOriginY + regions.faceCenterY * cellH;
    const stageCenterX = viewW * 0.5;
    const stageCenterY = viewH * 0.5;

    const pointerState = animated && this.settings.cursor ? this.interaction?.getPointerState() : null;
    const ripples = animated && this.settings.cursor ? this.interaction?.getRipples() : null;
    const pointerNorm = pointerState?.active
      ? {
          active: true,
          nx: (pointerState.x - focusX) / Math.max(1, viewW * 0.35),
          ny: (pointerState.y - focusY) / Math.max(1, viewH * 0.35),
        }
      : { active: false, nx: 0, ny: 0 };

    // Subtle interactive portrait parallax tilt
    const parallaxX = pointerNorm.active ? -pointerNorm.nx * 7 : 0;
    const parallaxY = pointerNorm.active ? -pointerNorm.ny * 5 : 0;

    ctx.save();
    ctx.translate(stageCenterX + parallaxX, stageCenterY + parallaxY);
    ctx.scale(zoom, zoom);
    // Lerp anchor smoothly from stage center toward face center as zoom increases
    const zoomBlend = clamp((zoom - 1.0) / 0.3, 0, 1);
    const anchorX = stageCenterX + (focusX - stageCenterX) * zoomBlend;
    const anchorY = stageCenterY + (focusY - stageCenterY) * zoomBlend;
    ctx.translate(-anchorX, -anchorY);

    ctx.font = `500 ${fontSize.toFixed(2)}px "JetBrains Mono", "Cascadia Code", Consolas, monospace`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';

    const tintRgb = hexToRgb(this.settings.tintColor);
    const blinkAmount = animated && this.settings.eyes ? computeBlinkAmount(this._simTime) : 0;
    const regionMask = regions.regionMask;
    const assembly = grid.assembly;
    const scratch = this._assemblyScratch;
    const settledWeight = animated ? clamp(this._revealProgress * 1.18, 0, 1) : 1;

    for (let y = 0; y < rows; y++) {
      const normY = y / Math.max(1, rows - 1);
      const basePy = baseOriginY + (y + 0.5) * cellH;

      for (let x = 0; x < cols; x++) {
        const i = y * cols + x;
        let ch = chars[i];
        if (ch === ' ') continue;

        const lum = luminance[i];
        let assemblyAlpha = 1;
        let assemblyFlash = 0;
        let dx = 0;
        let dy = 0;

        if (animated) {
          if (assembly) {
            computeAssemblyState(
              assembly.start[i],
              assembly.span[i],
              assembly.originDx[i],
              assembly.originDy[i],
              assembly.curveAmp[i],
              assembly.mode[i],
              assembly.emphasis[i],
              assembly.distNorm[i],
              this._revealProgress,
              scratch
            );
            assemblyAlpha = scratch.alpha;
            assemblyFlash = scratch.flash;
            dx = scratch.dx * cellW;
            dy = scratch.dy * cellH;
          } else {
            const reveal = computeRevealState(revealOrder[i], this._revealProgress);
            assemblyAlpha = reveal.alpha;
            assemblyFlash = reveal.flash;
          }
          if (assemblyAlpha <= 0.01) continue;
        }

        const basePx = baseOriginX + (x + 0.5) * cellW;
        let alphaScale = 1;
        let lumBoost = assemblyFlash;

        if (animated) {
          const regionCode = regionMask[i];

          if (this.settings.breathing) {
            const b = computeBreathingOffset(this._simTime, regionCode, normY, cellH);
            dx += b.dx * settledWeight;
            dy += b.dy * settledWeight;
          }

          if (this.settings.hair) {
            const h = computeHairOffset(this._simTime, x, y, regionCode, cellW);
            dx += h.dx * settledWeight;
            dy += h.dy * settledWeight;
          }

          if (this.settings.eyes) {
            const eye = computeEyeTransform(
              regionCode,
              x,
              y,
              regions.eyeDetection,
              blinkAmount,
              pointerNorm,
              cellW
            );
            dx += eye.dx * settledWeight;
            dy += eye.dy * settledWeight;
            alphaScale *= eye.alphaScale;
            if (eye.overrideChar && this._revealProgress >= 0.85) {
              ch = eye.overrideChar;
            }
          }

          if (this.settings.cursor) {
            const disp = computeCursorDisplacement(basePx, basePy, pointerState, ripples, cellW);
            dx += disp.dx;
            dy += disp.dy;
            lumBoost += disp.boost;
          }
        }

        const shimmer = animated
          ? computeShimmerFactor(this._simTime, x, y, shimmerSeed[i], lum, this.settings.shimmer)
          : 1;

        const rgb = resolveCellColor(
          this.settings.colorMode,
          tintRgb,
          colors,
          i,
          clamp(lum * shimmer, 0, 1),
          clamp(lumBoost, 0, 1)
        );

        const finalAlpha = clamp(assemblyAlpha * alphaScale * (0.38 + lum * 0.62 + lumBoost * 0.3), 0, 1);
        ctx.fillStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},${finalAlpha.toFixed(3)})`;
        ctx.fillText(ch, basePx + dx, basePy + dy);
      }
    }

    ctx.restore();
  }

  _emitStatus(force) {
    if (!this.onStatusUpdate) return;
    if (!force && !this.grid) return;

    let animLabel = 'Paused';
    if (this._tabHidden) {
      animLabel = 'Idle (Tab Inactive)';
    } else if (this._playing) {
      if (this._revealProgress < 0.995) {
        animLabel = `Assembling ${Math.round(this._revealProgress * 100)}%`;
      } else {
        animLabel = `Playing · ${this._currentFps} fps`;
      }
    }

    this.onStatusUpdate({
      playing: this._playing,
      fps: this._currentFps,
      revealProgress: this._revealProgress,
      animationLabel: animLabel,
    });
  }
}
