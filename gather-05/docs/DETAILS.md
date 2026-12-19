# #05 异常聚集识别 · 技术细节 / Details

> 从 [README](../README.md) 移来的完整技术细节：方法、代码地图、测试、数据来源、技术栈。


**一句话：** 同一机位的连续画面里，本机数清每个区域有几个人、人群动没动，识别 **人数突增** 和 **长时间围聚**；排队区、表演区和活动时段按白名单只记录不提示。只出“提示”，交民警复核，不认人、不联网。

`离线运行` · `不识别人脸、不比对身份` · `误报 0 次/小时（2.2 小时正常画面）` · `突增 + 围聚 两类都识别` · `EN / 中文`

发单方 江岸区公安分局 · 导师席 T01 · SAIG 黑客松 · 赛题 #05（B 级，60 分）

| 在线演示 | 入口 |
|---|---|
| 识别页（首页） | https://gather-t01.besafr.app |
| 评审演示（按验收标准逐条自动演示） | 首页右上角“评审演示” |
| 工作原理 · 说明与演示脚本 | https://gather-t01.besafr.app/guide#how · https://gather-t01.besafr.app/guide |
| 提示记录（管理） | https://gather-t01.besafr.app/admin |

![首页：“突然聚集＋围聚”示例跑完，右侧大色块是最新提示，人数曲线上红线是提示时刻](../shots/05-home.jpg)

## 快速开始

```bash
npm install --omit=dev
scripts/build/export-models.sh <校准图片目录>   # 一次，生成 models/（只在构建时需要 Python）
PORT=5816 npm start                            # 打开 http://localhost:5816
```

Mac（Apple Silicon）：`./run-mac.sh`，清除隔离属性、检查 Node 20+、启动并打开浏览器。示例连续画面放在 `samples/`（不进 git，随部署目录分发）。

## 工作原理

```
浏览器 public/                                   本机服务 server.mjs（Node.js，无框架）
 同一机位多张图 → 缩到 768px JPEG ─ POST /api/analyze ─▶ lib/infer.mjs（ONNX Runtime）
 内置示例 ─────────────────────── GET /api/analyze?set= ─▶ lib/samples.mjs（缓存 + 本机重新计时）
                                                    DM-Count 密度图（超密集 512px 先估，>170 人用它，否则街道 768px）
                                                    YOLO11n 人框（人很少 <12 时按框计数）
 ◀── 人数 + 密度图（uint8/base64）+ 人框 + 耗时 ──┘
 public/geometry.js     各区域人数（普通区域扣掉白名单区域）
 public/gather-rules.js 静止度 = 1 − Σ|相邻两张密度差| ÷ Σ(两张之和)
                        突增：5 分钟内比最低值 +≥15 人且 +≥60%，连续 2 张
                        围聚：≥12 人、静止度 ≥0.5、持续 ≥4 分钟；同区同类 15 分钟冷却
                        白名单：排队区 / 表演区 / 活动时段 → 只记录（灰线）
 提示（截图右下角嵌人数曲线）── POST /api/alerts ─▶ lib/alerts.mjs → data/alerts.jsonl（只追加）+ 转发 #10 看板
```

| 文件 | 作用 |
|---|---|
| [server.mjs](../server.mjs) | 入口：把路由接到 lib/ 里的函数 |
| [lib/infer.mjs](../lib/infer.mjs) | 解码、预处理、三个 ONNX 模型、自动选模型、计时 |
| [lib/samples.mjs](../lib/samples.mjs) | 内置示例按名字分析、缓存、本机重新计时 |
| [lib/alerts.mjs](../lib/alerts.mjs) | 提示校验（只收 #05）、只追加记录、转发 #10 看板 |
| [lib/sequence.mjs](../lib/sequence.mjs) | Node 侧整段序列判定（自测脚本和端到端测试共用） |
| [lib/http.mjs](../lib/http.mjs) | gzip、`no-transform`、给脚本/样式加 `?v=` 版本号 |
| [public/gather-rules.js](../public/gather-rules.js) | 识别规则（纯函数）：静止度、活动时段、突增/围聚/确认/冷却/白名单 |
| [public/app.js](../public/app.js) · [index.html](../public/index.html) | 识别页：区域、白名单、规则、曲线、提示、评审演示 |
| [public/admin.html](../public/admin.html) | 提示记录：汇总、筛选、详情、导出 CSV |
| [public/guide.html](../public/guide.html) | 说明：工作原理、演示脚本、规则、模型许可证、误报自测、硬件、部署、SOP |

## 验收标准 → 实现与自测

| 标准 | 分 | 实现 | 自测结果 |
|---|---|---|---|
| ① 突增和围聚两类都能识别 | 35 | [gather-rules.js](../public/gather-rules.js) `evaluate` | “突然聚集＋围聚”示例：第 8 张突增、第 12 张围聚（端到端测试用真模型跑） |
| ② 白名单区域和时段生效 | 25 | 区域类型排队区/表演区、活动时段（可跨午夜）；普通区域扣掉白名单区域：[app.js](../public/app.js) `recompute`、`inPeriod` | 排队、表演示例 0 条提示、有“拦下”记录；14:10 落在 14:00–16:00 活动时段 → 拦下 |
| ③ 误报每小时 ≤3 次 | 20 | 连续 2 张确认 + 15 分钟冷却；自测 [scripts/falsealarm.mjs](../scripts/falsealarm.mjs) | 8 段正常人流 96 张折合 2.2 小时：**0 次/小时** |
| ④ 提示带截图和人数曲线 | 10 | 截图右下角嵌人数曲线，提示列表另有曲线：[app.js](../public/app.js) `alertSnapshot` | 截图 ≤200 KB，推送 #10 看板 |
| ⑤ 说明完整 | 10 | [public/guide.html](../public/guide.html) 和本 README | 评审演示第 ⑤ 步自动检查说明页内容 |

**默认值的理由：** 突增同时要求绝对人数（+15）和比例（+60%），避免人少时 3→6、人多时 200→215 这类波动；和 5 分钟窗口内最低值比，人数逐渐涨上来也能发现。围聚要求“人够多 + 基本不动 + 持续够久”三条都满足，正常走动的人流静止度约 0.2–0.3，等红灯、拍照这类短暂停留不提示。连续 2 张确认和 15 分钟冷却是把误报压到每小时 3 次以下的主要手段。所有规则都能在“识别规则”页签里改。

**误报测法偏严：** 示例相邻两张实际只隔约 0.8 秒，按 90 秒间隔折算，人走动得比真实少、静止度偏高，更容易误报“围聚”；即便如此仍为 0 次。

## 截图

![提示记录：汇总、按类型筛选、截图（右下角嵌人数曲线）和判定依据](../shots/05-admin.jpg)

## 边界测试

[scripts/edgecases05.mjs](../scripts/edgecases05.mjs) 用 [scripts/build/degrade.py](../scripts/build/degrade.py) 合成夜间 / 雾条件后重跑同一套模型和规则（合成近似，不等于真实夜景或雾天）。

| 条件 | 突增 / 围聚 示例 | 正常人流误报 |
|---|---|---|
| 原图（AI 示例） | 第 8 张 突增，第 12 张 围聚 | 0（2.2 小时） |
| 夜间（变暗 + 噪点） | 第 10 张 突增（晚 2 张）；围聚 漏报 | 0 |
| 雾 / 霾 | 突增、围聚 都漏报 | 0 |

**弱点：** 恶劣条件下系统都是少数人：提示晚到或漏报，不会多报。**对策：** 夜间用红外 / 低照度摄像头、夜间时段放宽围聚人数；雾天开启自动拉伸对比度（同一计数模型在 ShanghaiTech 合成雾图上误差 52% → 12.7%，尚未默认开启）。

## 红线

| 承诺 | 怎么保证 |
|---|---|
| 不做人脸识别、身份比对 | 只有人群密度图和 COCO “person” 框两个模型（[lib/infer.mjs](../lib/infer.mjs)）；静止度只比较相邻两张的人群分布，不跟踪任何人 |
| 结果只是提示，人工复核 | 服务端只有“记录并转发”（[lib/alerts.mjs](../lib/alerts.mjs)），状态固定“待人工复核”，没有自动处置路径 |
| 本地离线 | 模型、脚本、样式都在本机；唯一出站请求是可选的 #10 看板（`BOARD_URL`，空＝关闭） |

## 数据模型

提示记录在 `data/alerts.jsonl`，一行一条，只追加：

| 字段 | 含义 |
|---|---|
| `id` | `L` 开头的编号 |
| `source` | 固定 `05` |
| `type` · `level` | `人数突增`（`orange`）或 `长时间围聚`（`yellow`） |
| `camera` · `zone` · `location` | 摄像头编号、区域名、看板地图上的位置（0–1） |
| `time` · `count` · `confidence` | 画面时间、区域人数、置信度 |
| `title` · `detail` | 提示标题和判定依据（例如“5 分钟内从 10 人升到 32 人…”） |
| `status` · `board` | 固定 `待人工复核`；#10 看板返回结果 |
| `snap` | 截图地址 `/api/snap/<id>.jpg`（文件在 `data/snaps/`） |

## 环境变量

见 [.env.example](../.env.example)：`PORT`（默认 5816）、`HOST`（默认 127.0.0.1）、`BOARD_URL`（#10 看板，空＝不推送）、`DATA_DIR`、`ACCESS_KEY`（设置后提示接口和管理页需要先打开 `/?key=…`）、`ORT_THREADS`、`COREML`（Mac 检测器用 CoreML，`0` 关闭）、`WARM_SAMPLES`（`0` 跳过启动时样例预热）。

## 测试

```bash
npm test          # 单元测试 + 端到端测试（起临时服务，用真模型跑 4 组示例），不需要浏览器
npm run lint      # 代码里不允许注释（只允许 // quirk:）
npm run test:ui   # 可选：Playwright 浏览器测试，点遍每个按钮并跑完评审演示 5 步（需要 Chromium）
```

| 测试 | 内容 |
|---|---|
| [tests/unit/gather-rules.test.mjs](../tests/unit/gather-rules.test.mjs) | 突增（需连续 2 张）、小数波动不报、围聚、走动人流不算围聚、排队/表演白名单、活动时段（含跨午夜）、冷却、改规则立即生效、静止度 |
| [tests/unit/alerts.test.mjs](../tests/unit/alerts.test.mjs) | 只收 #05、等级校验、字段截断、截图保存、转发看板、看板断开不丢提示、关闭推送、坏 JSON |
| [tests/unit/geometry.test.mjs](../tests/unit/geometry.test.mjs) · [http.test.mjs](../tests/unit/http.test.mjs) | 区域人数、白名单扣除、人框脚点；版本号、路径不能越界 |
| [tests/e2e/server.test.mjs](../tests/e2e/server.test.mjs) | 首页就是 #05、旧 `/gathering` 跳转、说明页完整、真模型跑“突然聚集”出两类提示、排队/表演被拦下、正常人流 0 提示、上传 JPEG、提示记录与截图、拒绝 #01 提示和跨站请求 |

## 模型与许可证

模型文件不进 git，用 [scripts/build/export-models.sh](../scripts/build/export-models.sh) 从公开来源重建。

| 文件 | 来源 | 许可证 |
|---|---|---|
| `DM-Count_SHA.int8.onnx` · `DM-Count_SHB.int8.onnx` | DM-Count（Wang et al., NeurIPS 2020），权重取自 [LWCC 发布包](https://github.com/tersekmatija/lwcc_weights)，导出 ONNX 后 INT8 量化 | MIT |
| `yolo11n.onnx` | Ultralytics YOLO11n（COCO），只用 person 类 | **AGPL-3.0**（商用需另购许可或换检测器） |
| 运行时 | onnxruntime-node · jpeg-js | MIT · BSD-3 |

示例连续画面和误报自测画面：xAI Grok Imagine 在**构建时**生成的 AI 视频抽帧，不是真实监控；运行时不调用任何 AI 接口。开发中使用了 AI 编程助手（Claude），全部代码经过审阅并由测试验证。

---

## English

**Abnormal gathering detection (#05) · Gather Watch.** In a sequence of frames from one camera it counts people per zone and measures whether the crowd moves, and raises a prompt for a **sudden rise** or a **long gathering**. Queue zones, stage zones and event periods are recorded but never prompted. Prompts go to officers for review; no face recognition, no identity, no network.

Live: https://gather-t01.besafr.app · guide https://gather-t01.besafr.app/guide · alert log https://gather-t01.besafr.app/admin · the orange “Judge demo” button runs every rubric line on built-in samples.

**Quick start:** `npm install --omit=dev`, then `scripts/build/export-models.sh <calibration-dir>` once, then `PORT=5816 npm start`. On a Mac: `./run-mac.sh`.

**How it works:** the browser resizes frames to 768 px; the local server runs DM-Count density models (dense model at 512 px as a probe, street model at 768 px otherwise) and YOLO11n person boxes for sparse scenes, all on ONNX Runtime. Per zone, the page sums the density map (ordinary zones leave whitelisted areas out) and computes stillness = 1 − Σ|frame-to-frame density change| ÷ Σ(both). Rules in `public/gather-rules.js`: a rise is +≥15 people and +≥60% over the 5-minute low on 2 frames in a row; a gathering is ≥12 people with stillness ≥0.5 for ≥4 minutes; 15 minutes of quiet per zone and type. Prompts carry a snapshot with the people curve inset, are appended to `data/alerts.jsonl` and forwarded to the #10 board.

**Rubric results:** ① the gathering sample raises a rise at frame 8 and a gathering at frame 12; ② the queue and street-show samples raise no prompt and record held events, and an event period (14:00–16:00 with the first frame at 14:10) holds the rise sample; ③ 0 false alarms per hour over 8 normal-flow sequences (96 frames, 2.2 hours at 90 s per frame; strict, because consecutive frames are really ~0.8 s apart); ④ every prompt has a ≤200 KB snapshot with the curve; ⑤ full guide at `/guide`.

**Edge cases:** at night the rise is 2 frames late and the gathering is missed; in fog both are missed; no false alarms in either. The system undercounts in bad conditions, so the risk is late prompts, not extra ones. Mitigations: IR / low-light cameras, a lower gathering head-count at night, automatic contrast stretch for fog.

**Red lines:** only a density model and a COCO “person” detector, no face or identity model; stillness compares crowd distributions and tracks nobody; the server only records and forwards prompts with the status “waiting for human review”; the only outbound request is the optional #10 board.

**Tests:** `npm test` runs unit tests and an end-to-end test that starts a throw-away server and runs the real models over all four samples (no browser needed); `npm run lint` fails on any code comment except `// quirk:`; `npm run test:ui` is the optional Playwright suite that clicks every control and runs all 5 judge steps.

**Environment:** see `.env.example` — `PORT` (5816), `HOST`, `BOARD_URL` (empty = off), `DATA_DIR`, `ACCESS_KEY`, `ORT_THREADS`, `COREML`, `WARM_SAMPLES`.

**Models and data:** DM-Count (MIT, LWCC weights, INT8 ONNX), YOLO11n (AGPL-3.0; commercial use needs a licence or another detector), onnxruntime-node (MIT), jpeg-js (BSD-3). Sample footage is AI-generated with xAI Grok Imagine at build time, not real surveillance. Built with AI coding assistance (Claude); all code reviewed and tested.

Licence: MIT ([LICENSE](../LICENSE)).
