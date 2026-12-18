# SAIG #07 人与物图片轨迹溯源（跨摄像头）

> 给一个人（按衣着、背包等外观，不用人脸）或一件物品（行李箱、电动车），在 4 个摄像头的抓拍图里找出它出现过的图片，按时间串成轨迹，画在街区平面图上。结果只作“提示”，交人工复核。

**在线演示：** https://track-t01.besafr.app · 右上角 **评审演示**：每条验收标准一步，点“演示这一步”即可看到证据。

| 4 个摄像头 | 360 张抓拍图 | 3002 个检测区域 | 单次检索 < 0.1 秒 | 全部本地离线 | 不用人脸 |
|---|---|---|---|---|---|

## 怎么用（3 步）
1. **选目标**：点一个示例；或在任意抓拍图里点一个人或行李箱 / 电动车的框；或上传一张图片（只在内存里处理，不保存）。
2. **查轨迹**：在 4 个摄像头的全部抓拍图里比对外观。
3. **看结果**：平面图上按时间编号 1→n 画出去向，下方时间线逐张显示摄像头、时间、相似度（鼠标悬停看组成），点图放大。接近但没过线的收在“可能相关”里。

## 验收标准 → 实现位置
| 标准 | 分 | 实现 | 代码 |
|---|---|---|---|
| 4 个摄像头中找回目标图片 ≥80% | 35 | 外观相似度 + 每个摄像头取最像一张 + 相对图库的 z 判定 | `lib/track.mjs` `similarity`，`lib/library.mjs` `track` |
| 轨迹时间顺序正确、画在平面图上 | 25 | 命中按拍摄时间排序，SVG 街区平面图带编号箭头 | `public/app.js` `drawMap` |
| 检索一次 ≤1 分钟 | 15 | 模型和向量启动时载入，检索只做向量比对 | `server.mjs` `runTrack` |
| 只用外观特征，未用人脸 | 15 | 整个人 / 物品的裁剪图向量 + 从头到脚的颜色布局；不检测人脸、不提取人脸特征 | `lib/track.mjs` |
| 说明完整 | 10 | 本文件 | — |

## 实测结果（如实）
自测：8 个目标（6 人 + 2 个拉杆箱，其中 1 个是骑电动车的人）各按自己的路线经过 4 个摄像头；每个目标的 4 张图轮流做起点，共 32 次检索，每次应找回其余 3 张（共 96 张）。图库还包括 #09 的 320 张路人抓拍图和 8 张“撞衫”干扰图（同款衣着只换一个颜色）。运行 `node scripts/eval.mjs`，结果写在 `eval/results.json`。

| 指标（当前上线版本 4c5f351，判定 z ≥ 2） | 结果 |
|---|---|
| 找回率 | **55.2%**（53/96），**未达到 80%** |
| 准确率 | **55.8%**（53/95） |
| 轨迹顺序正确 | 32/32 |
| 最慢一次检索（服务器端） | 63 ms |

**薄弱点与原因：** 人物向量沿用 #09 的正方形裁剪图，里面带了街景和旁边的人，外观区分度不够；深色外套（如 T3 绿夹克、T8 黑皮夹克）最容易和路人混淆。改进方案正在进行：对每个人重新做“紧贴人框、灰底补边”的裁剪向量，并测试查询扩展和互近邻重排，再按 z 阈值曲线选点。

## 边界测试（简版）
| 情况 | 状态 |
|---|---|
| 白天 / 傍晚 / 夜间同一目标（T6 傍晚、T7 夜间路线） | 已包含在自测中；颜色特征先做灰色世界白平衡 |
| 撞衫干扰（同款衣着换一种颜色，8 张） | 已包含在自测中，计入误报 |
| 雨 / 雾 / 模糊 / 低分辨率 / JPEG 压缩 | 未测 |
| 部分遮挡、正面 / 背面 | 未单独测 |

## 工作原理
```
抓拍图 ──YOLOX-s──▶ 行人 / 行李箱 / 背包 / 电动车 的框
      └─每个框──▶ Chinese-CLIP 图像向量（512 维）+ 颜色布局（3×8 格 Lab，白平衡后）
查询目标 ──同样处理──▶ 与全部摄像头中同类框比对：0.5×向量余弦 + 0.5×颜色布局相似度
       ──▶ 每张图取最像的框 ──▶ 相对整个图库算 z 分 ──▶ 每个摄像头最像且 z ≥ 2 的算命中
       ──▶ 按拍摄时间排序 ──▶ 平面图画箭头 + 时间线（提示，人工复核）
```

## 代码地图
| 文件 | 作用 |
|---|---|
| `server.mjs` | 本地网页服务；`runTrack` 检索、`/api/upload` 上传查询图 |
| `lib/track.mjs` | 检测（`detect`）、颜色直方图、颜色布局（`layout`）、相似度（`similarity`） |
| `lib/library.mjs` | 载入索引；`track` 判定规则（z 分 + 每个摄像头最像一张） |
| `lib/evaluate.mjs` | 自测：32 次检索的找回率 / 准确率 / 顺序 |
| `scripts/gen-targets.mjs` | 构建时生成 40 张目标与干扰图（xAI，运行时不调用） |
| `scripts/build-index.mjs` / `build-layout.mjs` | 一次性建索引 |
| `public/` | 页面：选目标、平面图、时间线、评审演示侧栏、教程 |
| `tests/` | 单元测试 + 端到端点击测试（Mac 1440×900、手机 390×844、中英文） |

## 一键运行
```bash
npm install
node scripts/build-index.mjs <#09 library 目录>   # 一次性：检测 + 向量（复用 #09 的行人向量）
node scripts/build-layout.mjs                     # 一次性：颜色布局
node server.mjs                                   # http://localhost:5747
npm test                                          # 单元测试
```
硬件：普通 x86 / Apple Silicon CPU，内存 ≥ 4 GB，无需 GPU。

## 红线保证
- 不做人脸识别、不做身份比对、不输出任何身份信息：只比对整个人 / 物品的外观和衣着颜色。
- 所有结果只是“提示”，页面每处都写明须人工复核；系统不自动定性、不自动处置。
- 全部本地离线运行：运行时不调用任何云端接口；上传的查询图只在内存中处理。
- 不使用任何真实监控图片：全部图片由 AI 生成。

## 技术栈与许可证
| 组件 | 用途 | 许可证 |
|---|---|---|
| Chinese-CLIP ViT-B/16（OFA-Sys） | 裁剪图外观向量 | Apache-2.0 |
| YOLOX-s（Megvii） | 框出行人 / 行李箱 / 背包 / 电动车 | Apache-2.0 |
| ONNX Runtime（onnxruntime-node） | 本地 CPU 推理 | MIT |
| Node.js、jpeg-js、pngjs | 服务与图像解码 | MIT |
| xAI grok-imagine-image | 仅构建时生成模拟抓拍图 | 服务条款 |

自研工具：检索自测器（`lib/evaluate.mjs`）、街区平面图轨迹绘制、评审演示侧栏。本项目在 AI 编码助手（Claude）协助下完成，代码均经测试。

---

## English summary
Appearance-only cross-camera tracking of a person or object across 4 simulated cameras (360 AI-generated snapshots), fully offline (YOLOX-s + Chinese-CLIP on ONNX Runtime, CPU). Route drawn in time order on a street plan; results are hints for human review; no faces, no identity. **Honest self-test (live 4c5f351): recall 55.2%, precision 55.8% over 32 searches; route order 32/32; slowest search 63 ms.** Below the 80% target; tight-crop embeddings and re-ranking are in progress.
