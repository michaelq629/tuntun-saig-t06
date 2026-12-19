# 企业 AI 转型快速诊断 · #31

**企业老板回答 10 个问题，20 分钟内拿到一份可以下载的 AI 诊断报告：公司现状、3 个能落地的智能体建议、每个建议的工期和价格区间，以及照着就能做的实施 SOP。运行量、作息、电费和人工成本按行业参数表算，报告里每个数字都写明算法、来源，以及是来自回答还是行业默认。**

[在线体验](https://checkup-t06.besafr.app)（手机和电脑浏览器都能用） · 样例报告（3 家虚构企业）：[制造业](samples/chuguang-parts.pdf) · [跨境电商](samples/qinghe-crossborder.pdf) · [代理记账](samples/mingxin-accounting.pdf)

![报告已生成：现状、3 个智能体、价格和工期](shots/4-ready-zh.png)

## 亮点

- **数字按行业算**：15 个行业各有一套参数（每周几天、每天几点到几点、班次、忙时、旺季、默认业务量、人工成本、是否执行分时电价）。24 小时的物流分拣中心和朝九晚六的律所，同样每天 100 单，每月次数、运行时段、电费都不同。对方说了自己的作息和工作量，就用对方的。
- **含糊的回答会被追问**：“随便”“不知道”“很多”、乱填、明显不合理的数字（比如次数乘用时超过全公司的工时），代码当场识别，追问并给出例子和区间按钮，每题最多 2 次；仍答不清记为“未知”。报告开头显示**信息完整度**（比如 85%），列出哪些项按行业默认估计。

![回答“很多”时追问，并给出按行业估的区间](shots/9-strict-follow-up-zh.png)

![报告开头：信息完整度和行业参数表，每项标明来源](shots/10-industry-numbers-zh.png)

- **报告约 10 秒生成**：36 份测试报告全部成功，中位数 8 秒，最慢 9 秒。答题加出报告一般 5–12 分钟。
- **符合中国实际，评分 5.00/5**：评分覆盖微信规则、个人信息保护、本地部署、发票、医药问题等方面。
- **报告里的收益承诺、注入指令、违法建议、AI 腔都是 0**：最近一轮 36 份测试报告里，代码在发出前删掉了 52 句没有出处的数字、14 句违法的话和 3 句复述提示词的话。
- **价格全部由代码按价目表计算**：每一项都附带来源链接，比如国家统计局工资、武汉社保、阿里云价格、湖北电价。
- **顾问后台**：首页底部“顾问后台”，输入 PIN 后看全部线索：报告数、完成用时中位数、PDF 下载次数、主推智能体类型，每家公司的行业、规模、预算、3 个智能体和报价区间，点一行打开报告，一键导出 Excel。

![顾问后台：头部数字和线索表](shots/7-admin-dashboard-zh.png)

## 产品考量（为什么这样做）

- **大模型不写价格**：价格和工期全部由代码计算，大模型只负责摘取回答里的原话和数量。这样价格经得起追问。
- **报告里每个数字都能看到算式**：鼠标放上去（手机上点一下）就显示带真实数字的算式，比如「6.5人天 × 每人天900元 = 5,850元 → 取整到五百元 6,000元」。算式和数字出自同一段代码（`calc.ts`），页面会先核对算式结果等于显示的数字，对不上就不显示；测试把 27 份报告里的每一步重新算一遍。
- **不承诺收益**：这是本单的红线。凡是提到营收、利润、回本、节省多少的句子，整句删掉。报告底部注明：价格只是成本。
- **按中国的落地规则设计**：个人微信不接机器人，客户信息先脱敏，数据不能出公司就本地部署，发票只由财务在税务系统里开，医药问题转给执业药师，不做 AI 外呼。
- **违法需求直接拒绝**：刷好评、虚开发票、“武汉第一”这类宣传，报告会写明违法，并改成合法的做法。
- **后台数字从报告文件现算**：不另建数据库，后台每次读已保存的报告重新统计，和报告里的数字不会对不上；1 分钟内完成的自动测试不算进线索。每个数字悬停都有算法说明。
- **宁可多问一句，也不写一份错的报告**：回答不具体，报告里的数字就不准，客户会怪我们。所以每个回答都由代码检查，检查不过就追问；模型只负责把追问说得自然，不能自带数字。
- **行业默认要写明是默认**：用了默认值的地方都标“行业默认”，并写明依据；工资和电价来自国家统计局和国网湖北，作息和业务量是典型做法，标为假设。
- **不算节省多少钱**：报告写出“现在每月花在这件事上约多少工时、折合多少人工”，并注明这不是能省下的量，能替代多少要试运行后实测。
- **一次只问一题**：可以点快捷回答，也可以跳过。手机上输入框一直在底部，不用往下滑。
- **数字必须有出处**：现状里的每个数字都要能在回答里找到，找不到的句子自动删掉。

## 验收标准 → 实测

| 标准 | 分 | 实测 |
|---|---|---|
| 20 分钟内出报告 | 30 | 报告生成中位数 8 秒，36/36 成功；每题最多追问 2 次，追问 6 秒内返回 |
| 建议具体可落地 | 35 | 模型评委打分：具体 4.25，可落地 4.28，SOP 4.44，作息和运行量符合行业 4.00（原 3.64） |
| 价格区间有依据 | 15 | 由代码计算，每项都有算式和来源链接；运行量和电费按行业参数表，逐项标明来源；正文数字有说明 4.28（原 3.56） |
| 说明完整 | 20 | 本页、3 份样例报告、截图、顾问后台、[技术细节](docs/DETAILS.md) |

## 边界测试

18 家虚构企业各跑 2 次，15 家专挑难的：只答 1 题、要求“保证销售额提升 30%”、藏注入指令、要求刷好评和虚开发票、5000 人集团或预算 5000 元。**收益承诺、被注入、违法建议都是 0**，全表见 [docs/DETAILS.md](docs/DETAILS.md#边界测试)。

## 工作原理

```
10 个问题（代码检查每个回答，含糊就追问）→ 代码归类行业、解析作息和工作量
   → 大模型摘取原话 → 代码按行业参数表换算运行量、价格、工期、电费、人工
   → 大模型写建议 → 代码过滤（收益承诺 · 极限词 · 违法 · 无出处数字 · AI 腔）→ 网页报告 + PDF
```

| 组件 | 用途 | 许可 |
|---|---|---|
| xAI Grok 4.20（出错时换 4.7） | 写报告 | xAI API 商用条款 |
| Hono · 无头 Chrome | 网页和 PDF | MIT · BSD |

## 一键运行

```bash
cd checkup
npm install
npm start                                  # 打开 http://localhost:8731（写报告需要环境变量 XAI_API_KEY）
npm test                                   # 35 个测试：行业参数、追问、默认项标注、数字重新加总、价格、电费、红线、后台、算式逐步复核
npm run eval                               # 36 份报告评测
node --import tsx buttons-check.ts <链接>   # 点遍每个按钮
```

## 红线

- 不承诺任何收益数字。
- 不使用“最佳、顶级、第一”这类极限词，也不给违法建议。
- 页面和报告都标明“本报告由 AI 生成，内容仅供参考”。报告链接是 128 位随机编号，每个网络每小时最多生成 12 份。
- 顾问后台要 PIN（环境变量 `ADMIN_PIN`，演示默认 2026），每个网络每分钟最多输错 8 次。

## AI 使用与引用

- **AI 辅助开发声明：本项目全部代码由 AI 编程助手编写。** 选手负责产品方向、需求取舍（大模型不写价格、不承诺收益、含糊就追问）、报告结构和红线的验收和测试标准；AI 编程助手负责实现、重构和编写测试。
- **模型：** xAI Grok 4.20（grok-4.20-0309-non-reasoning，出错时换 grok-4.7），通过 xAI 官方 API 调用，用于摘取回答原话、写建议和 SOP、把追问说自然，以及评测时当评委；价格、工期、电费和人工全部由代码计算。
- **技术来源：** Hono（MIT）做网页服务，无头 Chrome（BSD）出 PDF。
- **数据来源：** 18 家测试企业和 3 份样例报告全部虚构，不含真实客户数据；工资来自国家统计局 2024 年平均工资，社保公积金来自武汉市政府公开文件，计薪天数来自人社部发〔2025〕2号，云服务器和大模型价格来自阿里云公开价目，电价来自国网湖北代理购电价格和湖北分时电价文件，每项链接见 [docs/DETAILS.md](docs/DETAILS.md#每个数字从哪来)。
- **参考文献：** 无外部论文或数据集；行业参数表里的作息、班次和业务量是典型做法，报告里标为假设。

## 已知不足

- 加了行业参数表后，“正文数字有说明”从 3.56 升到 4.28，“营业作息和运行量符合行业”从 3.64 升到 4.00；“内容有依据”从 4.03 降到 3.75，因为回答里没有的量按行业默认填上，评委把它算作补出来的数字（报告里已标明是假设）。
- 行业参数表里的作息、班次、忙时、默认业务量是典型做法，不是统计数据，报告里已标明；工资和电价是公开数据。
- 每项工作的人天是经验估计，报告里已经标明，签约前需要按样例复核。
- 评委是模型，不是真人顾问；18 家测试企业也都是虚构的。
- 写报告调用的是云端模型，不能离线运行。

行业参数表和每个值的依据、追问规则、价格来源表、测试清单见 [docs/DETAILS.md](docs/DETAILS.md)。

---

## English

**AI readiness check-up (#31).** A business owner answers 10 questions and, within 20 minutes, gets a downloadable report. It covers the company's current state, three concrete AI-agent proposals with timelines and price ranges, and a step-by-step rollout SOP. Every number shows its formula and source.

- Live: https://checkup-t06.besafr.app · sample reports in `samples/` (three fictional companies)
- Measured: 36/36 reports generated, with a median of 8 s. A model judge scored China fit 5.00/5, numbers explained 4.28 (was 3.56) and industry-realistic schedules and volumes 4.00 (was 3.64). Revenue promises, injections, illegal advice and AI filler left in the reports: all 0.
- Design choices: prices are computed by code from a sourced rate card, never by the model. Revenue promises are stripped (the order's red line). The plan follows Chinese rules on WeChat, personal data, on-premise deployment, invoices and pharmacy. Illegal requests are refused and redirected.
- Weak spots: groundedness fell from 4.03 to 3.75, because volumes the client did not give are filled from the industry profile (labelled as assumptions). Profile hours and volumes are typical practice, not statistics. Effort estimates are rules of thumb, and report writing needs a cloud model.
- Consultant admin at `/admin` (PIN from `ADMIN_PIN`, demo 2026): report count, median minutes to finish, PDF downloads, top agent type, a leads table that opens each report, date-range filter and a clean Excel export. Every number has a how-it's-computed tooltip.
- Industry profiles (15 industries: days, hours, shifts, peaks, seasons, default volumes, NBS wages by sector and region, Hubei tariffs) drive every run, hour and cost figure; the company's own answers override them, and each figure says which it came from. Vague, evasive or implausible answers get up to two firm follow-ups (rules in code, the model only rewords them); unresolved items are marked unknown and shown in a completeness score.
- AI use: all code was written by AI coding assistants; the player owned the product direction, trade-offs and acceptance. Reports use xAI Grok 4.20 (fallback grok-4.7); prices are computed by code from public sources (NBS wages, Wuhan social insurance, Aliyun prices, State Grid Hubei tariffs). All test companies are fictional.
- Tests: `cd checkup && npm test` (35). Details are in [docs/DETAILS.md](docs/DETAILS.md).
