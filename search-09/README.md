# #09 用一句话查抓拍图片 · Search camera snapshots with one Chinese sentence

SAIG hackathon order #09 (江岸区公安分局, mentor desk T01, A · 80). A duty officer types
**“下午3点后穿红外套、背黑色双肩包的人”** and gets the matching snapshots with camera and time,
filters by time range and camera, and exports the results as a zip — **fully local and offline**.

![Search results](shots/02-results.jpg)

| | |
|---|---|
| **Accuracy** (20 test descriptions, top-5) | **ACC20** hit · first 10: **ACC10** (target ≥ 7/10) |
| **Query time** | median **QMED s**, slowest **QMAX s** (target ≤ 30 s) |
| **Runs on** | any Mac (Apple Silicon) / Linux / Windows with 8 GB RAM, CPU only, no network |
| **Live demo** | https://search-t01.besafr.app |

## Acceptance criteria → where it is implemented

| 验收标准 | 分 | Implementation | Result |
|---|---|---|---|
| 10 mentor descriptions, ≥7 with a hit in the top 5 | 40 | Person crops ([`lib/models.mjs`](lib/models.mjs) `detectPersons`) each embedded by Chinese-CLIP; sentence split into parts and scored per person ([`lib/rank.mjs`](lib/rank.mjs)) | ACC20 on 20 descriptions ([`eval/results.json`](eval/results.json)) |
| One query ≤ 30 s | 20 | Images embedded once at index time ([`lib/library.mjs`](lib/library.mjs)); a query = 1 text encoding + dot products | median QMED s |
| Time-range and camera filters | 15 | Filter bar ([`public/app.js`](public/app.js)) + time / camera understood from the sentence ([`lib/query.mjs`](lib/query.mjs), tested in [`tests/query.test.mjs`](tests/query.test.mjs)) | unit + e2e tests |
| One-click image export | 15 | zip with originals, outlined copies, `结果清单.csv`, “hint only” note ([`lib/export.mjs`](lib/export.mjs)) | e2e test opens the zip |
| Documentation | 10 | this README + the in-app 说明 page ([`public/guide.html`](public/guide.html)) | — |

Red lines: **no face recognition, no identity matching or output** (only whole-person boxes and clothing / carried items);
every result is labelled **“仅作提示，需人工复核”** and the officer decides; **no cloud API at runtime** (the only
outbound call is the officer-initiated post to the local #10 board).

## How it works

```
 snapshot ──► YOLOX-s (person boxes) ──► square crop of each person ─┐
          └──────────────────────────► whole frame ─────────────────┴─► Chinese-CLIP image encoder ─► 512-d vectors (index)

 "下午3点后在地铁站口穿红外套、背黑色双肩包的人"
   └─► lib/query.mjs: time 15:00–, camera C01, description "穿红外套、背黑色双肩包的人"
        └─► Chinese-CLIP text encoder: whole sentence + parts "穿红外套的人" / "背黑色双肩包的人"
             └─► per snapshot: best person = 0.5·sim(sentence) + 0.5·mean sim(parts) ─► ranked, filtered results
```

* **Per-person crops.** A whole 1280×720 frame with several people is a weak match for a description of one of them; each
  person is embedded on their own and a snapshot scores by its best person (the yellow box in the UI and the export).
* **Split parts.** CLIP binds colours to objects loosely (“red coat + black bag” vs “black coat + red bag”).
  Scoring each part on the same person and averaging forces one person to match all parts.
* **Uploads** ([`server.mjs`](server.mjs) `POST /api/upload`): the mentor's own JPG/PNG files are detected, embedded and
  searchable in seconds; camera and time come from the form or the photo's EXIF time.
* **Alerts:** an officer can push a result to the #10 board (`POST localhost:5744/api/alerts`, level `info`, hint only).

## Models and licences

| Component | Use | Source | Licence |
|---|---|---|---|
| Chinese-CLIP ViT-B/16 | Chinese text + image embeddings | [OFA-Sys/chinese-clip-vit-base-patch16](https://huggingface.co/OFA-Sys/chinese-clip-vit-base-patch16); ONNX by [Xenova](https://huggingface.co/Xenova/chinese-clip-vit-base-patch16), split into text / vision graphs by [`scripts/split_clip.py`](scripts/split_clip.py) | Apache-2.0 |
| YOLOX-s | person detection (COCO class 0) | [Megvii-BaseDetection/YOLOX](https://github.com/Megvii-BaseDetection/YOLOX/releases/tag/0.1.1rc0) official ONNX | Apache-2.0 |
| ONNX Runtime | CPU inference, no PyTorch | `onnxruntime-node` | MIT |
| jpeg-js, pngjs | pure-JS image decoding | npm | BSD-3-Clause, MIT |
| Test library | 320 snapshots, 4 simulated cameras, 2026-12-18 06:30–22:30 | generated at build time with xAI `grok-imagine-image` ([`scripts/gen-library.mjs`](scripts/gen-library.mjs)); **no real surveillance footage** | self-generated, test use |

Model export (build time only): [`scripts/fetch-models.sh`](scripts/fetch-models.sh) downloads the ONNX files and cuts the
combined CLIP graph into `clip-text.onnx` (input_ids, attention_mask → text_embeds) and `clip-vision.onnx`
(pixel_values → image_embeds) with `onnx.utils.extract_model`. Models are not committed to git.

## Accuracy self-test

**Method.** The library was generated from structured descriptions: every person in every prompt has recorded
attributes (top colour + kind, trousers, bag, hat, carried item, role), stored in
[`library/manifest.json`](library/manifest.json). [`eval/queries.json`](eval/queries.json) holds 20 descriptions written
the way a duty officer would type them, each with a ground-truth rule. The generator places at least 4 matching people
per description (plus copies outside the named time / camera, and look-alikes with one colour swapped). A description
is a **hit** when at least one of its top-5 results contains a person matching the rule, inside the time / camera the
sentence names. Run it with `npm run eval`.

VARIANTS

PERQUERY

## Run it

**Mac, one command** (offline package, includes models, 320 images and the prebuilt index):

```bash
tar xzf search-09-mac-<sha>.tar.gz && cd search-09 && ./run-mac.sh     # opens http://localhost:5743
```

Needs Node 18+ (`brew install node`). RAM in use ≈ RSS GB; startup ≈ 5 s.

**From source** (Linux / macOS):

```bash
npm ci
scripts/fetch-models.sh                         # ≈ 790 MB of ONNX models into models/
node scripts/gen-library.mjs <xai-token-file>   # optional: regenerate the 320 test snapshots (build time only)
ORT_THREADS=8 npm run index                     # detect + embed the built-in library
npm start                                       # http://localhost:5743
npm test                                        # unit tests (query parser, tokenizer, zip, image ops)
npm run eval                                    # accuracy + speed self-test -> eval/results.json
node tests/e2e.mjs http://localhost:5743        # clicks every button, checks the export zip, saves screenshots
```

## Files

| Path | What |
|---|---|
| [`server.mjs`](server.mjs) | HTTP server and API (search, upload, export, self-test, alert) |
| [`lib/models.mjs`](lib/models.mjs) | ONNX sessions: CLIP text / image encoders, YOLOX person detector |
| [`lib/tokenizer.mjs`](lib/tokenizer.mjs) | BERT WordPiece tokenizer for Chinese-CLIP (pure JS) |
| [`lib/library.mjs`](lib/library.mjs) | snapshot index (built-in + uploads), filters, ranking |
| [`lib/rank.mjs`](lib/rank.mjs) | scoring of a description against the regions of one snapshot |
| [`lib/query.mjs`](lib/query.mjs) | time range / camera / description from a Chinese sentence |
| [`lib/export.mjs`](lib/export.mjs) | zip export (originals, outlined copies, CSV list, note) |
| [`lib/groundtruth.mjs`](lib/groundtruth.mjs), [`lib/evaluate.mjs`](lib/evaluate.mjs) | test-only: ground truth and the top-5 self-test |
| [`public/`](public) | web UI: search, lightbox, upload, self-test, judge demo, tutorial, 说明 |
| [`scripts/`](scripts) | model fetch / split, library generation, index build, eval, Mac package, deploy |
