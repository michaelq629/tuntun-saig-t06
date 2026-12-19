# 打架斗殴识别 · #04

**在连续抓拍里尽早发现两人或多人的激烈肢体冲突，并分清打闹、拥抱、跳舞和表演。提示时附上冲突开始前后各 5 张抓拍，交值班民警复核。**

[在线演示](https://fight-t01.besafr.app) · [评审演示](https://fight-t01.besafr.app/?notour=1)（点右上角“评审演示”，按验收标准逐条播放） · [说明页](https://fight-t01.besafr.app/guide) · Mac 离线包：[fight04-full.tgz](https://fight-t01.besafr.app/dl/fight04-full.tgz) 解压后运行 `./run-mac.sh`

<!-- R:badges -->
`本机离线` · `不做人脸识别、不做身份比对` · `冲突召回 91.1%` · `打闹/拥抱/表演误报 9.6%` · `单张中位 0.19 秒（Apple M4）` · `两个 Apache-2.0 模型 + 一个小分类器`
<!-- /R -->

![一段冲突抓拍：细框标出扭打的人群，右侧提示卡带触发帧和前后各 5 张](shots/hero.jpg)

## 亮点

- **冲突召回 91.1%**（41/45 段），**打闹、拥抱、表演的误报 9.6%**（5/52 段）。这两个数都不含分类器训练时见过的数据。
- **留出集 3 只跑了一次**：冲突 10/11，误报 1/12。
- **单张中位 0.19 秒**：在 Apple M4 上实测 2,192 张，全部在 1 秒以内。
- **Mac 和 x86 服务器结果逐位一致**：两边都用 fp32，所以评审在哪台机器上看，结果都和自测一样。

## 产品考量（为什么这样做）

- **按事件提示，不按单张**：最近 4 张里有 3 张像冲突才提示。拥抱或街舞偶尔会有一张像扭打，但很少连续几张都像。
- **先找人群，再看动作**：画面里没有两人以上挨在一起，就不跑识别模型。打架至少需要两个人。
- **易混动作都写成反面选项**：打闹、拥抱、跳舞、表演、体育对练都有各自的中文描述，提示卡上会写明“其次像：拥抱 12%”。
- **前后各 5 张，以冲突开始那一张为中心**：复核员能看到冲突怎么开始、打成了什么样，一眼就能分清是不是在闹着玩。
- **不为数字过拟合**：打闹最难分，我们试过的六种方法都没有在留出数据上成立，就没有采用。这些片段也没有删掉或改标签。
- **阈值可调，立即生效**：已打过分的图会直接重算，不用重新识别。

## 验收标准 → 实测

| 标准 | 分 | 实测 |
|---|---|---|
| 冲突事件召回 ≥80% | 35 | 91.1%（41/45） |
| 打闹、拥抱、表演误报 ≤10% | 25 | 9.6%（5/52，按段计） |
| 提示带前后各 5 张抓拍 | 15 | 每次提示都带；47 次中 33 次前后都满 5 张，其余发生在 8 秒片段的开头或结尾 |
| 单张 ≤1 秒 | 15 | 中位 0.19 秒，95% ≤0.29 秒 |
| 说明完整 | 10 | [说明页](https://fight-t01.besafr.app/guide)、本 README、[技术细节](docs/DETAILS.md) |

## 边界测试 / Edge cases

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
连续抓拍 → YOLOX-tiny 找人 → 把挨在一起的人归成一组
        → Chinese-CLIP 看这组人 1.8 倍大小的局部图（动作 + 场合）
        → 冲突分 = 50% 零样本中文描述 + 50% 小分类器
        → 最近 4 张里 3 张 ≥60% → 提示（触发帧 + 前后各 5 张）→ 人工复核 → #10 看板
```

| 模型 | 用途 | 许可证 |
|---|---|---|
| YOLOX-tiny（COCO，只用“人”） | 找人 | Apache-2.0 |
| Chinese-CLIP ViT-B/16 图像塔（fp32） | 局部图编码 | Apache-2.0 |
| 小分类器（自训逻辑回归） | 和零样本各占一半 | MIT |

## 一键运行

```bash
./run-mac.sh         # Mac 离线包：打开 http://localhost:5746
npm install && npm start   # 从源码运行（models/ 和 samples/ 从离线包里取）
npm test             # 单元测试
npm run eval         # 复现自测（几秒钟）
```

## 红线

- 不做人脸识别和身份比对。提示记录里没有任何身份字段，有单元测试检查。
- 只出提示，由人工复核。代码里没有任何自动处置的路径。
- 运行时不联网，不用 CDN，也不用网络字体。测试图全部由 AI 生成。

已知不足在上面的边界测试区块里。阈值和设定理由、版本对比、代码地图见 [docs/DETAILS.md](docs/DETAILS.md)。

## AI 使用与引用

- **AI 辅助开发声明：本项目全部代码由 AI 编程助手编写。** 选手负责产品方向、需求取舍（按事件提示、易混动作写成反面选项、不为数字过拟合）、阈值规则的验收和测试标准；AI 编程助手负责实现、重构和编写测试。
- **测试数据：** 114 段冲突与易混序列全部由 xAI Grok Imagine 在构建时生成（8 秒视频，每秒 2 帧切成 16 张），每段的生成提示词存在 `samples/*/index.json`；不使用任何真实监控图片。
- **模型：** YOLOX-tiny（Megvii，COCO，只用“人”，Apache-2.0）找人；Chinese-CLIP ViT-B/16（OFA-Sys，Apache-2.0）图像塔 fp32 编码局部图，文本塔只在构建时编码中文描述；小分类器为自训逻辑回归（MIT）。通过 onnxruntime-node（MIT）在本机 CPU 离线推理。
- **参考文献：** Ge et al., *YOLOX: Exceeding YOLO Series in 2021*, arXiv:2107.08430；Yang et al., *Chinese CLIP: Contrastive Vision-Language Pretraining in Chinese*, arXiv:2211.01335。

---

## English

**Fight detection (#04).** Spots violent physical conflict between two or more people in consecutive snapshots and tells it apart from horseplay, hugs, dancing and performances. Each prompt carries the 5 snapshots before and after the moment the conflict starts, and a duty officer reviews it.

- Live: https://fight-t01.besafr.app. The judge walkthrough is the button at the top right. A Mac offline package is available.
<!-- R:en -->
unbiased estimate (cross-validation on the three splits the classifier was trained on + held-out set 3, generated last and scored once): recall 41/45 = 91.1%, false alarms on horseplay/hugs/performances 5/52 = 9.6% per sequence; held-out 3 alone 10/11 and 1/12. Horseplay remains the weak spot. Every prompt carries up to 5 snapshots before and after the picture where the conflict starts (33/47 full; the rest start near the edge of an 8-s test clip). Median 0.19 s per picture on Apple M4 (fp32, measured while other jobs were running).
<!-- /R -->
- Pipeline: YOLOX-tiny finds and groups people. Chinese-CLIP scores a crop around the group, mixing zero-shot descriptions with a small classifier. A prompt fires when 3 of the last 4 frames score ≥60%.
- Design choices: it prompts on events, not single frames. It lists look-alike actions as explicit alternatives, and it runs fp32 so a Mac and a server give identical scores.
- AI use: all code was written by AI coding assistants; the player owned product direction, trade-offs and acceptance testing. Test sequences were generated with xAI Grok Imagine; models are YOLOX-tiny and Chinese-CLIP (Apache-2.0).
- Run it with `./run-mac.sh` or `npm start`. `npm test` runs the tests and `npm run eval` repeats the self-test. Details are in [docs/DETAILS.md](docs/DETAILS.md).
