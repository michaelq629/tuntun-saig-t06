# #06 管制刀具识别 · 技术细节 / Details

> 从 [README](../README.md) 移来的完整技术细节：方法、代码地图、测试、数据来源、技术栈。


**一台普通电脑、完全离线：不光找亮出来的长刀，也找“只露出一点”的刀——袖口的刀柄、后裤袋/腰间/购物袋里露出的刀、贴腿或藏在背后的刀；不把雨伞、自拍杆、长面包、扇子、笔、钥匙、大葱当成刀。每条提示带置信度和局部放大图，交民警人工复核。**

`本机离线` · `不做人脸识别、不做身份比对` · `露出刀具召回 88.1%` · `隐蔽/部分可见召回 95.8%` · `易混物误报 1.1%` · `单张 0.19 秒（Mac M4）` · `两个 Apache-2.0 模型 + 6 KB 线性层`

发单方：江岸区公安分局 · 验收导师席：T01 公共安全视觉 AI · 难度 A（80 分）

![识别页：刀具被细紫框标出，右侧为局部放大图、置信度和“部分可见”标记](../shots/hero.jpg)

| 隐蔽携带（只露出刀柄） | 评审演示（逐条验收） | 手机 |
|---|---|---|
| ![隐蔽携带](../shots/conceal.jpg) | ![评审演示](../shots/judge.jpg) | ![手机](../shots/phone.jpg) |

**在线演示：** <https://knife-t01.besafr.app> · **评审演示：** [knife-t01.besafr.app/?notour=1](https://knife-t01.besafr.app/?notour=1) → 右上角 **评审演示** 按验收标准逐条运行（含“隐蔽携带”一步），每一步在页面上实际识别并给出实测数字；**演示教程** 4 步带你走完一遍。

## 亮点 / 与众不同之处

- **不只看手，也看腰间和口袋**：真实情况里很少有人大白天把刀亮出来。每个人取左右手、腰间/口袋三个区域，小区域放大到 224 像素再判断，露出一截刀柄也看得到；命中时卡片标 **“部分可见”**。
- **换台电脑结论不变**：图像模型用 fp32，Mac 和服务器对同一张图算出的分数逐位一致（20 张图核对，0 处不同）；int8 版两台机器最多差 0.24，已弃用。
- **画面发灰时多看一眼**：雾、阴天、逆光、夜间的局部图对比度低，再看一次“拉伸对比度”的版本，新图测试集上雾天召回从 43% 升到 70%、阴天 67%→83%、逆光 57%→77%，误报不增加。
- **两层把关，误报压在 5% 以内**：Chinese-CLIP 图像向量 → ① 32 条中文描述（刀 vs 雨伞/自拍杆/长面包/扇子…）零样本判断；② 一个只在调整集上训练的 6 KB 线性层，专门分清“后裤袋里的刀柄”和“后裤袋里的梳子/手机”。任一认为是刀就提示，两者都按同一规则在调整集上校准。
- **留出集说真话**：每类测试图都分两批，第二批换了人物、衣着、场景，从未参与训练或调参，成绩单独列出。
- **复核员一眼看懂**：画面上只有细框和一个数字；右侧放大图、置信度条、阈值刻度、“更像「一串钥匙」x%”、“位置：腰间/口袋”。
- **只给提示**：状态固定“待人工复核”，推送到 #10 统一预警看板（截图嵌入放大图，≤200 KB）。

## 评分标准 → 代码/测试

| 验收标准（分） | 怎么做到的 | 代码 |
|---|---|---|
| 道具刀具露出时召回 ≥80%（35） | 每人两手区域 + 检测到的细长物（小模型常把刀身认成棒/牙刷/手机）都交给验证；零样本描述 + 线性层 | [`lib/detect.mjs`](../lib/detect.mjs) `candidates()` · [`lib/probe.json`](../lib/probe.json) |
| （补充）隐蔽/部分可见 | 腰间/口袋区域、放大后验证、线性层 | [`lib/detect.mjs`](../lib/detect.mjs) `bodyZones()` · [`scripts/train-probe.mjs`](../scripts/train-probe.mjs) |
| 常见长条物误报 ≤5%（30） | 易混物全部列为反面描述；线性层的分界线按“调整集误报 ≤2.5%”的事先规则选定 | [`lib/prompts.mjs`](../lib/prompts.mjs) · [`scripts/train-probe.mjs`](../scripts/train-probe.mjs) · [`public/rules.js`](../public/rules.js) |
| 提示带置信度和放大图（15） | 命中区域再细分定位；右侧放大卡片；推送截图嵌入放大图 | [`lib/detect.mjs`](../lib/detect.mjs) `localize()` · [`public/app.js`](../public/app.js) `cropTo()` `makeSnapshot()` · [`lib/alerts.mjs`](../lib/alerts.mjs) |
| 单张图片处理 ≤1 秒（10） | YOLOX-tiny 416（比 YOLOX-s 640 快 6 倍）；局部图合成一批一次算完；最大的人看两手和腰间，第二个人两手合成一个局部图（平均约 4 个局部图）；最大的人先算，已确定命中就不算后面的；启动时预热；页面上显示每张实测耗时 | [`lib/detect.mjs`](../lib/detect.mjs) `CFG` `embedCrops()` |
| 说明完整（10） | 说明页 /guide：工作原理、模型与许可证、自测、隐蔽携带、误报对照、边界测试、代码地图、SOP | [`public/guide.html`](../public/guide.html) · [`public/guide.js`](../public/guide.js) |

## 实测结果（本版 vs 第二版 vs 第一版）

测试图全部由 xAI Grok 图像接口在构建时生成（演员手持/携带影视道具刀的武汉街景，以及拿雨伞、自拍杆、笔、钥匙等的行人），**没有任何真实监控图片**。每张图的提示词保存在 `samples/*/prompts.jsonl`，标注逐张目视核对。结果文件：[`eval/results.json`](../eval/results.json)（第三版在 Mac M4 上离线实测），复现：`npm run eval`。

| 指标 | 第一版（YOLOX-s + 零样本，int8） | 第二版（+ 隐蔽携带线性层，int8） | **本版（第四版，fp32）** |
|---|---|---|---|
| 露出刀具召回（42 张） | 36/42＝85.7% | 36/42＝85.7% | **37/42＝88.1%** ✓ |
| 其中新图测试集（从未用于调整） | 15/18 | 13/18 | **15/18** |
| 隐蔽/部分可见召回（48 张） | 未测 | 43/48＝89.6% | **46/48＝95.8%** |
| 其中新图测试集 | — | 22/24 | **23/24** |
| 易混物误报 | 3/64（8 类长条物） | 4/94＝4.3% | **1/94＝1.1%** ✓ |
| 新图·雾天 / 阴天 / 逆光 / 夜间召回 | — | 12/30 · 20/30 · 17/30 · 10/30（离线模拟） | **21/30 · 25/30 · 25/30 · 16/30** |
| 单张耗时（中位） | 2.41 秒（共用服务器） | 1.36 秒（共用服务器） | **0.18 秒（Mac M4 空闲时，95% 0.24 秒，400 次 0 次超过 1 秒）** ✓；共用公网服务器 1.43 秒（负载很高时；负载约 7 时约 1.0 秒） |
| Mac 与服务器分数一致 | — | 否（int8，最多差 0.24） | **是（fp32，20 张逐一核对，0 处不同）** |

| 测试集 | 刀具图 | 找到 | 召回 | 易混物图 | 误报 |
|---|---|---|---|---|---|
| 露出·第一批（调整集） | 24 | 22 | 91.7% | 40 | 0 |
| 露出·新图测试集 | 18 | 15 | 83.3% | 24 | 0 |
| 隐蔽·第一批（调整集） | 24 | 23 | 95.8% | 15 | 0 |
| 隐蔽·新图测试集 | 24 | 23 | 95.8% | 15 | 1 |

召回＝刀具图中至少一处达到阈值（50%）的比例；误报＝易混物图中出现任何提示（按整张图计）。只露出很少一点的 5 张找到 4 张。

**耗时（如实）**：Mac M4 空闲时用线上同一份代码实测 200 张示例图 × 2 遍（不用缓存，8 线程）：中位 0.18 秒、95% ≤0.24 秒、最长 0.33 秒，400 次里 0 次超过 1 秒（脚本 [`scripts/bench.mjs`](../scripts/bench.mjs)）。公网演示服务器（i9-12900HK，与其他项目共用）上，第四版把第二个人的两手合成一个局部图、最大的人先算、已确定命中就不再算后面的，同样 200 张：中位 1.97→1.43 秒、95% 3.95→2.87 秒（测时负载 11–24/20 核）；负载约 7 时交替实测中位 1.39→1.02 秒。也就是说公网服务器在别的项目很忙时仍会超过 1 秒；评审现场用 Mac 运行 `./run-mac.sh` 即为上述 Mac 实测条件。

### 隐蔽携带 / 部分可见（按情形）

| 情形 | 找到 / 图片 |
|---|---|
| 袖口露出刀柄 | 3/4 |
| 袖口露出刀尖 | 4/4 |
| 后裤袋露出刀柄 | 4/4 |
| 腰间别着刀 | 4/4 |
| 背包侧袋露出刀柄 | 4/4 |
| 购物袋露出刀 | 4/4 |
| 贴腿握刀 | 3/4 |
| 藏在背后 | 4/4 |
| 手掌遮住大半 | 4/4 |
| 被行人挡住一部分 | 4/4 |
| 远处小目标 | 4/4 |
| 报纸包着露刀尖 | 4/4 |

### 误报对照表（按易混物类别）

| 易混物 | 图片 | 误报 | 最高分 |
|---|---|---|---|
| 长面包 | 10 | 0 | 5.5% |
| 扇子 | 10 | 0 | 6.6% |
| 手机/平板 | 10 | 0 | 44.9% |
| 自拍杆 | 10 | 1 | 99.2% |
| 雨伞 | 10 | 0 | 4.2% |
| 纸筒/海报 | 8 | 0 | 26% |
| 钓鱼竿 | 8 | 0 | 21.5% |
| 拐杖/棍/扫帚 | 8 | 0 | 4.9% |
| 口袋里的笔 | 2 | 0 | 18.6% |
| 袋里的大葱 | 2 | 0 | 6% |
| 钥匙 | 2 | 0 | 22.7% |
| 梳子 | 2 | 0 | 6.2% |
| 锤柄 | 2 | 0 | 27.1% |
| 水瓶 | 2 | 0 | 0.6% |
| 杂志 | 2 | 0 | 19.4% |
| 手电筒 | 2 | 0 | 0.9% |
| 金属尺 | 2 | 0 | 0.6% |
| 筷子 | 2 | 0 | 1.1% |

### 阈值扫描

| 阈值 | 露出召回 | 隐蔽召回 | 误报率 |
|---|---|---|---|
| 30% | 88.1% | 95.8% | 3.2% |
| 40% | 88.1% | 95.8% | 3.2% |
| 50%（默认） | 88.1% | 95.8% | 1.1% |
| 60% | 88.1% | 93.8% | 1.1% |
| 70% | 88.1% | 93.8% | 1.1% |
| 80% | 85.7% | 87.5% | 1.1% |

## 边界测试 / Edge cases

主列用**新图测试集**（从未用于训练或校准）合成：每种条件 30 张刀具图 + 8 张易混物图（[`scripts/edge-augment.py`](../scripts/edge-augment.py) `--held`，固定随机种子）；参考列是第一批图片在同样条件下的结果；另有 AI 直接生成的困难场景。

| 条件 | 新图测试集召回（本版） | 第二版（离线模拟） | 新图易混物误报 | 第一批合成图（参考） |
|---|---|---|---|---|
| 夜间 | 16/30（53.3%） | 10/30 | 0/8 | 0/6 |
| 雨天 | 7/30（23.3%） | 8/30 | 0/8 | 1/6 |
| 雾天 | 21/30（70%） | 12/30 | 1/8 | 3/6 |
| 阴天低对比 | 25/30（83.3%） | 20/30 | 1/8 | 5/6 |
| 逆光反光 | 25/30（83.3%） | 17/30 | 0/8 | 6/6 |
| 虚焦 | 8/30（26.7%） | 5/30 | 0/8 | 0/6 |
| 运动模糊 | 12/30（40%） | 10/30 | 1/8 | 3/6 |
| 低清 JPEG | 4/30（13.3%） | 4/30 | 0/8 | 0/6 |
| 特殊角度：俯拍/仰拍（生成） | 2/2 | | — | |
| 半遮挡：包里/腿后（生成） | 2/2 | | — | |
| 夜间雨伞，应不提示（生成） | — | | 0/1 | |
| 逆光（生成） | 1/1 | | — | |
| 夜间（生成） | 1/1 | | — | |
| 雨天（生成） | 1/1 | | — | |
| 远处小目标（生成） | 0/2 | | — | |

## 已知不足

- 召回低于 80% 的条件：夜间（53.3%）、雨天（23.3%）、雾天（70%）、虚焦（26.7%）、运动模糊（40%）、低清 JPEG（13.3%）。雨、低清、虚焦、夜间最弱——224 像素的图像模型看不清刀身；“拉伸对比度”对雾、阴天、逆光有效，对雨丝和低清无效；先提亮再判断也没用。对策：这类点位配补光或更高分辨率抓拍。
- 手部只看最大的 2 个人、腰间只看最大的 1 个人：人很多、带刀的人又不在最前面时会漏（新图测试集里的露出刀具漏报多是这样）。
- 测试图全部是 AI 生成的道具刀画面，人物和姿势有限，带刀的人多半在画面最前面；线性层只在 72 张调整图上训练，正式部署前必须用本地同意拍摄的照片复测并重新校准（见 /guide 的 SOP 第 2 步）。
- 刀完全藏在包里或衣服里、一点都看不到时，不会也不应提示。

## 工作原理

```
图片 ──► ① YOLOX-tiny 416（COCO）        ──► ② Chinese-CLIP ViT-B/16 图像塔（fp32，一批算完）──► ③ 提示（只是提示）
         找人 → 最大的人的左右手和腰间口袋       每个局部图放大到 224 → 512 维向量             置信度 ≥ 阈值 → 定位
         + 第二个人的两手（合成一个局部图）                发灰的局部图再看一次拉伸对比度的版本            放大图 + 置信度 + 部分可见
         + 最多 2 个细长物（刀/棒/牙刷/手机）  a. 32 条中文描述（零样本，只看手部）           → 人工复核 / #10 看板
         平均约 4 个局部图                    b. 6 KB 线性层（隐蔽携带）；置信度 = max(a, b)
```

- **为什么不直接用 COCO 的 “knife”**：它学的多是桌上的菜刀，街景里人手中的刀大多漏掉。
- **为什么加线性层**：只靠描述（零样本）时，隐蔽携带的召回只有约一半；把“露出的刀柄”之类描述加进去，召回上去了，但笔、钥匙、梳子也被当成刀（15 张易混物里 10 张以上误报）。线性层在冻结的图像向量上学这条分界线，参数只有 513 个，不改动大模型。
- **试过但没用的**：int8 量化图像塔（Mac 与服务器分数最多差 0.24，同一张图换台电脑结论会变）；暗画面先提亮再判断（召回没升，误报多 1 张）；看第 3 个人、上身/袖口、背包区域（误报超过预算）；用合成雨雾夜间图训练线性层或 64 维隐藏层的小网络（在 Mac 上训练，新图测试集上都不比现在好）。

## 代码地图

| 文件 | 作用 |
|---|---|
| [`server.mjs`](../server.mjs) | 本机 HTTP 服务：页面、按名称识别样例（带缓存）、上传识别、提示记录 |
| [`lib/detect.mjs`](../lib/detect.mjs) | 两阶段识别：YOLOX 解码、候选区域、CLIP 向量、零样本 + 线性层打分、定位 |
| [`lib/prompts.mjs`](../lib/prompts.mjs) · [`lib/explain-prompts.mjs`](../lib/explain-prompts.mjs) | 判定用 32 条描述；解释用 97 条描述（“更像什么”、“部分可见”） |
| [`lib/probe.json`](../lib/probe.json) | 线性层权重和校准（由 [`scripts/train-probe.mjs`](../scripts/train-probe.mjs) 生成） |
| [`lib/alerts.mjs`](../lib/alerts.mjs) | 提示校验、本机记录、推送 #10 看板 |
| [`public/rules.js`](../public/rules.js) | 阈值与合并规则（浏览器、服务器、自测共用） |
| [`public/app.js`](../public/app.js) · [`judge.js`](../public/judge.js) · [`tour.js`](../public/tour.js) | 识别页、评审演示、首次引导 |
| [`public/admin.js`](../public/admin.js) · [`guide.js`](../public/guide.js) | 提示记录（筛选、导出）、说明页 |
| [`scripts/`](../scripts) | 生成测试图、合成边界条件、量化、特征导出、训练线性层、自测 |
| [`tests/`](../tests) | 单元测试、浏览器逐个点击测试 |

## 一键运行

- **Mac（安装脚本）**：`curl -fLO https://knife-t01.besafr.app/dl/knife06-install.sh && bash knife06-install.sh`（默认装到 `~/saig-t01/knife-06`，可用 `KNIFE_HOME` 改；已装好时只更新代码，模型按校验和复用），之后 `./run-mac.sh` 启动，打开 <http://localhost:5749>，右上角 **评审演示** 逐条运行验收标准。
- **Mac（完整包）**：下载 [完整包（含模型）](https://knife-t01.besafr.app/dl/knife06-full.tgz)，`tar -xzf knife06-full.tgz && cd knife-live && ./run-mac.sh`，浏览器自动打开 <http://localhost:5749>。需要 Node.js 20+（`brew install node`）。
- **从源码**：`cd knife-06 && npm install`，准备模型（`yolox_tiny.onnx` 来自 YOLOX 官方发布页；`clip-vision.onnx` 从 Chinese-CLIP 的 ONNX 导出拆出；模型和图片不在 git 中，可从完整包里取 `models/`、`samples/`），`npm start`。
- **硬件**：任意 4 核以上 CPU、2 GB 空闲内存，不需要显卡。Mac M4 上中位 0.19 秒/张；共用的公网演示服务器约 1.4 秒/张。
- **测试**：`npm test`（单元）· `BASE=http://localhost:5749 node tests/e2e.mjs`（浏览器逐个点击）· `npm run eval`（自测）。

```bash
cd knife-06
npm install
npm start            # http://localhost:5749（models/、samples/ 先从完整包解压过来）
npm test
npm run eval
```

## 红线保证

- **不做人脸识别、不做身份比对、不输出身份信息**：人框只用来确定手和腰的位置，不保存、不展示。
- **只作提示**：所有结果状态固定为“待人工复核”，系统不自动定性、不自动处置。
- **本地离线**：运行时没有任何云端调用；唯一的网络请求是发往本机 #10 预警看板（可关）。xAI 接口只在构建时生成测试图。
- 公开演示站的提示记录页不设登录，因为里面只有 AI 生成图片的提示；实际部署在值班室离线电脑上，只在本机/内网可达。

## 技术栈

Node.js · ONNX Runtime（CPU）· jpeg-js · 原生 HTML/CSS/JS（无框架、无构建）· 构建时 Python（onnxruntime 量化、Pillow 合成）。模型：YOLOX-tiny（Megvii，Apache-2.0）、Chinese-CLIP ViT-B/16 fp32（OFA-Sys，Apache-2.0）、本项目训练的线性层（MIT）。AI 辅助编程（Claude），全部代码经自动化测试。

---

## English summary

**SAIG order #06 — controlled-blade detection, including concealed carry.** Fully offline on one ordinary computer. Finds long blades held openly *and* knives that only partly show (a handle at the sleeve, in a back pocket, waistband or shopping bag; held low by the thigh or behind the back), without prompting on umbrellas, selfie sticks, baguettes, fans, pens, keys or scallions. Every hit has a confidence and a zoomed crop for human review; no face recognition or identity matching; results are prompts only.

- **Pipeline:** YOLOX-tiny proposes both hands of the two largest people, the waist/pocket area of the largest, and up to two thin objects; each crop is enlarged to 224 px and embedded by the Chinese-CLIP ViT-B/16 image tower (fp32, one batch per picture; identical scores on Mac and x86). Washed-out crops get a second, contrast-stretched look. Confidence = max(zero-shot score against 32 Chinese prompts on hand crops, a 513-parameter linear layer trained on the tuning pictures only). The linear layer's cut-off was fixed by a rule decided in advance (tuning false alarms ≤2.5%).
- **Measured** (AI-generated pictures, no real surveillance): exposed-blade recall 88.1% (held-out 83.3%), concealed/partial recall 95.8% (held-out 95.8%), false alarms 1.1% on 94 look-alike pictures. Speed: median 0.19 s per picture on a Mac M4 (offline, 8 threads); the shared public demo server takes ≈1.4 s.
- **Live demo:** <https://knife-t01.besafr.app> (Judge demo runs every acceptance line, plus a concealed-carry step). Run locally: `bash knife06-install.sh` (downloads code, reuses models by checksum) then `./run-mac.sh`, or `npm install && npm start` with the models from the full package.
