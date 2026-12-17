"""
Optional Python CLI preprocessor for Living ASCII Portrait Studio.
Uses Pillow and NumPy to convert JPG/PNG/WEBP portraits into aspect-corrected
ASCII text or structured JSON grids.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys
from typing import Any

import numpy as np
from PIL import Image, ImageOps

PALETTES: dict[str, str] = {
    "standard": " .,:;+*?%S#@",
    "dense": " qpdbkhao*#MW&8%B@$",
    "minimal": " .:-=+*#%@",
    "blocks": " ░▒▓█",
}

SUPPORTED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
DEFAULT_CHAR_ASPECT = 0.56


def calculate_grid_dimensions(
    width: int,
    height: int,
    target_cols: int = 140,
    char_aspect: float = DEFAULT_CHAR_ASPECT,
) -> tuple[int, int]:
    """Compute (cols, rows) preserving image aspect ratio for monospace glyphs."""
    safe_w = max(1, int(width))
    safe_h = max(1, int(height))
    cols = max(24, min(240, int(round(target_cols))))
    rows = max(16, min(260, int(round(cols * (safe_h / safe_w) * char_aspect))))
    return cols, rows


def adjust_luminance_array(
    lum: np.ndarray, brightness: float = 0.0, contrast: float = 15.0
) -> np.ndarray:
    """Apply brightness [-100, 100] and contrast [-100, 100] to a 0..255 float array."""
    b = float(np.clip(brightness, -100.0, 100.0)) * 1.4
    c = float(np.clip(contrast, -99.0, 100.0)) * 1.8
    factor = (259.0 * (c + 255.0)) / (255.0 * (259.0 - c))
    adjusted = factor * (lum + b - 128.0) + 128.0
    return np.clip(adjusted, 0.0, 255.0)


def process_portrait(
    image_path: str | Path,
    cols: int = 140,
    palette: str = "standard",
    brightness: float = 0.0,
    contrast: float = 15.0,
    invert: bool = False,
    detail_boost: float = 0.16,
    char_aspect: float = DEFAULT_CHAR_ASPECT,
) -> dict[str, Any]:
    """Load an image file and convert it into an ASCII grid dictionary."""
    path = Path(image_path)
    if not path.exists() or not path.is_file():
        raise FileNotFoundError(f"Image file not found: {path}")
    if path.suffix.lower() not in SUPPORTED_EXTENSIONS:
        raise ValueError(
            f"Unsupported image format '{path.suffix}'. Supported: JPG, JPEG, PNG, WEBP."
        )
    if palette not in PALETTES:
        raise ValueError(f"Unknown palette '{palette}'. Choose from: {', '.join(PALETTES)}")

    with Image.open(path) as raw_img:
        img = ImageOps.exif_transpose(raw_img).convert("RGBA")
        orig_w, orig_h = img.size
        grid_cols, grid_rows = calculate_grid_dimensions(
            orig_w, orig_h, target_cols=cols, char_aspect=char_aspect
        )
        sampled = img.resize((grid_cols, grid_rows), Image.Resampling.LANCZOS)
        rgba = np.asarray(sampled, dtype=np.float32)

    alpha = rgba[:, :, 3] / 255.0
    lum = (0.2126 * rgba[:, :, 0] + 0.7152 * rgba[:, :, 1] + 0.0722 * rgba[:, :, 2]) * alpha
    adjusted = adjust_luminance_array(lum, brightness=brightness, contrast=contrast) / 255.0

    # Lightweight 4-neighbor detail sharpening matching the JS engine
    padded = np.pad(adjusted, 1, mode="edge")
    avg_neighbor = (
        padded[:-2, 1:-1] + padded[2:, 1:-1] + padded[1:-1, :-2] + padded[1:-1, 2:]
    ) * 0.25
    final_lum = np.clip(adjusted + (adjusted - avg_neighbor) * detail_boost, 0.0, 1.0)

    ramp = PALETTES[palette]
    effective = 1.0 - final_lum if invert else final_lum
    indices = np.clip(
        np.floor(effective * (len(ramp) - 0.0001)).astype(np.int32), 0, len(ramp) - 1
    )

    lines = ["".join(ramp[idx] for idx in row) for row in indices]
    return {
        "source": str(path.name),
        "sourceWidth": orig_w,
        "sourceHeight": orig_h,
        "cols": grid_cols,
        "rows": grid_rows,
        "palette": palette,
        "lines": lines,
        "text": "\n".join(lines),
        "luminance": np.round(final_lum, 4).tolist(),
    }


def build_arg_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Convert a portrait image into aspect-corrected ASCII text or JSON."
    )
    parser.add_argument("input", help="Path to input portrait (JPG, JPEG, PNG, WEBP)")
    parser.add_argument("-o", "--output", help="Optional output file path (.txt or .json)")
    parser.add_argument("--cols", type=int, default=140, help="Target ASCII column count (24-240)")
    parser.add_argument(
        "--palette",
        choices=sorted(PALETTES.keys()),
        default="standard",
        help="Character palette to use",
    )
    parser.add_argument("--brightness", type=float, default=0.0, help="Brightness (-100 to 100)")
    parser.add_argument("--contrast", type=float, default=15.0, help="Contrast (-100 to 100)")
    parser.add_argument("--invert", action="store_true", help="Invert luminance polarity")
    parser.add_argument(
        "--format",
        choices=["txt", "json"],
        default="txt",
        help="Output format (txt or json)",
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_arg_parser()
    args = parser.parse_args(argv)

    try:
        result = process_portrait(
            args.input,
            cols=args.cols,
            palette=args.palette,
            brightness=args.brightness,
            contrast=args.contrast,
            invert=args.invert,
        )
    except Exception as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    payload = (
        json.dumps(
            {
                "source": result["source"],
                "sourceWidth": result["sourceWidth"],
                "sourceHeight": result["sourceHeight"],
                "cols": result["cols"],
                "rows": result["rows"],
                "palette": result["palette"],
                "lines": result["lines"],
                "luminance": result["luminance"],
            },
            indent=2,
        )
        if args.format == "json"
        else result["text"]
    )

    if args.output:
        out_path = Path(args.output)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(payload, encoding="utf-8")
        print(f"Wrote {args.format.upper()} output to {out_path} ({result['cols']}x{result['rows']})")
    else:
        print(payload)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
