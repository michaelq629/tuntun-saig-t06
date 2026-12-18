# #02 车流统计与机动车、非机动车穿行识别 · Street traffic & vehicle intrusion

SAIG order #02 for 江岸区公安分局 (Jiang’an District Public Security Bureau), mentor desk T01.
A local, offline web app that boxes **机动车 / 非机动车 / 行人** in a street picture, counts them, lets the operator draw
**步行区 / 禁行区** on the picture and save them per camera, and creates a **提示 (prompt for human review)** when a vehicle
enters a no-entry zone. Prompts are also forwarded to the unified alert board (#10).

Live demo: <https://traffic-t01.besafr.app> · Self-test numbers: the 说明 / Guide page, or `eval/results.json`.

## Acceptance criteria → where it is

| 验收标准 (points) | How it is met | Code |
|---|---|---|
| 三类目标识别准确率 ≥85% (30) | YOLOX-m COCO detector folded into the three classes; measured on hand-labelled COCO val2017 pictures | [`lib/detect.mjs`](lib/detect.mjs), [`scripts/eval.mjs`](scripts/eval.mjs) |
| 驶入禁行区事件召回 ≥80%，误报 ≤3 次/小时 (30) | Vehicle ground point (bottom-centre of its box) inside a zone; on sequences a tracked vehicle is prompted once after 2 frames inside | [`public/rules.js`](public/rules.js), [`public/events.js`](public/events.js) |
| 区域可在界面上画、可保存 (15) | Floating toolbar on the picture: 画步行区 / 画禁行区 / 保存; saved per camera in `data/zones.json` | [`public/app.js`](public/app.js), [`server.mjs`](server.mjs) `PUT /api/zones` |
| 单张图片处理 ≤1 秒 (15) | ONNX Runtime on CPU, one 640×640 pass; timing shown on every result | [`lib/detect.mjs`](lib/detect.mjs) |
| 说明完整 (10) | 说明 page: models, licences, test data, method, results, hardware | [`public/guide.html`](public/guide.html), [`public/guide.js`](public/guide.js) |

The **评审演示** button opens a side sheet that walks these five lines; “演示这一步” runs each one on the real screen and
shows the measured proof ([`public/judge.js`](public/judge.js)).

## Red lines

- No face recognition, no identity matching, no licence-plate reading: the only outputs are class, box, confidence and zone.
- Every result is a 提示 with status 待人工复核; the system never decides or acts ([`lib/alerts.mjs`](lib/alerts.mjs)).
- Fully local and offline at runtime: no cloud API is called. The only outbound request is the optional POST to the local alert board.
- No real surveillance footage: samples are AI-generated (build time only) and the test set is public (COCO).

## Architecture

```
browser (public/)                          server.mjs (Node, no framework)          lib/
 app.js   pick / upload / draw / prompts ─▶ GET  /api/analyze?sample=… (cached) ─▶ detect.mjs  YOLOX-m via onnxruntime-node
 judge.js 评审演示 side sheet              POST /api/analyze (JPEG, ≤12 MB)          alerts.mjs  store + forward to #10 board
 rules.js zones, ground point, counts  ◀── PUT  /api/zones   (data/zones.json)
 events.js tracking + 2-frame confirm      POST /api/alerts  (data/alerts.jsonl)
 scene.js canvas drawing                   GET  /api/results (eval/results.json)
```

- `rules.js` and `events.js` run unchanged in the browser and in Node (tests and self-test), so the demo and the
  measured numbers use the same logic.
- Uploads are shrunk in the browser to ≤1280 px JPEG; built-in samples are analysed on the server by name and cached,
  so slow links only fetch the picture and a small JSON.

## Models and licences

| Part | What | Licence |
|---|---|---|
| Detector | YOLOX-m (Megvii), official COCO ONNX release, input 640×640 — [`scripts/fetch-models.sh`](scripts/fetch-models.sh) | Apache-2.0 |
| Runtime | ONNX Runtime (onnxruntime-node), CPU | MIT |
| Test set | COCO val2017 — annotations CC BY 4.0, images Flickr with per-image licence (kept in `eval/coco/labels.json`) | CC BY 4.0 |
| Samples | AI-generated with xAI Grok Imagine at build time ([`scripts/gen-samples.mjs`](scripts/gen-samples.mjs), [`scripts/gen-sequences.mjs`](scripts/gen-sequences.mjs)) | generated for this project |

COCO classes are folded into the order’s classes: 机动车 = car, bus, truck; 非机动车 = bicycle, motorcycle (COCO’s
motorcycle covers e-bikes, mopeds and e-scooters); 行人 = person. A person standing on a bicycle/motorbike box is its rider
and is not counted as a pedestrian.

## Self-test (method)

`npm run eval` (≈10 min on a busy shared server) writes `eval/results.json`:

1. **3-class accuracy** on the first 200 COCO val2017 pictures that contain a vehicle plus 200 vehicle-free pictures with
   people (by id, so anyone can reproduce it — [`scripts/coco-subset.mjs`](scripts/coco-subset.mjs)). Objects ≥32×32 px count;
   a detection overlapping a labelled object with IoU ≥0.5 finds it. Reported: class accuracy of found objects (headline),
   recall and precision per class.
2. **No-entry events**: (a) AI-generated 8-second videos at 2 frames/s, hand-labelled with the frames in which a vehicle
   is inside the zone (`samples/q*/index.json`); recall, false alarms, repeats; (b) the same test zone on every COCO
   picture: recall on labelled vehicles inside it and false prompts on vehicle-free pictures, converted to false prompts
   per hour at one analysed frame every 2 s.
3. **Time per picture**: median, 95th percentile and count over 1 s.

## Run

```sh
npm install
sh scripts/fetch-models.sh               # YOLOX-m ONNX (Apache-2.0)
node scripts/gen-samples.mjs <xai-token>  # optional: build-time AI sample scenes
npm start                                 # http://localhost:5742
npm test                                  # unit + API tests
```

**Mac, one command:** `./run-mac.sh` (removes the macOS quarantine flag, starts the server on 127.0.0.1 and ::1,
prints `已启动 http://localhost:5742`, opens the browser). Hardware: any Apple-Silicon Mac or 4-core x86 PC with 8 GB RAM; no GPU.

## Files

`server.mjs` HTTP server · `lib/` detector and prompt store · `public/` pages (识别, 提示记录, 说明) · `scripts/` asset
generation, self-test, staging/promote · `tests/` `npm test` · `samples/*/index.json` sample metadata and hand labels
(pictures and model weights are build assets, not in git).
