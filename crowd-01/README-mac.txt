大客流风险识别与预警（#01）＋ 异常聚集识别（#05）· Mac 离线版
=====================================================================

适用：Apple Silicon Mac（M1–M4），macOS 12 以上。不需要安装任何东西，不需要联网。

运行（一条命令）
  1. 双击解压 crowd-t01-mac.tar.gz（或在终端：tar xzf crowd-t01-mac.tar.gz）
  2. 终端里：  cd crowd-t01 && ./run-mac.sh
  3. 浏览器自动打开 http://localhost:5741 （#01 首页；#05 在 /gathering；说明在 /guide）
  停止：在终端按 Ctrl+C。

测速度（验收“单张 ≤1 秒”）
  cd crowd-t01 && ./bench-mac.sh
  会把 13 张示例图各跑 3 遍，打印解码 / 模型 / 检测 / 总时间的中位数、P90 和最慢一次，并给出“全部 ≤1 秒”与否。

包里有什么
  server.mjs, lib/, public/   程序（Node.js，无框架）
  models/                     DM-Count 人群密度 ×2（INT8，MIT）＋ YOLO11n 行人检测（AGPL-3.0）
  samples/                    ShanghaiTech 公开数据集示例图 5 张（学术用途）＋ AI 生成的连续画面（xAI Grok Imagine，构建时生成）
  runtime/node                Node.js 22（官方 darwin-arm64 构建）
  node_modules/               ONNX Runtime（只含 macOS arm64 二进制）、jpeg-js

可选环境变量
  PORT=5741  端口；BOARD_URL=http://localhost:5744/api/alerts  #10 看板（空＝不推送）；ORT_THREADS 推理线程数
  ACCESS_KEY=…  设置后，提示接口需要先打开 /?key=… 一次

红线：不做人脸识别、不做身份比对；所有结果只是提示，需人工复核；运行时不访问任何外部网络。
