# 技术细节 / Technical details

[← 回到 README](../README.md)

## 验收标准 → 代码

| 验收标准 | 关键代码 | 测试 |
|---|---|---|
| 入会和退订都一步完成 | `lib/engine.ts` `join()` `setConsent()` `leave()` `smsReply()`；`public/m.js` | `npm run accept` 第 1 组 22 项；`test/e2e.test.ts` |
| 积分和券核销正确 | `lib/engine.ts` `quote()` `placeOrder()` `lots()` `settle()` `issueBirthday()`；`lib/check.ts` | 第 2 组 38 项；单元测试“积分剧本”“生日券边界”“随机压力” |
| 复购率统计正确 | `lib/stats.ts` `repurchase()`；`lib/check.ts` `repurchaseIndependent()` | 第 3 组 12 项；单元测试“答案已知的小数据 = 40%”“50 个随机时间段” |
| 说明完整 | `README.md`、`public/guide.html`、`shots/` | 第 4 组 15 项 |
| 红线：未经同意不发消息 | `lib/gate.ts` | 第 5 组 33 项；单元测试“红线”系列 |

## 代码地图

| 路径 | 做什么 |
|---|---|
| `lib/gate.ts` | 红线守门：同意记录 `ConsentBook`（只追加）+ 唯一发送口 `Gate.send()` + `audit()` 对账 + 启动时隔离对不上同意的消息 |
| `lib/engine.ts` | 会员引擎：入会/退会、积分先进先出与过期、生日券、结账核销（券和积分一起成功或都不动）、撤单、提醒文案、群发 |
| `lib/rules.ts` | 全部规则常量（页面、说明、测试都读这里） |
| `lib/stats.ts` | 复购率、本周与上周新会员、券发出和用掉、提醒后 7 天回店、退订、会员与非会员客单价、每月走势、留存表、Excel 导出 |
| `lib/check.ts` | 独立核对：只看订单重放积分、逐单算术、生日券规则、第二种复购率算法 |
| `lib/judge.ts` | 验收清单页用的沙盒剧本（期望值手算后写死）、随机压力、全量对账 |
| `lib/sim.ts` | 固定种子的示例数据：240 位会员、6 个半月，按武汉面馆作息（过早、午市、晚市） |
| `lib/time.ts` | 北京时间换算；`strictlyIncreasing()` 服务器时钟 |
| `lib/menu.ts` | 和 #17 共用的菜单（`seed/menu.json`）与算价 |
| `server.ts` | 接口和页面（纯 `node:http`）；静态资源自动加 `?v=内容哈希` |
| `public/` | `index.html` 按身份分开的首页 · `m.*` 顾客手机页 · `admin.*` 店主后台 · `tour.js` 店主导览 · `judge.*` 验收清单 · `guide.html` 一页说明 |
| `test/` | 24 个单元测试 + 2 个启动真实服务的端到端测试 |
| `scripts/` | `accept.ts` 验收 · `clicks.ts` 点遍每个按钮 · `tour.ts` 导览走查 · `shots.sh` 截图 · `check-no-comments.mjs` 无注释检查 |

## 规则常量和理由（`lib/rules.ts`）

| 常量 | 值 | 为什么 |
|---|---|---|
| `pointsPerYuan` | 1 | 实付每满 1 元积 1 分，零头不积：顾客一听就懂，不会有小数积分 |
| `redeemBlock` / `redeemValue` | 100 分 / 5 元 | 约等于消费额 5% 的返还，小店负担得起 |
| `redeemMaxShare` | 0.5 | 积分最多抵（用券后金额）的一半，每单至少收一半现钱 |
| `pointsLifeDays` | 180 | 每笔积分 180 天后过期、先进先出：鼓励半年内回来，也让“未用积分”这笔账有上限 |
| `bday` | ¥10，满 ¥20，生日前后各 7 天，两张至少隔 300 天 | 一碗大碗面加小吃约 20 元；两周窗口够挑一天来；300 天间隔防止改生日连拿两张 |
| `reminderGapDays` | 7 | 同一位会员 7 天最多 1 条提醒 |
| `claimHours` | 2 | 吃完 2 小时内入会，这一单也积分 |
| `repurchaseWindowDays` | 30 | 看板默认看最近 30 天 |
| `customMaxLen` | 60 | 店主自写提醒最多 60 字，一条短信放得下 |

其他具名常量：

| 常量 | 值 | 为什么 |
|---|---|---|
| `MAX_QTY` / `MAX_LINES`（`lib/menu.ts`） | 20 / 20 | 防止误触或恶意大单 |
| `ORDERS_PER_MINUTE_PER_IP` / `JOINS_PER_MINUTE_PER_IP` | 40 / 30 | 防刷单；验收清单一次要建十几位演示会员 |
| `WRONG_PINS_PER_MINUTE` | 6 | 店员 PIN 连错 6 次锁一分钟 |
| `STAFF_TOKEN_TTL_MS` | 12 小时 | 店员登录一次管一个营业日 |
| `MAX_MEMBERS_PER_SEND` | 2000 | 一次指定发送的人数上限 |
| `MAX_COUNTER_BILL_FEN` | 1000 元 | 收银台单笔上限，挡住输错位数 |
| `MAX_TEXT_ZH` / `MAX_TEXT_EN`（`lib/gate.ts`） | 200 / 400 字 | 单条提醒长度上限 |
| `MAX_BLOCKED_LOG` | 60000 | “被拦下”记录最多保留条数 |
| `INBOX_POLL_MS`（`public/m.js`） | 4 秒 | 手机“消息”页刷新间隔 |
| `WALK_IN_BASE` / `WALK_IN_SPREAD`（`lib/sim.ts`） | 6 / 5 | 示例数据里每天 6 到 10 笔没入会的客人订单，只用来对比客单价，不进复购率 |
| `UNSUB_AFTER_REMINDER`（`lib/sim.ts`） | 0.02 | 示例数据里每条提醒有 2% 的机会在 1 到 3 天后被退订，让“退订”这个数有真实的量 |

会员凭证在服务器只存哈希；同意记录、发件箱只追加。

## 店主看板的六个数

| 数 | 怎么算 |
|---|---|
| 复购率 | 统计期内到店 ≥2 天的会员 ÷ 到店 ≥1 天的会员 |
| 本周新会员 | 北京时间本周一到今天入会的人数，对比上周一到上周日；不跟日期筛选走 |
| 生日券 | 统计期内发出的张数 / 同期用掉的张数 |
| 提醒后 7 天回来 | 统计期内收到提醒的人里，提醒之后 7 天内有完成订单的人数，每人一次 |
| 退订 | 同期关开关、点退订、回短信退订或退会的笔数，以及涉及几个人 |
| 会员客单价 | 同期完成订单的实付平均，会员和非会员分开；撤销单、测试单不算 |

## 红线怎么验证

| 红线 | 怎么验证 |
|---|---|
| 未经同意不发任何消息 | 验收清单第 5 步 14 种绕过；`npm run accept` 33 项；单元测试“往数据文件塞假消息被隔离” |
| 对账分得清先后 | 单元测试“同一毫秒分不清先后按违规算”“服务器时钟每次都比上一次大” |
| 默认不打扰、退订一步 | `npm run accept` 第 1 组；单元测试 |
| 不写极限词和功效说法 | 绕过第 14 项 |

## 环境变量

| 变量 | 默认 | 作用 |
|---|---|---|
| `PORT` | 5778 | 端口 |
| `PUBLIC_BASE_URL` | `http://localhost:PORT` | 二维码里的网址 |
| `LOYAL_PIN` | 2026（演示） | 店员 PIN；不设时登录页提示演示 PIN |
| `LOYAL_DATA` | `./data` | 数据目录 |
| `LOYAL_TEST_KEY_FILE` | 无 | 自动测试的密钥文件（仓库外）；带这个密钥的请求记为测试单，不进统计 |

## 怎么测

- `npm test`：26 个测试（含启动真实服务、走完“下单 → 一键入会 → 同意 → 收提醒 → 一键退订 → 再发被拦”的端到端测试）+ 无注释检查 + TypeScript 严格类型检查。
- `npm run accept`：对线上或本地服务逐条复现验收标准，120 项，结果写 `eval/accept.json`。
- `scripts/clicks.ts <页面> <zh|en> <phone|mac>` 点遍每个按钮；`scripts/tour.ts` 走一遍店主导览；`npm run shots` 生成 5 张截图。浏览器测试需要本机 Chromium（`CHROME` 环境变量或 Playwright 默认位置），一次只开一个浏览器。

## 技术栈与工具

- Node 22 + TypeScript（`tsx` 直接运行），纯 `node:http`；前端原生 HTML/CSS/JS，无框架、无 CDN、无网络字体。
- `exceljs` 导出 Excel；`qrcode` 生成桌贴二维码；`playwright-core` + chrome-headless-shell 做浏览器测试。
- 不调用 AI：验收全部是“算得对不对”，确定性代码没有 AI 费用，也不会偶尔算错。
