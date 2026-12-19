# #04 打架斗殴识别 · 技术细节 / Details

> 从 [README](../README.md) 移来的完整技术细节：方法、代码地图、测试、数据来源、技术栈。


**一台普通电脑、完全离线：在连续抓拍里尽早发现两人或多人的激烈肢体冲突，分清打闹、拥抱、跳舞、表演；提示时附触发帧前后各 5 张抓拍，交值班民警人工复核。**

<!-- R:badges -->
`本机离线` · `不做人脸识别、不做身份比对` · `冲突召回 91.1%` · `打闹/拥抱/表演误报 9.6%` · `单张中位 0.19 秒（Apple M4）` · `两个 Apache-2.0 模型 + 一个小分类器`
<!-- /R -->

发单方：江岸区公安分局 · 验收导师席：T01 公共安全视觉 AI · 难度 A（80 分）· 选手 59 号

![识别页：一段冲突抓拍，细框标出扭打的人群，右侧提示卡带触发帧和前后各 5 张](../shots/hero.jpg)

| 评审演示（逐条验收） | 提示记录 | 手机 |
|---|---|---|
| ![评审演示](../shots/judge.jpg) | ![提示记录](../shots/admin.jpg) | ![手机](../shots/phone.jpg) |

**在线演示：** <https://fight-t01.besafr.app> · **评审演示：** [fight-t01.besafr.app/?notour=1](https://fight-t01.besafr.app/?notour=1) → 右上角 **评审演示** 按验收标准逐条运行，每一步在页面上实际播放样例并给出实测数字；**演示教程** 4 步带你走完一遍；**上传图片** 可以换自己的图测（多张按文件名当作连续抓拍）。

## 亮点

- **按“事件”提示，不按单张：** 每张图只出一个冲突分；最近 4 张里有 3 张 ≥60% 才提示。拥抱、击掌、街舞对决在某一张里可能像扭打，但很少连续几张都像。
- **先找人群、再看动作和场合：** YOLOX 找人，把挨得近、大小相近的人归成一组（打架至少两个人）；Chinese-CLIP（fp32）看以这组人为中心、1.8 倍大小的局部图，冲突分＝零样本中文描述 50% + 同一向量上的小分类器 50%。没有两人以上挨在一起就不跑模型。
- **易混动作都是“反面选项”：** 打闹、拥抱、跳舞、表演、体育对练、正常，各有 4–8 条中文描述。复核员在提示卡上看到“其次像：拥抱 12%”。
- **前后各 5 张，以“冲突开始”为中心：** 提示在确认后发出，但提示卡的触发帧是冲突开始的那一张——前 5 张看怎么开始，后 5 张看打成什么样。测试序列由 AI 视频切帧而来（每 0.5 秒一张），是同一机位、同一群人的连续画面。
- **成绩诚实：** 分类器训练用过的三组数据只报按序列交叉验证的成绩；最后新生成的留出集 3（25 段，逐段目视核对标签）只跑一次，决定是否上线。int8 在 Mac 和 x86 服务器上分数不同，所以线上和离线包都用 fp32，两台机器逐位一致。
- **阈值和确认方式可调，即时生效：** 不重新识别，已打分的图立即重算。
- **只给提示：** 状态固定“待人工复核”，推送 #10 统一预警看板（拼图：触发帧 + 前后各 5 张）。

## 评分标准 → 代码/测试

| 验收标准（分） | 怎么做到的 | 代码 |
|---|---|---|
| 冲突事件召回 ≥80%（35） | 人群 1.8 倍局部图：零样本 50% + 小分类器 50%，4 张中 3 张 ≥60% 即提示 | [`lib/detect.mjs`](../lib/detect.mjs) `groupPersons()` `scoreFrame()` · [`lib/head.mjs`](../lib/head.mjs) · [`public/rules.js`](../public/rules.js) `runEvents()` |
| 打闹、拥抱、表演误报 ≤10%（25） | 打闹/拥抱/跳舞/表演/体育对练/正常全部列为反面描述；小分类器专门学“闹着玩 vs 真打”；4 张中 3 张确认 | [`lib/prompts.mjs`](../lib/prompts.mjs) · [`scripts/train-head.mjs`](../scripts/train-head.mjs) · [`public/rules.js`](../public/rules.js) |
| 提示带前后各 5 张抓拍图（15） | 触发帧（冲突开始那一张）前 5 张、后 5 张（测试片段边缘有几张给几张并标明），11 张全部存档，拼图推送看板 | [`public/rules.js`](../public/rules.js) `contextFrames()` · [`public/app.js`](../public/app.js) `renderPrompt()` `sendPrompt()` · [`lib/alerts.mjs`](../lib/alerts.mjs) |
| 单张图片处理 ≤1 秒（15） | YOLOX-tiny 416、CLIP 图像塔 fp32、每张最多验证 1 个局部图、没有挨在一起的人群就不跑验证、线程空闲不忙等、单线程队列 | [`lib/detect.mjs`](../lib/detect.mjs) `CFG` |
| 说明完整（10） | 说明页 /guide：工作原理、代码地图、技术栈与工具、模型与许可证、准确率自测、边界条件、硬件、红线、部署 SOP | [`public/guide.html`](../public/guide.html) · [`public/guide.js`](../public/guide.js) |

## 实测结果

<!-- R:results -->
测试数据全部由 xAI Grok Imagine 在构建时生成（8 秒视频，每秒 2 帧切成 16 张），**没有任何真实监控图片**。共 114 段冲突与易混序列（冲突 45 段，打闹 18、拥抱 16、跳舞 13、表演/体育对练 18、正常 4 段），分四组：调整集、留出集 1、留出集 2、留出集 3。规则：单张冲突分 ≥60%，最近 4 张里 3 张。复现：`npm run eval`（VIS_MODEL=clip-vision.onnx）→ [`eval/results.json`](../eval/results.json)。

**干净的成绩**（不含小分类器见过的数据）：调整集 + 留出集 1 + 留出集 2 用按序列 6 折交叉验证（每段只由没见过它的分类器打分，[`scripts/cv-head.mjs`](../scripts/cv-head.mjs)），加上最后新生成、只跑一次的留出集 3。

| 验收标准 | 交叉验证（3 组） | 留出集 3（只跑一次） | 合计 | 结论 |
|---|---|---|---|---|
| 冲突事件召回 ≥80% | 31/34 | 10/11 | **41/45 = 91.1%** | ✅ |
| 打闹、拥抱、表演误报 ≤10%（按段：一段里提示过一次就算） | 4/40 | 1/12 | **5/52 = 9.6%** | ✅ |
| 提示带前后各 5 张 | — | — | 每次提示都带触发帧（冲突开始那一张）前后最多各 5 张；47 次中 33 次前后都满 5 张，其余是冲突发生在 8 秒测试片段的开头或末尾 | ✅ |
| 单张 ≤1 秒 | — | — | 2192 张不用缓存实测：中位 **0.19 秒**，95% ≤0.29 秒，100% 在 1 秒内（Apple M4，8 线程，fp32；负载 25–30（Mac 上同时有其他任务），偏高） | ✅ |
| 说明完整 | — | — | 说明页 /guide + 本文 | ✅ |

样本内（分类器训练用过前三组，偏乐观，仅供对照）：召回 42/45，误报 5/52；按张误报 66/832 = 7.9%。

**三个版本对比：**

| | 第一版 | 第二版 | 第三版（现在） |
|---|---|---|---|
| 做法 | 1.2 倍局部图 + 整张画面，int8，3 张中 2 张 ≥60% | 1.8 倍局部图，int8，4 张中 3 张 ≥70% | 1.8 倍局部图，fp32，零样本 + 小分类器，4 张中 3 张 ≥60% |
| 冲突召回 | 20/23 = 87% | 29/34 = 85.3% | 41/45 = 91.1%（干净） |
| 打闹/拥抱/表演误报（按段） | 5/26 = 19.2% | 5/40 = 12.5% | 5/52 = 9.6%（干净） |
| 留出集 3（同一批 25 段） | — | 9/11 · 2/12（int8，x86 服务器实测） | 10/11 · 1/12 |
| Mac 与 x86 服务器结果一致 | 否（int8） | 否（int8，留出集 2 上 6/27 段不同） | 是（fp32，逐位一致） |

前两版的完整结果保留在 [`eval/results-v1.json`](../eval/results-v1.json)、[`eval/results-int8.json`](../eval/results-int8.json)。

**按类别的误报（按段）：** 跳舞 0/13 · 表演（含体育对练） 0/18 · 拥抱 2/16 · 正常 0/4 · 打闹 3/18。

**如实说明打闹：** AI 生成的“闹着玩”视频（假装出拳、勾脖子摔跤）在画面上和真打几乎一样，误报几乎都来自这一类。我们试过加描述、调类别权重、“打闹概率”时间窗否决、上半身“笑闹还是愤怒”的神态线索、在 CLIP 向量上训练线性分类头、在描述概率上训练小分类器：要么在留出数据上不成立，要么更差，所以没有为了数字去过拟合；这些片段也没有删掉或改标签。提示卡的前后 5 张正是让复核员一眼看出是不是在笑闹。

**逐张口径：** 冲突段后半（已动手）281/360 张超过阈值；单张漏掉的靠“4 张中 3 张”补上，单张误报靠它压下去。

**阈值扫描（全部 114 段）：**

| 阈值 | 召回 | 打闹/拥抱/表演误报（按段） | 全部非冲突误报（按段） |
|---|---|---|---|
| 30% | 100% | 38.5% | 31.9% |
| 40% | 100% | 25% | 20.3% |
| 50% | 95.6% | 21.2% | 17.4% |
| 60%（默认） | 93.3% | 9.6% | 7.2% |
| 70% | 68.9% | 7.7% | 5.8% |
| 80% | 62.2% | 1.9% | 1.4% |
<!-- /R -->

## 为什么是 fp32（int8 的跨机器问题）

<!-- R:offline -->
第二版线上用 int8 图像塔。int8 是动态量化：Mac（ARM）和 x86 服务器用不同的整数矩阵乘法内核，同一张图两台机器的冲突分最多差 0.24，留出集 2 上有 6/27 段的提示结果变了；同一台机器上 int8 和 fp32 也最多差 0.47。fp32 在两台机器上逐位一致（16/16 张 4 位小数完全相同，2192/2192 张分组相同）。所以第三版线上演示站和 Mac 离线包都用 fp32：评审在哪台机器上看，结果都和这里的自测一样。逐张结果：[`eval/scores-fp32.jsonl.gz`](../eval/scores-fp32.jsonl.gz)（Mac 上算出，含零样本各类概率和混合冲突分）。
<!-- /R -->

## 边界条件

<!-- R:edge -->
| 条件 | 来源 | 冲突召回 | 易混误报（按段） |
|---|---|---|---|
| 夜间 | 直接生成 | 6/6 = 100% | 1/5 |
| 多人群殴 | 直接生成 | 4/5 = 80% | — |
| 雨天 | 直接生成 | 4/4 = 100% | 0/1 |
| 雾天 | 直接生成 | 1/1 = 100% | — |
| 远处小目标 | 直接生成 | 1/1 = 100% | — |
| 人群遮挡 | 直接生成 | 1/1 = 100% | — |
| 虚焦模糊 | 合成退化（留出集 5 段冲突 + 打闹/拥抱/表演各 1 段） | 5/5 = 100% | 2/3 ⚠️ |
| 暗光 | 合成退化（留出集 5 段冲突 + 打闹/拥抱/表演各 1 段） | 5/5 = 100% | 2/3 ⚠️ |
| 雾天 | 合成退化（留出集 5 段冲突 + 打闹/拥抱/表演各 1 段） | 5/5 = 100% | 1/3 |
| 低清 JPEG | 合成退化（留出集 5 段冲突 + 打闹/拥抱/表演各 1 段） | 5/5 = 100% | 1/3 |
| 遮挡 35% | 合成退化（留出集 5 段冲突 + 打闹/拥抱/表演各 1 段） | 4/5 = 80% | 1/3 |
| 雨天 | 合成退化（留出集 5 段冲突 + 打闹/拥抱/表演各 1 段） | 4/5 = 80% | 1/3 |
| 易混动作（打闹/拥抱/跳舞/表演/体育对练） | 直接生成 | — | 5/69 |

## 已知不足


- **雾天、低清、暗光会放大误报：** 合成退化后，打闹/拥抱/表演段更容易被误报（见上表）——画面看不清时“动作激烈”和“扭打”更难分。对策同上，且这类摄像头的提示更依赖人工复核。
- **打闹最难分：** 见 docs/DETAILS.md 的“如实说明打闹”。
- **测试图都是 AI 生成的**，人物、动作有限；正式部署前必须用本地同意拍摄的摆拍图复测（说明页“部署 SOP”第 2 步）。
- **只看单张外观，不看动作速度**：很慢的推搡、被遮住大半的扭打可能漏。
<!-- /R -->

## 工作原理

```
连续抓拍（每 0.5 秒一张）
   │
   ├─► ① YOLOX-tiny（COCO，只用“人”）── 找人 → 挨得近、大小相近的人归成一组 → 取最近（最大）的一组
   │
   ├─► ② Chinese-CLIP ViT-B/16 图像塔（fp32）── 这组人 1.8 倍大小的局部图（动作 + 周围场合）编码一次
   │         零样本：与 6 类反面 + 1 类冲突的中文描述比相似度 → softmax（类别平衡）
   │         小分类器：同一向量上的逻辑回归（lib/head-fp32.json）
   │         单张冲突分 = σ(0.5·零样本对数几率 + 0.5·分类器对数几率)
   │         没有两人以上挨在一起：不跑这一步，冲突分＝0
   │
   └─► ③ 规则（public/rules.js）── 最近 4 张里 3 张 ≥60% → 提示（同一起冲突只提示一次）
             提示卡：触发帧（冲突开始那一张）+ 前 5 张 + 后 5 张 → 本机提示记录 + #10 看板 → 值班民警人工复核
```

为什么这样做：通用检测模型认得“人”，不认得“打架”；图文模型不用专门训练就能区分“打架”和“拥抱”，但不告诉它人在哪，它看的是整条街。

**第三版做了什么：** 第二版只用零样本描述 + int8。第三轮发现 int8 在 Mac（ARM）和 x86 服务器上同一张图分数最多差 0.24（6/27 段提示结果变了），改用 fp32（两台机器逐位一致）；再加一个在 fp32 向量上训练的小分类器（逻辑回归，513 个数），与零样本各占一半，混合方式和规则用按序列 6 折交叉验证选定；最后新生成留出集 3 只跑一次。试过但没用：模板平均的描述、上半身神态线索、第二道强阈值、纯分类器（不混零样本）。

## 实现细节：阈值与原因

代码里不写注释，所有“为什么”都在这里。

### 第一阶段：找人、分组（`lib/detect.mjs`）

- YOLOX 输入是正方形，左上对齐缩放，空白处填 114，按 BGR 0–255 送入；按 8/16/32 三种步长解码，每个锚点 85 个值，只取 COCO 第 0 类“人”。人框置信度 ≥ 0.25，NMS 阈值 0.45；身高不到画面 5% 或宽度不到 3 像素的人框直接丢掉，每帧最多保留 30 人。
- **分组**：两个人框各向左右外扩 0.3 倍身高后相交，竖直方向重叠超过矮个子身高的 40%，并且身高比 ≥ 0.55（离摄像头远近差不多），就算“挨在一起”。原因：打架一定是近距离接触或对峙；路人只是同框，离得远或一远一近，不该放进同一张局部图。扭打在一起的两个人常被检测成一个很宽的人框（宽高比 > 0.75），这种单框也算一组候选。
- **排序**：按组内人框面积之和排序，离摄像头近、看得清的人群优先，每帧只验证 1 组（`CFG.maxGroups`）。早期按人数排序时，远处一群路人（5–9 个小人）会把前景里真正扭打的两个人挤掉（调整集 `a_f06` 就是这样漏掉的）。
- 画面里没有“两人以上挨在一起”的人群，就不可能是两人或多人冲突：直接返回，不跑第二阶段（空街景、单个行人约 0.2 秒）。

### 第二阶段：看动作和场合

- **局部图**：以组框为中心取正方形，边长 = 组框长边的 1.8 倍（不超过整张画面），超出画面的部分填灰（124, 116, 104）。放这么大是为了把周围也带进来：舞台、观众、拳击台、摄像机、广场舞队形，正是这些把“表演 / 体育 / 跳舞”和“打架”分开。第一版用“1.2 倍局部图 + 整张画面”两张图取平均；第二版在调整集 + 留出集 1 上比较，一张 1.8 倍的图召回相同、误报更少，而且只算一张，快一倍。
- **缩放**：缩小超过 1.5 倍时按 3×3 采样点取平均（抗锯齿又不慢），其余情况用双线性插值（`lib/image.mjs`，纯 JS，Linux 和 macOS 用同一份 `node_modules`）。
- **图像塔**：输入 224×224，按 CLIP 的均值和方差归一化，输出 512 维向量后再做 L2 归一化。
- **零样本打分**：向量与每条中文描述算余弦相似度，乘以 CLIP 的 logit scale 100，做 softmax，再按类别求和。求和时除以该类描述的条数（类别平衡），否则描述写得多的类别天然占便宜，改一条描述就会挪动整体分数。`fight` = 冲突分；`alt` / `altP` = 最像的反面类别（复核员在提示卡上看到“其次像：拥抱 12%”）。
- **为什么列这么多反面描述**（`lib/prompts.mjs`）：零样本模型只会在给定的选项里挑。题目点名的打闹、拥抱、跳舞、表演，以及长得最像打架的拳击、跆拳道对练，都必须在选项里，模型才会把它们判给反面，而不是被迫在“打架”和“什么都没有”之间二选一。运行时只加载图像塔，描述向量在构建时由 `scripts/embed-prompts.mjs` 算好（省下约 400 MB 文本塔内存）。
- **混合分**（`lib/head.mjs`）：fp32 图像塔上，冲突分 = σ(0.5 · 零样本对数几率 + 0.5 · 小分类器对数几率)。零样本没见过我们这种 AI 测试图的风格，可以防止分类器只记住测试图；分类器则补上零样本分不开的“闹着玩 vs 真打”。分类器是在 fp32 向量上训练的，int8 向量差异太大，所以 int8 只用零样本。
- **为什么线上用 fp32**（`lib/scorefile.mjs`）：动态 int8 量化在 ARM 和 x86 上用的整数矩阵乘法内核不同，同一张图两台机器的冲突分最多差 0.24，提示与否会变；fp32 两台机器只差约 1e-4。Mac 离线包的样例结果来自 `eval/scores-fp32.jsonl.gz`，每行 14 列：[名称, 人数, x, y, w, h, 冲突, 打闹, 拥抱, 跳舞, 表演, 体育, 正常, 混合冲突分]。

### 提示规则（`public/rules.js`，浏览器、服务、自测共用）

| 参数 | 默认 | 原因 |
|---|---|---|
| `threshold` | 0.6 | 单张冲突分 ≥ 它，这一张算“像冲突” |
| `k` / `m` | 3 / 4 | 最近 4 张里有 3 张像冲突就提示（约 1.5–2 秒）。拥抱、表演里偶尔有两张像扭打，连续 3 张就少得多 |
| `cooldown` | 6 | 提示后，连续 6 张都不像冲突才算这起事件结束，之后才可能再次提示（同一起冲突只提示一次） |
| `around` | 5 | 提示卡带触发帧前后各 5 张 |

- 第三版参数是在调整集 + 留出集 1 + 留出集 2 上按序列交叉验证选出来的（阈值 0.4–0.8 × 3 种确认方式 × 强阈值 × 打分方式，`scripts/select-rule.mjs`）；留出集 3 只在最后跑了一次。
- 规则只往前看：每来一张图就能判断，和摄像头实时抓拍时的行为一致。如果已知总张数比 k 还少（比如只上传 1 张），就要求这几张全部像冲突，单张图也能给出提示。
- 提示在第 `at` 张确认后发出，但提示卡的触发帧 `key` 是这一段连续高分的第一张，也就是冲突开始的那一张。所以前后各 5 张以冲突开始为中心，复核员能看到“怎么开始的”和“打成什么样”。序列开头或结尾不够 5 张时，有几张给几张，并如实标出。
- 画面上只有达到提示线的人群才标百分比：没到线时显示“冲突 44%”，会和右侧的“正常”互相矛盾。

### 服务与提示记录（`server.mjs`、`lib/alerts.mjs`）

- 只监听本机，公网演示经隧道进来；macOS 上同时监听 `::1`。`?v=` 版本号 = `public/` 全部文件的内容哈希（线上用 `VERSION` 文件）。带当前 `?v=` 的 JS/CSS 可以长缓存（1 天，immutable），HTML 永远不缓存。大文件（模型、离线包）支持 Range 断点续传。
- 样例缓存的文件名里带模型名和 `lib/` 的内容哈希：只要改了打分代码或描述，旧结果就自动作废。启动时从 `eval/features.jsonl`（自测时用同一模型算过的检测结果和向量）导入样例缓存，用当前描述重新打分，和 `npm run eval` 走完全同一条路径；fp32 包改读 fp32 结果文件（没有这个文件就不导入，不会把 int8 分数当成 fp32 显示）。结果文件里有、但 `features.jsonl` 里没有的帧，只读 JPEG 文件头取宽高，不解码。合成退化序列只展示演示用的几段，其余只进自测。
- 每帧结果和 `/api/health` 里的 `model` 字段按实际加载的图像塔写明 fp32 或 int8（线上和 Mac 离线包都是 fp32）。
- 推理用单线程队列，同一时间只跑一张；ONNX Runtime 默认 2 个线程（最多 8 个），并关掉 `allow_spinning`：线程空闲时不忙等，免得在共享机器上白占别人的 CPU。启动时先预热一次推理，第一位用户不用等。
- 提示：每张抓拍 ≤ 120 KB，最多 11 张（前 5 张 + 触发帧 + 后 5 张），必须正好有 1 张触发帧；拼图 ≤ 280 KB，≤ 200 KB 时推送给 #10 看板（看板只收一张图），否则只推送触发帧。base64 体积约为原图的 1.37 倍，校验时按这个系数换算。时间不允许晚于当前；看板超时 2.5 秒，连不上也不影响本机提示。上传图片一次最多 60 张，无法读取的会跳过并提示张数。

### 数据组与脚本

- `split`：`tune` = 调整集（阈值、描述、分类头都只在这一组上定）；`holdout` / `holdout2` / `holdout3` = 留出集，人物、场景、措辞都不同，各自只在那一轮的最后跑一次。`label`：`fight` 应提示；`play` 打闹、`hug` 拥抱、`dance` 跳舞、`perform` 表演（含体育对练）、`normal` 正常，都不应提示。冲突段统一写成“先平静 2–3 秒，再升级”，这样触发帧前面有足够的平静帧，能检验“前 5 张”。第一次用“穿校服的少年”被 xAI 内容审核拒绝（涉及未成年人），改成了成年大学生、大学校门。
- 用视频切帧而不是单张生成：同一段里人物、场景、机位一致，才像一路摄像头的连续抓拍，前后各 5 张才有意义。每秒 2 帧，16 张（f00–f15），模拟每 0.5 秒一张。

| 脚本 | 用法与作用 |
|---|---|
| `scripts/eval.mjs` | `npm run eval`（几秒钟，只重算指标）；加 `-- --timing` 会不走缓存逐张实测耗时（nice 19、2 线程）。`VIS_MODEL=clip-vision.onnx` 读 fp32 逐张结果，写 `results.json`；否则用 `features.jsonl` 里的 int8 向量，写 `results-int8.json`（`THR=0.7` 按第二版 int8 阈值复算）。逐张口径：冲突段第 9 张起（已动手）每张是否 ≥ 阈值 |
| `scripts/dump-features.mjs` | 把每帧的检测结果和 CLIP 向量存进 `eval/features.jsonl`（增量）；分组规则改了以后，自动对齐重算不一致的帧 |
| `scripts/select-rule.mjs` | 在逐张打分文件上选规则：召回 ≥ 85% 的前提下误报最少，再取稳定区间的中间值 |
| `scripts/train-head.mjs` / `cv-head.mjs` / `apply-head.mjs` | 训练小分类器（512 维逻辑回归，L2 = 0.001，正负样本按数量反比加权；冲突段第 9 张起标 1、前 3 张标 0）；按序列 6 折交叉验证出“干净”成绩；合成 fp32 逐张结果文件 |
| `scripts/score-all.mjs` / `bench.mjs` / `pack-*.sh` | 在另一台机器（Mac）上重新打分、计时（每段取第 2、6、10、14 张），并打包；`ONLY=` / `BENCH_ONLY=` 只跑一小部分做冒烟测试 |
| `scripts/gen-sequences.mjs` / `edge-augment.py` | 构建期生成测试序列（API 限速约 2 次/秒，已生成的任务号会记下来）；合成夜间（压暗到约 28%、偏蓝、加噪）、雨、雾（混入 55% 浅灰）、虚焦、低清（1/4 分辨率 + JPEG 质量 10）、遮挡（中部深色竖条盖住约 35% 的人） |
| `scripts/fill-readme.mjs` | 把 `eval/results.json` 的数字写进本 README 的 `<!-- R:… -->` 区块 |
| `tests/e2e.mjs` | `BASE=http://localhost:5746 node tests/e2e.mjs`：浏览器逐个按钮点击测试 |

### 环境变量

见 `.env.example`：`PORT`（5746）、`HOST`、`DATA_DIR`、`BOARD_URL`、`MODELS_DIR`、`DET_MODEL`、`VIS_MODEL`（线上 `clip-vision.onnx`）、`ORT_THREADS`。

## 代码地图

| 文件 | 作用 |
|---|---|
| [`server.mjs`](../server.mjs) | 本机 HTTP 服务：页面、单帧识别（样例按名称并缓存；或上传）、提示记录；所有 JS/CSS 和 ES 模块 import 带 `?v=内容哈希` |
| [`lib/detect.mjs`](../lib/detect.mjs) | 两阶段识别：YOLOX 解码、人员分组、CLIP 局部图打分 |
| [`lib/prompts.mjs`](../lib/prompts.mjs) · `lib/prompt-embeds.json` | 各类中文描述及其向量（构建时由 [`scripts/embed-prompts.mjs`](../scripts/embed-prompts.mjs) 生成） |
| [`lib/alerts.mjs`](../lib/alerts.mjs) | 提示校验（1–11 张抓拍、正好 1 张触发帧）、本机记录、推送 #10 看板 |
| [`public/rules.js`](../public/rules.js) | 单帧分、连续确认、前后 5 张——浏览器、服务、自测共用 |
| [`public/app.js`](../public/app.js) · [`judge.js`](../public/judge.js) · [`tour.js`](../public/tour.js) | 识别页、评审演示、首次引导 |
| [`public/admin.js`](../public/admin.js) · [`guide.js`](../public/guide.js) | 提示记录（汇总、筛选、展开 11 张、导出 CSV）、说明页 |
| [`scripts/`](../scripts) | 生成测试序列、合成边界条件、导出逐帧特征、训练小分类器、自测 |
| [`tests/`](../tests) | 单元测试（规则、分组、提示校验、版本号、无外部资源）、浏览器逐个按钮点击测试 |

## 技术栈与工具

- **运行时：** Node.js 20+ · ONNX Runtime（CPU）· jpeg-js · 原生 HTML/CSS/JS（无框架、无构建、无网络字体、无 CDN）。
- **构建时：** xAI Grok Imagine（生成测试视频）· ffmpeg（切帧）· Python + Pillow（边界条件合成）。
- **我们自己写的工具：** [`gen-sequences.mjs`](../scripts/gen-sequences.mjs)（视频 → 带标签的抓拍序列）· [`edge-augment.py`](../scripts/edge-augment.py)（夜/雨/雾/虚焦/低清/遮挡）· [`dump-features.mjs`](../scripts/dump-features.mjs)（每帧只算一次，调参复用；分组规则改动后自动对齐重算）· [`eval.mjs`](../scripts/eval.mjs)（召回、各类误报、前后抓拍覆盖、耗时 → `eval/results.json`）· [`fill-readme.mjs`](../scripts/fill-readme.mjs)（把实测数字写进本文）· [`tests/e2e.mjs`](../tests/e2e.mjs)（中英文逐个点击每个按钮）。
- AI 辅助编程（Claude）；页面和本文的每个数字都来自 `eval/results.json`。

## 模型与许可证

| 模型 | 用途 | 许可证 |
|---|---|---|
| YOLOX-tiny（Megvii，COCO） | 找人（只用“人”这一类） | Apache-2.0 |
| Chinese-CLIP ViT-B/16（OFA-Sys）图像塔，fp32 | 人群 1.8 倍局部图编码（int8 版只作备用：跨机器分数不一致） | Apache-2.0 |
| 小分类器（我们训练，`lib/head-fp32.json`） | fp32 向量上的逻辑回归，与零样本各占一半 | MIT |
| Chinese-CLIP ViT-B/16 文本塔 | 只在构建时把描述编码成向量，不随程序发布 | Apache-2.0 |
| ONNX Runtime · jpeg-js | 推理 · 解码 | MIT · BSD-3-Clause |

不含人脸模型、不含行人重识别模型。

**测试数据：** 不使用任何真实监控图片。全部序列为 xAI Grok Imagine 在构建时生成的 8 秒视频，每秒 2 帧切成 16 张；每段的生成提示词保存在 `samples/*/index.json`。按 xAI API 条款输出归使用者，这里只用于测试和演示。

## 一键运行

- **Mac（推荐）：** 下载 [完整包（含模型和 macOS 版 ONNX Runtime）](https://fight-t01.besafr.app/dl/fight04-full.tgz)，`tar -xzf fight04-full.tgz && cd fight-live && ./run-mac.sh`，浏览器自动打开 <http://localhost:5746>。只需要 Node.js 20+（`brew install node`），不需要联网。
- **从源码：** `cd fight-04 && npm install`；模型和样例图不在 git 中（体积大）——从上面的完整包里取 `models/`、`samples/`、`eval/features.jsonl`，或用 `scripts/` 重新生成；然后 `npm start`。
- **硬件要求：** 任意 4 核 x86-64 或 Apple 芯片 CPU、2 GB 空闲内存、1.5 GB 磁盘，不需要显卡。
- **测试：** `npm test`（单元）· `BASE=http://localhost:5746 node tests/e2e.mjs`（浏览器逐个点击）· `npm run eval`（自测，几秒；加 `-- --timing` 实测耗时）。

```bash
cd fight-04
npm install
npm start            # http://localhost:5746（models/、samples/ 先从完整包解压过来）
npm test
npm run eval
```

## 红线保证

- **不做人脸识别、不做身份比对、不输出身份信息：** 人框只用来判断谁和谁挨在一起；除了提示的抓拍图，不保存任何关于人的信息。提示记录里没有任何身份字段（单元测试检查）。
- **只作提示：** 所有结果状态固定为“待人工复核”，代码里没有任何自动确认、自动结案或自动处置的路径。
- **不上传第三方云端：** 运行时唯一的网络请求是可选地发往本机 #10 看板。xAI 只在构建时用来生成测试图。
- **本地离线：** 拔掉网线一切照常，包括页面（无 CDN、无网络字体；单元测试检查）。
- 公开演示站的提示记录页不设登录，因为里面只有 AI 生成图片的提示；实际部署在值班室离线电脑上，只在本机/内网可达。

---

## English summary

**SAIG order #04 — violent physical conflict detection.** Fully offline on one ordinary computer: spots violent physical conflict between two or more people in consecutive snapshots, tells it apart from horseplay, hugs, dancing and performances, and raises a prompt carrying the 5 snapshots before and after the trigger — for a duty officer to review. No face recognition, no identity matching; every result is only a prompt.

- **Pipeline:** YOLOX-tiny finds people and groups those close together; Chinese-CLIP ViT-B/16 (fp32) encodes one crop 1.8× the closest group; the conflict score is 50% zero-shot (Chinese descriptions of fights vs horseplay, hugs, dancing, performances, sparring, normal) + 50% a small logistic-regression head on the same vector. A prompt fires when 3 of the last 4 pictures score ≥60%; the card is centred on the picture where the conflict starts (5 before, 5 after). fp32 everywhere because int8 gave different scores on Mac (ARM) and an x86 server.
- **Measured** (AI-generated sequences, no real surveillance): <!-- R:en -->
unbiased estimate (cross-validation on the three splits the classifier was trained on + held-out set 3, generated last and scored once): recall 41/45 = 91.1%, false alarms on horseplay/hugs/performances 5/52 = 9.6% per sequence; held-out 3 alone 10/11 and 1/12. Horseplay remains the weak spot. Every prompt carries up to 5 snapshots before and after the picture where the conflict starts (33/47 full; the rest start near the edge of an 8-s test clip). Median 0.19 s per picture on Apple M4 (fp32, measured while other jobs were running).
<!-- /R -->
- **Implementation notes:** the code has no comments; every threshold and the reason for it is in “实现细节：阈值与原因” (grouping: height ratio ≥0.55, 0.3× side margin, 40 % vertical overlap; crop 1.8× the group; class-balanced softmax at CLIP scale 100; fp32 blend σ(0.5·zero-shot + 0.5·head); 3 of the last 4 frames ≥0.6, 6-frame cool-down, 5 snapshots each side of the frame where the conflict starts). Environment variables: `.env.example`.
- **Live demo:** <https://fight-t01.besafr.app> (the Judge demo button runs every acceptance line). Run locally: `./run-mac.sh`.
