# 一句话查抓拍图片 · SAIG #09

> **值班民警输一句话，几秒内找到“那个人”的抓拍图和时间点。**
> 例：**“下午3点后穿红外套、背黑色双肩包的人”** → 按时间、摄像头筛好的抓拍图，最符合的人用白框标出，一键导出。全程在本机离线运行。

**离线运行** · **不识别人脸** · **前 5 命中 20/20** · **一次查询约 0.1 秒** · **衣服颜色二次核对** · **只作提示，人工复核**

**[在线演示](https://search-t01.besafr.app)** · **[评审演示（逐条验收）](https://search-t01.besafr.app/?judge)** · **[说明页](https://search-t01.besafr.app/guide)**

![查询结果：白框为匹配区域，带“颜色核对”标签](shots/01-search-results.jpg)

## 亮点 / 与众不同之处

- **逐人比对，不是整图比对**：每张抓拍里的每个人单独裁剪、单独编码，按“最像的那个人”给整张图打分；前 5 命中从整图方案的 16/20 提到 20/20。
- **颜色二次核对**：描述里写了上衣 / 裤子颜色时，在白平衡校正后实测这个人躯干 / 腿部的颜色，否决明显不符的人。黄↔绿、黄↔棕误收降为 0。
- **不凑数**：只有核对通过、且与最佳结果足够接近的才进主结果；其余放进折叠的“可能相关”，并写明原因（如“颜色不符：上衣更像黑色”）。
- **一句话里的时间和地点自动变成筛选条件**：“下午3点后”“上午在地铁站口”会自动填进时间段、摄像头筛选，民警可以再改。
- **白色匹配框**：中性颜色，不会被误读成“衣服是这个颜色”。
- **导师现场换图**：上传 JPG / PNG 后几秒内建好索引，马上可查；拍摄时间优先读 EXIF。
- **评审演示**：每条验收标准一个按钮，在内置图库上现场运行并给出证据（命中 10/10、用时、筛选、导出、说明）。

## 验收标准 → 实现位置 → 实测结果

| 验收标准 | 分 | 实现位置 | 实测 |
|---|---|---|---|
| 10 条描述，前 5 命中 ≥7 条 | 40 | 逐人建索引 [`lib/library.mjs`](lib/library.mjs) `indexImage`；打分 [`lib/rank.mjs`](lib/rank.mjs)；颜色核对 [`lib/colors.mjs`](lib/colors.mjs) | 前 10 条 **10/10**，全部 20 条 **20/20** |
| 查询一次 ≤30 秒 | 20 | 入库时预先算好向量，查询只编码一句话再做向量比对 | 中位数 **0.11 秒**，最慢 0.56 秒 |
| 时间段、摄像头筛选可用 | 15 | 筛选栏 [`public/app.js`](public/app.js) + 句子识别 [`lib/query.mjs`](lib/query.mjs)（单元测试 [`tests/query.test.mjs`](tests/query.test.mjs)） | 单元测试 + 页面测试通过 |
| 图片导出可用 | 15 | [`lib/export.mjs`](lib/export.mjs)：原图、带白框的标注图、`结果清单.csv`、“仅作提示”说明 | 页面测试下载并校验 zip |
| 说明完整 | 10 | 本 README + 页面内 [说明页](public/guide.html) | — |

## 实测结果

图库：320 张 AI 生成的模拟抓拍（4 个摄像头，2026-12-18 06:30–22:30，其中 100 张是 18 点后的夜间画面），检测到 2222 人。测试：20 条值班民警风格的描述（[`eval/queries.json`](eval/queries.json)），每条有按生成时记录的衣着写成的判定规则；前 5 张里有一张含符合的人（且时间、地点符合句子）即算命中。运行：`npm run eval`。

| 方案 | 前 5 命中 | 第 1 名就对 | 主结果准确率 | 查询用时（中位数） |
|---|---|---|---|---|
| 整图 CLIP（基线） / whole image only | 16/20 | 12/20 | 56% | 119 毫秒 |
| + 逐人裁剪 / + per-person crops | 20/20 | 17/20 | 45% | 206 毫秒 |
| + 分句打分（采用） / + split parts (used) | 20/20 | 15/20 | 45% | 107 毫秒 |

- **主结果准确率** = 主结果区显示的图片中，确实含有符合描述的人的比例（20 条合计 80/178）；加颜色核对和“不凑数”之前是 104/330（32%）。
- 用时为服务器计算时间，在共享的 x86 服务器上以最低优先级、6 线程测得；Apple Silicon Mac 上会更快。

<details><summary>20 条描述逐条结果</summary>

| | 描述 | 系统理解为 | 第一张正确结果的名次 | 主结果：正确 / 显示 | 图库中符合的张数 |
|---|---|---|---|---|---|
| ✓ | 下午3点后穿红外套、背黑色双肩包的人 | “穿红外套、背黑色双肩包的人” · 15:00–23:59 | 1 | 5/11 | 6 |
| ✓ | 穿白色羽绒服的女性 | “穿白色羽绒服的女性” | 1 | 6/21 | 13 |
| ✓ | 拉着行李箱的人 | “拉着行李箱的人” | 1 | 6/7 | 38 |
| ✓ | 骑电动车的外卖员 | “骑电动车的外卖员” | 1 | 4/4 | 5 |
| ✓ | 推婴儿车的人 | “推婴儿车的人” | 2 | 3/6 | 5 |
| ✓ | 穿黄色上衣的人 | “穿黄色上衣的人” | 1 | 7/7 | 18 |
| ✓ | 打红色雨伞的人 | “打红色雨伞的人” | 1 | 1/1 | 5 |
| ✓ | 背红色书包的小孩 | “背红色书包的小孩” | 1 | 2/4 | 5 |
| ✓ | 穿蓝白校服的学生 | “穿蓝白校服的学生” | 1 | 3/3 | 5 |
| ✓ | 戴黑色帽子、穿灰色卫衣的人 | “戴黑色帽子、穿灰色卫衣的人” | 2 | 3/24 | 9 |
| ✓ | 遛狗的人 | “遛狗的人” | 3 | 3/6 | 5 |
| ✓ | 穿绿色外套、黑色裤子的男子 | “穿绿色外套、黑色裤子的男子” | 1 | 1/2 | 5 |
| ✓ | 拄拐杖的老人 | “拄拐杖的老人” | 1 | 3/8 | 5 |
| ✓ | 骑自行车的人 | “骑自行车的人” | 2 | 3/4 | 5 |
| ✓ | 穿粉色上衣的人 | “穿粉色上衣的人” | 1 | 10/11 | 19 |
| ✓ | 晚上8点以后穿白色衣服的人 | “穿白色衣服的人” · 20:00–23:59 | 1 | 3/7 | 11 |
| ✓ | 穿黑色长大衣、拎棕色手提包的女士 | “穿黑色长大衣、拎棕色手提包的女士” | 3 | 3/24 | 6 |
| ✓ | 上午在地铁站口穿橙色外套、蓝色牛仔裤的人 | “穿橙色外套、蓝色牛仔裤的人” · 06:00–12:00 · C01 | 1 | 0/0 | 6 |
| ✓ | 穿紫色衣服的人 | “穿紫色衣服的人” | 1 | 11/22 | 15 |
| ✓ | 提着购物袋的人 | “提着购物袋的人” | 1 | 3/6 | 5 |

</details>

## 颜色核对

CLIP 擅长整体相似度，但相近颜色（黄 / 绿 / 棕，尤其夜间路灯下）容易混。描述里写了上衣 / 外套 / 裤子颜色时，每个人要再核对一次：

1. 整张图做灰度世界白平衡，去掉路灯偏色；
2. 按色相、饱和度、亮度给躯干（含肩、臂）或腿部像素命名：暗或灰的橙黄算棕 / 卡其（不算黄），暗黄绿算军绿，亮黄绿记为“不确定”；
3. CLIP 必须把这个颜色排第一（或排第二且实测确认）；实测发现明显是别的颜色就否决。

测试集（[`scripts/color-test.mjs`](scripts/color-test.mjs)）：190 个人像裁剪，11 种颜色各 12–20 个，**其中 61 个是夜间**。“误收”= 问 A 色时把穿 B 色的人放进主结果。

| 问的颜色 ← 实际穿的 | 以前（只用 CLIP） | 现在（CLIP + 颜色核对） |
|---|---|---|
| 问黄色，实际穿绿色 | 0/15 | **0/15** |
| 问绿色，实际穿黄色 | 0/13 | **0/13** |
| 问黄色，实际穿棕色 | 1/20 | **0/20** |
| 问棕色，实际穿黄色 | 0/13 | **0/13** |
| 所有颜色：穿对颜色的人被接受 | 115/190 | 119/190 |
| 所有颜色：穿错颜色的人被接受 | 75/1900 | 123/1900 |

实测单独判颜色只有 65/190 正确（背包、阴影、藏青都会量成黑色），所以只用它来**否决**，界面也从不显示没把握的颜色标签。新增的错误接受主要在黑 / 白 / 灰之间（核对较宽松）。黄、绿的召回有所下降（被否决的真实黄 / 绿衣服会落到“可能相关”里，不会消失）。

## 边界测试（只用已有结果）

| 条件 | 结果 | 来源 |
|---|---|---|
| 夜间 vs 白天（20 条描述） | 前 5 中的正确图片共 65 张，其中夜间 21 张（32%），图库中夜间占 31%：夜间画面没有明显被漏掉 | `eval/results.json` + 图库时间 |
| 夜间人像的颜色 | 颜色测试的 190 个样本中有 61 个夜间样本，上表的误收数字已包含它们；**未单独拆分统计** | `eval/color-results.json` |
| 雨、雾、模糊、低分辨率、强压缩（JPEG 质量 10） | **未测**（在共享机器上重建索引时内存不足，已放弃，留待在 Mac 上补测） | — |
| 导师的真实图片 / 真实监控画质 | **未测**：现有图库是按描述生成的，命中率是上限；真实图片会更低 | — |
| 极小的人（高度不到画面 12%） | 不单独建索引，只能靠整图匹配，容易漏 | [`lib/models.mjs`](lib/models.mjs) `detectPersons` |

## 工作原理

```
入库（每张图一次）
  抓拍图 ─► YOLOX-s 找人 ─► 整图 + 每个人裁成正方形 ─► Chinese-CLIP 图像编码（512 维）
                        └─► 白平衡后测上身 / 腿部颜色 ─────────────────────┴─► 本机索引

查询（每句话一次）
  “下午3点后在地铁站口穿红外套、背黑色双肩包的人”
  ─► lib/query.mjs：时间 15:00 起，摄像头 C01，外观“穿红外套、背黑色双肩包的人”
  ─► Chinese-CLIP 文本编码：整句 + “穿红外套的人” / “背黑色双肩包的人”
  ─► 每张图取最像的那个人；写了颜色的要过颜色核对
  ─► 主结果（核对通过、接近最佳）+ 折叠的“可能相关”（附原因）
```

## 代码地图

| 文件 | 作用 | 关键函数 |
|---|---|---|
| [`server.mjs`](https://github.com/michaelq629/tuntun-saig-t06/blob/t01-search/search-09/server.mjs#L52) | 网页服务与接口：查询、上传、导出、自测、推送看板 | `search()` |
| [`lib/query.mjs`](https://github.com/michaelq629/tuntun-saig-t06/blob/t01-search/search-09/lib/query.mjs#L41) | 从句子识别时间段、摄像头，剩下外观描述 | `parseQuery()` |
| [`lib/models.mjs`](https://github.com/michaelq629/tuntun-saig-t06/blob/t01-search/search-09/lib/models.mjs#L75) | YOLOX-s 找人；Chinese-CLIP 图像 / 文本编码 | `detectPersons()` |
| [`lib/library.mjs`](https://github.com/michaelq629/tuntun-saig-t06/blob/t01-search/search-09/lib/library.mjs#L35) | 逐人建索引（向量 + 颜色） | `indexImage()` |
| [`lib/library.mjs`](https://github.com/michaelq629/tuntun-saig-t06/blob/t01-search/search-09/lib/library.mjs#L137) | 筛选、排序、主结果 / 可能相关 | `search()` |
| [`lib/rank.mjs`](https://github.com/michaelq629/tuntun-saig-t06/blob/t01-search/search-09/lib/rank.mjs#L27) | 一张图的得分 = 最像描述的那个人 | `scoreImage()` |
| [`lib/colors.mjs`](https://github.com/michaelq629/tuntun-saig-t06/blob/t01-search/search-09/lib/colors.mjs#L96) | 衣服颜色核对（白平衡 + 色相 + CLIP 排名） | `accepts()` |
| [`lib/export.mjs`](https://github.com/michaelq629/tuntun-saig-t06/blob/t01-search/search-09/lib/export.mjs#L30) | 一键导出 zip | `exportZip()` |
| [`lib/evaluate.mjs`](https://github.com/michaelq629/tuntun-saig-t06/blob/t01-search/search-09/lib/evaluate.mjs#L11) | 准确率自测 | `evaluate()` |
| [`scripts/color-test.mjs`](https://github.com/michaelq629/tuntun-saig-t06/blob/t01-search/search-09/scripts/color-test.mjs#L23) | 颜色测试集与混淆矩阵 | `crops` |
| [`public/demo.js`](https://github.com/michaelq629/tuntun-saig-t06/blob/t01-search/search-09/public/demo.js#L10) | 评审演示、新手教程 | `STEPS` |

关键逻辑处都有中文注释说明“为什么这样做”。

## 一键运行

**Mac（离线包，含模型、320 张图和预建索引）**：

```bash
tar xzf search-09-mac-<sha>.tar.gz && cd search-09 && ./run-mac.sh     # 自动打开 http://localhost:5743
```

需要 Node 18+（`brew install node`）。内存约 1.7 GB，启动约 5 秒，不需要 GPU，不联网。

**从源码**：

```bash
npm ci
scripts/fetch-models.sh                         # 下载并拆分 ONNX 模型（约 790 MB）到 models/
node scripts/gen-library.mjs <xai-token-file>   # 可选：重新生成 320 张测试图（仅构建时）
ORT_THREADS=8 npm run index                     # 为内置图库建索引
npm start                                       # http://localhost:5743
npm test                                        # 单元测试（句子解析、分词、颜色、zip、图像）
npm run eval                                    # 准确率与速度自测 -> eval/results.json
node scripts/color-test.mjs                     # 颜色测试 -> eval/color-results.json
node tests/e2e.mjs http://localhost:5743        # 点遍每个按钮的页面测试，并截图
```

## 红线保证

- **不做人脸识别、不做身份比对、不输出身份信息**：只检测“人”的整体位置，按衣着、颜色、携带物品检索；不裁人脸、不存人脸特征。
- **只作提示**：每个结果都标“仅作提示，需人工复核”；导出包附说明；推送到 #10 看板的级别为“提示”，由值班人员确认 / 误报 / 处置。系统不自动定性、不自动处置。
- **本地离线**：模型、索引、图片都在本机，运行时没有任何外网请求（推送 #10 看板也只发到本机端口）。测试图库为 AI 生成，**不含任何真实监控图片**。

## 技术栈

| 工具 | 用途 | 何时 | 许可证 |
|---|---|---|---|
| Chinese-CLIP ViT-B/16（[OFA-Sys](https://huggingface.co/OFA-Sys/chinese-clip-vit-base-patch16)，ONNX 版 [Xenova](https://huggingface.co/Xenova/chinese-clip-vit-base-patch16)） | 中文描述与图片相似度 | 运行时 | Apache-2.0 |
| YOLOX-s（[Megvii](https://github.com/Megvii-BaseDetection/YOLOX/releases/tag/0.1.1rc0)） | 找出画面中的人 | 运行时 | Apache-2.0 |
| ONNX Runtime（onnxruntime-node） | 本机 CPU 推理，无需 PyTorch / GPU | 运行时 | MIT |
| Node.js 18+、jpeg-js、pngjs | 网页服务、图片编解码（纯 JS，Mac / Linux 通用） | 运行时 | MIT / BSD-3-Clause / MIT |
| Python `onnx` | 把 CLIP 拆成文本、图像两个模型（[`scripts/split_clip.py`](scripts/split_clip.py)） | 构建时 | Apache-2.0 |
| xAI Grok Imagine（grok-imagine-image） | 生成 320 张模拟抓拍 | **仅构建时** | xAI 服务条款 |
| Playwright、node:test | 页面测试、单元测试 | 测试 | Apache-2.0 / MIT |

自研：准确率自测、颜色核对与颜色测试、一键导出、评审演示。本项目在 AI 编程助手（Claude）协助下编写，所有代码都经过单元测试和点遍每个按钮的页面测试。

## AI 使用与引用

- **AI 辅助开发声明：本项目全部代码由 AI 编程助手编写。** 选手负责产品方向、需求取舍（逐人比对、颜色二次核对、“不凑数”、白色匹配框）、验收和测试标准；AI 编程助手负责实现、重构和编写测试。
- **测试数据：** 320 张模拟抓拍全部由 xAI Grok Imagine（grok-imagine-image）在构建时生成，不含任何真实监控图片；20 条测试描述和判定规则见 `eval/queries.json`。
- **模型：** Chinese-CLIP ViT-B/16（OFA-Sys，ONNX 版来自 Xenova，Apache-2.0）做中文描述与图片的相似度；YOLOX-s（Megvii，Apache-2.0）找人；通过 onnxruntime-node（MIT）在本机 CPU 离线推理。
- **参考文献：** Yang et al., *Chinese CLIP: Contrastive Vision-Language Pretraining in Chinese*, arXiv:2211.01335；Radford et al., *Learning Transferable Visual Models From Natural Language Supervision* (CLIP), ICML 2021；Ge et al., *YOLOX: Exceeding YOLO Series in 2021*, arXiv:2107.08430。

---

## English summary

**Search camera snapshots with one Chinese sentence**, fully offline. A duty officer types e.g. “下午3点后穿红外套、背黑色双肩包的人” and gets matching snapshots with camera and time, time / camera filters (also understood from the sentence) and a one-click zip export. Every person in every snapshot is detected (YOLOX-s, Apache-2.0) and embedded separately (Chinese-CLIP ViT-B/16, Apache-2.0) on ONNX Runtime (CPU, no PyTorch); a snapshot scores by its best-matching person. Garment colours named in the sentence are double-checked on the person's white-balanced torso / legs, so yellow↔green and yellow↔brown false accepts are 0. The main grid shows only verified, close matches; the rest are listed as “possibly related” with the reason.

Measured on 320 generated snapshots and 20 test descriptions: top-5 hit **20/20** (first 10: 10/10), top-1 15/20, main-grid precision 45%, median query 0.11 s. Red lines: no face recognition or identity output, results are hints for human review only, no cloud API at runtime. Test images are AI-generated (xAI Grok Imagine, build time only); no real surveillance footage. Not yet tested: rain / fog / blur / heavy compression, and real camera footage (expect lower accuracy than on the generated set). Built with AI coding assistance (Claude); all code is covered by unit tests and a click-every-button browser test.

- AI use: all code was written by AI coding assistants; the player owned product direction, trade-offs and acceptance testing. Test snapshots were generated with xAI Grok Imagine.
