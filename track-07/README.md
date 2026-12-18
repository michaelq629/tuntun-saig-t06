# SAIG #07 人与物图片轨迹溯源（跨摄像头）

给一张截图里的人（按衣着、背包等外观，不用人脸）或物（行李箱、电动车），在 4 个摄像头的抓拍图里找出它出现过的图片，按时间串成轨迹，画在街区平面图上。

- 在线演示：https://track-t01.besafr.app（右上角“评审演示”：每条验收标准一步）
- 全部本地离线运行：YOLOX-s（框出行人 / 行李箱 / 背包 / 电动车）+ Chinese-CLIP ViT-B/16 图像编码器（均 Apache-2.0），ONNX Runtime 在 CPU 上运行，运行时不调用任何云端接口
- 红线：不检测人脸、不提取人脸特征、不做身份比对、不输出身份信息；所有结果只是“提示”，须人工复核

## 实测结果（自测，`node scripts/eval.mjs`）

8 个目标（6 人 + 粉色拉杆箱 + 银色拉杆箱 / 电动车）各按自己的路线经过 4 个摄像头；每个目标的 4 张图轮流做起点 = 32 次检索，每次应找回其余 3 张。图库 = #09 的 320 张抓拍图 + 本题 40 张（含 8 张“撞衫”干扰图）。

| 指标 | 结果 |
|---|---|
| 找回率 | 见 `eval/results.json`（页面“准确率自测”实时显示） |
| 准确率 | 同上 |
| 轨迹顺序正确 | 32/32 |
| 单次检索用时 | < 0.1 秒（服务器端） |

（完整说明、工作原理、代码地图、边界测试在下一版补全。）

## 运行

```bash
npm install
node scripts/build-index.mjs <#09 library dir>   # 一次性：检测 + 向量
node scripts/build-layout.mjs                    # 一次性：颜色布局
node server.mjs                                  # http://localhost:5747
```

## 数据来源

全部图片由 xAI grok-imagine-image 在构建时生成（`scripts/gen-targets.mjs`，#09 的 `gen-library.mjs`），不含任何真实监控图片。
