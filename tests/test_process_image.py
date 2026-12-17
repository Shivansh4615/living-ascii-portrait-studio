import json
from pathlib import Path
import tempfile
import unittest

import numpy as np
from PIL import Image

from python.process_image import (
    PALETTES,
    calculate_grid_dimensions,
    main,
    process_portrait,
)


class ProcessImageTests(unittest.TestCase):
    def test_grid_dimensions_preserve_aspect_ratio(self):
        cols, rows = calculate_grid_dimensions(720, 960, target_cols=100, char_aspect=0.56)
        self.assertEqual(cols, 100)
        self.assertEqual(rows, round(100 * (960 / 720) * 0.56))

    def test_process_default_portrait_and_formats(self):
        default_img = Path(__file__).resolve().parents[1] / "assets" / "default" / "sample-portrait.png"
        self.assertTrue(default_img.exists())

        res = process_portrait(default_img, cols=80, palette="standard")
        self.assertEqual(res["cols"], 80)
        self.assertEqual(len(res["lines"]), res["rows"])
        self.assertTrue(all(len(line) == 80 for line in res["lines"]))
        self.assertGreater(len(res["text"].strip()), 100)

    def test_jpg_png_webp_and_all_palettes(self):
        with tempfile.TemporaryDirectory() as tmp:
            arr = np.zeros((120, 90, 3), dtype=np.uint8)
            arr[25:95, 20:70] = 220
            img = Image.fromarray(arr, mode="RGB")

            for ext in (".jpg", ".png", ".webp"):
                path = Path(tmp) / f"sample{ext}"
                img.save(path)
                for palette in PALETTES:
                    res = process_portrait(path, cols=40, palette=palette)
                    self.assertEqual(res["cols"], 40)
                    self.assertEqual(res["palette"], palette)

    def test_cli_json_output_and_invalid_input(self):
        with tempfile.TemporaryDirectory() as tmp:
            img_path = Path(tmp) / "portrait.png"
            out_json = Path(tmp) / "portrait.json"
            Image.new("RGB", (64, 80), color=(180, 180, 180)).save(img_path)

            exit_code = main([str(img_path), "--cols", "36", "--format", "json", "-o", str(out_json)])
            self.assertEqual(exit_code, 0)
            data = json.loads(out_json.read_text(encoding="utf-8"))
            self.assertEqual(data["cols"], 36)
            self.assertEqual(len(data["lines"]), data["rows"])

            bad_code = main([str(Path(tmp) / "missing.png")])
            self.assertEqual(bad_code, 1)


if __name__ == "__main__":
    unittest.main()
