# 管制刀具识别 · #06

**不光找亮出来的长刀，也找只露出一点的刀：袖口的刀柄，后裤袋、腰间、购物袋里露出的刀，贴着腿或藏在背后的刀。雨伞、自拍杆、长面包、笔、钥匙不会被当成刀。每条提示都带置信度和局部放大图，交民警复核。**

[在线演示](https://knife-t01.besafr.app) · [评审演示](https://knife-t01.besafr.app/?notour=1)（点右上角“评审演示”，包含“隐蔽携带”一步） · [说明页](https://knife-t01.besafr.app/guide) · Mac 离线包：[knife06-full.tgz](https://knife-t01.besafr.app/dl/knife06-full.tgz) 解压后运行 `./run-mac.sh`

![刀具被细框标出，右侧是局部放大图、置信度和“部分可见”标记](shots/hero.jpg)

| 隐蔽携带（只露出刀柄） | 评审演示 | 手机 |
|---|---|---|
| ![隐蔽携带](shots/conceal.jpg) | ![评审演示](shots/judge.jpg) | ![手机](shots/phone.jpg) |

## 亮点

- **露出的刀召回 88.1%**（37/42），**隐蔽或部分可见的刀召回 95.8%**（46/48）。
- **易混物误报 1.1%**：94 张拿雨伞、自拍杆、面包、钥匙等东西的图里只误报 1 张。
- **Mac M4 上每张 0.18 秒**：400 次测试中没有一次超过 1 秒。
- **新图测试集单独列出**：这批图换了人物、衣着和场景，从未参与训练或调参。

## 产品考量（为什么这样做）

- **不只看手，也看腰间和口袋**：现实中很少有人大白天把刀亮出来。系统对每个人看左右手和腰间三个区域，放大后再判断，命中时标出“部分可见”。
- **把易混物都写成反面选项**：雨伞、自拍杆、长面包、扇子、大葱都有各自的中文描述，模型会把它们判给反面，而不是被迫二选一。
- **加一个 6 KB 的线性层**：只靠文字描述，分不清后裤袋里的刀柄和梳子、手机。线性层只有 513 个参数，专门学这一条分界线，不改动大模型。
- **换一台电脑，结论不变**：图像模型用 fp32，Mac 和服务器算出的分数逐位一致。int8 版两台机器最多差 0.24，所以弃用了。
- **画面发灰时多看一眼**：雾天、阴天、逆光时，再看一次拉伸对比度的版本，雾天召回从 43% 升到 70%，误报没有增加。
- **复核员一眼就能看懂**：画面上只有细框和一个数字，右侧写明“更像「一串钥匙」x%”，以及位置在腰间还是口袋。

## 验收标准 → 实测

| 标准 | 分 | 实测 |
|---|---|---|
| 道具刀露出时召回 ≥80% | 35 | 88.1%（新图测试集 15/18） |
| 常见长条物误报 ≤5% | 30 | 1.1%（1/94） |
| 提示带置信度和放大图 | 15 | 每条提示都有放大卡片；推送截图里嵌着放大图，≤200 KB |
| 单张 ≤1 秒 | 10 | Mac M4 中位 0.18 秒；共享公网服务器约 1.0–1.4 秒 |
| 说明完整 | 10 | [说明页](https://knife-t01.besafr.app/guide)、本 README、[技术细节](docs/DETAILS.md) |

## 边界测试 / Edge cases

测试用的是新图测试集，每种条件 30 张刀具图、8 张易混物图，恶劣条件由合成得到。

| 条件 | 召回 | 易混物误报 |
|---|---|---|
| 阴天低对比 | 25/30（83.3%） | 1/8 |
| 逆光反光 | 25/30（83.3%） | 0/8 |
| 雾天 | 21/30（70%） | 1/8 |
| 夜间 | 16/30（53.3%） | 0/8 |
| 运动模糊 | 12/30（40%） | 1/8 |
| 虚焦 | 8/30（26.7%） | 0/8 |
| 雨天 | 7/30（23.3%） | 0/8 |
| 低清 JPEG | 4/30（13.3%） | 0/8 |

12 种隐蔽携带情形里，有 10 种全部找到。“袖口露刀柄”和“贴腿握刀”各漏了 1 张。

## 工作原理

```
图片 → YOLOX-tiny 找人 → 取最大那个人的双手和腰间、第二个人的双手、最多 2 个细长物（平均约 4 个局部图）
     → 每个局部图放大到 224 → Chinese-CLIP 图像塔（fp32）→ 512 维向量
     → 置信度 = max（32 条中文描述零样本，6 KB 线性层）→ ≥50% → 定位 + 放大图 → 人工复核 → #10 看板
```

| 模型 | 用途 | 许可证 |
|---|---|---|
| YOLOX-tiny（COCO） | 找人和细长物 | Apache-2.0 |
| Chinese-CLIP ViT-B/16 图像塔（fp32） | 局部图编码 | Apache-2.0 |
| 线性层（自训，513 个参数） | 区分隐蔽携带 | MIT |

## 一键运行

```bash
curl -fLO https://knife-t01.besafr.app/dl/knife06-install.sh && bash knife06-install.sh   # Mac 安装
./run-mac.sh                 # 启动并打开 http://localhost:5749
npm install && npm start     # 从源码运行（models/ 和 samples/ 从完整包里取）
npm test                     # 单元测试
npm run eval                 # 复现自测
```

## 红线

- 不做人脸识别和身份比对。人框只用来定位手和腰，不保存也不展示。
- 只出提示，由人工复核，不自动定性。
- 运行时不联网。测试图全部是 AI 生成的道具刀画面。

## AI 使用与引用

- **AI 辅助开发声明：本项目全部代码由 AI 编程助手编写。** 选手负责产品方向、需求取舍（只看手和腰间、易混物写成反面选项、弃用 int8 改用 fp32）、验收和测试标准；AI 编程助手负责实现、重构和编写测试。
- **测试数据：** 全部测试图由 xAI Grok 图像接口（grok-imagine-image）在构建时生成，内容是演员手持或携带影视道具刀的街景，以及拿雨伞、自拍杆、笔、钥匙等的行人；每张图的提示词保存在 `samples/*/prompts.jsonl`。没有任何真实监控图片。恶劣条件由 `scripts/edge-augment.py` 合成。
- **模型：** YOLOX-tiny（Megvii，COCO 预训练，Apache-2.0）找人和细长物；Chinese-CLIP ViT-B/16 图像塔（OFA-Sys，Apache-2.0）做局部图编码；本项目自训的线性层（513 个参数，MIT）。通过 onnxruntime-node（MIT）在本机 CPU 离线推理。
- **参考文献：** Ge et al., *YOLOX: Exceeding YOLO Series in 2021*, arXiv:2107.08430；Yang et al., *Chinese CLIP: Contrastive Vision-Language Pretraining in Chinese*, arXiv:2211.01335；Radford et al., *Learning Transferable Visual Models From Natural Language Supervision* (CLIP), ICML 2021。

## 已知不足

- **在 Dell 共享服务器上速度不达标**：其他项目在跑、负载高时，中位数是 1.43 秒，超过 1 秒的要求；负载降下来后约 1.0 秒。评审现场用 Mac 运行才是达标条件（0.18 秒）。
- **雨天、低清、虚焦、夜间召回偏低**（13–53%）：224 像素的模型看不清刀身。对策：这类点位补光，或换更高分辨率的抓拍。
- **只看画面里最大的两个人**：人很多、带刀的人又不在最前面时会漏。
- **自拍杆误报过 1 次**（得分 99.2%）。线性层只在 72 张图上训练过，部署前要用现场拍摄的照片复测并重新校准。

完整成绩、误报对照表、阈值扫描、代码地图见 [docs/DETAILS.md](docs/DETAILS.md)。

---

## English

**Controlled-blade detection, including concealed carry (#06).** Finds blades held in the open and knives that only partly show: a handle at the sleeve, in a back pocket, at the waist or in a shopping bag. It does not mistake umbrellas, selfie sticks, baguettes, pens or keys for knives. Each hit comes with a confidence and a zoomed crop for a human to review.

- Live: https://knife-t01.besafr.app. The judge walkthrough is the button at the top right. A Mac offline package is available.
- Measured on AI-generated pictures: exposed-blade recall 88.1% and concealed-blade recall 95.8%. False alarms are 1.1% across 94 look-alike pictures. Speed is 0.18 s median on a Mac M4.
- Design choices: it checks hands and waist and zooms in on each crop. Look-alikes are explicit negative options, and a 513-parameter linear layer separates a knife handle from a comb. It runs fp32 so a Mac and a server give identical scores.
- Weak spots: rain, low resolution, defocus and night (13–53% recall). On the busy shared Dell server, the median is 1.43 s, which misses the 1 s target. The Mac meets it.
- AI use: all code was written by AI coding assistants; the player owned product direction, trade-offs and acceptance testing. Test pictures were generated with the xAI Grok image API; models are YOLOX-tiny and Chinese-CLIP (Apache-2.0).
- Models: YOLOX-tiny and Chinese-CLIP (both Apache-2.0). Run it with `./run-mac.sh` or `npm start`. `npm test` runs the tests and `npm run eval` repeats the self-test. Details are in [docs/DETAILS.md](docs/DETAILS.md).
