# 企业AI快速体检 · AI Check-Up (SAIG #31)

企业打电话问“我们该怎么用AI”。这个工具用对话问 10 个问题，然后写出一份可下载的体检报告：公司现在处在哪个阶段，3 个真正能做出来的智能体，以及每个智能体的周期和价格区间，价格附计算依据。全程 20 分钟以内。

A company asks “how should we use AI?”. This tool asks 10 questions in a chat, then writes a check-up report you can download: where the company stands, 3 agents it can actually build, and a timeline and price range for each, with the working shown. Done well within 20 minutes.

## 怎么用 How to use

1. 打开页面，选中文或 English，点“开始体检”。 Open the page, pick a language, press Start.
2. 回答 10 个问题，可以点选快捷答案，也可以跳过。回答太笼统时，会追问一次要个具体例子（仍是同一题，不算新问题）。 Answer 10 questions; chips give quick answers, any question can be skipped, and a too-thin answer gets one follow-up asking for an example (the same question, not an extra one).
3. 报告大约 1 分钟写好，页面内直接看，可下载 PDF，也可以单独打开。 The report takes about a minute. Read it on the page, download the PDF, or open it in its own tab.

```
npm install
npm run checkup            # http://localhost:8731
npm run checkup:test       # unit tests
npm run checkup:samples    # rebuild the 3 sample reports
npm run checkup:eval       # full eval: 12 companies × models × 2 judges
```

模型用 SAIG 活动密钥（OpenAI 兼容接口），密钥放在仓库外 `../data/saig-key` 或环境变量 `SAIG_API_KEY`。 Models run on the SAIG event key, kept outside the repo.

## 对照评分标准 Against the scoring rubric

| 评分项 Check | 分 | 怎么做到的 How |
|---|---|---|
| 20 分钟内出报告 Report within 20 min | 30 | 固定 10 题，屏幕上有计时器；报告抬头写明问诊开始和完成时间。报告生成中位数见下方测试。 Fixed 10 questions, an on-screen timer, and the report header prints start and finish time. |
| 建议具体可落地 Ideas specific and doable | 35 | 每个智能体写明：解决的问题（用客户原话）、使用人、3–5 步怎么运作、对接哪些系统（只用客户提到的）、人工在哪把关、第一版做什么不做什么、上线前怎么验证、风险和对策。预算小或没有技术人员时，第一个智能体用零代码搭建。 Each agent names the problem in the client's words, who uses it, how it works, the systems it touches (only ones they named), where a person checks, what version 1 does and leaves out, how to test it, and risks. Small budgets or no tech staff get a no-code first agent. |
| 价格区间有依据 Price range has a basis | 15 | 价格由代码按价目表计算，模型只描述范围（scope），不写价格。每份报告都有逐项人天明细和“价格怎么算的”一节，见下。 Prices are computed by code from a rate card; the model only describes scope. Every report has a person-day breakdown and a “how the prices are worked out” section. |
| 说明文档 Write-up | 20 | 本文、3 份样例报告、截图。 This page, 3 sample reports, screenshots. |

**红线 Red line：不承诺营收或 ROI 数字。** 三层保护：(1) 提示词禁止预测营收、利润、ROI、回本、节省金额或工时、百分比提升；(2) 代码逐句检查模型写的每一句话，命中就删掉并记录（规则见 `report.ts` 的 `breaksRedLine`，单元测试覆盖中英文正反例）；(3) 每份报告底部声明“价格只是建设和运行成本，不代表收益”。 Three layers: the prompt forbids it; code checks every sentence the model wrote and drops any that promises revenue, ROI, payback, savings or a percentage gain (unit-tested both ways, in both languages); and every report says prices are costs, not returns.

## 价格怎么算 How prices are worked out

- **人天单价 Day rate ¥900–1,800** = 月薪 × 2（社保、办公、工具、管理和利润）÷ 每月 21.75 个法定平均工作日。月薪取[国家统计局 2024 年信息传输、软件和信息技术服务业平均工资](https://www.stats.gov.cn/sj/zxfb/202505/t20250516_1959826.html)：私营单位 ¥123,193/年（小型工作室，低值），非私营单位 ¥238,966/年（成熟公司，高值）。 Monthly salary × 2 overhead ÷ 21.75 working days; the salary is the NBS 2024 IT-sector average, private firms (low end) to non-private ones (high end).
- **人天 Person-days**：按工作项累加。定制开发：梳理流程 1–2，智能体逻辑 3–5 / 5–8 / 8–12，每个对接系统 1–2（导出）/ 2–3（接口）/ 3–5（无接口），知识库 1–2 / 3–5，每个渠道 1–6，人工审核 1–2，测试 2–3，试运行 2–3。零代码搭建：约 3–8 人天。 Summed per work item (custom build) or about 3–8 days (no-code).
- **开发费用 Build** = 低人天 × 低单价 至 高人天 × 高单价，取整到千元。
- **周期 Weeks** = 人天 ÷ 2 名开发 ÷ 5 天，向上取整，加 1 周试运行（零代码：人天 ÷ 5）。
- **运行费用 Running cost** = 每月调用次数 × 每次 tokens × 通义千问 qwen-max 官方价（输入 ¥2.4、输出 ¥9.6 每百万 tokens，[阿里云百炼价格页](https://help.aliyun.com/zh/model-studio/model-pricing)），上限按两倍；加服务器 ¥200–600/月（零代码改为平台套餐 ¥0–300/月，为我们的假设）。
- **预算 Budget**：代码从客户的预算回答里读出上限（“3万以下”“10–30万”“¥30k–100k”），在价格汇总里标出哪些智能体在预算内。 The budget answer is parsed and the price summary marks which agents fit.

所有数字在 `rates.ts`，有单元测试核对算式。 All numbers live in `rates.ts`, with unit tests on the arithmetic.

## 测试 Testing

TESTING_RESULTS

## 样例报告 Sample reports (3 invented companies)

| 公司 Company | 语言 | 痛点 Pain | 报告 Report |
|---|---|---|---|
| 楚光精密零件 (120人，汽车零件机加工) | 中文 | 每周 30 个询价，每个报价 2 小时；图纸保密 | `samples/chuguang-parts.pdf` |
| Qinghe Home Goods (35 people, cross-border e-commerce) | EN | 200 buyer messages a day in 4 languages; 40 listings a month | `samples/qinghe-crossborder.pdf` |
| 明信财税 (18人，代理记账) | 中文 | 月初催票、整理票据、微信群重复问答；预算 3 万以下 | `samples/mingxin-accounting.pdf` |

## 文件 Files

| File | What it does |
|---|---|
| `questions.ts` | The 10 questions, quick-answer chips, follow-up nudges |
| `report.ts` | Prompt, JSON validation, red-line filter, builds the report |
| `rates.ts` | Rate card, price and timeline arithmetic, budget parsing |
| `render.ts` | Report HTML (also used for the PDF) |
| `llm.ts` | SAIG endpoint client: retries dropped connections, one request per model at a time, fails over to the next model |
| `pdf.ts` | HTML → PDF with headless Chrome |
| `server.ts` | Web server: chat page, report jobs, PDF download, per-IP limit |
| `web/index.html` | The chat page |
| `eval/` | Test companies and the eval runner |
| `shots.ts`, `ui-check.ts` | Browser end-to-end test and screenshots |
