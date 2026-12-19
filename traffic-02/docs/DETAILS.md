# #02 车流统计与禁行区穿行识别 · 技术细节 / Details

> 从 [README](../README.md) 移来的完整技术细节：方法、代码地图、测试、数据来源、技术栈。


**一台普通电脑、完全离线：框出步行街上的机动车、非机动车和行人并计数；在画面上画出禁行区，车辆一驶入就生成提示，交由民警人工复核。**

`本机离线` · `不识别人脸、不识别车牌` · `三类识别准确率 99.8%` · `找全率 86.6% / 报对率 86.6%` · `禁行区召回 87.9%` · `空闲时单张约 0.45 秒`

发单方：江岸区公安分局 · 验收导师席：T01 公共安全视觉 AI · 分支 `t01-traffic`

![识别页：小汽车驶入禁行区，三类目标按颜色框出，右侧为计数与提示](../shots/hero.jpg)

**在线演示：** <https://traffic-t01.besafr.app> — 右上角 **评审演示** 按验收标准逐条运行，每一步给出实测结果。

## 亮点

- **验收标准逐条可点**：“评审演示”侧栏里每条标准都有“演示这一步”，在真实页面上运行并显示实测数字（[`public/judge.js`](../public/judge.js)）。
- **数字都有出处**：准确率、召回、误报、耗时全部来自可复现的自测（`npm run eval`），口径写在页面上，鼠标悬停任何数字都有解释。
- **只给提示，不做定性**：每条结果都是“待人工复核”，同时推送到统一预警看板（#10）；不输出任何身份信息。
- **一辆车只报一次**：连续画面中跟踪车辆，连续 2 帧在禁行区内才提示，停着不动也不会每帧重复报。
- **为慢网络设计**：示例在服务器端按名称识别并缓存，上传前在浏览器里缩到 960 像素，缩略图约 9 KB。
- **边界测试公开**：夜间、雨、雾、逆光、模糊、低分辨率和易混物体的成绩连同薄弱点一起公开（见下）。

## 验收标准 → 代码位置

| 验收标准（分） | 怎么做到的 | 代码 |
|---|---|---|
| 三类目标识别准确率 ≥85%（30） | YOLOX-m 检测，COCO 类别合并为机动车/非机动车/行人；用 COCO val2017 人工标注图片实测 | [`lib/detect.mjs`](../lib/detect.mjs) · [`lib/metrics.mjs`](../lib/metrics.mjs) · [`scripts/eval.mjs`](../scripts/eval.mjs) |
| 驶入禁行区事件召回 ≥80%，误报 ≤3 次/小时（30） | 车辆脚点（框底部中点）落入禁行区即提示；连续画面跟踪车辆、连续 2 帧确认、一车一报 | [`public/rules.js`](../public/rules.js) · [`public/events.js`](../public/events.js) |
| 区域可在界面上画、可保存（15） | 画面上的浮动工具条：画步行区 / 画禁行区 / 保存，按摄像头保存在本机 | [`public/app.js`](../public/app.js) · [`server.mjs`](../server.mjs)（`PUT /api/zones`） |
| 单张图片处理 ≤1 秒（15） | ONNX Runtime 本机 CPU，一次 640×640 推理；每次结果都显示耗时 | [`lib/detect.mjs`](../lib/detect.mjs) · [`scripts/bench.mjs`](../scripts/bench.mjs) |
| 说明完整（10） | 说明页：工作原理、自测方法与结果、边界测试、代码地图、技术栈、SOP | [`public/guide.html`](../public/guide.html) · [`public/guide.js`](../public/guide.js) |

## 实测结果

测试集：COCO val2017 按编号顺序取 150 张有车图片 + 150 张无车有人图片，1,340 个 ≥32×32 像素的人工标注目标（标注 CC BY 4.0）。结果文件：[`eval/results.json`](../eval/results.json)。

| 类别 | 标注目标 | 类别准确率 | 找全率 | 报对率 |
|---|---|---|---|---|
| 机动车 | 297 | 100% | 85.5% | 86.4% |
| 非机动车 | 117 | 98.9% | 80.3% | 86.2% |
| 行人 | 926 | 99.9% | 87.8% | 86.8% |
| **合计** | **1,340** | **99.8%** | **86.6%** | **86.6%** |

- **三类识别准确率**＝检出的目标中类别判对的比例（交并比 ≥0.5 算检出）。找全率、报对率始终并列给出。
- **驶入禁行区**：静态图（每张 COCO 图下部中间同一测试禁行区）298 辆车提示到 263 辆（88.3%）；10 段 AI 生成连续画面（每秒 2 帧、共 80 秒、逐帧人工标注）7 次驶入提示到 5 次，误报 0 次，重复 0 次——漏掉的是画面中不到 20 像素高的电动滑板车。合计 268/305＝87.9%。150 张无车图片单帧误报 1 次（0.7%）。每小时误报以连续画面实测为准，测试时长还短，需在现场试运行中继续累计。
- **单张耗时**：演示服务器（i9-12900HK，6 线程，与其他项目共用）空闲时约 0.45 秒；负载约 23（20 核）时 30 张中位 1.11 秒。负载数字同时写在页面上。

## 边界测试

同一组 COCO 人工标注图片，用程序合成 8 种恶劣条件（[`scripts/edge-augment.py`](../scripts/edge-augment.py)，固定随机种子，框位置不变，原标注仍有效），重新识别并按同一口径打分（[`scripts/edge-eval.mjs`](../scripts/edge-eval.mjs)）。

18 张图片（76 个目标，其中禁行区内车辆 17 辆，无车图 6 张）。图片少，数字看趋势。

| 条件 | 类别准确率 | 找全率 | 报对率 | 禁行区召回 | 无车图误报 |
|---|---|---|---|---|---|
| 原图 | 100% | 90.8% | 81.2% | 82.4% | 0/6 |
| 夜间（变暗＋噪点） | 100% | 76.3% | 84.1% | 52.9% | 0/6 |
| 雨天（雨丝＋变暗） | 100% | 81.6% | 83.8% | 52.9% | 0/6 |
| 雾霾 | 100% | 88.2% | 85.9% | 70.6% | 0/6 |
| 阴天低对比度 | 100% | 88.2% | 88.2% | 58.8% | 0/6 |
| 逆光眩光 | 100% | 85.5% | 85.5% | 58.8% | 0/6 |
| 失焦模糊 | 100% | 78.9% | 80% | 52.9% | 0/6 |
| 运动模糊 | 100% | 81.6% | 82.7% | 52.9% | 0/6 |
| 低分辨率 1/4 ＋ JPEG 质量 10 | 100% | 19.7% | 88.2% | 17.6% | 0/6 |

难例子集（原图 300 张）：远处小目标 32–64 像素 620 个，找全率 80%；互相遮挡/拥挤 783 个，找全率 81.1%；大目标 1005 个，找全率 88.8%。

| 易混画面（AI 生成） | 报为机动车 | 报为非机动车 | 期望 |
|---|---|---|---|
| 无人骑的停放自行车 | 0 | 19 | 应检出为非机动车 |
| 汽车广告海报、橱窗玩具车 | 1 | 0 | 应为 0 |
| 快递纸箱、手推车 | 0 | 0 | 应为 0 |
| 雨天打伞的人群 | 0 | 0 | 应为 0 |
| 轮椅、婴儿车 | 0 | 2 | 应为 0 |

**薄弱点与对策**：类别判断在所有条件下都稳定（≈100%），下降的是“找全”。夜间、失焦、运动模糊时禁行区召回降到约 53%，低分辨率＋强压缩时几乎失效（18%）→ 现场补光或用低照度摄像机、保证码流分辨率；禁行区提示要求连续 2 帧，单帧漏检可在下一帧补上。汽车广告海报会被认成机动车、轮椅/婴儿车会被认成非机动车 → 禁行区只画在路面上（海报在墙上，脚点不在区内就不提示），人工复核排除；不到 20 像素的电动滑板车难以检出 → 禁行区画在离摄像头较近的路段；无人骑的停放自行车会被当作非机动车提示 → 人工复核时排除，后续可加“静止不提示”规则。所有结果只是提示，误报不会触发任何自动处置。

## 工作原理

```
照片 ─▶ 等比缩放到 640 ─▶ YOLOX-m（ONNX Runtime，本机 CPU）─▶ 按三类去重（NMS）
   ─▶ 类别合并：机动车 / 非机动车 / 行人，骑车人并入车辆
   ─▶ 车辆脚点是否在 步行区 / 禁行区 内（射线法）─▶ 连续 2 帧确认、一车一报
   ─▶ 提示（待人工复核）─▶ 统一预警看板 #10
```

## 代码地图

| 文件 | 作用 | 关键函数 |
|---|---|---|
| [`server.mjs`](../server.mjs) | HTTP 服务：示例按名称识别并缓存、区域保存、提示接口 | `/api/analyze`、`PUT /api/zones`、`/api/alerts` |
| [`lib/detect.mjs`](../lib/detect.mjs) | YOLOX-m 推理：缩放、解码、分类去重、类别合并、骑车人 | `detect()`、`markRiders()` |
| [`lib/alerts.mjs`](../lib/alerts.mjs) | 保存提示并推送到 #10 看板 | `createAlert()` |
| [`lib/metrics.mjs`](../lib/metrics.mjs) | 自测打分口径（准确率、禁行区召回与误报） | `classify()`、`zoneStills()` |
| [`public/rules.js`](../public/rules.js) | 区域规则（浏览器与自测共用同一份代码） | `zoneHits()`、`inPoly()`、`counts()` |
| [`public/events.js`](../public/events.js) | 连续画面：跟踪、2 帧确认、一车一报 | `track()`、`runSequence()` |
| [`public/app.js`](../public/app.js) | 识别页：选图、画区域、保存、提示 | `run()`、`checkZones()`、`saveZones()` |
| [`public/judge.js`](../public/judge.js) | 评审演示侧栏 | `STEPS` |
| [`scripts/`](../scripts) | 构建时生成示例、COCO 测试集、自测、边界测试、测速 | `eval.mjs`、`edge-eval.mjs`、`bench.mjs` |
| [`tests/`](../tests) | `npm test`：规则单元测试与接口端到端测试 | |

## 一键运行

```sh
npm install
sh scripts/fetch-models.sh     # 下载 YOLOX-m ONNX（Apache-2.0），只需一次
npm start                      # 打开 http://localhost:5742
npm test                       # 单元 + 接口测试
python3 -I scripts/edge-augment.py eval/coco/labels.json eval/coco/images eval/edge 12 6   # 生成边界测试图（需先 node scripts/coco-subset.mjs）
npm run eval                   # 复现自测、边界测试和测速
```

**Mac 一条命令：** `./run-mac.sh`（去掉 macOS 隔离标记、在 127.0.0.1 和 ::1 上启动、打印“已启动 http://localhost:5742”并打开浏览器）。
硬件：任一 Apple Silicon Mac，或 4 核 x86、8 GB 内存的电脑；不需要显卡。

## 红线保证

- 不做人脸识别、不做身份比对、不识别车牌：输出只有类别、框、置信度和区域。
- 所有结果只是“提示”，状态为“待人工复核”，系统不自动定性、不自动处置（[`lib/alerts.mjs`](../lib/alerts.mjs)）。
- 运行时完全本机离线，不调用任何云端接口；唯一的对外请求是可选地推送到本机的统一预警看板。
- 不使用任何真实监控画面：示例为 AI 生成（仅构建时），测试集为公开数据集。

## 技术栈

| 工具 | 用途 | 许可证 |
|---|---|---|
| Node.js 22 | 运行服务 | MIT |
| onnxruntime-node 1.31 | 本机 CPU 推理 | MIT |
| jpeg-js 0.4 | 服务器端 JPEG 解码 | BSD-3-Clause |
| YOLOX-m（旷视官方 ONNX） | 目标检测模型 | Apache-2.0 |
| COCO val2017 | 准确率、召回自测数据 | CC BY 4.0 |
| xAI Grok Imagine | 仅构建时生成示例街景、连续画面和易混画面，运行时不调用 | — |
| Pillow · ffmpeg | 构建时合成边界条件、视频抽帧、缩略图 | HPND · LGPL |
| playwright-core · node:test | 浏览器测试与截图、单元与接口测试 | Apache-2.0 · MIT |

自研部分：画面区域编辑器、评审演示侧栏、准确率/召回自测与边界测试程序、连续画面跟踪、服务器端示例缓存。代码在 AI 编程助手（Claude）协助下编写，全部经过测试。

![评审演示侧栏](../shots/judge.jpg)

---

## English summary

Local, offline web app for SAIG order #02 (Jiang’an District Public Security Bureau): boxes motor vehicles, non-motor
vehicles and pedestrians, counts them, lets the operator draw walking / no-entry zones per camera, and creates a prompt
for human review when a vehicle enters a no-entry zone (also forwarded to the #10 alert board). Detector: YOLOX-m
(Apache-2.0) on ONNX Runtime CPU. Measured on 300 hand-labelled COCO val2017 pictures: class accuracy 99.8%,
recall 86.6%, precision 86.6%; no-entry recall 268/305 (87.9%). No face recognition, no identity matching, no plate
reading; fully offline at runtime. Run: `npm install && sh scripts/fetch-models.sh && npm start`, or `./run-mac.sh`
on a Mac. Self-test: `npm run eval`. Tests: `npm test`.
