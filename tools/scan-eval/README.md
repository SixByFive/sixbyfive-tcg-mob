# Card scan accuracy test

Measures how often an image-embedding model picks the right card from a real phone photo, before a scan endpoint is built. It runs on your computer and is not part of the app.

## 1. Install

```powershell
python -m pip install onnxruntime numpy opencv-python pillow
```

## 2. Get the models

Put them in `tools/scan-eval/models/`:

| Save as | From |
|---|---|
| `dinov2s-ft-v1.onnx` | https://github.com/TBLgGamin/pokeum/releases/latest/download/dinov2s-ft-v1.onnx (about 85 MB, Apache 2.0) |
| `dinov2-small.onnx` | `onnx/model.onnx` from https://huggingface.co/onnx-community/dinov2-small (the untuned baseline) |

## 3. Index some sets

The local gateway and cards-service must be running: the production gateway does not serve `/catalog` yet.

```powershell
python scan_eval.py index --sets sv1,sv2 --model models/dinov2s-ft-v1.onnx --model models/dinov2-small.onnx
```

Use set codes you own cards from. More sets make the test harder and more realistic.

## 4. Add photos

Take 30 to 50 photos with a phone, one card each, the way a user would: on a table or in hand, in normal light, some with glare or a sleeve. Save them in `photos/` as JPG or PNG (not HEIC), named after the card's catalog id:

- `sv1-25.jpg`
- `sv1-25__2.jpg` for a second photo of the same card

## 5. Run

```powershell
python scan_eval.py run --model models/dinov2s-ft-v1.onnx --model models/dinov2-small.onnx
```

It prints, for each model, how often the right card came first and in the top 3, and the time per scan. `cache/results.csv` has every photo's guesses.

## Reading the results

- **Right name first, wrong card:** usually a reprint with the same art. Reading the collector number would fix it.
- **Card outline not found:** the whole photo was matched instead, which scores worse. A real app would guide the user with an on-screen frame.
- **Time per scan** is this computer's, so a server will differ.

`python selftest.py` checks the script itself with made-up cards. It says nothing about model accuracy.
