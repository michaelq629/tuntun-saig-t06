# #09 用一句话查抓拍图片 · Search camera snapshots with one Chinese sentence

SAIG hackathon order #09 (江岸区公安分局, mentor desk T01, A · 80). A duty officer types
**“下午3点后穿红外套、背黑色双肩包的人”** and gets the matching snapshots with camera and time,
filters by time range and camera, and exports the results as a zip — **fully local and offline**.

![Search results](shots/01-search-results.jpg)

| | |
|---|---|
| **Accuracy** (20 test descriptions, top-5) | **20/20** hit · first 10: **10/10** (target ≥ 7/10) |
| **Main results precision** | 80/178 shown results truly match (45%); the rest go to a collapsed “可能相关” list |
| **Colour check** | yellow↔green and yellow↔brown wrongly accepted: **0** (was 1/20 for yellow←brown) |
| **Query time** | median **0.11 s**, slowest **0.56 s** (target ≤ 30 s) |
| **Runs on** | any Mac (Apple Silicon) / Linux / Windows with 8 GB RAM, CPU only, no network |
| **Live demo** | https://search-t01.besafr.app |

## Acceptance criteria → where it is implemented

| 验收标准 | 分 | Implementation | Result |
|---|---|---|---|
| 10 mentor descriptions, ≥7 with a hit in the top 5 | 40 | Person crops ([`lib/models.mjs`](lib/models.mjs) `detectPersons`) each embedded by Chinese-CLIP; sentence split into parts and scored per person ([`lib/rank.mjs`](lib/rank.mjs)) | 20/20 on 20 descriptions ([`eval/results.json`](eval/results.json)) |
| One query ≤ 30 s | 20 | Images embedded once at index time ([`lib/library.mjs`](lib/library.mjs)); a query = 1 text encoding + dot products | median 0.11 s |
| Time-range and camera filters | 15 | Filter bar ([`public/app.js`](public/app.js)) + time / camera understood from the sentence ([`lib/query.mjs`](lib/query.mjs), tested in [`tests/query.test.mjs`](tests/query.test.mjs)) | unit + e2e tests |
| One-click image export | 15 | zip with originals, copies with the neutral white match box, `结果清单.csv`, “hint only” note ([`lib/export.mjs`](lib/export.mjs)) | e2e test opens the zip |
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
             └─► per snapshot: best person = 0.5·sim(sentence) + 0.5·mean sim(parts)
                  └─► colour named ("红外套")? person must pass the colour check (lib/colors.mjs)
                       └─► main results (verified, close to the best) + collapsed “可能相关” (the rest, with the reason)
```

* **Neutral match box.** The matched person is framed in white with dark edges and captioned “匹配区域 #N” — never in a
  colour that could be read as a clothing-colour label (a yellow frame was read as “labelled yellow” in review).
* **Colour check** ([`lib/colors.mjs`](lib/colors.mjs) `accepts`). CLIP confuses close colours (yellow / green / brown,
  worst at night). When the sentence names a garment colour, each person is checked: grey-world white balance over the
  frame, then the torso (or legs) pixels are named by HSV hue with saturation / brightness gates (dull or dark
  orange-yellow = brown / khaki, dark yellow-green = olive, bright yellow-green = uncertain), and CLIP must also rank
  that colour first (or second with the measurement confirming). Failing people go to “可能相关” with the reason.
* **No padding.** The main grid only shows results close to the best match (and colour-verified); the page says
  “只找到 N 张” when few match.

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

| Ranking | top-5 hit | top-1 correct | main-grid precision | median query |
|---|---|---|---|---|
| 整图 CLIP（基线） / whole image only | 16/20 | 12/20 | 56% | 119 ms |
| + 逐人裁剪 / + per-person crops | 20/20 | 17/20 | 45% | 206 ms |
| + 分句打分（采用） / + split parts (used) | 20/20 | 15/20 | 45% | 107 ms |

Per-person crops are what lift accuracy (top-5 16 → 20 of 20). Splitting the sentence into parts does not change top-5 on this set. Main-grid precision = share of results shown in the main grid that really contain a matching person (before the colour check and the no-padding rule: 104/330 = 32%%). Times are server compute on a shared x86 server at lowest priority, 6 threads.

| | Description | Sentence understood as | first correct result at rank | main grid: correct / shown | matching snapshots in library |
|---|---|---|---|---|---|
| ✓ | 下午3点后穿红外套、背黑色双肩包的人 | “穿红外套、背黑色双肩包的人” · 15:00–23:59 | 1 | 5/11 | 6 |
| ✓ | 穿白色羽绒服的女性 | “穿白色羽绒服的女性” | 1 | 6/21 | 13 |
| ✓ | 拉着行李箱的人 | “拉着行李箱的人” | 1 | 6/7 | 38 |
| ✓ | 骑电动车的外卖员 | “骑电动车的外卖员” | 1 | 4/4 | 5 |
| ✓ | 推婴儿车的人 | “推婴儿车的人” | 2 | 3/6 | 5 |
| ✓ | 穿黄色上衣的人 | “穿黄色上衣的人” | 1 | 7/7 | 18 |
| ✓ | 打红色雨伞的人 | “打红色雨伞的人” | 1 | 1/1 | 5 |
| ✓ | 背红色书包的小孩 | “背红色书包的小孩” | 1 | 2/4 | 5 |
| ✓ | 穿蓝白校服的学生 | “穿蓝白校服的学生” | 1 | 3/3 | 5 |
| ✓ | 戴黑色帽子、穿灰色卫衣的人 | “戴黑色帽子、穿灰色卫衣的人” | 2 | 3/24 | 9 |
| ✓ | 遛狗的人 | “遛狗的人” | 3 | 3/6 | 5 |
| ✓ | 穿绿色外套、黑色裤子的男子 | “穿绿色外套、黑色裤子的男子” | 1 | 1/2 | 5 |
| ✓ | 拄拐杖的老人 | “拄拐杖的老人” | 1 | 3/8 | 5 |
| ✓ | 骑自行车的人 | “骑自行车的人” | 2 | 3/4 | 5 |
| ✓ | 穿粉色上衣的人 | “穿粉色上衣的人” | 1 | 10/11 | 19 |
| ✓ | 晚上8点以后穿白色衣服的人 | “穿白色衣服的人” · 20:00–23:59 | 1 | 3/7 | 11 |
| ✓ | 穿黑色长大衣、拎棕色手提包的女士 | “穿黑色长大衣、拎棕色手提包的女士” | 3 | 3/24 | 6 |
| ✓ | 上午在地铁站口穿橙色外套、蓝色牛仔裤的人 | “穿橙色外套、蓝色牛仔裤的人” · 06:00–12:00 · C01 | 1 | 0/0 | 6 |
| ✓ | 穿紫色衣服的人 | “穿紫色衣服的人” | 1 | 11/22 | 15 |
| ✓ | 提着购物袋的人 | “提着购物袋的人” | 1 | 3/6 | 5 |

### Colour check

[`scripts/color-test.mjs`](scripts/color-test.mjs): 190 person crops (11 colours, 12–20 each, 61 at night) whose
recorded top colour is unique in their snapshot; the crop is picked by CLIP with a colour-free description, so the
choice does not depend on colour. “Wrongly accepted” = a description asking for colour A lets a person wearing B into
the main results. Before = CLIP alone; after = CLIP + measured colour ([`eval/color-results.json`](eval/color-results.json)).

| Asked ← worn | before | after |
|---|---|---|
| yellow ← green | 0/15 | **0/15** |
| green ← yellow | 0/13 | **0/13** |
| yellow ← brown | 1/20 | **0/20** |
| brown ← yellow | 0/13 | **0/13** |
| all colours: right colour accepted | 115/190 | 119/190 |
| all colours: wrong colour accepted | 75/1900 | 123/1900 |

The measured colour alone names the right colour for only 65/190 crops (backpacks, shadows and navy read
as black), so it is used only to veto clearly different colours, never shown as a confident tag. The extra wrong
accepts after are mostly among black / white / gray, which are checked loosely.

## Run it

**Mac, one command** (offline package, includes models, 320 images and the prebuilt index):

```bash
tar xzf search-09-mac-<sha>.tar.gz && cd search-09 && ./run-mac.sh     # opens http://localhost:5743
```

Needs Node 18+ (`brew install node`). RAM in use ≈ 1.7 GB (measured RSS with the three models loaded); startup ≈ 5 s.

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

## Tools

Runtime: Node.js 18+, ONNX Runtime (CPU), Chinese-CLIP, YOLOX-s, jpeg-js, pngjs. Build time only: Python `onnx` (model split), xAI Grok Imagine (test images). Tests: `node:test`, Playwright. In-house: accuracy self-test, colour checker + colour test, zip export, judge demo. Built with AI coding assistance (Claude); all code is covered by unit tests and a click-every-button browser test.

## Files

| Path | What |
|---|---|
| [`server.mjs`](server.mjs) | HTTP server and API (search, upload, export, self-test, alert) |
| [`lib/models.mjs`](lib/models.mjs) | ONNX sessions: CLIP text / image encoders, YOLOX person detector |
| [`lib/tokenizer.mjs`](lib/tokenizer.mjs) | BERT WordPiece tokenizer for Chinese-CLIP (pure JS) |
| [`lib/library.mjs`](lib/library.mjs) | snapshot index (built-in + uploads), filters, ranking |
| [`lib/rank.mjs`](lib/rank.mjs) | scoring of a description against the regions of one snapshot |
| [`lib/query.mjs`](lib/query.mjs) | time range / camera / description from a Chinese sentence |
| [`lib/colors.mjs`](lib/colors.mjs) | clothing-colour check (white balance, hue naming, CLIP colour rank) |
| [`lib/export.mjs`](lib/export.mjs) | zip export (originals, copies with the match box, CSV list, note) |
| [`lib/groundtruth.mjs`](lib/groundtruth.mjs), [`lib/evaluate.mjs`](lib/evaluate.mjs) | test-only: ground truth and the top-5 self-test |
| [`public/`](public) | web UI: search, lightbox, upload, self-test, judge demo, tutorial, 说明 |
| [`scripts/`](scripts) | model fetch / split, library generation, index build, eval, Mac package, deploy |
