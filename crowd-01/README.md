# 大客流风险识别与预警（#01）＋ 异常聚集识别（#05）

**Crowd risk detection & warning (#01) + abnormal gathering detection (#05)** · SAIG hackathon · 发单方 江岸区公安分局 · 导师席 T01

**在线演示 Live:** https://crowd-t01.besafr.app （#01）· https://crowd-t01.besafr.app/gathering （#05）· [工作原理 How it works](https://crowd-t01.besafr.app/guide#how) · [说明与演示脚本 /guide](https://crowd-t01.besafr.app/guide) · [提示记录 /admin](https://crowd-t01.besafr.app/admin)

按画面划定的区域统计人数和出入口进出，生成按预警等级上色的热力图，蓝/黄/橙/红四级预警（阈值在界面上改），预测 10 分钟后人数；#05 识别人数突增和长时间围聚，支持排队区/表演区/活动时段白名单。全部在本机用 ONNX Runtime 离线运行，提示推送到 #10 统一预警看板由民警复核。

Counts people per drawn zone and across an entrance line, colours the picture by alert level, raises four-level alerts with thresholds editable in the UI and forecasts the count 10 minutes ahead; #05 detects sudden rises and long gatherings with queue/stage/time-period whitelists. Everything runs offline on ONNX Runtime; prompts go to the #10 board for human review.

![#01 sequence: alert-coloured picture, badge, thresholds, forecast](shots/01-sequence-mac.jpg)

## 红线 Red lines

| 承诺 | 怎么保证 |
|---|---|
| 不做人脸识别、身份比对，不输出身份 | 只有两个模型：人群密度图（每个位置有几个人）和 COCO “person” 检测框（[lib/infer.mjs](lib/infer.mjs)）。出入口进出只比较相邻两张图里人框的位置（[public/common.js](public/common.js) `crossings`），不存、不比对任何外观特征。 |
| 结果只是“提示”，人工复核 | 服务端只有“记录提示并转发到 #10 看板”（[server.mjs](server.mjs) `handleAlert`），状态固定为“待人工复核”，没有任何自动处置代码路径；页面每屏都写着“仅作提示”。 |
| 本地离线 | 运行时不访问外网：模型、字体、脚本都在本机；唯一的出站请求是可选的本机 #10 看板（`BOARD_URL`，空＝关闭）。测试检查页面所有请求都只到本站（[tests/ui01.mjs](tests/ui01.mjs)）。 |

## 验收标准 → 实现位置 Rubric → where it lives

**#01 大客流风险识别与预警（S · 100 分）**

| 标准 | 分 | 实现 | 自测结果 |
|---|---|---|---|
| ① 人数统计误差 ≤10%（3 张公开数据集图片） | 30 | DM-Count 密度图求和，自动选街道/超密集权重，人很少时数检测框：[lib/infer.mjs](lib/infer.mjs) `analyzeNow`；评测 [scripts/eval.mjs](scripts/eval.mjs) | ShanghaiTech B：平均误差 8.5%，70% 的图 ≤10%；A（超密集）：16.5%（见下表） |
| ② 四级预警触发正确、阈值可配置 | 25 | 主屏“预警设置”（滑块＋数字，按人数/按密度）、区域人数÷面积→人/㎡→等级、画面按等级上色：[public/app01.js](public/app01.js) `levelOf` `levelHeat` `setThr` | UI 测试：阈值改到人数以下→红色色牌＋画面变红，改回即恢复 |
| ③ 单张图片处理 ≤1 秒 | 20 | INT8 量化、浏览器先缩到 768 像素、内置样例按名字在服务端分析并缓存：[lib/infer.mjs](lib/infer.mjs)、[server.mjs](server.mjs) `analyzeSample` | 演示服务器（共用 CPU）空闲时 0.3–0.6 秒，繁忙时接近 1 秒；页面“处理耗时”逐项显示；Mac 上用 [scripts/bench.mjs](scripts/bench.mjs) 实测 |
| ④ 热力图和看板一眼看懂 | 15 | 画面颜色＝预警等级、右上角大色牌、10 分钟预测曲线、每个数字悬停解释：[public/common.js](public/common.js) `heatCanvas` `holt` `lineChart`、[public/index.html](public/index.html) | 评审演示面板逐条演示：[public/common.js](public/common.js) `judgePanel` |
| ⑤ 部署说明完整 | 10 | [说明页 public/guide.html](public/guide.html)（硬件、部署、模型许可证、准确率、SOP、演示脚本），本 README | — |

**#05 异常聚集识别（B · 60 分）**

| 标准 | 分 | 实现 |
|---|---|---|
| ① 突增和围聚两类都能识别 | 35 | 规则引擎 [public/gather-rules.js](public/gather-rules.js) `evaluate`：5 分钟内比最低值多 ≥15 人且 ≥60%（连续 2 张）；≥12 人、静止度 ≥0.5（相邻密度图重合度）持续 ≥4 分钟 |
| ② 白名单区域和时段生效 | 25 | 区域类型 排队区/表演区，活动时段；普通区域自动扣掉白名单区域：[public/app05.js](public/app05.js) `recompute`、`inPeriod` |
| ③ 误报每小时 ≤3 次 | 20 | 连续确认＋冷却时间；自测 [scripts/falsealarm.mjs](scripts/falsealarm.mjs)：8 段正常人流（含排队、表演场景）折合 2.2 小时 0 次误报，突增示例两类都识别 |
| ④ 提示带截图和人数曲线 | 10 | 截图右下角嵌人数曲线，提示列表另有曲线：[public/app05.js](public/app05.js) `alertSnapshot` |
| ⑤ 说明完整 | 10 | [public/guide.html](public/guide.html) |

## 架构 Architecture

```
浏览器 (public/)                                   本机服务 server.mjs (Node.js，无框架)
 上传 → 缩到 768px JPEG ─────── POST /api/analyze ──▶ lib/infer.mjs (ONNX Runtime, CPU / CoreML)
 内置样例 ───────────────────── GET  /api/analyze?sample= / ?set= (服务端缓存)
                                                      1. DM-Count SHA@512 快速估计：>170 人 → 超密集结果
                                                         否则 DM-Count SHB@768（街道）   → 密度图（1/8 分辨率）
                                                      2. YOLO11n@640 人框 → NMS；<12 人时用框数计数
 ◀── 人数 + 密度图(uint8/base64) + 人框 + 分项耗时 ───┘
 区域多边形内求和 → 人数；÷ 面积 → 人/㎡ → 对比阈值 → 蓝/黄/橙/红；画面逐处按等级上色
 Holt 双指数平滑 → 10 分钟预测；出入口：线附近区域再检测一遍，人框连成短轨迹，脚点明确跨线 → 进/出
 #05：区域人数时间序列 + 静止度 → gather-rules.js → 突增 / 围聚 / 白名单
 提示 ── POST /api/alerts ──▶ data/alerts.jsonl（只追加）+ 转发 #10 看板（截图 ≤200 KB）
```

| 文件 | 作用 |
|---|---|
| [server.mjs](server.mjs) | HTTP、样例缓存、提示记录与转发、按版本号给脚本/样式加 `?v=`、gzip |
| [lib/infer.mjs](lib/infer.mjs) | 解码、预处理、三个 ONNX 模型、自动选模型、计时 |
| [public/common.js](public/common.js) | 两页共用：上传压缩、请求、区域几何、热力图、Holt 预测、曲线、进出计数、提示框、看大图、评审演示面板 |
| [public/app01.js](public/app01.js) · [index.html](public/index.html) | #01 页面 |
| [public/app05.js](public/app05.js) · [gathering.html](public/gathering.html) · [gather-rules.js](public/gather-rules.js) | #05 页面和规则 |
| [public/admin.html](public/admin.html) | 提示记录：汇总数字、筛选、详情、导出 CSV |
| [public/i18n.js](public/i18n.js) | EN / 中文 切换 |
| [scripts/](scripts) | `eval.mjs` 准确率、`falsealarm.mjs` 误报、`bench.mjs` 速度、`build/` 模型导出、`build-mac.sh` Mac 离线包、`promote.sh`/`staging.sh` 部署 |

## 模型与许可证 Models and licences

模型文件不进 git（`.gitignore`），用 [scripts/build/export-models.sh](scripts/build/export-models.sh) 从公开来源重建（只在构建时需要 Python/PyTorch，运行时只要 ONNX Runtime）。

| 文件 | 来源 | 许可证 | 处理 | 大小 · SHA-256 |
|---|---|---|---|---|
| `DM-Count_SHA.int8.onnx` | DM-Count（Wang et al., NeurIPS 2020）ShanghaiTech A 权重，取自 [LWCC 发布包](https://github.com/tersekmatija/lwcc_weights) | MIT | 导出 ONNX（动态尺寸）→ ONNX Runtime INT8 静态量化（16 张校准图） | 21 MB · `6f98ce74…` |
| `DM-Count_SHB.int8.onnx` | 同上，ShanghaiTech B 权重 | MIT | 同上 | 21 MB · `aac64592…` |
| `yolo11n.onnx` | Ultralytics YOLO11n（COCO） | **AGPL-3.0** | ultralytics 导出 ONNX，只用 person 类 | 10.7 MB · `d8e46447…` |
| 运行时 | onnxruntime-node 1.31.1 · jpeg-js | MIT · BSD-3 | — | — |

INT8 比 FP32 快约 4 倍，误差不变（SHA 测试集 30 张：14.7% vs 14.6%）。YOLO11n 为 AGPL-3.0，正式商用需取得 Ultralytics 商业许可或换检测器。

## 准确率自测 Accuracy self-test

方法：公开数据集 ShanghaiTech（Zhang et al., CVPR 2016）测试集自带逐人头人工标注；[scripts/eval.mjs](scripts/eval.mjs) 走与网页完全相同的推理流程（自动选模型，768 像素），误差 = |系统 − 标注| ÷ 标注。

| 测试集 | 张数 | 平均误差 | 中位误差 | ≤10% 的比例 |
|---|---|---|---|---|
| ShanghaiTech Part B（街道，平均约 120 人） | 40 | **8.5%** | 6.1% | 70% |
| ShanghaiTech Part A（超密集，平均约 430 人） | 40 | 16.5% | 14.3% | 35% |

自动选模型的阈值（170 人）是在 197 张 A+B 测试图上比较两套权重定的：两类平均误差 12.5%，比只用任一套都低。几百人、人头只有几像素的照片误差会超过 10%，这是公开方法的普遍水平；街道、广场类场景一般在 10% 以内。

```bash
node scripts/eval.mjs <ShanghaiTech 测试集 JPEG 目录（含 meta.json: [{file,count}]）> 40 768
node scripts/falsealarm.mjs --write    # #05 误报自测，写入 public/selftest.json
```

## 边界测试 Edge cases

20 张 ShanghaiTech B 测试图用 [scripts/build/degrade.py](scripts/build/degrade.py) 合成恶劣条件，再用网页同一流程计数（[scripts/eval.mjs](scripts/eval.mjs)）；#05 用 [scripts/edgecases05.mjs](scripts/edgecases05.mjs)。条件为合成近似。

| 条件 | 平均误差 | ≤10% | 偏差 |
|---|---|---|---|
| 原图 | 7.4% | 75% | -2.2% |
| 夜间（变暗 + 噪点） | 22.9% | 20% | -22.2% |
| 雨丝 | 7.9% | 75% | -4.2% |
| 雾 / 霾 | 46.0% | 10% | -40.6% |
| 运动模糊（11 像素） | 45.8% | 10% | -45.1% |
| 低分辨率（缩到 1/4 再放大） | 54.2% | 5% | -52.2% |
| JPEG 质量 10 | 22.4% | 25% | -18.6% |

已测试的补救：自动拉伸对比度（10 张）——雾 52.2% → **12.7%**，原图 8.0% → 7.6%，夜间 27.4% → 25.0%，JPEG q10 26.7% → 23.2%（尚未默认开启）。

| #05 条件 | 突增 / 围聚示例 | 正常人流误报 |
|---|---|---|
| 原图（AI 示例） | 第 8 张 突增，第 12 张 围聚 | 0（2.2 小时） |
| 夜间 | 第 10 张 突增（晚 2 张）；围聚 漏报 | 0 |
| 雾 / 霾 | 突增、围聚 都漏报 | 0 |

**弱点：** 恶劣条件下系统都是**少数人**（预警晚到或漏报），不会多报。**对策：** 雾天开启自动拉伸对比度；夜间用红外/低照度摄像头并按时段降低阈值、标定时夜间再人工核对 20 张；摄像头 ≥1080p、快门 ≤1/250 秒、抓拍 JPEG 质量 ≥70；建议增加“画面质量提示”（未实现）。完整说明见 [/guide#edge](https://crowd-t01.besafr.app/guide#edge)。

## 运行 Run

**Mac（Apple Silicon，离线，一条命令）**

```bash
./run-mac.sh          # 清除隔离属性、检查 Node 18+、启动并打开 http://localhost:5741
```

启动后终端显示 `已启动 http://localhost:5741 （样例缓存 N 张已就绪）`。离线包由 [scripts/build-mac.sh](scripts/build-mac.sh) 生成（含模型、示例、Node.js 和只含 macOS arm64 的 ONNX Runtime），速度自测：`node scripts/bench.mjs`。

**Linux**

```bash
npm install
scripts/build/export-models.sh <ShanghaiTech Part A 测试图目录>   # 一次，生成 models/
PORT=5741 node server.mjs
```

可选环境变量：`PORT`、`HOST`（默认 127.0.0.1）、`BOARD_URL`（#10 看板，空＝不推送）、`DATA_DIR`、`ACCESS_KEY`（设置后提示接口需要密钥）、`ORT_THREADS`。

硬件：4 核以上 CPU、4 GB 内存即可，不需要 GPU。

## 测试 Tests

```bash
npm test     # 起一个临时服务，跑全部浏览器测试后关闭（需要 models/、samples/ 和 Chromium，CHROME_PATH 可指定）
```

| 测试 | 内容 | 最近结果 |
|---|---|---|
| [tests/ui01.mjs](tests/ui01.mjs) | #01 每个按钮：教程、样例、上传、热力图/人框开关、看大图、阈值（滑块/数字/单位/恢复默认）、阈值改动后画面变红再恢复、画区域/改名/面积/删除、出入口线、连续画面与预测、更多选项、清空、提示框悬停/离开/Esc/滚动、评审演示每一步与汇总、导航、管理页筛选/导出、说明页；只访问本站、每个脚本带版本号、无页面错误 | 86 通过 / 0 失败 |
| [tests/ui05.mjs](tests/ui05.mjs) | #05 每个按钮：教程、4 组示例、排队区改普通区域会提示/改回白名单不提示、画区域/改名/删除、活动时段（14:10 落在 14:00–16:00 → 拦下）、添加/删除时段、规则修改与恢复默认、间隔、曲线与提示标记、截图大图、热力图、逐张查看、上传；评审演示 5 步全部 ✓ | 38 通过 / 0 失败 |
| [tests/gate.mjs](tests/gate.mjs) | 出入口进出：院门示例 40 张（4 帧/秒，约 10 秒），人工逐帧数约 15–18 人过线（几乎都朝镜头走出）；系统 进 2 / 出 11，手画同一条线 进 2 / 出 10；中途帧累计、清除重画、1 秒间隔不做 10 分钟预测 | 10 通过 / 0 失败 |
| [tests/lang.mjs](tests/lang.mjs) | EN/中文 切换：英文模式下 #01、评审面板、#05、管理页、说明页没有残留中文，切换不丢状态 | 14 通过 / 0 失败 |
| [tests/slow3g.mjs](tests/slow3g.mjs) | 模拟慢速网络下的首屏、首个结果、预测出现时间 | 首个结果 4.3 秒 |

## 截图 Screenshots

| | |
|---|---|
| ![评审演示汇总](shots/01-judge-summary.jpg) 评审演示：按验收标准逐条演示，最后汇总 | ![密集人群和数字解释](shots/01-dense-tooltip-mac.jpg) 超密集人群，悬停数字看计算过程 |
| ![提示记录](shots/02-admin-alert-log.jpg) 提示记录（管理）：汇总、筛选、导出 | ![说明页](shots/03-guide-demo-script.jpg) 说明与演示脚本 |
| ![#05 突增和围聚](shots/05-gathering-surge.jpg) #05：突增→围聚，人数曲线上的提示时刻 | ![英文界面](shots/01-english-mac.jpg) EN / 中文 切换 |
| ![工作原理](shots/04-how-it-works-mac.jpg) 工作原理：流程图 + 代码地图 + 技术栈 | ![出入口](shots/01-gate-in-out.jpg) 出入口进出：线附近再检测、人框轨迹 |
| ![手机](shots/01-sequence-phone.jpg) 手机 390×844 | ![MacBook Pro 14](shots/01-sequence-mbp14.jpg) MacBook Pro 14（1512×982） |

## 数据来源 Data

- 示例图片：ShanghaiTech Part A/B 测试集（学术研究用途），附数据集人工标注人数。
- 连续画面（#01 客流上涨、院门出入口，#05 全部示例和误报自测画面）：xAI Grok Imagine 在**构建时**生成的 AI 视频抽帧，不是真实监控画面；运行时不调用任何 AI 接口。
- 示例图片和模型不进 git，随 Mac 离线包和部署目录分发。
