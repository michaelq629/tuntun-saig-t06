# 陶仙居 · 说一句就记好账

收工时，店主对着手机说今天卖了什么、进了什么货。账自动记好，还会出日报、周报，并告诉店主明天每样备多少、为什么。

**▶ 在线试用：** https://books-t03.besafr.app（演示账本“陶仙居”，密码 `1818`；30 天模拟流水，今天留空给你现场说） · [使用说明](https://books-t03.besafr.app/guide) · [验收清单](https://books-t03.besafr.app/judge)
SAIG 2026 订单 #18 · 和 #17 扫码点单共用一份菜单

![记账：说一句 → 核对 → 记入账本](shots/1.png)

**📱 手机优先 / Mobile-first：** 收工时对着手机说一句就记好账，日报、周报、备料建议都在手机上看，不用开电脑。

## 亮点

- **说的话 10/10 句记对。** 38 句的主测试集全流程（录音 → 听写 → 账目）38/38 句记对；没参与调参的保留集，首次测就有 15/16。
- **两种读法交叉核对。** AI 拆句、认菜名，规则程序自己读数字和单位，金额永远由程序算。两种读法一致打绿勾，不一致标黄，请店主看一眼。
- **听得懂店里的说法。** 二十三、一百二、三斤半、三斤二两、十二块八都能读；“三块一斤”不会读成 3.1 元。
- **备料建议说得出理由。** 比如“周六 + 晴：近 4 个周六平均 201.9 份 × 天气 1.04 × 趋势 0.95 × 余量 1.1 → 备面 220 份”。
- **每个店主一个加密账本。** 钥匙由店主自己的密码算出，服务器自己也打不开。

## 产品考量（为什么这样做）

- **用说的，不用填表**：收工时人累，说一句比打字快。
- **记入前先给店主核对**：听错的地方店主一眼能改，原始听写也显示出来。
- **语音只交给店里自己的 Whisper**：不用谷歌，不用浏览器语音服务，录音听完就删。
- **每样建议都给一句理由**：店主看得懂，才敢照着备。
- **宁可多备 10%（可调）**：卖断货比剩一点更亏。
- **导出 Excel：汇总放在首页，原始流水放在末页，不用公式**：店主打开就能看。

## 验收标准 → 实测

| 评分标准 | 分 | 实测 |
|---|---|---|
| 10 句语音记账准确 ≥ 9 句 | 40 | 评审 10 句录音 10/10；主测试集 38/38；保留集首次 15/16，修两个同音词后 16/16 |
| 日报周报正确 | 25 | 30 天日报、5 周周报，和浏览器逐笔重算完全一致；现场记一笔 ¥16，日报正好多 ¥16 |
| 备料建议说得出理由 | 20 | 13 样都有理由句，按公式重算 13/13 一致；改成大雨，面从 201 份降到 155 份 |
| 说明完整 | 15 | 中英文使用说明 6 节 + 每个数字悬停说明 + 5 张截图 |
| 红线：账只在店主自己的账户里 | — | 用临时账本去读陶仙居：看到 ¥0；伪造凭证返回 401；直接下载账本文件返回 404 |

## 工作原理

```
说一句 → 本机 Whisper 听写 → 同音错字纠正 ─┬─ AI 拆句认菜名 ─┐
                                          └─ 规则读数字单位 ─┴→ 程序计价 → 核对卡片 → 加密账本
                                                                                  ├→ 日报 / 周报 / Excel
                                                                                  └→ 明天备料建议
```

每个阈值的理由、模拟数据怎么生成、代码地图和技术栈见 [docs/DETAILS.md](docs/DETAILS.md)。

## 一键运行

```bash
npm install && npm start     # http://127.0.0.1:5796，自动建好演示账本；没有 AI 密钥时只用规则读法
npm test                     # 单元 + 端到端，不需要 AI 和 Whisper
npm run eval:voice           # 38 句录音全流程准确率（服务需在运行）
```

## 红线：账目只在店主自己的账户里

- 每个店主一个 AES-256-GCM 加密文件，钥匙由密码算出；服务器只存校验值。
- 读账只认登录凭证，忽略任何 `owner` 参数；没有汇总所有店主的后台。
- 发给 AI 的只有那一句话，不带店名和历史账目。

## AI 使用与引用

- **AI 辅助开发声明：本项目全部代码由 AI 编程助手编写。** 选手负责产品方向（说一句就记账、记入前先核对、每样备料都给理由、账本按店主加密）、需求取舍、验收和测试标准；AI 编程助手负责实现、重构和编写测试。
- **运行时模型：** 听写用店里本机的 whisper.cpp（ggml-small）；拆句和认菜名用 xAI Grok（`grok-4.20-0309-non-reasoning`），只发那一句话的文字。数字、单价、金额、日报周报和备料建议全部由确定性代码计算，不由 AI 算。
- **测试数据：** 30 天流水、天气和测试录音都是模拟生成的，全部虚构；天气是模拟预报，页面上标明。
- **开源依赖：** Node.js、exceljs（MIT）、opencc-js（MIT）、whisper.cpp（MIT）、ffmpeg。
- **参考：** 备料公式（同星期几平均 × 天气 × 趋势 × 余量）参照餐饮门店常用的经验备货法；未使用论文或外部数据集。

## 已知不足

- 天气是模拟预报，页面上标明了；店主可以手动改。
- 测试录音是合成的标准普通话，真实口音和厨房噪音还没有大规模实测。
- 配方用量（每份面 0.3 斤）是经验假设，要按店里实际调整。

## English

**Say it at closing, and the books are done.** The owner tells the phone what sold and what stock came in. The app keeps the books, builds daily and weekly reports, and suggests tomorrow's prep with a reason for each item.

- **Live:** https://books-t03.besafr.app (demo PIN `1818`) · [acceptance checklist](https://books-t03.besafr.app/judge)
- Voice goes through the shop's own Whisper server. The AI splits sentences, a rule engine reads numbers, and code computes every amount. Mismatches are flagged for the owner.
- 10/10 judge recordings, 38/38 on the main set and 15/16 on a held-out set at the first run.
- Reports match an independent re-add for 30/30 days and 5/5 weeks.
- Prep formula: average of the same weekday × weather × trend × buffer, with one readable reason per item.
- Red line: each owner has one encrypted ledger keyed by their own PIN, and nothing reads across owners.
- Run it with `npm install && npm start`, then `npm test`. Details: [docs/DETAILS.md](docs/DETAILS.md).
