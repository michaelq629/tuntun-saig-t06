# 遮面与超大包裹提示 · #08

**老街上的 cosplay、汉服、拍照造型都是正常游玩。本工具只提示两种需要人看一眼的情况：整张脸被遮住并持续停留，以及携带超大件不明包裹。**

[在线演示](https://cover-t01.besafr.app) · [评审演示](https://cover-t01.besafr.app/?notour=1)（点右上角“评审演示”，按验收标准逐条运行） · [说明页](https://cover-t01.besafr.app/guide) · Mac 离线包：[cover08-full.tgz](https://cover-t01.besafr.app/dl/cover08-full.tgz) 解压后运行 `./run-mac.sh`

![提示开关、当前时段、持续停留提示](shots/01-switch-period.jpg)

## 亮点

- **全脸遮挡识别 13/14，超大包裹识别 10/12**：测试集是 100 张全新图，训练和选择都结束后只评了一次。
- **面纱、汉服、头盔、民族服饰、口罩，在所有测试里误报都是 0。**
- **红线问题已修正**：第一版把 28 张只露眼睛的面纱图中的 20 张当成了蒙面，修正后是 0/28。
- **每张漏报和误报都在说明页上列出。**

## 产品考量（为什么这样做）

- **只看“脸露没露出来”，不看穿什么**：模型只输出两个概率，没有任何衣着类别。不会因为服装风格、民族或宗教服饰给人打标签。
- **提示默认关闭**：由值班人员按时段开启（如 22:00–06:00，可以跨午夜、选星期）。时段外的图只记一行“未开启时段，不提示”，不保存识别结果。
- **持续停留才提示**：同一位置 ≥3 帧、≥70% 遮面、满 30 秒才提示。用手捂一下脸、围巾被风吹起这类情况不算。
- **持续停留不靠认人**：只按人框位置把相邻画面连起来，不看脸，也不提取身份特征。
- **红线负样本单独训练、单独统计**：面纱、罩袍、头巾加口罩，在画面上和头套很像，所以专门生成了这类图，作为明确的“不提示”类别。
- **三道门都放在服务器端**：开关打开、北京时间落在时段内、情况本身成立，三条都满足才提示。浏览器和服务器共用同一份规则代码。

## 验收标准 → 实测

| 标准 | 分 | 实测 |
|---|---|---|
| 两类情况都能识别 | 40 | 全脸遮挡 92.9%（13/14），超大包裹 83.3%（10/12）；场景序列 6/6 正确 |
| 汉服、cosplay、帽子口罩不提示，误报 ≤5% | 30 | **9.5%（7/74），未达标**；红线类（面纱等）1/53 |
| 开关和时段设置可用 | 20 | 开关关闭 → 不提示；14:00 → 时段外；23:00 → 提示。单元测试、浏览器测试和评审演示都覆盖 |
| 说明完整 | 10 | [说明页](https://cover-t01.besafr.app/guide)、本 README、[技术细节](docs/DETAILS.md) |

## 边界测试 / Edge cases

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

## 工作原理

```
图片 + 摄像头 + 时间 → YOLOX-s 找人 → 头部局部图 / 身体局部图 → Chinese-CLIP 图像塔（fp32）
   → 判断头①：整张脸被遮住？→ 同一轨迹 ≥3 帧、≥70%、满 30 秒
   → 判断头②：超大件不明包裹？
   → 三道门（开关 · 时段 · 情况成立）→ 提示（待人工复核）或记录一行原因
```

| 组件 | 用途 | 许可证 |
|---|---|---|
| YOLOX-s（COCO） | 找人 | Apache-2.0 |
| Chinese-CLIP ViT-B/16 图像塔（fp32） | 图像特征 | Apache-2.0 |
| 两个判断头（512 维逻辑回归） | 遮面 / 包裹 | MIT |

只用中文描述做零样本时，误报率高达 56.8%：白色全脸面具会被当成“露出的脸”。所以我们训练了两个很小的判断头，大模型本身不改。

## 一键运行

```bash
./run-mac.sh                                   # Mac：自动打开 http://localhost:5745
npm install && scripts/fetch-models.sh && npm start   # 从源码运行（模型约 380 MB，带 sha256 校验）
npm test                                       # 规则、跨午夜时段、持续停留、红线
npm run lint && npm run eval                   # 代码检查；复现自测
```

## 红线

- 不做人脸识别和身份比对。头部局部图只回答“整张脸有没有被盖住”，用完就丢。
- 不按服装风格、民族服饰或宗教服饰给人打标签。
- 只出提示，由人工复核。运行时不联网，测试图全部由 AI 生成。

## AI 使用与引用

- **AI 辅助开发声明：本项目全部代码由 AI 编程助手编写。** 选手负责产品方向、需求取舍（只看“脸露没露出来”、提示默认关闭、红线负样本单独统计）、验收和测试标准；AI 编程助手负责实现、重构和编写测试。
- **测试数据：** 全部测试图由 xAI Grok 图像接口在构建时生成，都是虚构人物，没有任何真实监控画面；提示词逐张记录在 `samples/*/prompts.jsonl`。
- **模型：** YOLOX-s（Megvii，COCO，Apache-2.0）找人；Chinese-CLIP ViT-B/16 图像塔（OFA-Sys，Apache-2.0，fp32）提取图像特征；两个 512 维逻辑回归判断头为本项目自训（MIT）。通过 onnxruntime-node（MIT）在本机 CPU 离线推理。
- **参考文献：** Ge et al., *YOLOX: Exceeding YOLO Series in 2021*, arXiv:2107.08430；Yang et al., *Chinese CLIP: Contrastive Vision-Language Pretraining in Chinese*, arXiv:2211.01335；Radford et al., *Learning Transferable Visual Models From Natural Language Supervision* (CLIP), ICML 2021。

## 已知不足

- **误报率 9.5%，没有达到 ≤5% 的要求**。误报都来自被当成“超大包裹”的大件日常物品（床垫、旅行袋、印着商标的米袋、靠垫），以及一张脸部彩绘。
- 夜间、雾天、虚焦、低清时，全脸遮挡几乎全部漏报（0/14）。
- 不常见的全脸遮挡（cosplay 全头面具、全盔）会漏报；远处很小的头套也会漏报。
- 无人看管的包裹不在本题范围内，本题只看“携带”。

误报对照表、历次新图测试、测试数据、代码地图见 [docs/DETAILS.md](docs/DETAILS.md)。

---

## English

**Covered faces and oversized bundles (#08).** It flags only two things: a fully covered face (balaclava or full-face mask) that stays in one spot for 30 s or more, and an oversized unidentified bundle. Hanfu, cosplay, face masks, helmets, and ethnic or religious dress, including face veils, never trigger a prompt.

- Live: https://cover-t01.besafr.app. The judge walkthrough is the button at the top right. A Mac offline package is available.
- On 100 unseen pictures, scored once: full-face 13/14 and bundle 10/12. **False alarms are 9.5% (7/74), above the 5% target.** They all come from large everyday items and one face-paint picture.
- Face veils, hanfu, helmets, ethnic dress and masks gave 0 false alarms in every test. A first version flagged 20 of 28 veil pictures; this was fixed with dedicated negative training.
- Design choices: prompts are off by default and run only inside time periods an officer switches on. Linger is tracked by box position, not identity, and the model outputs two probabilities with no clothing categories.
- Weak spots: night, fog, blur and low resolution (covered faces are missed), plus unusual full-head masks.
- AI use: all code was written by AI coding assistants; the player owned product direction, trade-offs and acceptance testing. Test pictures were generated with the xAI Grok image API.
- Models: YOLOX-s and Chinese-CLIP (both Apache-2.0), plus two small logistic heads. Run it with `./run-mac.sh` or `npm start`. `npm test` runs the tests. Details are in [docs/DETAILS.md](docs/DETAILS.md).
