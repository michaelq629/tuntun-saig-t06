# 陶仙居 · 老顾客复购助手（SAIG 2026 订单 #21）

> 让街坊熟客常回来：**点一下入会**，积分和生日券**分毫不差**，到店提醒**只按顾客同意的方式发、一下就能退订**，店主**一眼看到复购率**。
> Regulars' Return Helper for a Wuhan noodle shop — one-tap membership, exact points & birthday coupons, consent-only reminders with one-tap unsubscribe, and a repurchase-rate dashboard.

线上：<https://loyal-t03.besafr.app> · 评审演示：<https://loyal-t03.besafr.app/judge> · 一页说明：<https://loyal-t03.besafr.app/guide>
同一家店的扫码点单（#17）：<https://shop-t03.besafr.app>（共用同一份菜单和价格）

![下单后一键入会](shots/1-join-one-tap.png)

[English below](#english)

## 亮点

- **入会一步、退订一步**：下单完成页上一个“一键加入会员”（不填资料，刚下的单也积分）；每条消息上一个“退订”，或回短信 T、或关开关、或退会——都是一步。评审演示在真手机页上数点击次数。
- **没同意，一条也发不出去**：全系统只有一个发送口 `Gate.send()`，发件箱是私有字段；每条消息都要对上“发出那一刻”顾客亲手点的同意记录，编号写在消息上。14 种绕过办法全部被拦（见下表）。
- **积分和券是确定性代码，不是 AI**：先进先出、180 天过期、整百抵扣、最多抵一半、生日券一年一张。另写一套只看订单的“独立重放”逐个对账：1000 位随机会员、1 万张订单，**0 处不一致**。
- **复购率有精确定义，并被三种算法交叉验证**：程序、独立算法（会员|日期去重）、会员表自己数，外加答案手算为 40% 的小数据。
- **和 #17 是同一个产品**：同一个“陶”字标、同一份菜单价格、同样的订单字段（#17 的 `customerRef` 就是给本单留的）。
- **中英双语、手机优先**：390×844 手机和 1440×900 电脑都检查过；5 步新手教程可跳过、可重放；页面上每个数字都能悬停看“怎么算的”。

## 评分标准（验收标准）→ 代码/测试 → 实测结果

| 评分标准 | 分 | 关键代码/测试 | 实测结果（`npm run accept` 与评审演示） |
|---|---|---|---|
| 入会和退订都一步完成 | 35 | `lib/engine.ts` `join()` `setConsent()` `leave()` `smsReply()`；`public/m.js` | 入会 **1 下**；消息里退订 **1 下**、回短信 T **1 步**、关开关 **1 下**、退会 **1 下**；退订后再发被拦（已退订）；重新入会不恢复同意。验收 22/22 |
| 积分和券核销正确 | 30 | `lib/engine.ts` `quote()` `placeOrder()` `lots()` `settle()` `issueBirthday()`；`lib/check.ts` | 手算剧本 **19/19**；生日券边界 **5/5**；1000 位随机会员 / 1 万单 / 1.7 万条流水与独立重放 **0 不一致**，3000+ 次故意乱用 **0 次误放行**；线上 240 位会员全量对账 **0 差错**。验收 38/38 |
| 复购率统计正确 | 20 | `lib/stats.ts` `repurchase()`；`lib/check.ts` `repurchaseIndependent()` | 已知答案小数据 **2/5 = 40.0%**（三方一致）；4 个时间段 + 7 个月 **11/11** 一致；看板 = 会员表自己数（6 种筛选）。验收 12/12 |
| 说明完整 | 15 | `public/guide.html`、本 README、`shots/` | 一页说明 11 节（含 SOP、成本、假设）+ 5 张截图 + 本 README；评审演示第 4 步现场检查 |
| **红线**：未经同意不发任何消息 | 0 分线 | `lib/gate.ts` | 14 种绕过 **14/14 拦下**；发件箱 880+ 条消息逐条对账 **0 违规**；“同意”记录来源 **100% 是顾客本人**。验收 33/33 |

## 工作原理

```
 顾客手机 /m                           服务器（node:http）                         店主后台 /admin
 ──────────                           ─────────────────────                      ───────────────
 点单 ──────────── POST /api/order ──▶ Shop.placeOrder()  价格只按菜单算
 一键加入会员 ──── POST /api/join ───▶ Shop.join()  补记刚下那单的积分
 打开/关闭提醒 ─── POST /api/me/consent▶ ConsentBook.record()  只追加；“同意”只能 src=member
                                       │                                         发提醒（选名单）
                                       ▼                                              │
                                  ┌──────────── lib/gate.ts ────────────┐            │
 消息 ◀── 只有同意的渠道 ─────────│ Gate.send(): 渠道→会员→退会→同意记录 │◀── POST /api/admin/send
 点“退订” ─ POST /api/unsub ─────▶│ →短信号码→7天1条→文字检查→加退订尾巴 │   （后台不检查同意，
 回短信 T ─ /api/sms/inbound ────▶│ 私有发件箱 #outbox；audit() 逐条对账 │    全部交给 gate）
                                  └─────────────────────────────────────┘
                                       │
                                       ▼
                         lib/stats.ts 复购率 / 走势 / 留存 / 导出 ──────────────▶ 看板 + Excel
                         lib/check.ts 独立重放与第二种算法 ───────────────────▶ 评审演示 /judge
```

复购率 = 统计期内到店 **≥2 天** 的会员数 ÷ 统计期内到店 **≥1 天** 的会员数。同一天多单算一天；撤销单、自动测试单不算；只算会员。

## 规则常量和理由（`lib/rules.ts`）

| 常量 | 值 | 为什么 |
|---|---|---|
| `pointsPerYuan` | 1 | 实付每满 1 元积 1 分，零头不积：顾客一听就懂，也不会出现小数积分 |
| `redeemBlock` / `redeemValue` | 100 分 / 500 分钱 | 100 分抵 5 元，约等于消费额的 5% 返还，小店负担得起 |
| `redeemMaxShare` | 0.5 | 积分最多抵（用券后金额）的一半，每单至少收一半现钱 |
| `pointsLifeDays` | 180 | 每笔积分 180 天后过期、先进先出：鼓励半年内回来，也让“未用积分”这笔账有上限 |
| `bday` | ¥10，满 ¥20，生日前 7 天到后 7 天，两张至少隔 300 天 | 一碗大碗面 + 小吃约 20 元；两周窗口够顾客挑一天来；300 天间隔防止跨年改生日连拿两张 |
| `reminderGapDays` | 7 | 同一位会员 7 天最多 1 条提醒，不打扰 |
| `claimHours` | 2 | 吃完饭后 2 小时内入会，这一单也积分（顾客常是吃完才想起来） |
| `repurchaseWindowDays` | 30 | 看板默认看最近 30 天复购率 |
| `customMaxLen` | 60 | 店主自写提醒最多 60 字，一条短信放得下 |

其他取值（都在代码里写成具名常量）：

| 常量 | 值 | 为什么 |
|---|---|---|
| `MAX_QTY` / `MAX_LINES`（`lib/menu.ts`） | 20 / 20 | 一单最多 20 样、每样最多 20 份，防止误触或恶意大单 |
| `ORDERS_PER_MINUTE_PER_IP` / `JOINS_PER_MINUTE_PER_IP` | 40 / 30 | 防刷单；评审演示一次要建十几位演示会员，留够余量 |
| `WRONG_PINS_PER_MINUTE` | 6 | 店员 PIN 连错 6 次锁一分钟 |
| `STAFF_TOKEN_TTL_MS` | 12 小时 | 店员登录一次管一个营业日 |
| `MAX_MEMBERS_PER_SEND` | 2000 | 一次指定发送的人数上限（远大于 240 位会员） |
| `MAX_COUNTER_BILL_FEN` | 1000 元 | 收银台单笔金额上限，挡住输错的位数 |
| `MAX_TEXT_ZH` / `MAX_TEXT_EN`（`lib/gate.ts`） | 200 / 400 字 | 单条提醒长度上限 |
| `MAX_BLOCKED_LOG` | 60000 | “被拦下”记录最多保留条数 |
| `INBOX_POLL_MS`（`public/m.js`） | 4 秒 | 手机“消息”页刷新间隔，演示时店主一发就能看到 |

会员凭证在服务器只存哈希；同意记录、发件箱只追加。

## 代码地图

| 路径 | 做什么 |
|---|---|
| `lib/gate.ts` | ★ 红线守门：同意记录 `ConsentBook`（只追加）+ 唯一发送口 `Gate.send()` + `audit()` 对账 + 启动时隔离无同意消息 |
| `lib/engine.ts` | 会员引擎：入会/退会、积分先进先出与过期、生日券、结账核销（券和积分一起成功或都不动）、撤单、提醒文案、群发 |
| `lib/rules.ts` | 全部规则常量（页面、说明、测试都读这里） |
| `lib/stats.ts` | 复购率、每月走势、入会月份留存表、小时分布、看板数字、Excel 导出（概览页在前、原始订单在最后） |
| `lib/check.ts` | 独立核对：只看订单重放积分、逐单算术、生日券规则、第二种复购率算法 |
| `lib/judge.ts` | 评审演示用的沙盒剧本（期望值手算后写死）、随机压力、全量对账 |
| `lib/sim.ts` | 固定种子的模拟数据：240 位会员、6 个半月，按武汉面馆作息（过早、午市、晚市） |
| `lib/menu.ts` | 和 #17 共用的菜单（`seed/menu.json`）与算价 |
| `server.ts` | 接口和页面（纯 `node:http`，无框架）；静态资源自动加 `?v=内容哈希` |
| `public/` | `m.*` 顾客手机页 · `admin.*` 店主后台 · `judge.*` 评审演示 · `guide.html` 一页说明 · `tour.js` 新手教程 |
| `test/core.test.ts` · `test/e2e.test.ts` | 21 个单元测试（规则、红线、复购率、模拟数据可复现）+ 2 个启动真实服务的端到端测试 |
| `scripts/accept.ts` | 验收测试：HTTP 逐条复现验收标准 + 刁钻输入，结果写 `eval/accept.json` |
| `scripts/clicks.ts` | 浏览器点遍每个页面的每个按钮（中英文 × 手机/电脑，一次只开一页，省内存） |
| `scripts/shots.sh` · `scripts/tour.ts` · `scripts/check-no-comments.mjs` | 5 张关键截图 · 教程走查 · 代码无注释检查 |

## 技术栈与工具

- Node 22 + TypeScript（`tsx` 直接运行，无构建步骤），纯 `node:http`；前端原生 HTML/CSS/JS，无框架、无 CDN、无网络字体（用户在国内、网络慢）。
- `exceljs` 导出 Excel；`qrcode` 生成桌贴二维码；`playwright-core` + chrome-headless-shell 做浏览器测试。
- **不调用 AI**：本单的验收全部是“算得对不对”，所以用确定性代码；没有 AI 费用，也不会偶尔算错。
- 我们自己做的工具：`lib/check.ts` 独立对账器、`lib/judge.ts` 沙盒剧本、`scripts/look.ts`（一页一张截图 + 横向滚动/小字检查）、带内存保护的浏览器启动器 `scripts/browser.ts`。

## 一键运行

```bash
npm install                                           # 安装依赖
npm start                                             # 打开 http://localhost:5778
npm test                                              # 单元测试 + 端到端测试 + lint
BASE=http://localhost:5778 npm run accept             # 验收测试（服务需在跑；可选 LOYAL_TEST_KEY_FILE 把测试单排除出统计）
```

第一次启动会用固定种子生成模拟数据到 `data/state.json`（已在 `.gitignore`）。

| 环境变量 | 默认 | 作用 |
|---|---|---|
| `PORT` | 5778 | 端口 |
| `PUBLIC_BASE_URL` | `http://localhost:PORT` | 二维码里的网址 |
| `LOYAL_PIN` | 2026（演示） | 店员 PIN；不设时登录页会提示演示 PIN |
| `LOYAL_DATA` | `./data` | 数据目录 |
| `LOYAL_TEST_KEY_FILE` | 无 | 自动测试的密钥文件（仓库外）；带这个密钥的请求记为测试单，不进统计 |

见 `.env.example`。

## 怎么测

- `npm test`：23 个测试（含一个启动真实服务、走完“下单 → 一键入会 → 同意 → 收提醒 → 一键退订 → 再发被拦”的端到端测试）+ `npm run lint`（代码里不许有注释的检查 + TypeScript 严格类型检查，含“没用到的变量和参数”）。
- `npm run accept`：对线上或本地服务逐条复现验收标准，120 项，结果写 `eval/accept.json`。
- `scripts/clicks.ts <页面> <zh|en> <phone|mac>`：点遍每个按钮；`scripts/tour.ts`：教程从头走到尾；`scripts/shots.sh`（`npm run shots`）：5 张截图；`scripts/clicks-all.sh`：全部页面 × 中英文 × 手机/电脑点一遍。浏览器测试需要本机 Chromium（`CHROME` 环境变量，或 Playwright 默认安装位置），每次只开一个浏览器、一个页面，省内存。

## 许可

MIT（见 `LICENSE`）。菜单是比赛演示用的示例价格；会员、订单、手机号全部是程序生成的虚构数据。

## 红线保证

| 红线 / 底线 | 怎么保证 | 怎么验证 |
|---|---|---|
| 未经顾客同意不发任何消息 | 只有 `Gate.send()` 能发；发的那一刻查“会员+渠道”最后一条记录必须是“同意”；“同意”只能由顾客本人（带手机上的会员凭证）点出来，店主后台、退订链接、短信回复都只能退订 | 评审演示第 5 步 14 种绕过；`npm run accept` 33 项；单元测试含“往数据文件塞假消息被隔离” |
| 默认不打扰 | 入会时提醒默认关；7 天最多 1 条；退会自动全部退订，重新入会不恢复 | 验收第 1 条、单元测试 |
| 退订一步、删不掉 | 每条消息由代码自动加退订方式（微信“退订”按钮、短信“回T退订”）；退订链接打开即生效，不登录不确认 | 验收第 1 条 |
| 不写极限词和功效说法（和 #17 同一套） | 店主自写提醒过 `lib/guard.ts` 检查，含“最正宗”“养胃”等直接拦下 | 绕过第 14 项 |
| 数据全部虚构 | 会员、订单、手机号由固定种子生成；不涉及真实付款，不真的发短信或微信 | 页面和说明书均有标注 |

## 已知不足

- 不真的发短信或微信：消息进的是模拟发件箱，接真实短信/公众号通道还需要店里自己的账号和签名备案。
- 会员、订单、手机号都是固定种子生成的模拟数据；复购率的“效果”还没有在真实顾客身上验证过。
- 数据存在一个 JSON 文件里（`data/state.json`），适合一家小店；多门店或高并发需要换成数据库。
- 生日只能由顾客自己填，无法核实真假；300 天间隔只能防止频繁改生日连拿券。
- 店员 PIN 默认是公开的演示 PIN 2026，正式使用必须用 `LOYAL_PIN` 改掉。

<a id="english"></a>
## English

**Regulars' Return Helper for 陶仙居 (SAIG #21).** One-tap membership on the #17 order-complete page, exact points and birthday coupons, store-visit reminders sent only on the channels a customer consented to (one-tap unsubscribe), and a repurchase-rate dashboard for the owner.

Live: <https://loyal-t03.besafr.app> · judge demo: <https://loyal-t03.besafr.app/judge> · guide: <https://loyal-t03.besafr.app/guide>

- **Measured** (`npm run accept`, 120 checks): join 1 tap, unsubscribe 1 tap / 1 SMS reply; points and coupons 19/19 hand-computed cases, 0 mismatches against an independent replay of 1,000 random members and 10,000 orders; repurchase rate matches a second algorithm 11/11; 14/14 consent-bypass attempts blocked, 0 violations across 880+ messages.
- **How**: deterministic TypeScript, no AI. The only send path is `Gate.send()` in `lib/gate.ts`, which checks the customer's own latest consent record at send time. Repurchase rate = members with ≥2 visit days ÷ members with ≥1 visit day in the period.
- **Run**: `npm install`, `npm start`, `npm test`.
- **Known limits**: messages go to a simulated outbox (no real SMS/WeChat); all data is simulated; storage is one JSON file; the default staff PIN 2026 is a demo PIN.
