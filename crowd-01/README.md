# 大客流风险识别与预警（#01）＋ 异常聚集识别（#05）

**一句话：** 在本机用两个小模型数清画面里每个区域有多少人，按你设的阈值给出蓝/黄/橙/红预警、预测 10 分钟后的人数、识别突然聚集和长时间围聚——只出“提示”，交民警复核，不认人、不联网。

`离线运行` · `不识别人脸、不比对身份` · `单张约 0.5 秒（演示服务器空闲时）` · `街道场景误差 8.5%` · `误报 0 次/小时（2.2 小时正常画面）` · `EN / 中文`

发单方 江岸区公安分局 · 导师席 T01 · SAIG 黑客松

| 在线演示 | 入口 |
|---|---|
| #01 大客流预警 | https://crowd-t01.besafr.app |
| #05 异常聚集 | https://crowd-t01.besafr.app/gathering |
| 评审演示（按验收标准逐条自动演示） | 任一页面右上角橙色按钮“评审演示（按验收标准）” |
| 工作原理（流程图 + 代码地图 + 技术栈） | https://crowd-t01.besafr.app/guide#how |
| 说明与演示脚本 · 提示记录（管理） | https://crowd-t01.besafr.app/guide · https://crowd-t01.besafr.app/admin |

![#01：画面按预警等级上色、右上角等级色牌、预警设置、10 分钟预测](shots/01-sequence-mac.jpg)

## 亮点 / 与众不同之处

- **评审演示面板：** 每条验收标准一步，点“演示这一步”就用内置样例自动操作，标出证明数字（如“3 张中 3 张误差 ≤10% ✓”），最后给出全部标准的汇总。不熟悉界面也能演示完。
- **每个数字都能解释：** 鼠标放到任何数字上，显示它是什么、用哪些输入怎么算的、来自哪里；耗时把模型时间、排队和网络往返分开写。
- **诚实的自测：** 准确率用公开数据集的人工标注逐张核对；#05 误报用正常人流画面折合成小时数来算；连夜间、雾、模糊、低清、压缩这些情况也测了，弱点和对策写明（见“边界测试”）。
- **密度 + 检测双模型：** 人多时用 DM-Count 密度图求和（人挤在一起也能数），人少时用 YOLO11n 人框；超密集 / 街道两套权重自动选。出入口线附近再单独检测一遍，人框连成短轨迹再计进出。
- **白名单真正生效：** 排队区、表演区、活动时段只记录不提示；普通区域会自动扣掉白名单区域，不会“从后门”误报。
- **画面颜色就是预警等级：** 每一处按“如果整个区域都这么挤会是几级”上色，改阈值颜色立刻跟着变；右上角大色牌写明触发了哪条阈值。
- **Mac 一条命令离线运行：** `./run-mac.sh`；`./bench-mac.sh` 在本机测速并给出“每张 ≤1 秒”PASS/FAIL。

## 验收标准 → 代码位置

**#01 大客流风险识别与预警（S · 100 分）**

| 标准 | 分 | 实现 | 自测结果 |
|---|---|---|---|
| ① 人数统计误差 ≤10%（3 张公开数据集图片） | 30 | DM-Count 密度图求和，自动选街道/超密集权重，人很少时数检测框：[lib/infer.mjs](lib/infer.mjs) `analyzeNow`；评测 [scripts/eval.mjs](scripts/eval.mjs) | ShanghaiTech B 平均误差 8.5%，70% 的图 ≤10%；A（超密集）16.5% |
| ② 四级预警触发正确、阈值可配置 | 25 | 主屏“预警设置”（滑块＋数字，按人数/按密度）；区域人数 ÷ 面积 → 人/㎡ → 等级；画面按等级上色：[public/app01.js](public/app01.js) `levelOf` `levelHeat` `setThr` | 浏览器测试：红色阈值改到人数以下 → 红色色牌＋画面变红，改回即恢复 |
| ③ 单张图片处理 ≤1 秒 | 20 | INT8 量化；浏览器先缩到 768 像素；内置样例按名字在服务端分析并缓存，显示的耗时都是本机真实运行：[lib/infer.mjs](lib/infer.mjs)、[server.mjs](server.mjs) `analyzeSample` | 演示服务器（与他人共用 CPU）空闲时 0.3–0.6 秒，繁忙时约 1 秒；Mac 上 `./bench-mac.sh` 实测 |
| ④ 热力图和看板一眼看懂 | 15 | 画面颜色＝预警等级、大色牌、10 分钟预测曲线、每个数字悬停解释：[public/common.js](public/common.js) `heatCanvas` `holt` `lineChart` | 评审演示面板逐条演示：[public/common.js](public/common.js) `judgePanel` |
| ⑤ 部署说明完整 | 10 | [说明页 public/guide.html](public/guide.html)（工作原理、硬件、部署、模型许可证、准确率、边界测试、SOP、演示脚本）和本 README | — |

**#05 异常聚集识别（B · 60 分）**

| 标准 | 分 | 实现 | 自测结果 |
|---|---|---|---|
| ① 突增和围聚两类都能识别 | 35 | 规则 [public/gather-rules.js](public/gather-rules.js) `evaluate`：5 分钟内比最低值多 ≥15 人且 ≥60%（连续 2 张）；≥12 人、静止度 ≥0.5、持续 ≥4 分钟 | 突然聚集示例：第 8 张突增、第 12 张围聚 |
| ② 白名单区域和时段生效 | 25 | 排队区/表演区、活动时段；普通区域自动扣掉白名单区域：[public/app05.js](public/app05.js) `recompute`、[gather-rules.js](public/gather-rules.js) `inPeriod` | 排队、表演示例拦下不提示；14:10 落在 14:00–16:00 → 拦下 |
| ③ 误报每小时 ≤3 次 | 20 | 连续 2 张确认＋同区同类 15 分钟冷却；自测 [scripts/falsealarm.mjs](scripts/falsealarm.mjs) | 8 段正常人流（含排队、表演场景）折合 2.2 小时：0 次 |
| ④ 提示带截图和人数曲线 | 10 | 截图右下角嵌人数曲线，提示列表另有曲线：[public/app05.js](public/app05.js) `alertSnapshot` | 浏览器测试检查截图和曲线都在 |
| ⑤ 说明完整 | 10 | [public/guide.html](public/guide.html) | — |

## 实测结果

**人数准确率**（公开数据集 ShanghaiTech，Zhang et al., CVPR 2016，测试集自带逐人头人工标注；[scripts/eval.mjs](scripts/eval.mjs) 走与网页完全相同的流程，误差 = |系统 − 标注| ÷ 标注）

| 测试集 | 张数 | 平均误差 | 中位误差 | ≤10% 的比例 |
|---|---|---|---|---|
| ShanghaiTech Part B（街道，平均约 120 人） | 40 | **8.5%** | 6.1% | 70% |
| ShanghaiTech Part A（超密集，平均约 430 人） | 40 | 16.5% | 14.3% | 35% |

自动选模型的阈值（170 人）是在 197 张 A+B 测试图上比较两套权重定的：两类平均误差 12.5%，比只用任一套都低。几百人、人头只有几像素的照片误差会超过 10%，这是公开方法的普遍水平。

**其他自测**

| 项目 | 结果 | 怎么测的 |
|---|---|---|
| #05 误报 | 0 次 / 2.2 小时 | [scripts/falsealarm.mjs](scripts/falsealarm.mjs)：正常人流 AI 画面按每张 90 秒折合；相邻两张实际只隔约 0.8 秒，测法偏严 |
| 出入口进出 | 进 2 / 出 11（人工数约 15–18 人过线） | [tests/gate.mjs](tests/gate.mjs)；人工数用 [scripts/build/slitscan.py](scripts/build/slitscan.py) 把过线条带按时间叠起来逐个数 |
| 速度 | 空闲 0.3–0.6 秒、繁忙约 1 秒 / 张 | 页面“处理耗时”与 [scripts/bench.mjs](scripts/bench.mjs)；只计解码＋人数模型，排队和网络往返另列 |

## 边界测试

20 张 ShanghaiTech B 测试图用 [scripts/build/degrade.py](scripts/build/degrade.py) 合成恶劣条件，再用网页同一流程计数；#05 用 [scripts/edgecases05.mjs](scripts/edgecases05.mjs)。条件是合成近似，不等于真实夜景或雾天。

| 条件 | 平均误差 | ≤10% | 偏差 |
|---|---|---|---|
| 原图 | 7.4% | 75% | −2.2% |
| 雨丝 | 7.9% | 75% | −4.2% |
| JPEG 质量 10 | 22.4% | 25% | −18.6% |
| 夜间（变暗 + 噪点） | 22.9% | 20% | −22.2% |
| 运动模糊（11 像素） | 45.8% | 10% | −45.1% |
| 雾 / 霾 | 46.0% | 10% | −40.6% |
| 低分辨率（缩到 1/4 再放大） | 54.2% | 5% | −52.2% |

已测试的补救——自动拉伸对比度（10 张）：雾 52.2% → **12.7%**，原图 8.0% → 7.6%，夜间 27.4% → 25.0%，JPEG q10 26.7% → 23.2%（尚未默认开启）。

| #05 条件 | 突然聚集示例 | 正常人流误报 |
|---|---|---|
| 原图 | 第 8 张突增，第 12 张围聚 | 0 |
| 夜间 | 第 10 张突增（晚 2 张），围聚漏报 | 0 |
| 雾 / 霾 | 突增、围聚都漏报 | 0 |

**弱点：** 恶劣条件下系统都是**少数人**——预警晚到或漏报，但不会多报。**对策：** 雾天开启自动拉伸对比度；夜间用红外/低照度摄像头、夜间时段降低阈值、标定时夜间再人工核对 20 张；摄像头 ≥1080p、快门 ≤1/250 秒、抓拍 JPEG 质量 ≥70；建议加“画面质量提示”（尚未实现）。详见 [/guide#edge](https://crowd-t01.besafr.app/guide#edge)。

## 工作原理

```
浏览器（public/）                                    本机服务 server.mjs（Node.js，无框架）
 上传 → 缩到 768px JPEG ─────── POST /api/analyze ──▶ lib/infer.mjs（ONNX Runtime，CPU / Mac 上可用 CoreML）
 内置样例 ───────────────────── GET  /api/analyze?sample= / ?set=（服务端缓存）
                                                      1. DM-Count 超密集权重 @512 先估：>170 人 → 用这个结果
                                                         否则 DM-Count 街道权重 @768 → 密度图（1/8 分辨率，所有格子加起来＝人数）
                                                      2. YOLO11n @640 人框 → NMS；<12 人时按框计数
                                                      3. 有出入口线时，线附近区域再检测一遍（人更大，少漏检）
 ◀── 人数 + 密度图（uint8/base64）+ 人框 + 分项耗时 ──┘
 区域多边形内求和 → 人数；÷ 面积 → 人/㎡ → 对比阈值 → 蓝/黄/橙/红；画面逐处按等级上色
 Holt 双指数平滑 → 10 分钟预测；人框连成短轨迹，脚点明确跨线 → 进/出
 #05：区域人数时间序列 + 静止度（相邻两张密度图的变化）→ gather-rules.js evaluate() → 突增 / 围聚 / 冷却 / 白名单
 提示 ── POST /api/alerts ──▶ data/alerts.jsonl（只追加）＋ 转发 #10 统一预警看板（截图 ≤200 KB），民警复核
```

图形版流程图见 [说明页“工作原理”](https://crowd-t01.besafr.app/guide#how)。

## 代码地图

| 文件 | 做什么 | 关键函数 |
|---|---|---|
| [lib/infer.mjs](lib/infer.mjs) | 本机推理：解码、缩放归一化、三个 ONNX 模型、自动选模型、出入口区域二次检测、计时 | `analyzeNow` `density` `detect` |
| [server.mjs](server.mjs) | HTTP 服务：分析接口、样例缓存与本机重新计时、提示记录（只追加）并转发 #10 看板、给脚本加版本号、gzip | `analyzeSample` `handleAlert` |
| [public/geometry.js](public/geometry.js) | 区域内求人数；出入口轨迹与跨线计数（页面和 Node 脚本共用） | `zoneCount` `lineCounts` |
| [public/common.js](public/common.js) | 两页共用：上传与请求、按等级上色、Holt 预测、曲线、提示框、看大图、评审演示面板 | `analyze` `heatCanvas` `holt` `judgePanel` |
| [public/app01.js](public/app01.js) · [index.html](public/index.html) | #01 页面：等级判定、画面上色、提示 | `levelOf` `levelHeat` `checkAlerts` |
| [public/gather-rules.js](public/gather-rules.js) | #05 规则（纯函数） | `evaluate` `stillness` `inPeriod` |
| [public/app05.js](public/app05.js) · [gathering.html](public/gathering.html) | #05 页面：逐张算区域人数和静止度、发提示、截图里画曲线 | `recompute` `alertSnapshot` |
| [public/admin.html](public/admin.html) | 提示记录：汇总、筛选、详情、导出 CSV | — |
| [public/i18n.js](public/i18n.js) | EN / 中文 切换 | `tr` `initLang` |
| [scripts/](scripts) | `eval.mjs` 准确率 · `falsealarm.mjs` 误报 · `edgecases05.mjs` 边界 · `bench.mjs` 速度 · `build/` 模型导出与测试图生成 · `build-mac.sh` Mac 离线包 · `promote.sh`/`staging.sh` 部署 | — |
| [tests/](tests) | 浏览器测试（Playwright） | — |

## 一键运行

**Mac（Apple Silicon，离线）**

```bash
./run-mac.sh      # 清除隔离属性、检查 Node 18+、启动并打开 http://localhost:5741
./bench-mac.sh    # 测速：每张图 ≤1 秒 PASS/FAIL
```

启动后终端显示 `已启动 http://localhost:5741 （样例缓存 N 张已就绪）`。离线包由 [scripts/build-mac.sh](scripts/build-mac.sh) 生成（含模型、示例、Node.js 和只含 macOS arm64 的 ONNX Runtime）。

**Linux**

```bash
npm install
scripts/build/export-models.sh <ShanghaiTech Part A 测试图目录>   # 一次，从公开权重生成 models/
PORT=5741 node server.mjs
```

可选环境变量：`PORT`、`HOST`（默认 127.0.0.1）、`BOARD_URL`（#10 看板，空＝不推送）、`DATA_DIR`、`ACCESS_KEY`（设置后提示接口需要密钥）、`ORT_THREADS`。硬件：4 核以上 CPU、4 GB 内存，不需要 GPU。

**测试**

```bash
npm test     # 起临时服务，跑全部浏览器测试后关闭（需要 models/、samples/ 和 Chromium，可用 CHROME_PATH 指定）
```

| 测试 | 内容 | 最近结果 |
|---|---|---|
| [tests/ui01.mjs](tests/ui01.mjs) | #01 每个按钮、阈值改动后画面变红再恢复、评审演示每一步、管理页、说明页；只访问本站、每个脚本带版本号、无页面错误 | 86 通过 / 0 失败 |
| [tests/ui05.mjs](tests/ui05.mjs) | #05 每个按钮、白名单区域和时段、规则修改、截图和曲线；评审演示 5 步全部 ✓ | 38 通过 / 0 失败 |
| [tests/gate.mjs](tests/gate.mjs) | 出入口进出：院门示例、手画线结果一致、中途累计、清除重画 | 10 通过 / 0 失败 |
| [tests/lang.mjs](tests/lang.mjs) | EN/中文 切换：英文模式下无残留中文，切换不丢状态 | 14 通过 / 0 失败 |
| [tests/slow3g.mjs](tests/slow3g.mjs) | 慢速网络下首屏、首个结果、预测出现时间 | 首个结果 4.3 秒 |

## 红线保证

| 承诺 | 怎么保证 |
|---|---|
| 不做人脸识别、身份比对，不输出身份 | 只有两种模型：人群密度图（每个位置有几个人）和 COCO “person” 人框（[lib/infer.mjs](lib/infer.mjs)）。出入口进出只比较相邻几张图里人框的位置（[public/geometry.js](public/geometry.js) `lineCounts`），不存、不比对任何外观特征。 |
| 结果只是“提示”，人工复核 | 服务端只有“记录提示并转发到 #10 看板”（[server.mjs](server.mjs) `handleAlert`），状态固定为“待人工复核”，没有任何自动处置代码；每个页面都写着“仅作提示”。 |
| 本地离线 | 运行时不访问外网：模型、脚本、样式都在本机；唯一的出站请求是可选的 #10 看板（`BOARD_URL`，空＝关闭）。测试检查页面所有请求都只到本站。 |

## 技术栈

| 类别 | 工具 / 模型 | 版本 | 许可证 | 用途 |
|---|---|---|---|---|
| 运行时 | Node.js | 22.23.2（≥18） | MIT | 本机服务和脚本，Mac 离线包自带 |
| | onnxruntime-node | 1.31.1 | MIT | CPU 推理 INT8 模型 |
| | jpeg-js | 0.4.4 | BSD-3-Clause | 服务端解码 JPEG |
| 模型 | DM-Count（Wang et al., NeurIPS 2020），ShanghaiTech A/B 权重（[LWCC 发布包](https://github.com/tersekmatija/lwcc_weights)） | INT8，各 21 MB | MIT | 人群密度图 → 人数 |
| | YOLO11n（Ultralytics，COCO） | 10.7 MB | **AGPL-3.0** | 行人框；正式商用需商业许可或换检测器 |
| 构建时 | PyTorch（CPU）· Ultralytics · ONNX Runtime 量化 · ffmpeg · Pillow | 2.16 · 8.4 · 1.32 | BSD-3 · AGPL-3.0 · MIT | 导出 ONNX、INT8 量化（[scripts/build/](scripts/build)）、视频抽帧 |
| 数据 | ShanghaiTech Part A/B 测试集 | — | 学术研究用途 | 准确率自测和示例图片 |
| | xAI Grok Imagine | 仅构建时 | xAI 条款 | 生成演示用连续画面（不是真实监控），运行时不调用 |
| 测试 | Playwright（playwright-core） | 1.57.0 | Apache-2.0 | 浏览器测试 |
| 运维 | systemd 用户服务 · Cloudflare Tunnel | — | — | 演示服务器常驻；Tunnel 只用于公开演示网址 |

模型文件和示例图片不进 git，由 [scripts/build/export-models.sh](scripts/build/export-models.sh) 从公开来源重建，或随 Mac 离线包分发。INT8 比 FP32 快约 4 倍，误差不变（SHA 测试集 30 张：14.7% vs 14.6%）。开发中使用了 AI 编程助手（Claude）；全部代码经过审阅，并由上面的自动测试验证。

## 截图

| | |
|---|---|
| ![评审演示汇总](shots/01-judge-summary.jpg) 评审演示：逐条演示后汇总 | ![超密集人群](shots/01-dense-tooltip-mac.jpg) 超密集人群，悬停数字看计算过程 |
| ![#05 突增和围聚](shots/05-gathering-surge.jpg) #05：突增 → 围聚，曲线上的提示时刻 | ![出入口](shots/01-gate-in-out.jpg) 出入口进出：线附近再检测、人框轨迹 |
| ![提示记录](shots/02-admin-alert-log.jpg) 提示记录（管理）：汇总、筛选、导出 | ![工作原理](shots/04-how-it-works-mac.jpg) 工作原理：流程图、代码地图、技术栈 |
| ![英文界面](shots/01-english-mac.jpg) EN / 中文 切换 | ![手机](shots/01-sequence-phone.jpg) 手机 390×844 |

## 数据来源

- 示例图片：ShanghaiTech Part A/B 测试集（学术研究用途），附数据集人工标注人数。
- 连续画面（#01 客流上涨、院门出入口，#05 全部示例和误报自测画面）：xAI Grok Imagine 在**构建时**生成的 AI 视频抽帧，不是真实监控画面；运行时不调用任何 AI 接口。

---

## English summary

**Crowd risk detection & warning (#01) + abnormal gathering detection (#05)** for the Jiang’an District Public Security Bureau (SAIG hackathon, mentor desk T01). Live: https://crowd-t01.besafr.app (#01) · /gathering (#05) · [How it works](https://crowd-t01.besafr.app/guide#how). The UI has an EN / 中文 switch.

- Counts people per drawn zone with a DM-Count density model (ShanghaiTech A/B weights, INT8 ONNX) plus YOLO11n person boxes for sparse scenes; four alert levels from thresholds editable on the main screen (people or people/m²); the picture is coloured by alert level; Holt 10-minute forecast; entrance in/out from short box tracks crossing a line.
- #05: sudden rise (≥15 people and ≥60% within 5 min, 2 frames in a row) and long gathering (≥12 people, stillness ≥0.5 for ≥4 min), queue/stage/time-period whitelists, 15-min quiet time; snapshot with a people-curve inset; prompts go to the #10 board for human review.
- Self-tests: ShanghaiTech B 8.5% mean count error (70% of images within 10%), A 16.5%; 0 false alarms in 2.2 simulated hours of normal flow; edge cases (night, rain, fog, blur, low-res, JPEG q10) with an honest weak-spot list.
- Red lines: no face recognition or identity output, prompts only (no automatic action), fully offline at runtime.
- Run: `./run-mac.sh` on a Mac (offline), `PORT=5741 node server.mjs` on Linux; `npm test` runs the browser tests.
- Built with AI coding assistance (Claude); all code reviewed and covered by the automated tests.
