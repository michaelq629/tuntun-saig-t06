# 大客流预警 · #01

**数清画面里每个区域有多少人，超过你设的阈值就亮蓝/黄/橙/红，并预测 10 分钟后的人数。全程本机离线，不认人脸。**

[在线演示](https://crowd-t01.besafr.app) · [评审演示（按验收标准逐条演示）](https://crowd-t01.besafr.app/#judge) · [工作原理](https://crowd-t01.besafr.app/guide#how) · Mac 离线版：`./run-mac.sh` · EN / 中文

![画面按预警等级上色，右上角等级色牌，10 分钟预测](shots/01-sequence-mac.jpg)

## 亮点

- **人数误差 8.5%**：在 ShanghaiTech B 公开测试集上，70% 的图误差 ≤10%。
- **每张 0.3–0.6 秒**：在共享 CPU 上空闲时测得，繁忙时约 1 秒。不需要 GPU。
- **画面颜色就是预警等级**：改阈值，颜色立刻跟着变；色牌写明触发了哪条阈值。
- **出入口进出计数**：人框连成短轨迹，脚点跨线才计一次。
- **鼠标放到任何数字上都能看到解释**：写明它是什么、怎么算的、来自哪里。

## 产品考量（为什么这样做）

- **本机离线运行**：画面不出本机，断网照常工作。唯一可选的出站请求是推送到 #10 统一看板。
- **只出提示，不做处置**：每条提示的状态固定为“待人工复核”，由民警决定。系统里没有自动处置代码。
- **只数人，不认人**：模型只有人群密度图和“person”人框，不存储也不比对任何外观特征。
- **阈值交给现场**：在主屏用滑块调，按人数或人/㎡都可以。每个场所情况不同，不写死。
- **人多、人少用两种方法**：人群挤在一起时用密度图求和，少于 12 人时数检测框。170 人的切换点是在 197 张测试图上比出来的。
- **如实写弱点**：恶劣条件下系统会少数人，不会多报。边界测试表把这点写明了。

## 验收标准 → 实测

| 标准 | 分 | 实测 |
|---|---|---|
| 人数误差 ≤10% | 30 | ShanghaiTech B 平均误差 8.5%，70% 的图 ≤10%；超密集的 A 集为 16.5% |
| 四级预警正确、阈值可配 | 25 | 浏览器测试：红色阈值调到当前人数以下 → 色牌和画面变红；调回后恢复 |
| 单张 ≤1 秒 | 20 | 空闲 0.3–0.6 秒，繁忙约 1 秒；Mac 上可用 `./bench-mac.sh` 实测 |
| 热力图和看板一眼看懂 | 15 | 按等级上色、大色牌、预测曲线；评审演示逐条展示 |
| 部署说明完整 | 10 | [说明页](https://crowd-t01.besafr.app/guide)、本 README、[技术细节](docs/DETAILS.md) |

## 边界测试

测试集是 20 张 ShanghaiTech B 图，恶劣条件由合成得到。

| 条件 | 平均误差 | ≤10% 的比例 |
|---|---|---|
| 原图 | 7.4% | 75% |
| 雨丝 | 7.9% | 75% |
| JPEG 质量 10 | 22.4% | 25% |
| 夜间（变暗 + 噪点） | 22.9% | 20% |
| 运动模糊 | 45.8% | 10% |
| 雾 / 霾 | 46.0% | 10% |
| 低分辨率（1/4） | 54.2% | 5% |

自动拉伸对比度可以把雾天误差从 52.2% 降到 12.7%（10 张），但目前还没有默认开启。

## 工作原理

```
图片 → DM-Count 密度图（人多）/ YOLO11n 人框（人少）→ 按区域求和 → 人/㎡ → 四级预警
                                                    └→ Holt 平滑 → 10 分钟预测
                                                    └→ 出入口线附近再检测一遍 → 进 / 出
```

| 模型 | 用途 | 许可证 |
|---|---|---|
| DM-Count（ShanghaiTech A/B 权重，INT8） | 人群密度 → 人数 | MIT |
| YOLO11n（COCO） | 行人框 | AGPL-3.0（商用需另取许可或换检测器） |
| onnxruntime-node | CPU 推理 | MIT |

## 一键运行

```bash
./run-mac.sh                     # Mac（Apple Silicon）离线包：启动后打开 http://localhost:5741
./bench-mac.sh                   # 在本机测速，给出“每张 ≤1 秒”的 PASS/FAIL
npm install && scripts/build/export-models.sh <ShanghaiTech A 测试图目录> && PORT=5741 node server.mjs   # Linux
npm test                         # 服务端测试
npm run test:ui                  # 浏览器测试（Playwright）
```

## 红线

- 不做人脸识别和身份比对，不输出任何身份信息。
- 只出提示，由人工复核，不自动处置。
- 运行时不联网。

## AI 使用与引用

- **AI 辅助开发声明：本项目全部代码由 AI 编程助手编写。** 选手负责产品方向、需求取舍（只数人不认人、阈值交给现场、人多人少两种方法、如实写弱点）、验收和测试标准；AI 编程助手负责实现、重构和编写测试。
- **模型：** DM-Count 人群密度模型（ShanghaiTech A/B 权重，来自 LWCC 发布包，MIT）；YOLO11n 行人检测（Ultralytics，COCO，AGPL-3.0）；均导出为 INT8 ONNX，由 onnxruntime-node（MIT）在本机 CPU 离线推理。
- **测试数据：** 准确率自测和示例图片来自 ShanghaiTech Part A/B 测试集（学术研究用途，自带逐人头人工标注）；客流上涨、院门出入口的连续画面由 xAI Grok Imagine 在构建时生成，不是真实监控。
- **参考文献：** Wang et al., *Distribution Matching for Crowd Counting* (DM-Count), NeurIPS 2020；Zhang et al., *Single-Image Crowd Counting via Multi-Column Convolutional Neural Network* (ShanghaiTech), CVPR 2016。

## 已知不足

- 雾、运动模糊和低分辨率会让人数**严重偏少**（误差 46–54%），预警可能晚到或漏报。对策：用 ≥1080p 的摄像头，快门 ≤1/250 秒，雾天开启对比度拉伸。
- 超密集人群（几百人，人头只有几个像素）的误差是 16.5%，超过 10%。公开方法普遍在这个水平。
- 出入口计数会漏人：一段测试中系统数到进 2、出 11，人工数约 15–18 人过线。
- YOLO11n 是 AGPL 许可，正式商用要换检测器或购买许可。

完整方法、代码地图、测试清单和数据来源见 [docs/DETAILS.md](docs/DETAILS.md)。

---

## English

**Crowd-risk warning (#01).** Counts the people in each drawn zone and raises blue, yellow, orange or red alerts against thresholds you set. It forecasts the count 10 minutes ahead and counts people in and out at an entrance. It runs fully offline and does no face recognition.

- Live: https://crowd-t01.besafr.app · judge walkthrough: https://crowd-t01.besafr.app/#judge
- Accuracy: 8.5% mean count error on ShanghaiTech B (70% of images within 10%). The extra-dense set A gives 16.5%.
- Speed: 0.3–0.6 s per image on a shared CPU, with no GPU.
- Models: DM-Count density (MIT) and YOLO11n person boxes (AGPL-3.0), both INT8 ONNX.
- Design choices: it only raises prompts and a human reviews each one. It counts people without identifying them, thresholds are set on site, and the page documents its weak spots.
- Edge cases: fog, blur and low resolution all make it under-count. Contrast stretching cuts the fog error from 52% to 13%, but it is not on by default.
- AI use: all code was written by AI coding assistants; the player owned product direction, trade-offs and acceptance testing. Accuracy uses the ShanghaiTech test sets; demo sequences were generated with xAI Grok Imagine.
- Run it with `./run-mac.sh` (Mac, offline) or `PORT=5741 node server.mjs` (Linux). `npm test` runs the server tests. Details are in [docs/DETAILS.md](docs/DETAILS.md).
