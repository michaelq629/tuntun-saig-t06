# 陶仙居 · 老顾客复购助手（SAIG 2026 订单 #21）

让街坊熟客常回来：点一下入会，抵扣和生日券分毫不差，页面上是 ¥。提醒只发给同意的人、一下就能退订，店主一眼看到复购率。

线上：<https://loyal-t03.besafr.app>（店主后台 PIN 2026）· 同一家店的扫码点单 #17：<https://shop-t03.besafr.app>

<img src="shots/1-join-one-tap.png" alt="下单后一键入会" width="320">

[English below](#english)

## 亮点

- **入会一步、退订一步**：下单后点“一键加入会员”，不填资料，刚下的这单也积分；每条消息上点“退订”、回短信 T、关开关，都是一步。
- **没同意，一条也发不出去**：全系统只有一个发送口 `Gate.send()`，每条消息都要对上发出那一刻顾客亲手点的同意记录。
- **抵扣和券分毫不差**：顾客看到的是能抵的 ¥（每消费 ¥1 记入 ¥0.05，满 ¥5 抵一次）。确定性代码，不用 AI；另有一套独立重放逐单对账，1000 位随机会员、1 万张订单 0 处不一致。
- **复购率能核对**：定义写死、三种算法交叉验证；后台每个数点一下就能看到怎么算的。

## 产品考量（为什么这样做）/ Product decisions

- 首页按身份分开：顾客一张卡，店主一张卡，各自只看到自己要做的事。
- 顾客页没有教程：页面本身说清楚下一步。只有店主第一次进后台时有三步导览，可跳过，可从「导览」再打开。
- 入会、退订各点一下：不填资料，不确认，不登录。提醒只发给同意的人。
- 顾客看到的是能抵的钱（¥），不是另一套积分。每消费 ¥1 记入 ¥0.05，满 ¥5 抵一次；卡上的大数字是现在能抵的金额。账仍按这个比例记，验收页写明算法。
- 店主看到的每个数都写了怎么算。评审用的证明放在「验收清单」页，不出现在顾客和店主的页面上。

- The home page is split by role: one card for customers, one for the owner.
- Customers get no tutorial; the page makes the next step obvious. Only the owner gets a short tour on the first dashboard visit, skippable and reopenable.
- Joining and unsubscribing are one tap each, with no forms or sign-in. Reminders go only to people who agreed.
- Customers see money they can take off (¥), not a separate points currency. Every ¥1 spent adds ¥0.05, and ¥5 comes off once it reaches ¥5. The big number on the card is what they can use now. The books use the same ratio, and the acceptance page shows the arithmetic.
- Every owner number explains how it is computed. Judge proofs live on the Acceptance checklist (验收清单), not on user screens.

## 验收标准 → 实测

| 验收标准 | 分 | 实测（`npm run accept` 120/120 + [验收清单](https://loyal-t03.besafr.app/judge)） |
|---|---|---|
| 入会和退订都一步完成 | 35 | 入会 1 下；消息里退订 1 下、回短信 T 1 步、关开关 1 下；退订后再发被拦。22/22 |
| 积分和券核销正确 | 30 | 手算剧本 19/19；生日券边界 5/5；1 万单与独立重放 0 不一致，3000+ 次乱用 0 次误放行。38/38 |
| 复购率统计正确 | 20 | 已知答案小数据 2/5 = 40.0%，三种算法一致；11 个时间段一致；看板 = 会员表自己数。12/12 |
| 说明完整 | 15 | 本 README、[一页说明](https://loyal-t03.besafr.app/guide)（SOP、成本、假设）、5 张截图、[技术细节](docs/DETAILS.md)。15/15 |
| **红线**：未经同意不发消息 | 0 分线 | 14 种绕过全部拦下；发件箱逐条对账 0 违规；“同意”记录 100% 来自顾客本人。33/33 |

## 工作原理 · 代码地图 · 技术栈

```
顾客手机 /m ── 下单 / 一键入会 / 开关提醒 ──▶ lib/engine.ts  积分、券、入会、退会
                                              lib/gate.ts    同意记录（只追加）+ 唯一发送口 Gate.send()
店主后台 /admin ── 发提醒 ──────────────────▶   发送前查：会员 → 渠道 → 此刻的同意 → 7 天 1 条 → 文字检查
消息 ◀── 只走同意的渠道，自动带“退订” ─────────  audit() 逐条对账整个发件箱
                                              lib/stats.ts   复购率、新会员、券、回店、退订、客单价 → 看板 + Excel
                                              lib/check.ts   独立重放和第二种复购率算法，用来核对
```

- 复购率 = 统计期内到店 ≥2 天的会员 ÷ 到店 ≥1 天的会员；同一天多单算一天，撤销单不算。
- 技术栈：Node 22 + TypeScript（`tsx`，无构建），纯 `node:http`，前端原生 HTML/CSS/JS，无框架、无 CDN；不调用 AI。
- 代码地图、规则常量和理由、测试说明见 [docs/DETAILS.md](docs/DETAILS.md)。

## 一键运行

```bash
npm install && npm start        # http://localhost:5778，首次启动用固定种子生成示例数据
npm test                        # 24 个单元测试 + 2 个端到端测试 + 无注释检查 + 类型检查
BASE=http://localhost:5778 npm run accept   # 验收测试 120 项
```

环境变量见 `.env.example`。MIT 许可。

## 红线

- **未经同意不发任何消息**：只有 `Gate.send()` 能发，发的那一刻“会员 + 渠道”最后一条记录必须是“同意”；“同意”只能由顾客本人点出来，后台、退订链接、短信回复都只能退订。
- **对账不放宽**：同一毫秒的发送和退订按违规算；服务器时钟每次都比上一次大，先发后退订永远落在不同毫秒。
- **默认不打扰**：提醒默认关，7 天最多 1 条，退会自动全部退订。
- **退订一步**：每条消息自动带退订方式，退订链接打开即生效。
- **不写极限词和功效说法**：店主自写的提醒过 `lib/guard.ts` 检查。

## AI 使用与引用

- **AI 辅助开发声明：本项目全部代码由 AI 编程助手编写。** 选手负责产品方向（店主优先的首页、入会和退订各一步、顾客看到 ¥ 而不是积分）、需求取舍、同意规则的设计、验收和测试标准；AI 编程助手负责实现、重构和编写测试。
- **运行时不调用 AI 模型：** 抵扣、生日券、同意检查和复购率全部是确定性 TypeScript 代码，结果可逐单重放核对。
- **测试数据：** 会员和订单由固定随机种子生成，全部虚构；菜单来自同一家店的扫码点单 #17 示例数据。
- **开源依赖：** Node.js、tsx、exceljs、qrcode（MIT），playwright-core（Apache-2.0，仅测试用）。
- **参考：** 店主自写提醒的禁用词表（`lib/guard.ts`）参照《广告法》对绝对化用语和功效宣传的限制；未使用论文或外部数据集。

## 已知不足

- 不真的发短信或微信：消息进的是模拟发件箱，接真实通道需要店里自己的账号和签名备案。
- 会员和订单是固定种子生成的示例数据；复购效果还没在真实顾客身上验证。
- 数据存在一个 JSON 文件里，适合一家小店；多门店需要换数据库。
- 生日由顾客自己填，无法核实；店员 PIN 默认是演示用的 2026，正式使用要用 `LOYAL_PIN` 改掉。

<a id="english"></a>
## English

**Regulars' Return Helper for 陶仙居 (SAIG #21).** One-tap membership after ordering, exact points and birthday coupons, reminders sent only to customers who agreed (one-tap unsubscribe), and a repurchase-rate dashboard for the owner.

- **Live**: <https://loyal-t03.besafr.app> (owner PIN 2026). Acceptance checklist: [/judge](https://loyal-t03.besafr.app/judge).
- **Measured**: `npm run accept` 120/120. Join and unsubscribe take one tap each; points and coupons show 0 mismatches against an independent replay of 10,000 orders; the repurchase rate matches a second algorithm; 14/14 consent-bypass attempts are blocked with 0 violations in the outbox.
- **How**: deterministic TypeScript, no AI. The only send path is `Gate.send()`, which checks the customer's own latest consent at send time. Server timestamps strictly increase, so the outbox audit never has to loosen its rule.
- **Run**: `npm install && npm start`, then `npm test`. Details: [docs/DETAILS.md](docs/DETAILS.md).
- AI use: all code was written by AI coding assistants; the player owned product direction, trade-offs, consent rules and acceptance. No AI model is called at runtime; all sample data is synthetic.
- **Known limits**: simulated outbox (no real SMS or WeChat), sample data, one JSON file for storage, demo PIN by default.
