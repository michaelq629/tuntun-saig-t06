# #03 有人晕倒、跌倒识别 · 倒地提示

> **有人倒地超过 10 秒没起来，就提示值班民警，附截图、时间、摄像头位置。坐下、蹲下、系鞋带、蹲拍照不提示。**
> 本机离线运行 · 不做人脸识别 · 只作提示、人工复核

| 倒地事件召回 | 正常动作误报 | 倒地→提示 | 每帧处理 | 模型 | 运行 |
|---|---|---|---|---|---|
| **@@RECALL@@** | **@@FP@@** | **@@LAT@@** | @@MS@@ | RTMO-s（Apache-2.0） | 本机 CPU、离线 |

**在线演示：** https://fall-t01.besafr.app　·　**评审演示：** 打开后点右上角「评审演示」，每条验收标准一个「演示这一步」按钮
**发单方：** 江岸区公安分局　**验收导师席：** T01 公共安全视觉 AI　**难度：** A · 80 分

![主界面：倒地计时与提示](shots/hero.jpg)

## 亮点 / 与众不同之处

- **看骨架，不看脸。** 用 RTMO-s 多人姿态模型一次推理同时得到人框和 17 个关节点；判定只用关节几何（躯干角、腿角、髋到脚落差、框形状），天然满足“不做人脸识别、不做身份比对”。
- **“躯干横 + 腿横”才算倒地。** 系鞋带、蹲拍照时躯干会前倾，但腿仍竖着撑地；坐、蹲时躯干是竖的。只有整个人贴地才计时，这是把蹲坐误报压下去的关键（`public/fall.js` 的 `classify()`）。
- **时间规则可调、即时生效。** 连续 2 帧躺地确认 → 持续 ≥10 秒（右侧滑块 3–30 秒）→ 提示，同一个人只提示一次。浏览器和自测脚本用同一份 `fall.js`，网页上看到的就是测出来的。
- **画面干净。** 细线骨架、虚线细框；只有倒地者、鼠标悬停的人或画面 ≤3 人时才有标签，标签互不重叠。大字状态：正常 → 倒地计时 6 / 10 秒 → 疑似倒地 12 秒。
- **评审一键复现。** 「评审演示」按验收标准逐条在同一个界面上真实播放，并给出自测数字；「边界条件演示」连播夜间、雨天、人群围观和躺长椅。
- **提示可直接派单。** 截图（≤200 KB）、提示时间、倒地开始时间、摄像头编号与地点、画面位置、倒地时长、置信度，状态固定“待人工复核”，同时推送到 #10 统一预警看板。

## 验收标准 → 代码位置

| 验收标准 | 分 | 怎么做到的 | 代码 |
|---|---|---|---|
| 倒地事件召回 ≥85% | 35 | RTMO-s 关节点 → 躯干/腿角度判定躺地；腿不可见时用框形状兜底；漏检 1–2 帧不中断计时 | `public/fall.js` `classify()`、`runSequence()`；`lib/detect.mjs` |
| 蹲、坐等正常动作误报 ≤10% | 25 | 要求躯干 **和** 腿都接近水平；连续 2 帧确认；坐、蹲、弯腰永不计时 | `public/fall.js` `classify()` |
| 从倒地到提示 ≤15 秒 | 15 | 从第一帧躺地起计时，满 10 秒（可调）立即提示；每帧处理 < 1 秒，按每秒 1 帧跟得上 | `public/fall.js` `runSequence()`；`public/app.js` `firePrompt()` |
| 提示信息完整（截图、时间、位置） | 15 | 截图 JPEG、ISO 时间（不晚于当前）、摄像头 C01–C10 与地点名、画面坐标、倒地时长 | `public/app.js` `firePrompt()`；`lib/alerts.mjs` `createAlert()` |
| 说明完整 | 10 | 网页「说明」页 + 本 README：模型、许可证、自测方法与结果、边界测试、硬件、SOP | `public/guide.html`、`public/guide.js` |

## 实测结果

@@RESULTS@@

复现：`npm run eval`（写出 `eval/results.json`，说明页和评审面板直接读它）。

## 边界测试 / Edge cases

@@EDGE@@

**薄弱点（如实说明）**
- **俯视角**：正上方往下看时“躯干横着”看不出来，只能靠框形状；对策：摄像头俯角不超过 60°。
- **沿视线方向躺倒**（头或脚朝向摄像头）：透视下人像是竖的，角度规则失效；对策：同一区域两个方向的摄像头，或缩短持续时间靠人工复核。
- **蜷缩倒地**（跪趴、侧蜷）：躯干和腿都不水平，像蹲着，规则法最大的弱点；后续可加“蹲姿长时间不动”提示。
- **躺长椅**：姿态规则分不出椅面和地面，躺满设定时间会被提示，由人工复核排除。
- **远处小人**（高 < 40 像素）关节点不可靠，改用框形状；夜间、大雾、强压缩会降低检出。

## 工作原理

```
图片序列（每秒 1 帧，带时间）
   │
   ▼
RTMO-s 姿态模型（ONNX Runtime，本机 CPU）── 人框 + 17 个关节点
   │
   ▼
姿态判定 classify()：躯干角 ≥55° 且 腿角 ≥45° → 躺地；否则 站 / 坐 / 蹲 / 弯腰
   │
   ▼
跟踪（框中心匹配）→ 连续 2 帧躺地确认 → 计时
   │
   ▼
持续 ≥10 秒（可调）→ 提示：截图 + 时间 + 摄像头位置 → 待人工复核 → #10 统一预警看板
```

## 代码地图

| 文件 | 作用 |
|---|---|
| `public/fall.js` | 姿态判定 `classify()` 与时序规则 `runSequence()`，浏览器与自测共用 |
| `lib/detect.mjs` | RTMO-s 推理：缩放填充、ONNX、人框与关节点 |
| `server.mjs` | HTTP 服务：示例按名识别并缓存、上传识别、提示接口、`?v=` 版本戳 |
| `lib/alerts.mjs` | 保存提示、推送 #10 看板（时间不晚于当前） |
| `public/app.js` | 识别页：播放、状态大字、阈值滑块、提示卡片 |
| `public/scene.js` | 骨架叠加、不重叠标签、≤200 KB 截图 |
| `public/judge.js` | 评审演示：逐条运行验收标准 |
| `public/tour.js` | 首次访问 4 步引导（可跳过、可重放） |
| `public/guide.*`、`public/admin.*` | 说明页、提示记录（筛选、导出 CSV） |
| `scripts/eval.mjs` | 召回 / 误报 / 时延自测 |
| `scripts/gen-sequences.mjs` | 构建时用 Grok Imagine 生成测试视频并抽帧 |
| `tests/` | `npm test`：姿态与时序规则单元测试、接口端到端测试 |

## 一键运行

**Mac（Apple Silicon，8 GB 内存即可，不需要显卡）**
```bash
# 下载演示站点 /dl/fall03-full.tgz 解压后：
cd fall-live && ./run-mac.sh          # 自动打开 http://localhost:5748
```

**从源码**
```bash
cd fall-03
npm install
sh scripts/fetch-models.sh                                   # RTMO-s ONNX（只在安装时联网）
node scripts/gen-sequences.mjs <xai-token 文件>               # 可选：重新生成测试序列（构建期）
npm start                                                    # http://localhost:5748
npm test && npm run eval
```

**硬件要求：** Apple Silicon Mac 或 4 核 x86、8 GB 内存，无需 GPU；运行约占 0.4 GB 内存。每路摄像头每秒 1 帧时，4 核机器可实时处理 1 路。

## 红线保证

- **不做人脸识别、不做身份比对、不输出身份信息**：模型只输出关节点位置；不提取、不保存、不比对任何人脸或外貌特征。
- **所有结果只作“提示”**：状态固定为“待人工复核”，系统不自动定性、不自动处置。
- **本地离线**：运行时不调用任何云端接口；唯一的对外请求是本机 #10 看板。测试数据全部为 AI 生成，未使用任何真实监控图片。

## 技术栈

| 工具 | 用途 | 许可证 |
|---|---|---|
| RTMO-s（OpenMMLab MMPose，body7，官方 ONNX） | 多人姿态（人框 + 17 关节点） | Apache-2.0 |
| onnxruntime-node | 本机 CPU 推理 | MIT |
| Node.js 22、jpeg-js | 服务与 JPEG 解码 | MIT、BSD-3-Clause |
| xAI Grok Imagine（仅构建期） | 生成测试视频，运行时不调用 | — |
| ffmpeg（仅构建期） | 抽帧、缩略图 | LGPL |
| node:test、playwright-core | 自动化测试、截图 | MIT、Apache-2.0 |

AI 辅助编程（Claude），全部代码经自动化测试（`npm test`）。

---

## English

**Fall Alert (#03, Jiang’an Police).** Prompts duty officers when someone stays on the ground longer than a set time (10 s by default), with screenshot, time and camera location; sitting, squatting, tying shoelaces or crouching for a photo do not prompt. RTMO-s pose model (Apache-2.0) via ONNX Runtime on the local CPU, fully offline. A person counts as lying only when both torso and legs are near horizontal; 2-frame confirmation; one prompt per person. No face recognition or identity — only joint geometry; every output is a prompt for human review.

Measured on @@N@@ AI-generated sequences (xAI Grok Imagine, build time only; no real surveillance): fall recall **@@RECALL@@**, false prompts on normal actions **@@FP@@**, fall-to-prompt latency **@@LAT@@**. Weak spots: top-down cameras, falls along the line of sight, curled-up falls, lying on a bench. Live demo: https://fall-t01.besafr.app (“Judge demo” replays each acceptance line). Run: `./run-mac.sh` or `npm install && sh scripts/fetch-models.sh && npm start`.
