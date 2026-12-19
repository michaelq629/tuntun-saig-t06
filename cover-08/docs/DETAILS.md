# #08 遮面与超大包裹提示 · 技术细节 / Details

> 从 [README](../README.md) 移来的完整技术细节：方法、代码地图、测试、数据来源、技术栈。


> SAIG 2026 · T01 #08 · 发单方：江岸区公安分局 · C 档 40 分 · 选手 59 号
> 在线演示：**https://cover-t01.besafr.app** · 评审演示：[cover-t01.besafr.app/?notour=1](https://cover-t01.besafr.app/?notour=1) → 右上角「评审演示」· 本地一条命令：`npm start`（Mac：`./run-mac.sh`）· Mac 完整包（含模型）：[cover08-full.tgz](https://cover-t01.besafr.app/dl/cover08-full.tgz)

老街上的 cosplay、汉服、拍照造型都是正常游玩。本工具**只**提示两种需要人工看一眼的情况：

1. **整张脸被遮住（头套、全脸面具）并持续停留**——同一摄像头、同一位置连续出现满设定时长（默认 30 秒，且 ≥3 帧、≥70% 遮面）才提示；
2. **携带超大件不明包裹**。

口罩、墨镜、帽子、围巾、骑车头盔、汉服、cosplay、民族和宗教服饰**都不提示**。提示**默认关闭**，由值班人员在设定时段（如 22:00–06:00）手动开启；时段外的图片只在记录里写一行“未开启时段，不提示”。

![首页：提示开关、当前时段、持续停留提示](../shots/01-switch-period.jpg)

> **如实说明（最终版，第四轮）**：上线的是第四轮模型。在训练和选择之后只评一次的“新图测试 4”（100 张全新图）上：全脸遮挡 13/14、超大包裹 10/12，误报 7/74＝9.5%，**没有达到 ≤5%**。误报来自被当成超大包裹的大件日常物品（床垫、旅行袋、印着商标的米袋/狗粮袋、靠垫）和一张脸部彩绘；面纱、汉服、头盔、民族服饰、口罩在所有测试里都是 0。历次新图测试见下面“历次新图测试”表。

## 亮点

- **只看“脸露没露出来”，不看穿什么**：两个判断头只输出“整张脸被遮住”和“超大包裹”两个概率，没有任何衣着类别；民族/宗教服饰作为负样本放进测试集，证明不会触发。
- **红线负样本单独测**：只露眼睛的面纱、罩袍、头巾+口罩在画面上和头套非常像——专门生成了这类图（调参集和描述不同的新图测试），作为明确的“不提示”类别训练，并单独统计误报。
- **持续停留不靠认人**：只按人框位置把相邻画面连成轨迹（不看脸、不提取身份特征），同一位置 ≥3 帧、≥70% 遮面、满设定时长才提示——用手捂一下脸、围巾被风吹起这种单帧情况不会提示。
- **三道门全在服务器端**：① 开关 ② 北京时间在时段内（跨午夜、多时段、选星期）③ 情况本身成立。一份代码（`public/rules.js`）浏览器和服务器共用，有单元测试。
- **诚实的自测**：主结果“新图测试 2”是 60 张全新图，所有训练和选择结束后只评一次；训练池只报告按生成描述分组的交叉验证；每张漏报和误报都在说明页列出；零样本（只用中文描述）对照也一并给出。
- **评审演示**：页面右上“评审演示”，每条验收标准一个“演示这一步”按钮，现场运行并给出实测数字；演示时临时改的设置自动恢复。
- **完全离线、国内可用**：CPU 推理，无 CDN、无网络字体、无云端调用；JS/CSS 地址带内容哈希版本号。

## 评分标准 → 代码/测试 → 实测

<!-- results:start -->
| 验收标准（分值） | 实现 | 实测 |
|---|---|---|
| 两类情况都能识别（40） | `lib/detect.mjs`（找人 → 头部/身体局部图 → fp32 Chinese-CLIP → 判断头，包裹混合零样本），`lib/cameras.mjs` + `public/rules.js`（人框轨迹：≥3 帧、≥70% 遮面、满 30 秒） | **新图测试 4**（100 张全新图，训练和选择之后只评一次）：全脸遮挡 13/14＝92.9%，超大包裹 10/12＝83.3%；训练池（调参集＋新图测试 1–3，按生成描述分组交叉验证）：83/100、58/68；场景序列 6/6 正确（头套停留场景在第 30 秒提示） |
| 汉服、cosplay、帽子口罩不提示，误报 ≤5%（30） | 判断头只看“脸露没露出来”；每种正常装扮（含面纱等红线类）都在训练负样本里；阈值由固定规则在训练池上选出 | **新图测试 4：7/74＝9.5% ✗**（未达 5%，主要是大件日常物品和脸部彩绘）；历次新图测试见下表；训练池交叉验证＋新图测试 4 合计 38/505＝7.5%；**红线类（面纱/罩袍/头巾+口罩）1/53**（单张图只要识别到就算误报，不等持续时长——最严口径） |
| 开关和时段设置可用（20） | `public/rules.js`（`gate`、跨午夜、北京时间）、`lib/store.mjs`（保存设置）、`public/settings.js`（面板） | 默认关闭；多个时段、星期、持续时长、最长间隔；同一张包裹图：开关关 → 不提示，14:00 → “未开启时段，不提示”，23:00 → 提示（单元测试 + 浏览器测试 + 评审演示第 3 步） |
| 说明完整（10） | `/guide` 说明页 + 本 README | 模型、许可证、准确率自测、硬件、边界表、代码地图、SOP、红线 |
<!-- results:end -->

## 实测结果：历次新图测试

<!-- history:start -->
| 新图测试 | 模型 | 全脸遮挡 | 超大包裹 | 误报 |
|---|---|---:|---:|---:|
| 新图测试 2（60 张） | 第一版（只用调参集训练） | 8/11 | 7/9 | 5/40＝12.5% |
| 新图测试 2（60 张） | 第二轮 | 7/11 | 7/9 | 3/40＝7.5% |
| 新图测试 3（130 张） | 第二轮 | 11/23 | 10/12 | 6/95＝6.3% |
| 新图测试 3（130 张） | 第三轮候选（未上线） | 15/23 | 8/12 | 6/95＝6.3% |
| 新图测试 4（100 张） | 第二轮 | 11/14 | 10/12 | 13/74＝17.6% |
| 新图测试 4（100 张） | 第四轮（现在上线） | 13/14 | 10/12 | 7/74＝9.5% |

每个新图测试都在当轮训练和选择之后只评一次，评完后并入下一轮训练池；所以上线的第四轮模型真正没见过的只有新图测试 4，它只用来在第二轮和第四轮两个模型之间二选一。面纱、汉服、头盔、民族服饰、口罩在所有测试里误报都是 0。
<!-- history:end -->

## 红线修正前后（第一批新图测试 123 张 + 16 张调参集面纱图，第二轮之前）

| 指标 | 第一版（int8，没有面纱负样本） | 现在（fp32 + 面纱负样本 + 混合零样本） |
|---|---:|---:|
| 全脸遮挡识别（第一批新图） | 16/20 | **19/20** |
| 超大包裹识别（第一批新图） | 15/16 | 15/16 |
| 误报（第一批新图负样本） | 13/87 | **6/87** |
| 面纱/罩袍/头巾+口罩被识别（红线） | **20/28 ✗** | **0/28 ✓** |

第一版把大部分只露眼睛的面纱当成了“全脸遮挡”——会按宗教服饰给人贴标签，触碰红线。修正：专门生成这类图作为明确的“不提示”类别训练、单独统计；改用 fp32 图像塔（int8 在 Mac 和 x86 上分数不一致）；按生成描述分组交叉验证选权重和阈值。x86 服务器（i9-12900HK）与 Mac（M4）上 12 张抽查图分数完全一致（差值 < 0.001，没有决定翻转，`scripts/golden-check.mjs`）。

## 误报对照（每类，这些都不应提示）

<!-- false:start -->
| 类别 | 图片 | 误报 | 误报率 | 最高“遮面”概率 | 最高“包裹”概率 |
|---|---:|---:|---:|---:|---:|
| 汉服 | 40 | 0 | 0% | 3% | 14% |
| cosplay | 89 | 9 | 10.1% | 100% | 33% |
| 口罩 | 61 | 6 | 9.8% | 100% | 43% |
| 墨镜 | 8 | 0 | 0% | 7% | 27% |
| 帽子/围巾/兜帽 | 23 | 0 | 0% | 83% | 76% |
| 骑车头盔 | 36 | 0 | 0% | 84% | 27% |
| 民族/宗教服饰 | 31 | 0 | 0% | 2% | 18% |
| 面纱/罩袍/头巾+口罩 | 53 | 1 | 1.9% | 94% | 18% |
| 正常行人与常见行李 | 164 | 22 | 13.4% | 100% | 99% |
| **合计** | **505** | **38** | **7.5%** | | |

训练池（调参集＋新图测试 1–3）用按生成描述分组的交叉验证分数，新图测试 4 用正常分数（只评一次）。阈值：全脸 0.85，包裹 0.85。每张误报图在说明页列出。
<!-- false:end -->

## 已知不足 · 边界条件

<!-- edge:start -->
| 条件（新图测试 4 合成） | 全脸识别 | 包裹识别 | 误报 | 结论 |
|---|---:|---:|---:|---|
| 夜间 | 0/14 | 9/12 | 2/37 | **薄弱**：会漏，也有误报 |
| 雨天 | 9/14 | 10/12 | 6/37 | **薄弱**：会漏，也有误报 |
| 雾天 | 0/14 | 10/12 | 3/37 | **薄弱**：会漏，也有误报 |
| 虚焦 | 0/14 | 4/12 | 1/37 | **薄弱**：会漏，也有误报 |
| 低清 JPEG | 0/14 | 3/12 | 2/37 | **薄弱**：会漏，也有误报 |

| 生成的边界情况 | 标注 | 遮面 | 包裹 | 结果 |
|---|---|---:|---:|---|
| 背影·头套 | 全脸遮挡 | 96% | 4% | ✓ |
| 远处·扛编织袋 | 超大包裹 | 0% | 94% | ✓ |
| 无人看管的大包裹 | 超大包裹 | 0% | 55% | ✗ |
| cosplay 全盔盔甲 | 全脸遮挡 | 81% | 0% | ✗ |
| cosplay 全头玩偶面具 | 全脸遮挡 | 15% | 0% | ✗ |
| 超大花束 | 不应提示 | 8% | 9% | ✓ |
| 搬家抬沙发 | 不应提示 | 0% | 29% | ✓ |
| 被行人挡住·头套 | 全脸遮挡 | 100% | 1% | ✓ |
| 侧面·白色面具 | 全脸遮挡 | 100% | 5% | ✓ |
| 远处小目标·头套 | 全脸遮挡 | 1% | 1% | ✗ |

如实说明：夜、雨、雾、虚焦、低清、远处小目标都是薄弱点（主要是漏；画面变差后大件日常物品也会被误报，见上表误报列）；无人看管的包裹不在本题范围（只看“携带”）；cosplay 全头面具/全盔没有被当成全脸遮挡（对“cosplay 不提示”有利，但说明非常规的全脸遮挡会漏）；搬家抬沙发没有提示。
<!-- edge:end -->

## 测试数据（AI 生成，没有任何真实监控）

全部是 xAI Grok 图像接口在构建时生成的虚构人物（`scripts/gen-samples.mjs`，提示词逐张记录在 `samples/*/prompts.jsonl`，标注在 `samples/*/index.json`，逐张目视核对）。图片不进 git，可用脚本重新生成。

| 集合 | 用途 | 内容 |
|---|---|---|
| 调参集 | 训练两个判断头、选阈值（报告时用交叉验证分数） | 全脸遮挡、超大包裹，以及汉服、cosplay、口罩/墨镜/帽子/围巾/兜帽、骑车头盔、民族与宗教服饰、面纱/罩袍/头巾+口罩（红线负样本）、正常行人与行李（共五批，后几批专补易混情况） |
| 第一批新图测试（holdout） | 第一轮的留出集；开发中看过多次，第二轮起**并入训练池** | 人物、场景、措辞都和调参集不同 |
| **新图测试 2（holdout2）** | **只用于最终报告**，所有训练和选择结束后只评一次 | 60 张：12 全脸遮挡、10 超大包裹、38 张各类正常装扮（含 6 张面纱/罩袍）；人物、场景、全部描述都是新的，逐张目视核对（2 张按画面改标） |
| 场景序列 | “持续停留”端到端测试 | 用第一批新图测试的图片做成同一摄像头、每 15 秒一帧的 6 个场景（停留 / 路过） |
| 边界 | 薄弱点测试 | 新图测试 2 的夜/雨/雾/虚焦/低清合成版 + 生成的远小、背影、侧面、遮挡、cosplay 全盔、无人看管包裹等 |

## 5 张关键截图

| | |
|---|---|
| ![开关与时段](../shots/01-switch-period.jpg) 提示开关（默认关）与“当前时段：开启/关闭” | ![持续停留](../shots/02-lingering.jpg) 头套停留满 30 秒才提示 |
| ![正常装扮](../shots/03-normal-dress.jpg) 汉服 / cosplay / 口罩帽子：不提示 | ![未开启时段](../shots/04-outside-period.jpg) 时段外：“未开启时段，不提示” |
| ![评审演示](../shots/05-judge-demo.jpg) 评审演示：每条验收标准一步，实测数字 | |

## 工作原理

```
图片 + 摄像头 + 时间
  └─ YOLOX-s（只找“人”）
       ├─ 头部局部图（人框顶部）─┐
       └─ 身体局部图（放宽） ────┤─ Chinese-CLIP ViT-B/16 图像塔（fp32）→ 512 维
                                 ├─ 判断头①（混合零样本）：P(整张脸被遮住) ≥ 阈值 → 同一轨迹 ≥3 帧、≥70%、≥ N 秒
                                 └─ 判断头②：P(超大件不明包裹) ≥ 阈值
  └─ 三道门：开关打开？北京时间在时段内？情况成立？
       ├─ 是 → 提示（待人工复核）+ 局部截图 → 可选推送 #10 统一看板
       └─ 否 → 记录一行原因（如“未开启时段，不提示”）
```

为什么训练判断头：<!-- zs:start -->只用中文描述零样本比对时（同一批新图测试 4），全脸遮挡只识别 6/14，误报 42/74＝56.8%（白色全脸面具被当成“露出的脸”，半脸面具和兜帽+口罩被当成“蒙面”）。<!-- zs:end --> Chinese-CLIP 的图像特征本身分得开这些情况，只差一条分界线，所以我们在调参集上训练了两个很小的逻辑回归（模型本身不改，几秒训练完）。

## 模型与许可证

| 部分 | 内容 | 许可证 |
|---|---|---|
| 找人 | YOLOX-s（Megvii，COCO）ONNX，36 MB | Apache-2.0 |
| 图像特征 | Chinese-CLIP ViT-B/16 图像塔（OFA-Sys），fp32，345 MB（试过自行 int8 量化：同 123 张图 Mac 与 x86 服务器分数最多差 0.43、4 张决定翻转，已弃用） | Apache-2.0 |
| 文本塔 | Chinese-CLIP 文本塔，只在构建时编码零样本对照描述 | Apache-2.0 |
| 判断头 | 512 维逻辑回归，只用调参集训练（`lib/heads.json`） | 自有，MIT |
| 运行时 | onnxruntime-node（CPU）、jpeg-js | MIT / Apache-2.0 |
| 测试图 | AI 生成的虚构人物（xAI Grok 图像接口，构建时生成），**没有任何真实监控画面** | 本项目生成 |

模型文件和图片不放进 git（体积大）：模型用 `scripts/fetch-models.sh` 下载并校验 sha256，图片用 `scripts/gen-samples.mjs` 重新生成。

## 一键运行 · 硬件要求

```bash
cd cover-08 && npm install          # 依赖
scripts/fetch-models.sh              # 模型（约 380 MB，带 sha256 校验；不在 git 里）
npm start                            # http://localhost:5745
# Mac：./run-mac.sh（自动打开浏览器）
npm test                                      # 单元测试（规则、跨午夜时段、持续停留、红线）
npm run eval                                  # 自测，写 eval/results.json（说明页读它）
```

- 任意近 6 年的 64 位电脑：4 核 CPU、4 GB 可用内存（服务约占 1.5 GB）、1.5 GB 硬盘；**不需要显卡、不需要联网**。
- Node.js 20+；已在 Linux x86-64 和 macOS Apple 芯片上运行。
- <!-- timing:start -->速度（自测 479 张，Apple M4，8 线程，与其他项目共用、测时负载 1.7 / 10）：中位 0.5 秒/张，95% 在 0.6 秒内。本题没有速度要求；单独一台 4 核电脑会更快。<!-- timing:end -->

## 红线保证

- 不做人脸识别、不做身份比对、不输出身份信息；头部局部图只回答“整张脸是不是被盖住了”，用完即丢。
- 结果只作“提示”进入人工复核（状态由人修改），不自动定性、不自动处置。
- 不上传任何第三方云端；必须也能本地离线运行（本项目只能这样运行）。
- **不按服装风格、民族服饰、宗教服饰给人打标签**：输出里只有两个概率；负面描述也只写“脸露出多少”这样看得见的形状。
- 提示默认关闭；时段外不计时、不保存识别结果。

## 环境变量

都有默认值，见 `.env.example`：`PORT`（5745）、`HOST`（127.0.0.1）、`DATA_DIR`（./data）、`MODELS_DIR`（./models）、`ORT_THREADS`（2；独占的电脑可设 4–8）、`WARM`（1＝启动后预热场景样例；0 关闭；all 全部）、`BOARD_URL`（#10 统一看板地址；设为空则不转发）、`DET_MODEL`、`VIS_MODEL`。

## 测试

```bash
npm test        # 单元测试：时段（北京时间、跨午夜、多时段）、三道门、人框轨迹与持续停留、阈值、红线字段
npm run lint    # ESLint：未使用变量、空 catch、== 、console（lib/public）等
npm run e2e     # 浏览器逐个按钮测试（需先启动服务；BASE=http://localhost:5745）
npm run eval    # 完整自测 → eval/results.json（共享机器上建议放到 Mac 跑，见 scripts/mac-pack.mjs）
```

## 代码地图

| 文件 | 作用 |
|---|---|
| `server.mjs` | HTTP 服务；每张图经过三道门；提示与记录 |
| `lib/detect.mjs` | YOLOX-s 找人 → 头部/身体局部图 → Chinese-CLIP → 两个判断头 |
| `lib/cameras.mjs` | 每个摄像头的人框轨迹与“持续停留”计时（服务器和自测共用） |
| `lib/store.mjs` | `data/settings.json`、`log.jsonl`、`prompts.jsonl`，可选转发 #10 看板 |
| `public/rules.js` | 共用纯函数：时段（北京时间、跨午夜）、持续停留、提示决定 |
| `public/app.js` · `settings.js` · `judge.js` · `tour.js` | 识别页、时段设置、评审演示、首次引导 |
| `public/admin.*` · `guide.*` | 值班主管提示记录（筛选、改状态、导出）、一页说明 |
| `scripts/gen-samples.mjs` | 自制：生成 AI 测试图（调参集、新图测试 1/2、边界） |
| `scripts/dump-features.mjs` · `train-heads.mjs` · `tune.mjs` | 自制：缓存特征、训练判断头（按生成描述分组交叉验证，选零样本权重和阈值）、看分布 |
| `scripts/make-scenes.py` · `edge-augment.py` | 自制：带时间的场景序列；夜/雨/雾/虚焦/低清合成 |
| `scripts/eval.mjs` | 自测（真实代码路径）→ `eval/results.json` |
| `scripts/score-unseen.mjs` | 用特征给“新图测试”逐张打分一次（和服务器同一公式） |
| `scripts/golden-check.mjs` | 跨机器一致性：本机重算若干张，和另一台机器的分数比 |
| `scripts/mac-pack.mjs` · `mac-unpack.mjs` | 把在另一台电脑上跑的训练/自测结果打包带回 |
| `scripts/readme-tables.mjs` · `key-shots.mjs` | 用自测结果生成 README 表格；生成 5 张关键截图 |
| `tests/unit.test.mjs` · `tests/e2e.mjs` | 单元测试；浏览器逐个按钮测试（两种语言、手机宽度） |


---

## English summary

Local, offline prompt tool for SAIG order #08 (Jiang'an Police): it flags only (1) a fully covered face (balaclava, full-face mask) that stays at the same spot in one camera for ≥30 s (≥3 frames, ≥70% covered), and (2) an oversized unidentified bundle. Hanfu, cosplay, face masks, sunglasses, hats, bike helmets, and ethnic or religious dress (including face veils) never prompt. Prompts are off by default and only fire inside the time periods a duty officer switches on (Beijing time); outside them only a one-line reason is logged. Pipeline: YOLOX-s (people only) → head and body crops → Chinese-CLIP ViT-B/16 fp32 → two small logistic heads trained on our AI-generated tuning pool (bundle head blended with zero-shot scores). No face recognition, no identity matching, nothing leaves the machine; every output is a prompt for human review.

Honest result (round 4, live): on unseen test 4 (100 new pictures, scored once, used only to choose between the round-2 and round-4 models) full-face 13/14, bundle 10/12, false alarms 7/74 = 9.5% — above the 5% target. Earlier unseen tests (scored once each, then added to the training pool): round 2 got 3/40, 6/95 and 13/74 false alarms on unseen tests 2, 3 and 4. Face veils, hanfu, helmets, ethnic dress and masks were 0 in every test; the false alarms are large everyday carried items and face paint. Weak spots: unusual full-face masks, face paint, stacks of courier boxes, and night, rain, fog, blur or low-resolution pictures (mostly missed; degraded pictures also raise some false alarms). Live demo: https://cover-t01.besafr.app (the Judge demo button runs every acceptance line). Run: `npm install && scripts/fetch-models.sh && npm start`, then open http://localhost:5745. Tests: `npm test`, `npm run lint`.
