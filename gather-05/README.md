# 异常聚集识别 · #05 聚集哨

**在同一机位的连续画面里，数清每个区域有几个人、人群动没动，识别“人数突增”和“长时间围聚”。排队区、表演区和活动时段只记录，不提示。**

[在线演示](https://gather-t01.besafr.app) · [评审演示（按验收标准逐条自动演示）](https://gather-t01.besafr.app/#judge) · [说明页](https://gather-t01.besafr.app/guide) · [提示记录](https://gather-t01.besafr.app/admin) · Mac 离线运行：`./run-mac.sh` · EN / 中文

![“突然聚集 + 围聚”示例跑完：右侧是最新提示，人数曲线上的红线是提示时刻](shots/05-home.jpg)

## 亮点

- **误报 0 次/小时**：在 2.2 小时的正常人流画面上（8 段，96 张）测得，验收要求是 ≤3 次。
- **突增和围聚两类都能识别**：示例中第 8 张报突增，第 12 张报围聚。
- **白名单真的生效**：排队和表演示例 0 条提示，但会留下“拦下”记录，事后可查。
- **提示自带证据**：截图右下角嵌着人数曲线，复核员一眼就能看出人是怎么涨起来的。

## 产品考量（为什么这样做）

- **排队、表演、活动不该报警**：可以把区域标成排队区或表演区，也可以设活动时段（支持跨午夜）。这些情况只记录，不打扰值班民警。
- **突增要同时满足“多 15 人”和“涨 60%”**：人少时 3 人变 6 人、人多时 200 人变 215 人，这类小波动都不会提示。
- **围聚需要三个条件同时满足**：人够多（≥12）、基本不动（静止度 ≥0.5）、持续够久（≥4 分钟）。等红灯、拍照这类短暂停留不算。
- **连续 2 张确认，并有 15 分钟冷却**：这是把误报压到每小时 3 次以下的主要手段。
- **静止度只比较人群分布，不跟踪任何人**：判断“人群动没动”不需要知道谁是谁。
- **规则都能在页面上改**：每个场所情况不同，“识别规则”页签里改完立即生效。

## 验收标准 → 实测

| 标准 | 分 | 实测 |
|---|---|---|
| 突增和围聚两类都能识别 | 35 | 端到端测试用真模型跑：第 8 张突增、第 12 张围聚 |
| 白名单区域和时段生效 | 25 | 排队、表演示例 0 条提示；14:10 落在 14:00–16:00 活动时段内，提示被拦下 |
| 误报 ≤3 次/小时 | 20 | 0 次/小时（2.2 小时正常人流） |
| 提示带截图和人数曲线 | 10 | 截图 ≤200 KB，曲线嵌在截图中，同时推送 #10 看板 |
| 说明完整 | 10 | [说明页](https://gather-t01.besafr.app/guide)、本 README、[技术细节](docs/DETAILS.md) |

误报的测法偏严：示例相邻两张实际只隔约 0.8 秒，按 90 秒间隔折算时，人群看起来更“静止”，更容易误报围聚。即使这样，结果仍是 0 次。

## 边界测试

| 条件 | 突增 / 围聚 | 正常人流误报 |
|---|---|---|
| 原图 | 第 8 张突增，第 12 张围聚 | 0 |
| 夜间（变暗 + 噪点） | 突增晚 2 张；围聚漏报 | 0 |
| 雾 / 霾 | 两类都漏报 | 0 |

恶劣条件下系统会少数人，所以风险是提示晚到或漏报，不会多报。

## 工作原理

```
同一机位多张图 → DM-Count 密度图（人多）/ YOLO11n 人框（人少）→ 每个区域的人数（扣掉白名单区域）
              → 静止度 = 1 − 相邻两张的密度变化 ÷ 总量
              → 突增 / 围聚规则 → 连续 2 张确认 → 提示（截图 + 人数曲线）→ 人工复核 → #10 看板
```

| 模型 | 用途 | 许可证 |
|---|---|---|
| DM-Count（ShanghaiTech 权重，INT8） | 人群密度 → 人数 | MIT |
| YOLO11n（COCO，只用 person） | 人少时数人框 | AGPL-3.0（商用需另取许可或换检测器） |
| onnxruntime-node · jpeg-js | 推理 · 解码 | MIT · BSD-3 |

## 一键运行

```bash
./run-mac.sh                                    # Mac（Apple Silicon）：启动并打开浏览器
npm install --omit=dev && scripts/build/export-models.sh <校准图片目录> && PORT=5816 npm start   # Linux
npm test                                        # 单元测试 + 真模型端到端测试（不需要浏览器）
npm run lint                                    # 代码里不允许出现注释
```

## 红线

- 不做人脸识别和身份比对，也不跟踪任何人。
- 只出提示，由人工复核，不自动处置。
- 运行时不联网。示例画面由 AI 生成，不使用真实监控。

## AI 使用与引用

- **AI 辅助开发声明：本项目全部代码由 AI 编程助手编写。** 选手负责产品方向、需求取舍（突增要“多 15 人且涨 60%”、围聚三条件、连续 2 张确认和 15 分钟冷却、白名单只记录不提示、不跟踪任何人）、验收和测试标准；AI 编程助手负责实现、重构和编写测试。
- **测试数据：** 示例连续画面和误报自测画面都是 xAI Grok Imagine 在构建时生成的 AI 视频抽帧，不是真实监控；夜间、雾霾等恶劣条件由 `scripts/build/degrade.py` 合成。运行时不调用任何 AI 接口。
- **模型：** DM-Count 人群密度模型（权重取自 LWCC 发布包，ShanghaiTech A/B，导出 ONNX 后 INT8 量化，MIT）；Ultralytics YOLO11n（COCO，只用 person 类，AGPL-3.0）；通过 onnxruntime-node（MIT）在本机离线推理。
- **参考文献：** Wang et al., *Distribution Matching for Crowd Counting* (DM-Count), NeurIPS 2020；Zhang et al., *Single-Image Crowd Counting via Multi-Column Convolutional Neural Network* (ShanghaiTech 数据集), CVPR 2016；Ultralytics YOLO11 文档。

## 已知不足

- 夜间突增提示晚 2 张，围聚漏报；雾天两类都漏报。对策：夜间用红外或低照度摄像头，并调低夜间的围聚人数；雾天开启对比度拉伸。同一模型在合成雾图上开启后，误差从 52% 降到 12.7%，但目前还没有默认开启。
- 正常人流只测了 2.2 小时，而且是 AI 生成的画面。正式上线前要用现场画面复测。
- YOLO11n 是 AGPL 许可，正式商用要换检测器或购买许可。

数据模型、测试清单、环境变量见 [docs/DETAILS.md](docs/DETAILS.md)。

---

## English

**Abnormal gathering detection (#05).** Across frames from one camera, it counts the people in each zone and measures whether the crowd is moving. It raises a prompt for a **sudden rise** or a **long gathering**. Queue zones, stage zones and event periods are logged but never prompt.

- Live: https://gather-t01.besafr.app · judge walkthrough: https://gather-t01.besafr.app/#judge
- Measured: 0 false alarms per hour over 2.2 hours of normal flow. The gathering sample raises a rise at frame 8 and a gathering at frame 12. Whitelisted queues and shows raise nothing.
- Design choices: a rise needs both +15 people and +60%. A gathering needs at least 12 people, standing still, for at least 4 minutes. Each alert needs 2 frames to confirm and is followed by a 15-minute cool-down. Stillness compares crowd distributions and tracks no one.
- Weak spots: at night it under-counts and the gathering is missed, and in fog both alerts are missed. It does not over-alert.
- AI use: all code was written by AI coding assistants; the player owned product direction, trade-offs and acceptance testing. Sample footage was generated with xAI Grok Imagine; models are DM-Count (MIT) and YOLO11n (AGPL-3.0).
- Models: DM-Count (MIT) and YOLO11n (AGPL-3.0) on ONNX Runtime. Run it with `./run-mac.sh` or `PORT=5816 npm start`. `npm test` runs the tests. Details are in [docs/DETAILS.md](docs/DETAILS.md). License: MIT ([LICENSE](LICENSE)).
