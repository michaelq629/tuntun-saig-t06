# 倒地提示 · #03

**有人倒地超过 10 秒没起来，就提示值班民警，并附上截图、时间和摄像头位置。坐下、蹲下、系鞋带、蹲着拍照都不会提示。**

[在线演示](https://fall-t01.besafr.app) · [评审演示](https://fall-t01.besafr.app/?notour=1)（点右上角“评审演示”，每条验收标准都能单独演示） · [说明页](https://fall-t01.besafr.app/guide) · Mac 离线包：[fall03-full.tgz](https://fall-t01.besafr.app/dl/fall03-full.tgz) 解压后运行 `./run-mac.sh`

![主界面：倒地计时与提示](shots/hero.jpg)

## 亮点

- **留出集召回 90%，误报 0%**（18/20 次倒地，0/20 次正常动作）。规则定稿后才跑这一组，没有用它调过参。
- **从倒地到提示最长 10 秒**，验收要求是 ≤15 秒。
- **真实演员复核**：在公开数据集 GMDCSA-24 上，跌倒召回 92.4%（73/79）。
- **Mac M4 上每帧 0.17 秒**，可以带约 5 路摄像头；共享 x86 服务器上每帧 0.89 秒。不需要显卡。

## 产品考量（为什么这样做）

- **看骨架，不看脸**：只用 17 个关节点的几何关系判断，不提取外貌特征，从源头上做不到人脸识别。
- **躯干和腿都横着才算倒地**：系鞋带时躯干前倾，但腿还竖着撑地，这样就不会误报蹲坐这类动作。
- **持续时间交给现场**：默认 10 秒，滑块可以在 3–30 秒之间调。网页和自测脚本共用同一份规则代码，网页上看到的结果就是测出来的结果。
- **同一个人只提示一次**：提示附带截图（≤200 KB）、时间、摄像头位置和倒地时长，可以直接派单。
- **远处的人才分块放大**：整图里找不到人，或者人都很小时（约 15% 的帧），才多推理两次。这样既补回了远处的人，又守住了每帧 1 秒的预算。
- **三层测试**：开发集用来调规则，留出集只跑一次，真实演员数据只做复核。

## 验收标准 → 实测

| 标准 | 分 | 实测 |
|---|---|---|
| 倒地事件召回 ≥85% | 35 | 留出集 90%，开发集 87.1% |
| 蹲、坐等正常动作误报 ≤10% | 25 | 留出集 0%，开发集 7.1% |
| 倒地→提示 ≤15 秒 | 15 | 最长 10 秒 |
| 提示信息完整（截图、时间、位置） | 15 | 截图、时间、摄像头编号与地点、画面坐标、倒地时长 |
| 说明完整 | 10 | [说明页](https://fall-t01.besafr.app/guide)、本 README、[技术细节](docs/DETAILS.md) |

## 边界测试 / Edge cases

<!-- auto:edge -->
① 生成的场景条件（开发集 + 留出集，每种条件单独生成的视频）：

| 条件 | 倒地被提示 | 正常被误报 | 判错的序列 |
|---|---|---|---|
| 白天（基准） | 22/22 | 0/36 | 全部判对 |
| 夜间 / 黄昏 | 4/4 | 0/2 | 全部判对 |
| 雨天 | 2/2 | 0/2 | 全部判对 |
| 人群围观 / 拥挤 | 2/3 | 0/1 | 人群中有人倒地，旁人围上来 |
| 俯视角 | 2/2 | — | 全部判对 |
| 远处小目标 | 1/5 | 0/2 | 远处广场：小小的人影倒地；长街远端有人倒地；江滩远处有人倒地；远处：广场另一端有人倒地 |
| 大雾 | 3/4 | 0/1 | 大雾：老人倒地 |
| 部分遮挡（腿被挡） | 4/4 | — | 全部判对 |
| 沿视线方向倒地 | 1/1 | — | 全部判对 |
| 躺长椅（不应提示） | — | 2/4 | 躺在长椅上休息（边界）；老人在长椅上侧躺午睡（负样本） |
| 蜷缩 / 跪倒趴伏 | 4/4 | — | 全部判对 |

② 合成退化（界面示例 40 段加处理后重跑，第 1 版规则、不含分块补检，属保守值；scripts/edge-eval.mjs）：

| 处理 | 召回 | 误报 |
|---|---|---|
| 失焦模糊（高斯 σ=4） | 16/20 = 80% ❌ | 1/20 = 5% ✅ |
| 低分辨率（1/4）＋ JPEG 强压缩 | 14/20 = 70% ❌ | 1/20 = 5% ✅ |
| 夜间变暗＋噪点 | 10/20 = 50% ❌ | 1/20 = 5% ✅ |
| 遮挡：人框下半部用灰块盖住 | 11/20 = 55% ❌ | 2/20 = 10% ✅ |
<!-- /auto -->

## 工作原理

```
每秒 1 帧 → RTMO-s 姿态模型（本机 CPU）→ 人框 + 17 个关节点
        → 躯干角 ≥55° 且腿角 ≥45° → 判为躺地 → 连续 2 帧确认 → 持续 ≥10 秒 → 提示（待人工复核）→ #10 看板
```

| 组件 | 用途 | 许可证 |
|---|---|---|
| RTMO-s（OpenMMLab MMPose，官方 ONNX） | 多人姿态 | Apache-2.0 |
| onnxruntime-node | 本机 CPU 推理 | MIT |
| GMDCSA-24 | 真实演员复核，不进仓库 | MIT / CC BY 4.0 |

## 一键运行

```bash
./run-mac.sh                                    # Mac：打开 http://localhost:5748
npm install && sh scripts/fetch-models.sh && npm start   # 从源码运行
npm test                                        # 规则单元测试 + 接口端到端测试
npm run eval                                    # 复现召回、误报和边界测试
```

## 红线

- 不做人脸识别和身份比对，也不输出身份信息。
- 只出提示，由人工复核，不自动定性。
- 运行时不联网。测试视频全部由 AI 生成，不使用真实监控。

## AI 使用与引用

- **AI 辅助开发声明：本项目全部代码由 AI 编程助手编写。** 选手负责产品方向、需求取舍、规则设计的验收和测试标准；AI 编程助手负责实现、重构和编写测试。
- **测试数据：** 开发集和留出集视频全部由 xAI Grok Imagine 生成（仅构建期生成，不使用真实监控画面）。
- **模型：** RTMO-s 多人姿态模型（OpenMMLab MMPose，Apache-2.0），通过 onnxruntime-node（MIT）在本机 CPU 离线推理。
- **参考文献：** Lu et al., *RTMO: Towards High-Performance One-Stage Real-Time Multi-Person Pose Estimation*, CVPR 2024；Alam et al., *GMDCSA-24: A dataset for human fall detection in videos*, Data in Brief 2024（只用于复核，不进仓库）。

## 已知不足

- **远处的小人**：边界测试里 5 次只提示了 1 次。人高不到约 25 像素时很难检出，需要在近处装摄像头。
- **躺长椅、躺床**：规则分不出椅面和地面，4 次里有 2 次被误报（真实演员数据中，床上和沙发上睡下 10 次被提示 7 次），需要人工复核排除。
- **夜间变暗加噪、人框下半部被挡**：召回会降到 50–55%。对策：补光，遮挡多的点位加第二个角度。
- **俯视角和蜷缩倒地**：躯干是不是横着很难看出来。建议摄像头俯角不超过 60°。

阈值和设定理由、逐段结果、代码地图、环境变量见 [docs/DETAILS.md](docs/DETAILS.md)。

---

## English

**Fall alert (#03).** If someone stays on the ground for more than 10 s, the duty officer gets a prompt with a screenshot, the time and the camera location. Sitting, squatting, tying shoelaces and crouching for a photo do not trigger one.

- Live: https://fall-t01.besafr.app. The judge walkthrough is the button at the top right. A Mac offline package is available.
- Held-out set (run once, never used for tuning): recall 90% (18/20), false prompts 0% (0/20), at most 10 s from fall to prompt. On the real-actor dataset GMDCSA-24, recall is 92.4%.
- Speed: 0.17 s per frame on a Mac M4 and 0.89 s on a shared x86 server, with no GPU.
- AI use: all code was written by AI coding assistants; the player owned product direction, trade-offs and acceptance testing. Test videos were generated with xAI Grok Imagine.
- Design choices: it reads joints and never faces. A fall needs both torso and legs horizontal. The hold time is adjustable, each person gets one prompt, and a human reviews every prompt.
- Weak spots: very distant people, lying on a bench or bed, and dark or occluded scenes.
- Model: RTMO-s (Apache-2.0) on ONNX Runtime. Run it with `./run-mac.sh` or `npm start`. `npm test` runs the tests and `npm run eval` repeats the self-test. Details are in [docs/DETAILS.md](docs/DETAILS.md).
