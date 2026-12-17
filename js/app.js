/**
 * Main Application Controller for Living ASCII Portrait Studio.
 * Coordinates image loading, debounced ASCII generation, UI state,
 * responsive drawers, fullscreen mode, and exports.
 */

import { buildAsciiGrid, calculateGridDimensions } from './ascii-engine.js';
import { AnimationEngine } from './animation-engine.js';
import { COLOR_PROFILES } from './effects.js';
import { copyPortraitText, exportPortraitPng, exportPortraitText } from './export.js';
import { ImageProcessor } from './image-processor.js';
import { InteractionEngine } from './interaction-engine.js';

const DEFAULT_PORTRAIT_URL = 'assets/default/sample-portrait.png';

const DEFAULT_SETTINGS = {
  palette: 'standard',
  density: 140,
  brightness: 0,
  contrast: 15,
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
  invert: false,
  cinematicZoom: false,
  manualZoom: 1.0,
  exportScale: 2,
  exportBg: true,
};

class LivingAsciiStudioApp {
  constructor() {
    this.settings = { ...DEFAULT_SETTINGS };
    this.currentGrid = null;
    this._rebuildTimer = null;
    this._alertTimer = null;
    this._dragCounter = 0;

    this._cacheElements();
    this.imageProcessor = new ImageProcessor();
    this.interactionEngine = new InteractionEngine(this.els.canvas);
    this.animationEngine = new AnimationEngine(
      this.els.canvas,
      this.interactionEngine,
      (status) => this._updateAnimationStatus(status)
    );

    this._bindEvents();
    this._syncControlsFromSettings();
    this._initResizeObserver();
    this._boot();
  }

  _cacheElements() {
    const $ = (id) => document.getElementById(id);
    this.els = {
      canvas: $('ascii-canvas'),
      canvasContainer: $('canvas-container'),
      canvasStage: $('canvas-stage'),
      dragOverlay: $('drag-overlay'),
      dropzone: $('dropzone'),
      fileInput: $('file-input'),

      // Topbar & drawers
      btnUploadTop: $('btn-upload-top'),
      btnResetTop: $('btn-reset-top'),
      btnExportTop: $('btn-export-top'),
      btnToggleLeft: $('btn-toggle-left'),
      btnToggleRight: $('btn-toggle-right'),
      btnCloseLeft: $('btn-close-left'),
      btnCloseRight: $('btn-close-right'),
      leftSidebar: $('left-sidebar'),
      rightPanel: $('right-panel'),
      drawerBackdrop: $('drawer-backdrop'),

      // Left controls
      btnUploadSidebar: $('btn-upload-sidebar'),
      btnLoadDefault: $('btn-load-default'),
      btnResetImage: $('btn-reset-image'),
      selectPalette: $('select-palette'),
      rangeDensity: $('range-density'),
      valDensity: $('val-density'),
      rangeBrightness: $('range-brightness'),
      valBrightness: $('val-brightness'),
      rangeContrast: $('range-contrast'),
      valContrast: $('val-contrast'),
      rangeSpeed: $('range-speed'),
      valSpeed: $('val-speed'),
      rangeGlow: $('range-glow'),
      valGlow: $('val-glow'),
      selectColorMode: $('select-color-mode'),
      inputTintColor: $('input-tint-color'),
      inputBgColor: $('input-bg-color'),

      // Stage toolbar
      btnPlayPause: $('btn-play-pause'),
      btnReplayReveal: $('btn-replay-reveal'),
      btnZoomToggle: $('btn-zoom-toggle'),
      btnResetAnimation: $('btn-reset-animation'),
      btnFullscreen: $('btn-fullscreen'),

      // Right panel
      btnPanelPlay: $('btn-panel-play'),
      btnPanelReveal: $('btn-panel-reveal'),
      btnPanelZoom: $('btn-panel-zoom'),
      btnPanelResetAnim: $('btn-panel-reset-anim'),
      rangeZoom: $('range-zoom'),
      valZoom: $('val-zoom'),
      toggleBreathing: $('toggle-breathing'),
      toggleHair: $('toggle-hair'),
      toggleEyes: $('toggle-eyes'),
      toggleShimmer: $('toggle-shimmer'),
      toggleCursor: $('toggle-cursor'),
      toggleInvert: $('toggle-invert'),
      selectExportScale: $('select-export-scale'),
      toggleExportBg: $('toggle-export-bg'),
      btnExportPng: $('btn-export-png'),
      btnExportTxt: $('btn-export-txt'),
      btnCopyTxt: $('btn-copy-txt'),
      btnResetAll: $('btn-reset-all'),

      // Alert & statusbar
      alertRegion: $('alert-region'),
      alertMessage: $('alert-message'),
      btnDismissAlert: $('btn-dismiss-alert'),
      statusDot: $('status-dot'),
      statusRendering: $('status-rendering'),
      statusImageDims: $('status-image-dims'),
      statusAsciiRes: $('status-ascii-res'),
      statusAnimation: $('status-animation'),
    };
  }

  async _boot() {
    this.animationEngine.start();
    await this.loadDefaultPortrait();
  }

  async loadDefaultPortrait() {
    this._setRenderStatus('Loading default portrait...', 'ready');
    try {
      await this.imageProcessor.loadFromUrl(DEFAULT_PORTRAIT_URL, 'Default Studio Portrait');
      this.rebuildAsciiGrid(true);
    } catch {
      // Safe procedural fallback if local file:// restrictions block readback
      this.imageProcessor.createFallbackPortrait();
      this.rebuildAsciiGrid(true);
      this.showMessage('Loaded built-in procedural fallback portrait.', 'info');
    }
  }

  async handleFile(file) {
    if (!file) return;
    this._setRenderStatus('Processing upload...', 'ready');
    try {
      const result = await this.imageProcessor.loadFromFile(file);
      this.rebuildAsciiGrid(true);
      this.showMessage(`Loaded "${result.name}" (${result.naturalWidth} × ${result.naturalHeight} px).`, 'success');
    } catch (err) {
      this._setRenderStatus('Upload rejected', 'error');
      this.showMessage(err.message || 'Unable to process the selected image.', 'error');
    }
  }

  rebuildAsciiGrid(triggerReveal = false) {
    const meta = this.imageProcessor.getSourceMetadata();
    if (!meta) return;

    const { cols, rows } = calculateGridDimensions(
      meta.workingWidth,
      meta.workingHeight,
      this.settings.density
    );

    const imageData = this.imageProcessor.sampleGridPixels(cols, rows);
    if (!imageData) return;

    this.currentGrid = buildAsciiGrid(imageData.data, cols, rows, {
      palette: this.settings.palette,
      brightness: this.settings.brightness,
      contrast: this.settings.contrast,
      invert: this.settings.invert,
    });

    this.animationEngine.updateSettings(this._extractEngineSettings());
    this.animationEngine.setGrid(this.currentGrid, triggerReveal);

    this.els.statusImageDims.textContent = `${meta.naturalWidth} × ${meta.naturalHeight} px`;
    this.els.statusAsciiRes.textContent = `${cols} × ${rows} chars`;
    this._setRenderStatus('Ready', 'ready');
  }

  _scheduleRebuild() {
    clearTimeout(this._rebuildTimer);
    this._setRenderStatus('Updating matrix...', 'ready');
    this._rebuildTimer = setTimeout(() => {
      this.rebuildAsciiGrid(false);
    }, 55);
  }

  _extractEngineSettings() {
    return {
      speed: this.settings.speed,
      glowIntensity: this.settings.glowIntensity,
      colorMode: this.settings.colorMode,
      tintColor: this.settings.tintColor,
      bgColor: this.settings.bgColor,
      breathing: this.settings.breathing,
      hair: this.settings.hair,
      eyes: this.settings.eyes,
      shimmer: this.settings.shimmer,
      cursor: this.settings.cursor,
      cinematicZoom: this.settings.cinematicZoom,
      manualZoom: this.settings.manualZoom,
    };
  }

  _pushEngineSettings() {
    this.animationEngine.updateSettings(this._extractEngineSettings());
  }

  _bindEvents() {
    const openPicker = () => this.els.fileInput.click();

    this.els.btnUploadTop.addEventListener('click', openPicker);
    this.els.btnUploadSidebar.addEventListener('click', (e) => {
      e.stopPropagation();
      openPicker();
    });

    this.els.dropzone.addEventListener('click', openPicker);
    this.els.dropzone.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openPicker();
      }
    });

    this.els.fileInput.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (file) {
        this.handleFile(file);
      }
      e.target.value = '';
    });

    // Drag & Drop (dropzone + canvas stage)
    this._bindDropTarget(this.els.dropzone, false);
    this._bindDropTarget(this.els.canvasContainer, true);

    // Default / Reset Image
    this.els.btnLoadDefault.addEventListener('click', () => this.loadDefaultPortrait());
    this.els.btnResetImage.addEventListener('click', () => this.loadDefaultPortrait());

    // ASCII Matrix Controls (debounced grid rebuild)
    this.els.selectPalette.addEventListener('change', (e) => {
      this.settings.palette = e.target.value;
      this.rebuildAsciiGrid(false);
    });

    this.els.rangeDensity.addEventListener('input', (e) => {
      this.settings.density = Number(e.target.value);
      this.els.valDensity.textContent = `${this.settings.density} cols`;
      this._scheduleRebuild();
    });

    this.els.rangeBrightness.addEventListener('input', (e) => {
      this.settings.brightness = Number(e.target.value);
      this.els.valBrightness.textContent = String(this.settings.brightness);
      this._scheduleRebuild();
    });

    this.els.rangeContrast.addEventListener('input', (e) => {
      this.settings.contrast = Number(e.target.value);
      this.els.valContrast.textContent = String(this.settings.contrast);
      this._scheduleRebuild();
    });

    this.els.toggleInvert.addEventListener('change', (e) => {
      this.settings.invert = e.target.checked;
      this.rebuildAsciiGrid(false);
    });

    // Live Visual & Color Controls (instant update without grid rebuild)
    this.els.rangeSpeed.addEventListener('input', (e) => {
      this.settings.speed = Number(e.target.value);
      this.els.valSpeed.textContent = `${this.settings.speed.toFixed(1)}x`;
      this._pushEngineSettings();
    });

    this.els.rangeGlow.addEventListener('input', (e) => {
      this.settings.glowIntensity = Number(e.target.value);
      this.els.valGlow.textContent = `${this.settings.glowIntensity}%`;
      this._pushEngineSettings();
    });

    this.els.selectColorMode.addEventListener('change', (e) => {
      this.settings.colorMode = e.target.value;
      const profile = COLOR_PROFILES[this.settings.colorMode];
      if (profile && this.settings.colorMode !== 'custom') {
        this.settings.tintColor = profile.hex;
        this.els.inputTintColor.value = profile.hex;
      }
      this._pushEngineSettings();
    });

    this.els.inputTintColor.addEventListener('input', (e) => {
      this.settings.tintColor = e.target.value;
      this.settings.colorMode = 'custom';
      this.els.selectColorMode.value = 'custom';
      this._pushEngineSettings();
    });

    this.els.inputBgColor.addEventListener('input', (e) => {
      this.settings.bgColor = e.target.value;
      this.els.canvasContainer.style.background = e.target.value;
      this._pushEngineSettings();
    });

    // Playback, Reveal, Zoom, Reset View, Fullscreen
    const togglePlay = () => {
      if (this.animationEngine.isPlaying()) {
        this.animationEngine.pause();
      } else {
        this.animationEngine.play();
      }
      this._syncPlaybackButtons();
    };
    this.els.btnPlayPause.addEventListener('click', togglePlay);
    this.els.btnPanelPlay.addEventListener('click', togglePlay);

    const replayReveal = () => {
      this.animationEngine.replayReveal();
      this._syncPlaybackButtons();
    };
    this.els.btnReplayReveal.addEventListener('click', replayReveal);
    this.els.btnPanelReveal.addEventListener('click', replayReveal);

    const toggleCinematicZoom = () => {
      this.settings.cinematicZoom = !this.settings.cinematicZoom;
      this._syncZoomButtons();
      this._pushEngineSettings();
    };
    this.els.btnZoomToggle.addEventListener('click', toggleCinematicZoom);
    this.els.btnPanelZoom.addEventListener('click', toggleCinematicZoom);

    this.els.rangeZoom.addEventListener('input', (e) => {
      this.settings.manualZoom = Number(e.target.value);
      this.els.valZoom.textContent = `${this.settings.manualZoom.toFixed(2)}x`;
      this._pushEngineSettings();
    });

    const resetView = () => {
      this.settings.cinematicZoom = false;
      this.settings.manualZoom = 1.0;
      this.els.rangeZoom.value = '1.00';
      this.els.valZoom.textContent = '1.00x';
      this.animationEngine.resetView();
      this._syncZoomButtons();
    };
    this.els.btnResetAnimation.addEventListener('click', resetView);
    this.els.btnPanelResetAnim.addEventListener('click', resetView);

    this.els.btnFullscreen.addEventListener('click', () => this._toggleFullscreen());
    document.addEventListener('fullscreenchange', () => {
      const isFs = Boolean(document.fullscreenElement);
      this.els.btnFullscreen.textContent = isFs ? 'Exit Fullscreen' : 'Fullscreen';
      this.els.btnFullscreen.classList.toggle('is-active', isFs);
      this.animationEngine.resize();
    });

    // Effect Toggles
    const bindToggle = (el, key) => {
      el.addEventListener('change', (e) => {
        this.settings[key] = e.target.checked;
        this._pushEngineSettings();
      });
    };
    bindToggle(this.els.toggleBreathing, 'breathing');
    bindToggle(this.els.toggleHair, 'hair');
    bindToggle(this.els.toggleEyes, 'eyes');
    bindToggle(this.els.toggleShimmer, 'shimmer');
    bindToggle(this.els.toggleCursor, 'cursor');

    // Exports
    this.els.selectExportScale.addEventListener('change', (e) => {
      this.settings.exportScale = Number(e.target.value);
    });
    this.els.toggleExportBg.addEventListener('change', (e) => {
      this.settings.exportBg = e.target.checked;
    });

    const doPngExport = async () => {
      try {
        const meta = this.imageProcessor.getSourceMetadata();
        const filename = await exportPortraitPng(
          this.animationEngine,
          this.settings.exportScale,
          this.settings.exportBg,
          meta?.name || 'portrait'
        );
        this.showMessage(`Exported PNG: ${filename}`, 'success');
      } catch (err) {
        this.showMessage(err.message || 'PNG export failed.', 'error');
      }
    };
    this.els.btnExportPng.addEventListener('click', doPngExport);
    this.els.btnExportTop.addEventListener('click', doPngExport);

    this.els.btnExportTxt.addEventListener('click', () => {
      try {
        const meta = this.imageProcessor.getSourceMetadata();
        const filename = exportPortraitText(this.currentGrid, meta?.name || 'portrait');
        this.showMessage(`Exported ASCII text: ${filename}`, 'success');
      } catch (err) {
        this.showMessage(err.message || 'ASCII text export failed.', 'error');
      }
    });

    this.els.btnCopyTxt.addEventListener('click', async () => {
      try {
        await copyPortraitText(this.currentGrid);
        this.showMessage('Copied ASCII portrait text to clipboard.', 'success');
      } catch (err) {
        this.showMessage(err.message || 'Could not copy ASCII text.', 'error');
      }
    });

    // Reset All Settings
    const resetAll = () => {
      this.settings = { ...DEFAULT_SETTINGS };
      this._syncControlsFromSettings();
      this.els.canvasContainer.style.background = this.settings.bgColor;
      this.animationEngine.resetView();
      this.rebuildAsciiGrid(true);
      this.showMessage('All studio settings restored to defaults.', 'info');
    };
    this.els.btnResetTop.addEventListener('click', resetAll);
    this.els.btnResetAll.addEventListener('click', resetAll);

    // Dismiss Alert
    this.els.btnDismissAlert.addEventListener('click', () => this.hideMessage());

    // Mobile / Tablet Responsive Drawers
    const closeDrawers = () => {
      this.els.leftSidebar.classList.remove('is-open');
      this.els.rightPanel.classList.remove('is-open');
      this.els.drawerBackdrop.hidden = true;
      this.els.btnToggleLeft.setAttribute('aria-expanded', 'false');
      this.els.btnToggleRight.setAttribute('aria-expanded', 'false');
    };
    this.els.btnToggleLeft.addEventListener('click', () => {
      const opening = !this.els.leftSidebar.classList.contains('is-open');
      closeDrawers();
      if (opening) {
        this.els.leftSidebar.classList.add('is-open');
        this.els.drawerBackdrop.hidden = false;
        this.els.btnToggleLeft.setAttribute('aria-expanded', 'true');
      }
    });
    this.els.btnToggleRight.addEventListener('click', () => {
      const opening = !this.els.rightPanel.classList.contains('is-open');
      closeDrawers();
      if (opening) {
        this.els.rightPanel.classList.add('is-open');
        this.els.drawerBackdrop.hidden = false;
        this.els.btnToggleRight.setAttribute('aria-expanded', 'true');
      }
    });
    this.els.btnCloseLeft.addEventListener('click', closeDrawers);
    this.els.btnCloseRight.addEventListener('click', closeDrawers);
    this.els.drawerBackdrop.addEventListener('click', closeDrawers);

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeDrawers();
    });

    window.addEventListener('beforeunload', () => this.destroy());
  }

  _bindDropTarget(target, useOverlay) {
    target.addEventListener('dragenter', (e) => {
      e.preventDefault();
      if (useOverlay) {
        this._dragCounter += 1;
        this.els.dragOverlay.hidden = false;
      } else {
        target.classList.add('is-dragover');
      }
    });

    target.addEventListener('dragover', (e) => {
      e.preventDefault();
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = 'copy';
      }
    });

    target.addEventListener('dragleave', (e) => {
      e.preventDefault();
      if (useOverlay) {
        this._dragCounter = Math.max(0, this._dragCounter - 1);
        if (this._dragCounter === 0) {
          this.els.dragOverlay.hidden = true;
        }
      } else {
        target.classList.remove('is-dragover');
      }
    });

    target.addEventListener('drop', (e) => {
      e.preventDefault();
      if (useOverlay) {
        this._dragCounter = 0;
        this.els.dragOverlay.hidden = true;
      } else {
        target.classList.remove('is-dragover');
      }
      const file = e.dataTransfer?.files?.[0];
      if (file) {
        this.handleFile(file);
      }
    });
  }

  _initResizeObserver() {
    if (typeof ResizeObserver !== 'undefined') {
      this._resizeObserver = new ResizeObserver(() => this.animationEngine.resize());
      this._resizeObserver.observe(this.els.canvasContainer);
    } else {
      window.addEventListener('resize', () => this.animationEngine.resize());
    }
  }

  _syncControlsFromSettings() {
    const s = this.settings;
    this.els.selectPalette.value = s.palette;
    this.els.rangeDensity.value = String(s.density);
    this.els.valDensity.textContent = `${s.density} cols`;
    this.els.rangeBrightness.value = String(s.brightness);
    this.els.valBrightness.textContent = String(s.brightness);
    this.els.rangeContrast.value = String(s.contrast);
    this.els.valContrast.textContent = String(s.contrast);
    this.els.rangeSpeed.value = String(s.speed);
    this.els.valSpeed.textContent = `${s.speed.toFixed(1)}x`;
    this.els.rangeGlow.value = String(s.glowIntensity);
    this.els.valGlow.textContent = `${s.glowIntensity}%`;
    this.els.selectColorMode.value = s.colorMode;
    this.els.inputTintColor.value = s.tintColor;
    this.els.inputBgColor.value = s.bgColor;
    this.els.rangeZoom.value = s.manualZoom.toFixed(2);
    this.els.valZoom.textContent = `${s.manualZoom.toFixed(2)}x`;
    this.els.toggleBreathing.checked = s.breathing;
    this.els.toggleHair.checked = s.hair;
    this.els.toggleEyes.checked = s.eyes;
    this.els.toggleShimmer.checked = s.shimmer;
    this.els.toggleCursor.checked = s.cursor;
    this.els.toggleInvert.checked = s.invert;
    this.els.selectExportScale.value = String(s.exportScale);
    this.els.toggleExportBg.checked = s.exportBg;
    this._syncPlaybackButtons();
    this._syncZoomButtons();
  }

  _syncPlaybackButtons() {
    const playing = this.animationEngine.isPlaying();
    const label = playing ? 'Pause' : 'Play';
    this.els.btnPlayPause.textContent = label;
    this.els.btnPanelPlay.textContent = label;
    this.els.btnPlayPause.classList.toggle('is-active', playing);
    this.els.statusDot.classList.toggle('is-paused', !playing);
  }

  _syncZoomButtons() {
    const active = this.settings.cinematicZoom;
    this.els.btnZoomToggle.textContent = active ? 'Zoom Out' : 'Zoom In';
    this.els.btnZoomToggle.classList.toggle('is-active', active);
    this.els.btnPanelZoom.textContent = active ? 'Reset Zoom' : 'Cinematic Zoom';
  }

  async _toggleFullscreen() {
    try {
      if (!document.fullscreenElement) {
        await this.els.canvasStage.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      this.showMessage('Fullscreen mode is blocked by browser permissions.', 'error');
    }
  }

  _setRenderStatus(label, state = 'ready') {
    this.els.statusRendering.textContent = label;
    this.els.statusDot.classList.toggle('is-error', state === 'error');
  }

  _updateAnimationStatus(status) {
    this.els.statusAnimation.textContent = status.animationLabel;
    this.els.statusDot.classList.toggle('is-paused', !status.playing);
  }

  showMessage(text, tone = 'info') {
    clearTimeout(this._alertTimer);
    this.els.alertMessage.textContent = text;
    this.els.alertRegion.classList.remove('is-error', 'is-success');
    if (tone === 'error') {
      this.els.alertRegion.classList.add('is-error');
    } else if (tone === 'success') {
      this.els.alertRegion.classList.add('is-success');
    }
    this.els.alertRegion.hidden = false;
    this._alertTimer = setTimeout(() => this.hideMessage(), tone === 'error' ? 7000 : 3800);
  }

  hideMessage() {
    clearTimeout(this._alertTimer);
    this.els.alertRegion.hidden = true;
  }

  destroy() {
    clearTimeout(this._rebuildTimer);
    clearTimeout(this._alertTimer);
    this._resizeObserver?.disconnect();
    this.animationEngine.destroy();
    this.interactionEngine.destroy();
    this.imageProcessor.dispose();
  }
}

document.addEventListener('DOMContentLoaded', () => {
  window.__livingAsciiStudio = new LivingAsciiStudioApp();
});
