"""How often does an image-embedding model pick the right card from a phone photo?

    python scan_eval.py index --sets sv1,sv2 --model models/x.onnx   # download catalog images, fingerprint them
    python scan_eval.py run --model models/x.onnx                    # score the photos in ./photos

See README.md. Needs numpy, opencv-python, pillow and onnxruntime.
"""

import argparse
import csv
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageOps

HERE = Path(__file__).resolve().parent
CACHE = HERE / "cache"
PHOTO_TYPES = {".jpg", ".jpeg", ".png", ".webp"}

INPUT_SIZE = 224
MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32)
STD = np.array([0.229, 0.224, 0.225], dtype=np.float32)
CARD_W, CARD_H = 630, 880
ART_BOX = (0.06, 0.10, 0.94, 0.56)  # left, top, right, bottom as fractions of the card
FULL_WEIGHT, ART_WEIGHT = 0.40, 0.30  # pokeum's weights for the two views


# --- Model -----------------------------------------------------------------

def preprocess(image):
    """RGB PIL image -> 1x3x224x224, squashed to square as pokeum's encoder expects."""
    pixels = np.asarray(image.resize((INPUT_SIZE, INPUT_SIZE)), dtype=np.float32) / 255.0
    return ((pixels - MEAN) / STD).transpose(2, 0, 1)[None]


class OnnxEncoder:
    def __init__(self, path):
        import onnxruntime  # imported here so selftest.py runs without it

        self.session = onnxruntime.InferenceSession(str(path), providers=["CPUExecutionProvider"])
        self.input_name = self.session.get_inputs()[0].name

    def __call__(self, image):
        output = self.session.run(None, {self.input_name: preprocess(image)})[0]
        # A stock DINOv2 export returns every token (1, 257, 384): the first one stands for the whole image
        vector = output[0, 0] if output.ndim == 3 else output[0]
        return normalise(vector)


def normalise(vector):
    vector = np.asarray(vector, dtype=np.float32).ravel()
    return vector / (np.linalg.norm(vector) or 1.0)


def art_crop(card):
    w, h = card.size
    left, top, right, bottom = ART_BOX
    return card.crop((int(left * w), int(top * h), int(right * w), int(bottom * h)))


def fingerprint(encode, card):
    """(2, dim): the whole card and its artwork."""
    return np.stack([encode(card), encode(art_crop(card))])


# --- Finding the card in a photo --------------------------------------------

def order_corners(points):
    """Clockwise from top-left, turned so the short side is the top."""
    centre = points.mean(axis=0)
    angles = np.arctan2(points[:, 1] - centre[1], points[:, 0] - centre[0])
    points = points[np.argsort(angles)]
    points = np.roll(points, -int(np.argmin(points.sum(axis=1))), axis=0)
    top = np.linalg.norm(points[1] - points[0])
    side = np.linalg.norm(points[3] - points[0])
    return np.roll(points, -1, axis=0) if top > side else points


def find_card(photo):
    """The largest four-cornered shape, flattened to CARD_W x CARD_H, or None."""
    rgb = np.asarray(photo)
    scale = 1000 / max(rgb.shape[:2])
    small = cv2.resize(rgb, None, fx=scale, fy=scale) if scale < 1 else rgb
    scale = min(scale, 1)
    gray = cv2.GaussianBlur(cv2.cvtColor(small, cv2.COLOR_RGB2GRAY), (5, 5), 0)
    edges = cv2.dilate(cv2.Canny(gray, 40, 120), np.ones((3, 3), np.uint8))
    contours, _ = cv2.findContours(edges, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)
    for contour in sorted(contours, key=cv2.contourArea, reverse=True):
        if cv2.contourArea(contour) < 0.10 * gray.size:
            break
        hull = cv2.convexHull(contour)
        quad = cv2.approxPolyDP(hull, 0.02 * cv2.arcLength(hull, True), True)
        if len(quad) == 4:
            corners = order_corners(quad.reshape(4, 2).astype(np.float32)) / scale
            target = np.float32([[0, 0], [CARD_W, 0], [CARD_W, CARD_H], [0, CARD_H]])
            matrix = cv2.getPerspectiveTransform(corners.astype(np.float32), target)
            return Image.fromarray(cv2.warpPerspective(rgb, matrix, (CARD_W, CARD_H)))
    return None


def load_photo(path):
    with Image.open(path) as image:
        return ImageOps.exif_transpose(image).convert("RGB")


# --- Matching ----------------------------------------------------------------

def rank(encode, views, references):
    """Scores for every reference card; the best over the views tried (upright and upside down)."""
    best = None
    weights = np.array([FULL_WEIGHT, ART_WEIGHT], dtype=np.float32)
    weights /= weights.sum()
    for view in views:
        query = fingerprint(encode, view)
        scores = np.einsum("nvd,vd->nv", references, query) @ weights
        best = scores if best is None else np.maximum(best, scores)
    return best


def match(encode, photo, references):
    card = find_card(photo)
    views = [photo, photo.rotate(180)]
    if card is not None:
        # The outline can be the wrong shape (the artwork box, the table), so the whole photo stays in the running
        views += [card, card.rotate(180)]
    return rank(encode, views, references), card is not None


def expected_id(path):
    """sv1-25.jpg and sv1-25__2.jpg are both photos of card sv1-25."""
    return path.stem.split("__")[0]


# --- Catalog -----------------------------------------------------------------

def get(url):
    request = urllib.request.Request(url, headers={"User-Agent": "scan-eval"})
    with urllib.request.urlopen(request, timeout=30) as response:
        return response.read()


def fetch_cards(api, set_code):
    cards, offset = [], 0
    while True:
        query = urllib.parse.urlencode({"setCode": set_code, "limit": 500, "offset": offset})
        page = json.loads(get(f"{api.rstrip('/')}/catalog/cards?{query}"))
        items = page.get("items") or []
        cards += items
        offset += len(items)
        if not items or offset >= page.get("total", 0):
            return cards


def safe_name(card_id):
    return re.sub(r"[^A-Za-z0-9._-]", "_", card_id)


def index_path(model):
    return CACHE / f"index-{Path(model).stem}.npz"


def build_index(args):
    images = CACHE / "images"
    images.mkdir(parents=True, exist_ok=True)
    cards = []
    for set_code in args.sets.split(","):
        found = fetch_cards(args.api, set_code.strip())
        if not found:
            sys.exit(f"The catalog has no cards for set '{set_code}'")
        cards += found
    encoders = [(model, OnnxEncoder(model)) for model in args.model]
    ids, names, prints = [], [], [[] for _ in encoders]
    skipped = 0
    for n, card in enumerate(cards, 1):
        pictures = card.get("images") or {}
        url = pictures.get("large") or pictures.get("small")
        file = images / f"{safe_name(card['id'])}.img"
        try:
            if not url:
                raise ValueError("no picture")
            if not file.exists():
                file.write_bytes(get(url))
            picture = load_photo(file)
        except (OSError, ValueError) as error:
            file.unlink(missing_ok=True)
            print(f"  skipped {card['id']}: {error}")
            skipped += 1
            continue
        ids.append(card["id"])
        names.append(card.get("name") or "")
        for slot, (_, encode) in enumerate(encoders):
            prints[slot].append(fingerprint(encode, picture))
        if n % 50 == 0:
            print(f"  {n}/{len(cards)}")
    if not ids:
        sys.exit("No card had a usable picture")
    for slot, (model, _) in enumerate(encoders):
        np.savez_compressed(index_path(model), ids=ids, names=names, prints=np.stack(prints[slot]))
    print(f"Indexed {len(ids)} cards ({skipped} skipped)")


def run(args):
    photos = sorted(p for p in Path(args.photos).glob("*") if p.suffix.lower() in PHOTO_TYPES)
    if not photos:
        sys.exit(f"No .jpg, .png or .webp photos in {args.photos}")
    rows = []
    for model in args.model:
        if not index_path(model).exists():
            sys.exit(f"No index for {model}: run 'index' with it first")
        data = np.load(index_path(model))
        ids, names, references = list(data["ids"]), list(data["names"]), data["prints"]
        encode = OnnxEncoder(model)
        counted = top1 = top3 = same_name = found = 0
        times = []
        for path in photos:
            truth = expected_id(path)
            if truth not in ids:
                print(f"  {path.name}: '{truth}' is not in the index, not counted")
                continue
            photo = load_photo(path)
            start = time.perf_counter()
            scores, card_found = match(encode, photo, references)
            seconds = time.perf_counter() - start
            order = np.argsort(scores)[::-1]
            guesses = [str(ids[i]) for i in order[:3]]
            position = int(np.where(order == ids.index(truth))[0][0]) + 1
            counted += 1
            found += card_found
            top1 += position == 1
            top3 += position <= 3
            same_name += names[order[0]] == names[ids.index(truth)]
            times.append(seconds)
            rows.append([Path(model).stem, path.name, truth, position, card_found, round(seconds, 3),
                         *guesses, round(float(scores[order[0]]), 4)])
        if not counted:
            sys.exit("No photo matched a card id in the index: check the filenames")
        percent = lambda hits: f"{hits}/{counted} ({100 * hits / counted:.0f}%)"
        print(f"\n{Path(model).stem}: {len(ids)} cards indexed")
        print(f"  right card first      {percent(top1)}")
        print(f"  right card in top 3   {percent(top3)}")
        print(f"  right name first      {percent(same_name)}")
        print(f"  card outline found    {percent(found)}")
        print(f"  time per scan         {np.median(times):.2f}s median, {max(times):.2f}s slowest (this computer)")
    CACHE.mkdir(exist_ok=True)
    report = CACHE / "results.csv"
    with report.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(["model", "photo", "expected", "position", "outline_found", "seconds",
                         "guess1", "guess2", "guess3", "score"])
        writer.writerows(rows)
    print(f"\nPer-photo results: {report}")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(dest="command", required=True)
    indexing = commands.add_parser("index")
    indexing.add_argument("--sets", required=True, help="set codes, comma separated")
    indexing.add_argument("--api", default="http://localhost:4010", help="gateway that serves /catalog")
    scoring = commands.add_parser("run")
    scoring.add_argument("--photos", default=str(HERE / "photos"))
    for command in (indexing, scoring):
        command.add_argument("--model", action="append", required=True, help="ONNX file; repeat to compare")
    args = parser.parse_args()
    build_index(args) if args.command == "index" else run(args)


if __name__ == "__main__":
    main()
