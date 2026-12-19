# #07 跨摄像头轨迹溯源 · 技术细节 / Details

> 从 [README](../README.md) 移来的完整技术细节：方法、代码地图、测试、数据来源、技术栈。


> **一句话：** 给一个人（只看衣着、背包等外观，不用人脸）或一件物品（行李箱、电动车），在 4 个摄像头的抓拍图里找出它出现过的图片，按时间串成轨迹画在街区平面图上。全部本地离线，结果只作“提示”交人工复核。

**在线演示：** https://track-t01.besafr.app · 右上角 **评审演示**（每条验收标准一步 + 难例加分）· 页脚 **工作原理**（流程图、实测、边界测试、代码地图、技术栈）

| 找回率 | 准确率 | 轨迹顺序 | 单次检索 | 运行方式 | 人脸 |
|---|---|---|---|---|---|
| **{{R}}** | **{{P}}** | **{{O}}** | **{{MS}} ms** | 本地 CPU、离线 | 不用 |

![检索结果：走失儿童的跨摄像头轨迹](../shots/01-route.png)

## 亮点
- **同一目标、不同摄像头：** 每个目标先拍一张“第一次出现”的图，其余 3 个摄像头的图都以它为参考生成，同一个人 / 同一只箱子 / 同一辆车，只换场景、光线和路人。
- **只看外观：** 整个人（或物品）的裁剪图向量 + 从头到脚的颜色布局；不检测人脸、不提取人脸特征、不做身份比对。
- **相对判定，不靠固定门槛：** 深色外套像很多人、红色卫衣像很少人，所以每次检索都和“图库里的平均一张图”比（z 分），并且每个摄像头只取最像的一张。
- **夜间 / 偏色 / 雾天自动校正：** 图库和查询图走同一套亮度与颜色拉伸，夜间查询的找回率从 {{NIGHT0}} 提到 {{NIGHT1}}。
- **宁缺毋滥：** 过线的才画进轨迹；接近但没过线的收在“可能相关”里，交给人看。
- **诚实的自测：** 32 次检索的结果、阈值曲线、留一交叉验证和边界测试都在页面和 `eval/` 里，弱点写明。

## 验收标准 → 实现位置
| 标准 | 分 | 怎么做到的 | 代码 |
|---|---|---|---|
| 4 个摄像头的抓拍图中找回目标图片 ≥80% | 35 | 外观相似度（0.7×CLIP 向量 + 0.3×颜色布局），相对图库的 z 分，每个摄像头最像一张 | `lib/track.mjs` `similarity`；`lib/library.mjs` `track` |
| 轨迹时间顺序正确、画在平面图上 | 25 | 命中按拍摄时间排序编号，SVG 街区平面图画带序号的箭头 | `public/app.js` `drawMap` |
| 检索一次 ≤1 分钟 | 15 | 模型和向量启动时载入，检索只做向量比对（约 {{MS}} ms） | `server.mjs` `runTrack` |
| 只用外观特征，未用人脸 | 15 | 只用整个人 / 物品的外观和衣着颜色位置 | `lib/track.mjs` |
| 说明完整 | 10 | 本文件 + 页面“工作原理” | `public/guide.html` |

## 实测结果
**数据：** 4 个模拟摄像头（地铁站出口、步行街、十字路口、公交站），共 360 张抓拍图：#09 的 320 张路人图 + 本题 40 张。40 张 = 8 个目标（走失儿童、粉色拉杆箱、绿夹克男子、拄拐老人、紫羽绒服女孩、骑电动车男子、白大衣女子、银色拉杆箱）各按自己的路线经过 4 个摄像头，外加 8 张“撞衫”干扰图（同一人只换一种颜色）。全部由 AI 生成，不含真实监控。

**方法：** 每个目标的 4 张图轮流做起点，共 32 次检索，每次应找回其余 3 张（共 96 张）。命中里不是目标的（包括撞衫干扰）都算误报。运行 `node scripts/eval.mjs`。

| 指标 | 结果 |
|---|---|
| 找回率 | **{{R}}**（{{RF}}） |
| 准确率 | **{{P}}**（{{PF}}） |
| 留一交叉验证（每次用 7 个目标选参数、第 8 个打分） | 找回率 {{CVR}}，准确率 {{CVP}} |
| 轨迹顺序正确 | {{O}} |
| 最慢一次检索（服务器端） | {{MS}} ms |

阈值曲线（z 越高越严格）：

| z | 找回率 | 准确率 |
|---|---|---|
{{SWEEP}}

**改进过程（同一套 32 次检索）：**
| 版本 | 找回率 | 准确率 |
|---|---|---|
| 第一版（目标每张图各自生成，同一目标长相不一致） | 55.2% | 55.8% |
| 目标以第一张图为参考生成（同一人跨摄像头一致） | 82.3% | 84.9% |
| + 图库与查询统一做亮度/颜色拉伸（夜间、雾天大幅提升） | {{R}} | {{P}} |

## 边界测试
把查询图人为加上一种干扰，再去图库里检索（每种 32 次）。运行 `node scripts/edge.mjs`，结果在 `eval/edge.json`。

| 情况 | 找回率 | 准确率 |
|---|---|---|
{{EDGE}}

**薄弱点（如实）：** 运动模糊、重度 JPEG 压缩、低分辨率时找回率明显下降；骑电动车男子（T6）的车本身大同小异，常被别的电动车或同款干扰图抢走；深色衣着（T3 绿夹克、T8 黑皮夹克）最容易和路人混淆。所有结果都只是提示，需要人工复核。

## 工作原理
```
抓拍图 ─▶ 亮度/颜色拉伸（夜间、偏色、雾天）─▶ YOLOX-s：行人 / 行李箱 / 背包 / 电动车 的框
       ─▶ 每个框：Chinese-CLIP 图像向量（512 维）+ 颜色布局（从头到脚 3×8 格，Lab 色彩）
查询目标（点选或上传）─▶ 同样处理 ─▶ 和全部摄像头中同类的框比对：0.7×向量余弦 + 0.3×颜色布局
       ─▶ 每张图取最像的框 ─▶ 相对整个图库算 z 分 ─▶ 每个摄像头最像且 z ≥ {{Z}} 的算命中
       ─▶ 按拍摄时间排序 ─▶ 平面图画箭头 + 时间线（提示，人工复核）
```

## 代码地图
| 文件 | 作用 | 关键函数 |
|---|---|---|
| `server.mjs` | 本地网页服务：检索、上传查询图（只在内存里） | `runTrack` |
| `lib/track.mjs` | 检测、亮度校正、颜色布局、相似度 | `detect` `normalizeLight` `layout` `similarity` |
| `lib/library.mjs` | 载入索引；判定规则 | `track` |
| `lib/evaluate.mjs` | 自测：找回率 / 准确率 / 顺序 | `evaluate` |
| `scripts/eval.mjs` / `crossval.mjs` / `edge.mjs` | 自测、留一交叉验证、边界测试 | — |
| `scripts/gen-targets.mjs` / `gen-targets-v2.mjs` | 构建时生成目标图（xAI，运行时不调用） | — |
| `scripts/build-index.mjs` / `reindex.mjs` / `relight.mjs` / `build-layout.mjs` | 一次性建索引 | — |
| `public/` | 页面：选目标、平面图、时间线、评审演示、教程、工作原理 | `drawMap` |
| `tests/` | 单元测试 + 端到端点击测试（Mac 1440×900、手机 390×844、中英文） | — |

## 一键运行
```bash
npm install                     # 需要 Node 18+
# 模型（Chinese-CLIP ViT-B/16 图像/文本编码器、YOLOX-s 的 ONNX 文件）放到 models/，与 #09 相同
node scripts/build-index.mjs <#09 library 目录>   # 一次性：检测 + 向量
node scripts/build-layout.mjs && node scripts/relight.mjs
node server.mjs                 # 打开 http://localhost:5747
npm test                        # 单元测试
```
**硬件：** 普通 x86 或 Apple Silicon CPU，内存 ≥ 4 GB，无需 GPU；检索一次约 {{MS}} ms。

## 红线保证
- 不做人脸识别、不做身份比对、不输出任何身份信息：只比对整个人 / 物品的外观和衣着颜色位置。
- 所有结果只作“提示”，页面处处写明须人工复核；系统不自动定性、不自动处置。
- 全部本地离线：运行时不调用任何云端接口，上传的查询图只在内存中处理、不落盘。
- 不使用任何真实监控图片：全部图片由 AI 生成。

## 技术栈与许可证
| 组件 | 用途 | 许可证 |
|---|---|---|
| Chinese-CLIP ViT-B/16（OFA-Sys） | 裁剪图外观向量 | Apache-2.0 |
| YOLOX-s（Megvii） | 框出行人 / 行李箱 / 背包 / 电动车 | Apache-2.0 |
| ONNX Runtime（onnxruntime-node） | 本地 CPU 推理 | MIT |
| Node.js、jpeg-js、pngjs | 服务与图像解码 | MIT |
| playwright-core | 端到端点击测试 | Apache-2.0 |
| xAI grok-imagine-image | 仅构建时生成模拟抓拍图 | 服务条款 |

自研工具：检索自测器、留一交叉验证、边界测试器、街区平面图轨迹绘制、评审演示侧栏。本项目在 AI 编码助手（Claude）协助下完成，代码均经测试。

---

## English summary
Appearance-only cross-camera tracking of a person or object (suitcase, e-bike) across 4 simulated cameras (360 AI-generated snapshots), fully offline on CPU (YOLOX-s + Chinese-CLIP on ONNX Runtime). Matches are judged relative to the whole library (z-score, best per camera), sorted by time and drawn on a street plan; results are hints for human review; no faces, no identity. **Self-test (32 searches): recall {{R}}, precision {{P}}; leave-one-target-out {{CVR}} / {{CVP}}; route order {{O}}; slowest search {{MS}} ms.** Weak spots: motion blur, heavy JPEG, low resolution, and the e-bike target.
