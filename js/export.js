/**
 * Export utilities for high-resolution PNG snapshots and plain ASCII text (.txt).
 */

function sanitizeFilenameBase(name) {
  const stem = (name || 'living-ascii-portrait')
    .replace(/\.[^.]+$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return stem || 'living-ascii-portrait';
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Render and download a crisp PNG export at the requested scale (1x, 2x, 3x).
 * @param {import('./animation-engine.js').AnimationEngine} animationEngine
 * @param {number} scale
 * @param {boolean} includeBg
 * @param {string} sourceName
 */
export async function exportPortraitPng(animationEngine, scale = 2, includeBg = true, sourceName = 'portrait') {
  if (!animationEngine || !animationEngine.grid) {
    throw new Error('No rendered portrait available to export.');
  }

  const exportCanvas = document.createElement('canvas');
  try {
    animationEngine.renderExportSnapshot(exportCanvas, scale, includeBg);
    const blob = await new Promise((resolve, reject) => {
      exportCanvas.toBlob((result) => {
        if (result) {
          resolve(result);
        } else {
          reject(new Error('PNG encoding failed in this browser.'));
        }
      }, 'image/png');
    });

    const filename = `${sanitizeFilenameBase(sourceName)}-ascii-${scale}x.png`;
    triggerDownload(blob, filename);
    return filename;
  } finally {
    exportCanvas.width = 0;
    exportCanvas.height = 0;
  }
}

/**
 * Download the generated ASCII character matrix as a UTF-8 .txt file.
 * @param {{ text: string }} grid
 * @param {string} sourceName
 */
export function exportPortraitText(grid, sourceName = 'portrait') {
  if (!grid || !grid.text) {
    throw new Error('No ASCII portrait grid available to export.');
  }
  const blob = new Blob([grid.text], { type: 'text/plain;charset=utf-8' });
  const filename = `${sanitizeFilenameBase(sourceName)}-ascii.txt`;
  triggerDownload(blob, filename);
  return filename;
}

/**
 * Copy generated ASCII text to system clipboard.
 * @param {{ text: string }} grid
 */
export async function copyPortraitText(grid) {
  if (!grid || !grid.text) {
    throw new Error('No ASCII portrait grid available to copy.');
  }
  if (!navigator.clipboard || !navigator.clipboard.writeText) {
    throw new Error('Clipboard API is unavailable in this browser context.');
  }
  await navigator.clipboard.writeText(grid.text);
}
