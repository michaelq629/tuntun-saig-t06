# 车流统计与禁行区穿行识别 · #02

**框出步行街上的机动车、非机动车和行人并计数。在画面上画出禁行区，有车驶入就生成提示，交给民警复核。一台普通电脑就能跑，完全离线。**

[在线演示](https://traffic-t01.besafr.app) · 评审演示：页面右上角的“评审演示”按钮，按验收标准逐条运行 · Mac 离线版：`./run-mac.sh` · EN / 中文

![小汽车驶入禁行区：三类目标按颜色框出，右侧是计数和提示](shots/hero.jpg)

## 亮点

- **三类识别准确率 99.8%**，找全率和报对率都是 86.6%。测试集是 300 张带人工标注的 COCO 图，共 1,340 个目标。
- **禁行区驶入召回 87.9%**（268/305）。10 段连续画面里误报 0 次，重复报 0 次。
- **每张约 0.45 秒**：在共享 CPU 上空闲时测得，不需要显卡。
- **一辆车只报一次**：连续 2 帧都在禁行区内才提示，车停着也不会每帧重复报。
- **为慢网络设计**：上传前先在浏览器里缩小，缩略图约 9 KB。

## 产品考量（为什么这样做）

- **只给提示，不定性**：每条提示的状态都是“待人工复核”，同时推送到 #10 统一看板。系统不做任何自动处置。
- **不认人、不认车牌**：输出只有类别、框和所在区域。步行街执法需要的是“有车进来了”，不需要知道“这是谁”。
- **区域由现场在画面上画**：每个摄像头角度不同，禁行区不能写死。画完后按摄像头保存在本机。
- **用车辆脚点判断**：取框底部中点，所以墙上的汽车海报不会触发禁行区提示。
- **连续 2 帧才确认**：单帧漏检可以在下一帧补上，单帧误检也不会立刻变成提示。
- **数字都能复现**：`npm run eval` 重跑全部自测。指标的口径写在页面上，鼠标放到数字上就能看到。

## 验收标准 → 实测

| 标准 | 分 | 实测 |
|---|---|---|
| 三类识别准确率 ≥85% | 30 | 99.8%（找全 86.6% / 报对 86.6%） |
| 驶入禁行区召回 ≥80%，误报 ≤3 次/小时 | 30 | 召回 87.9%；连续画面中误报 0 次（测试时长还短） |
| 区域可在界面上画、可保存 | 15 | 画面上的浮动工具条，按摄像头保存 |
| 单张 ≤1 秒 | 15 | 空闲约 0.45 秒；服务器高负载时中位数 1.11 秒 |
| 说明完整 | 10 | [说明页](https://traffic-t01.besafr.app/guide.html)、本 README、[技术细节](docs/DETAILS.md) |

## 边界测试

测试集是 18 张 COCO 标注图，恶劣条件由合成得到。图片较少，数字只看趋势。

| 条件 | 找全率 | 禁行区召回 | 无车图误报 |
|---|---|---|---|
| 原图 | 90.8% | 82.4% | 0/6 |
| 雾霾 | 88.2% | 70.6% | 0/6 |
| 逆光眩光 / 阴天 | 85.5–88.2% | 58.8% | 0/6 |
| 夜间 / 雨天 / 模糊 | 76.3–81.6% | 52.9% | 0/6 |
| 低分辨率 1/4 + JPEG 质量 10 | 19.7% | 17.6% | 0/6 |

所有条件下，类别判断都保持在约 100%，下降的是“找全”。易混物体中，汽车广告会被报成机动车（19 张中 1 次），轮椅和婴儿车会被报成非机动车（2 次）。

## 工作原理

```
照片 → 缩到 640 → YOLOX-m（本机 CPU）→ 合并成机动车 / 非机动车 / 行人
     → 车辆脚点是否落在禁行区内 → 连续 2 帧确认、一车一报 → 提示（待复核）→ #10 看板
```

| 组件 | 用途 | 许可证 |
|---|---|---|
| YOLOX-m（旷视官方 ONNX） | 目标检测 | Apache-2.0 |
| onnxruntime-node | 本机 CPU 推理 | MIT |
| COCO val2017 | 准确率自测 | CC BY 4.0 |

## 一键运行

```bash
./run-mac.sh                                   # Mac：启动并打开 http://localhost:5742
npm install && sh scripts/fetch-models.sh && npm start   # Linux
npm test                                       # 单元 + 接口测试
npm run eval                                   # 复现自测、边界测试和测速
```

## 红线

- 不做人脸识别和身份比对，也不识别车牌。
- 只出提示，由人工复核，不自动处置。
- 运行时不联网。不使用真实监控画面：示例由 AI 生成，测试图来自公开数据集。

## AI 使用与引用

- **AI 辅助开发声明：本项目全部代码由 AI 编程助手编写。** 选手负责产品方向、需求取舍（只给提示不定性、不认人不认车牌、禁行区由现场画、车辆脚点判断、连续 2 帧确认）、验收和测试标准；AI 编程助手负责实现、重构和编写测试。
- **模型：** YOLOX-m（旷视官方 ONNX，COCO，Apache-2.0），由 onnxruntime-node（MIT）在本机 CPU 离线推理；COCO 类别合并为机动车 / 非机动车 / 行人。
- **测试数据：** 准确率和召回自测用 COCO val2017 人工标注图片（标注 CC BY 4.0）；示例街景、连续画面和易混画面由 xAI Grok Imagine 在构建时生成，不是真实监控。
- **参考文献：** Ge et al., *YOLOX: Exceeding YOLO Series in 2021*, arXiv:2107.08430；Lin et al., *Microsoft COCO: Common Objects in Context*, ECCV 2014。

## 已知不足

- 夜间、雨天和模糊画面里，禁行区召回会降到约 53%；画面又小又被强压缩时几乎失效。对策：现场补光，保证码流分辨率。
- 不到 20 像素高的电动滑板车很难检出。禁行区应画在离摄像头近的路段。
- 停着没人骑的自行车会被当成非机动车提示，需要人工复核时排除。
- “每小时误报”只测了 80 秒的连续画面，还需要在现场试运行中继续累计。

完整测试集、代码地图和技术栈见 [docs/DETAILS.md](docs/DETAILS.md)。

---

## English

**Traffic counting and no-entry detection (#02).** Boxes and counts motor vehicles, non-motor vehicles and pedestrians on a pedestrian street. Draw a no-entry zone on the picture, and any vehicle that enters it creates a prompt for a police officer to review. It runs offline on an ordinary computer.

- Live: https://traffic-t01.besafr.app. The judge walkthrough is the button at the top right.
- Measured on 300 hand-labelled COCO pictures: class accuracy 99.8%, recall and precision both 86.6%. No-entry recall is 87.9% (268/305), with 0 false alarms on 10 sequences.
- Speed: about 0.45 s per image on an idle shared CPU.
- Design choices: it only raises prompts and a human reviews each one. It does no face or plate recognition, zones are drawn per camera, each vehicle is reported once, and an entry must hold for 2 frames.
- Weak spots: night, rain and blur cut no-entry recall to about 53%. Scooters under 20 px tall are hard to detect.
- AI use: all code was written by AI coding assistants; the player owned product direction, trade-offs and acceptance testing. Accuracy uses COCO val2017; demo scenes were generated with xAI Grok Imagine.
- Model: YOLOX-m (Apache-2.0) on ONNX Runtime. Run it with `./run-mac.sh` or `npm start`. `npm test` runs the tests and `npm run eval` repeats the self-test. Details are in [docs/DETAILS.md](docs/DETAILS.md).
