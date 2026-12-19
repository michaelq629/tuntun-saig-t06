# 豚豚派单 · 求助只发给最合适的 3 个人

一条求助群发给所有人，就是骚扰。豚豚按距离、空闲、意愿、信用给同学排序，每轮最多问 3 个人，没人接才扩大范围，并用一句话说清为什么选了他们。

**▶ 在线试用：** https://match-t02.besafr.app · [验收清单](https://match-t02.besafr.app/?judge=1) · [说明页](https://match-t02.besafr.app/guide) · [管理后台](https://match-t02.besafr.app/admin)
SAIG 2026 订单 #15 · 同学全部虚构，钱包是演示余额，不扣真钱

![每轮最多 3 人，每人一句排序理由](public/shots/2-rounds.png)

**📱 手机优先 / Mobile-first：** 在手机上发出求助；被选中的同学在手机上收到邀请，一键接单。

## 亮点

- **平均第 1.07 轮就有人接。** 240 条按校园作息模拟的求助，有人接的全部在 3 轮以内；导师的 10 条样例中英文都是 10/10。
- **只打扰 2.9 个人。** 同样的求助，群发要打扰 23 人，随便问 3 个要打扰 8.75 人。
- **每轮 3 人是硬上限。** 写成常量并在派出前断言；传 `perRound=99`、写“群发给所有人”都改不了。
- **一句人话理由。** 比如“去东区食堂步行 4 分钟 · 11:40–14:00 有空 · 意愿高 · 信用 91”。点开分数就是权重 × 分项的算式。
- **AI 只拆字段。** 问谁、问几个人全部由代码决定，同样的输入永远同样的结果。

## 产品考量（为什么这样做）

- **一轮只问 3 个人**：被问的人越少越不烦，这个功能才能长期用下去。
- **距离权重最大（0.35），信用最小（0.15）**：带饭是十分钟级的小事，近才快；信用说明“靠不靠谱”，不说明“会不会接”。
- **按规则不该问的人一个都不问**：没空、主人设了不接这类、今天帮满了、跑腿费低于底价，都会写清原因。
- **问完能问的就停**：那个时间没人合适，就一条消息也不发，改为建议“改到几点 / 加多少跑腿费”。
- **导师输入里的手机号、学号，交给 AI 前先隐去**：隐私不进模型。

## 验收标准 → 实测

| 评分标准 | 分 | 实测（`npm run accept`） |
|---|---|---|
| 10 条求助平均 3 轮内有人接 | 35 | 中文 10/10、平均第 1.1 轮；英文 10/10、第 1.0 轮；240 条模拟平均第 1.07 轮 |
| 每轮不超过 3 人 | 25 | 247 轮单轮最多 3 人；1000 条随机求助 × 13 种怪参数，全部 ≤ 3 |
| 排序理由可读 | 20 | 82 条理由都写到四件事、都 ≤ 70 字；182 个被跳过的人都有中英文原因 |
| 说明完整 | 20 | 说明页写清每个权重的理由、模拟器公式和 5 张截图；后台可筛选、导出 |

240 条里有 25 条没人接：11 条是那个时间根本没人合适，一条消息都没发；其余是能问的人都婉拒了。25 条全部给出了改时间或加跑腿费的建议。

## 怎么工作

```
一句求助 → 隐去隐私号码 → AI 拆字段（失败就用规则拆）→ 硬规则筛人
        → 加权打分：0.35 距离 + 0.30 空闲 + 0.20 意愿 + 0.15 信用
        → 第 1 轮问前 3 名 → 没人接就问下一批，范围按步行 6→10→15 分钟→全校扩大
```

同学接不接由一个可复现的模拟器决定，它和排序是两套独立代码。公式、代码地图、技术栈见 [docs/DETAILS.md](docs/DETAILS.md)。

## 一键运行

```bash
npm install && npm start     # http://127.0.0.1:5789，没有密钥时只用规则拆字段
npm test                     # 单元测试，不调 AI
npm run accept               # 对正在运行的服务逐条验收
```

## 红线

| 红线 | 怎么保证 |
|---|---|
| 不用真实学生信息 | 24 位同学全部虚构，数据里没有手机号、学号字段；导师输入里的号码先替换成“[已隐去]” |
| 不接真实支付 | 钱从演示钱包付，不扣真钱；跑腿费上限 ¥50 |

## AI 使用与引用

- **AI 辅助开发声明：本项目全部代码由 AI 编程助手编写。** 选手负责产品方向（每轮最多问 3 人、距离权重最大、没人合适就一条不发）、需求取舍、验收和测试标准；AI 编程助手负责实现、重构和编写测试。
- **运行时模型：** xAI `grok-4.20-0309-non-reasoning`，只把一句求助拆成字段（要什么、从哪到哪、几点、跑腿费），`temperature 0`；隐私号码在发给模型前先隐去。派给谁、问几个人全部由代码决定；没有密钥或调用失败时自动改用规则拆字段。
- **测试数据：** 24 位同学、校园地图和 240 条模拟求助全部虚构，由固定种子生成；信用分沿用 #14 互评信用规则，校园地图和同学设定沿用 #11 / #16。
- **开源依赖：** Node.js（运行时零依赖），acorn（MIT，仅代码检查用）。
- **参考：** 意愿分用拉普拉斯平滑（`(接单数 + 1) ÷ (被问数 + 2)`）；未使用论文或外部数据集。

## 已知不足

- 同学接不接是模拟的，权重还没有用真实接单数据校准。
- 没人接时只给建议，不会自动重发。
- 没有大模型密钥时，英文和很口语的说法识别率会下降。

## English

**Tuntun Match** sends a request only to the 3 best-placed classmates per round, never to everyone.

- **Live:** https://match-t02.besafr.app · [acceptance checklist](https://match-t02.besafr.app/?judge=1)
- Classmates are ranked by distance, free time, willingness and credit (0.35 / 0.30 / 0.20 / 0.15). Each candidate gets a one-line reason.
- At most 3 people are asked per round, enforced as a constant and asserted. The search widens only if nobody accepts.
- On 240 simulated requests, the first acceptance came at round 1.07 on average. Each request sent 2.9 messages, against 23 for a broadcast.
- The AI only parses free text into fields; matching is deterministic, and the acceptance simulator is seeded and reproducible.
- Red lines: classmates are fictional, private numbers are masked before AI, and money is a demo balance in ¥ (nothing real is charged).
- Run it with `npm install && npm start`, then `npm test`. Details: [docs/DETAILS.md](docs/DETAILS.md).
