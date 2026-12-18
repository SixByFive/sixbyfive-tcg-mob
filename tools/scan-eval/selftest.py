"""Checks the test's own plumbing with made-up cards and a stand-in model: no downloads, no onnxruntime.

    python selftest.py

It says nothing about how accurate any real model is.
"""

import json
import tempfile
import unittest
from argparse import Namespace
from pathlib import Path
from unittest import mock

import cv2
import numpy as np
from PIL import Image

import scan_eval


def fake_card(seed):
    blocks = np.random.default_rng(seed).integers(0, 256, (11, 8, 3), dtype=np.uint8)
    card = Image.new("RGB", (630, 880), (235, 205, 60))  # a border, as real cards have
    card.paste(Image.fromarray(blocks).resize((570, 820), Image.NEAREST), (30, 30))
    return card


def fake_photo(card):
    """The card, tilted, on a dark table."""
    source = np.float32([[0, 0], [630, 0], [630, 880], [0, 880]])
    target = np.float32([[260, 180], [900, 240], [840, 1150], [200, 1080]])
    matrix = cv2.getPerspectiveTransform(source, target)
    table = np.full((1400, 1100, 3), 25, dtype=np.uint8)
    warped = cv2.warpPerspective(np.asarray(card), matrix, (1100, 1400))
    mask = cv2.warpPerspective(np.full((880, 630), 255, np.uint8), matrix, (1100, 1400))
    table[mask > 127] = warped[mask > 127]
    return Image.fromarray(table)


class PixelEncoder:
    """Stands in for the model: a tiny thumbnail, centred."""

    def __init__(self, path=None):
        pass

    def __call__(self, image):
        pixels = np.asarray(image.resize((16, 16), Image.BILINEAR), dtype=np.float32)
        return scan_eval.normalise(pixels - pixels.mean())


class ScanEvalTest(unittest.TestCase):
    def test_preprocess_shape(self):
        self.assertEqual(scan_eval.preprocess(fake_card(0)).shape, (1, 3, 224, 224))

    def test_finds_and_matches_a_tilted_card(self):
        cards = [fake_card(n) for n in range(20)]
        references = np.stack([scan_eval.fingerprint(PixelEncoder(), c) for c in cards])
        scores, found = scan_eval.match(PixelEncoder(), fake_photo(cards[7]), references)
        self.assertTrue(found)
        self.assertEqual(int(np.argmax(scores)), 7)

    def test_matches_an_upside_down_card(self):
        cards = [fake_card(n) for n in range(20)]
        references = np.stack([scan_eval.fingerprint(PixelEncoder(), c) for c in cards])
        scores, _ = scan_eval.match(PixelEncoder(), fake_photo(cards[3].rotate(180)), references)
        self.assertEqual(int(np.argmax(scores)), 3)

    def test_photo_names(self):
        self.assertEqual(scan_eval.expected_id(Path("sv1-25__2.jpg")), "sv1-25")

    def test_index_then_run(self):
        cards = [{"id": f"t-{n}", "name": f"Card {n}", "images": {"large": f"http://x/{n}.png"}} for n in range(5)]
        cards.append({"id": "t-none", "name": "No picture", "images": None})

        def fake_get(url):
            if "/catalog/cards" in url:
                return json.dumps({"items": cards, "total": len(cards)}).encode()
            out = Path(folder) / "download.png"
            fake_card(int(url.rsplit("/", 1)[1].split(".")[0])).save(out)
            return out.read_bytes()

        with tempfile.TemporaryDirectory() as folder:
            photos = Path(folder) / "photos"
            photos.mkdir()
            fake_photo(fake_card(2)).save(photos / "t-2.jpg")
            with mock.patch.object(scan_eval, "CACHE", Path(folder) / "cache"), \
                 mock.patch.object(scan_eval, "OnnxEncoder", PixelEncoder), \
                 mock.patch.object(scan_eval, "get", fake_get):
                scan_eval.build_index(Namespace(sets="t", api="http://x", model=["fake.onnx"]))
                scan_eval.run(Namespace(photos=str(photos), model=["fake.onnx"]))
                report = (scan_eval.CACHE / "results.csv").read_text(encoding="utf-8").splitlines()
            self.assertEqual(report[1].split(",")[:4], ["fake", "t-2.jpg", "t-2", "1"])


if __name__ == "__main__":
    unittest.main()
