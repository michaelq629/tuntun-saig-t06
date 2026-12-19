# 跨摄像头轨迹溯源 · #07

**给定一个人或一件物品（行李箱、电动车），在 4 个摄像头的抓拍图里找出它出现过的图片，按时间串成轨迹，画在街区平面图上。只看衣着和外观，不用人脸。**

[在线演示](https://track-t01.besafr.app) · 评审演示：页面右上角的“评审演示”按钮，每条验收标准一步，另加难例 · 工作原理：页脚链接（流程图、实测、边界测试）

![走失儿童的跨摄像头轨迹](shots/01-route.png)

## 亮点

- **找回率 82.3%，准确率 82.3%**：32 次检索，每次应找回其余 3 个摄像头里的图。
- **轨迹顺序 32/32 全对**，单次检索最慢 82 ms，要求是 ≤1 分钟。
- **留一交叉验证**：找回率 80.2%，准确率 74.8%。参数从没在被测目标上调过。
- **夜间也能用**：图库和查询图都做亮度和颜色拉伸后，夜间查询的找回率从 10.4% 升到 82.3%。

## 产品考量（为什么这样做）

- **只看外观，不看人脸**：比对用的是整个人或物品的图像向量，加上从头到脚的颜色布局。系统里没有人脸检测，也不提取人脸特征。
- **相对判定，不用固定门槛**：深色外套像很多人，红色卫衣像很少人。所以每次检索都和“图库里的平均一张图”比（z 分），每个摄像头只取最像的一张。
- **宁缺毋滥**：过线的才画进轨迹；接近但没过线的放在“可能相关”里，交给人判断。
- **找物也找人**：走失儿童、遗落的行李箱、被盗的电动车，用的是同一套流程。
- **上传的查询图不落盘**：只在内存里处理。

## 验收标准 → 实测

| 标准 | 分 | 实测 |
|---|---|---|
| 4 个摄像头中找回目标 ≥80% | 35 | 82.3%（79/96） |
| 轨迹按时间排序，画在平面图上 | 25 | 32/32 顺序正确；平面图上画带序号的箭头 |
| 检索一次 ≤1 分钟 | 15 | 最慢 82 ms |
| 只用外观特征，未用人脸 | 15 | 只用裁剪图向量和衣着颜色布局，没有人脸模型 |
| 说明完整 | 10 | 页面上的“工作原理”、本 README、[技术细节](docs/DETAILS.md) |

## 边界测试 / Edge cases

先给查询图加上一种干扰，再去图库里检索，每种条件 32 次。

| 情况 | 找回率 | 准确率 |
|---|---|---|
| 白天路线（其余 6 个目标） | 88.9% | 82.1% |
| 傍晚 / 夜间路线（T6、T7） | 62.5% | 83.3% |
| 夜间偏色（变暗 + 橙色路灯光） | 82.3% | 82.3% |
| 雨（亮色雨丝） | 75.0% | 77.4% |
| 雾（50% 灰白叠加） | 81.3% | 79.6% |
| 运动/对焦模糊（8 像素） | 40.6% | 54.9% |
| 低分辨率（320×180 放大回原尺寸） | 61.5% | 77.6% |
| JPEG 重度压缩（质量 8） | 40.6% | 63.9% |
| 下半身被遮挡 40%（栏杆/车辆） | 66.7% | 75.3% |
| 镜像（反方向行走） | 77.1% | 74.7% |
| 撞衫干扰（同一人只换一种颜色，8 张） | 82.3% | 82.3% |

## 工作原理

```
抓拍图 → 亮度/颜色拉伸 → YOLOX-s 框出行人 / 行李箱 / 背包 / 电动车
       → 每个框：Chinese-CLIP 向量 + 从头到脚的颜色布局
查询目标 → 同样处理 → 相似度 = 0.7×向量 + 0.3×颜色布局 → 相对图库算 z 分
       → 每个摄像头取最像的一张，z ≥ 2.4 → 按时间排序 → 平面图 + 时间线（交人工复核）
```

| 组件 | 用途 | 许可证 |
|---|---|---|
| Chinese-CLIP ViT-B/16（OFA-Sys） | 外观向量 | Apache-2.0 |
| YOLOX-s（Megvii） | 框出人和物品 | Apache-2.0 |
| onnxruntime-node | 本机 CPU 推理 | MIT |

## 一键运行

```bash
npm install                                       # Node 18+；模型放到 models/（与 #09 相同）
node scripts/build-index.mjs <#09 图库目录>        # 一次性建索引
node scripts/build-layout.mjs && node scripts/relight.mjs
node server.mjs                                   # 打开 http://localhost:5747
npm test                                          # 单元测试
node scripts/eval.mjs && node scripts/readme.mjs  # 复现自测，并更新 README 里的数字
```

## 红线

- 不做人脸识别和身份比对，也不输出身份信息。
- 只出提示，由人工复核，不自动定性。
- 运行时不联网。图片全部由 AI 生成，不使用真实监控。

## AI 使用与引用

- **AI 辅助开发声明：本项目全部代码由 AI 编程助手编写。** 选手负责产品方向、需求取舍（只看外观不看人脸、相对 z 分判定、每个摄像头只取最像的一张、宁缺毋滥把近似结果交给人判断、上传查询图不落盘）、验收和测试标准；AI 编程助手负责实现、重构和编写测试。
- **测试数据：** 4 个模拟摄像头共 360 张抓拍图，全部由 xAI grok-imagine-image 在构建时生成（#09 的 320 张路人图 + 本题 40 张目标图），不含真实监控；运行时不调用任何 AI 接口。边界条件（夜间、雨、雾、模糊、压缩、遮挡）由 `scripts/edge.mjs` 合成。
- **模型：** Chinese-CLIP ViT-B/16 图像塔（OFA-Sys，Apache-2.0）提取外观向量；YOLOX-s（Megvii，Apache-2.0）框出人和物品；通过 onnxruntime-node（MIT）在本机 CPU 推理。
- **参考文献：** Yang et al., *Chinese CLIP: Contrastive Vision-Language Pretraining in Chinese*, arXiv:2211.01335；Ge et al., *YOLOX: Exceeding YOLO Series in 2021*, arXiv:2107.08430；Radford et al., *Learning Transferable Visual Models From Natural Language Supervision* (CLIP), ICML 2021。

## 已知不足

- 运动模糊、重度 JPEG 压缩时，找回率降到约 41%；低分辨率时约 62%。
- 骑电动车的目标最难：电动车大多长得差不多，常被别的车或同款干扰图抢走。
- 深色衣着（绿夹克、黑皮夹克）最容易和路人混淆。
- 图库只有 4 个摄像头、360 张图。真实规模要用现场数据复测。

数据、方法、阈值曲线、改进过程、代码地图见 [docs/DETAILS.md](docs/DETAILS.md)。

---

## English

**Cross-camera trajectory tracing (#07).** Given a person or an object such as a suitcase or e-bike, it finds every snapshot of it across 4 cameras and draws the route on a street plan in time order. It matches on appearance and clothing only, never on faces.

- Live: https://track-t01.besafr.app. The judge walkthrough is the button at the top right.
- Measured on 32 searches: recall 82.3%, precision 82.3%, route order 32/32, slowest search 82 ms. Leave-one-target-out gives 80.2% / 74.8%.
- Design choices: a match is judged relative to the whole library (z-score, best one per camera), not by a fixed cut-off. Near misses go to a "possibly related" list for a human, and uploaded queries never touch disk.
- Weak spots: motion blur, heavy JPEG and low resolution. Look-alike e-bikes and dark clothing are the hardest targets.
- AI use: all code was written by AI coding assistants; the player owned product direction, trade-offs and acceptance testing. All snapshots were generated with xAI grok-imagine-image at build time; models are Chinese-CLIP and YOLOX-s (Apache-2.0).
- Models: YOLOX-s and Chinese-CLIP (both Apache-2.0) on ONNX Runtime. Run it with `node server.mjs`. `npm test` runs the tests. Details are in [docs/DETAILS.md](docs/DETAILS.md).
