# 文化活动策划和报名助手 · 技术细节 / Technical details

[← 返回 README / Back to README](../README.md)

## 亮点详解

- **策划案能直接照着办**：流程精确到分钟、首尾相接；每个环节和任务都有负责人；人手、物料按人数比例算；预算逐项相加、含 10% 应急金；倒排期从活动前 21 天排到活动后；有风险预案和雨天预案。9 项**可执行性检查**由程序计算，不靠 AI 自评，超预算、时间太赶会直接指出。
- **提醒真的会按时发**：服务器每 15 秒跑一次调度器，到点的提醒自动发出（演示用模拟短信通道），每条只发一次；满额自动候补、取消自动递补并通知。评审可以用「模拟时间」快进，亲眼看 24 小时、2 小时、感谢短信依次发出。
- **海报拿去就能印**：A3（297 × 420 mm）+ 四边 3 mm 出血的印刷 PDF，CMYK 颜色；版式、字体、建筑剪影全部由代码绘制。生成后**重新渲染并解码二维码**，确认扫出来就是报名页。
- **讲解内容有出处**：江岸样例路线的 5 个讲解点、9 条史实全部来自政府和博物馆公开网页，摘录逐字核对过（复用订单 #23 的资料库），每条都附原网址。
- **AI 只管措辞**：Grok 只改写导语和朋友圈文案；改写结果必须通过广告法禁用词检查，且**每个数字都要在策划案里出现过**，否则自动退回模板。样例的 AI 回答已缓存，断网也能演示。
- **红线守得住**：没有导出按钮也没有导出接口；主办方后台只看到打码的姓名和手机号；不勾选「仅用于本次活动」交不了报名表；活动结束 72 小时后自动删除。

## 评分标准 → 代码/测试（实测结果）

| 验收标准 | 分值 | 怎么做到的（代码） | 实测结果 |
|---|---|---|---|
| 策划案可执行 | 35 | `lib/plan.mjs` 按活动形式排流程、分工、物料、预算、倒排期、风险；`lib/plan-checks.mjs` 8 项检查；`lib/plan-pdf.mjs` 出 PDF | 样例 **9/9** 通过；流程 9 个环节 0 处重叠，14:00–17:40 结束时间合理；预算 7 项（物料 15 行合为 1 项）相加 ¥4446 = 合计，预算 ¥6000 内（已给场地，不收场地费）；人数 5–200 全区间预算加总都精确（测试 `plan.test.mjs`）；故意给 80 人 ¥1000 预算 → 指出超支 ¥3475；离活动只剩 3 天 → 提示准备任务已过期；20:00 开始 → 提示「建议开始时间不晚于 17:50」；自由主题「冬至」→ 冬至搓汤圆工作坊、糯米粉材料包、21:30 前结束 |
| 报名和提醒跑通 | 30 | `lib/signup.mjs` 报名/候补/取消/签到；`lib/reminders.mjs` 排程与发送；`server.mjs` 每 15 秒调度；`lib/events.mjs` 模拟时间 | 样例全流程：30 人满额、3 组候补、1 组取消后自动递补；24 小时提醒 23/23、2 小时提醒 23/23、感谢 23/23，**每条只发一次**（再快进发出 0 条）；晚报名的人跳过已过时的 24 小时提醒；见 [samples/reminder-log.md](../samples/reminder-log.md) |
| 海报可用 | 20 | `lib/poster.mjs` 绘制；`lib/poster-check.mjs` 独立复核 | **8/8**：成品 297 × 420 mm、四边出血 3 mm；最外圈 17178 个像素 0 白边；19/19 个元素离裁切线 ≥ 10 mm；最小字号 14 pt；最低对比度 6.58:1；二维码从 100 dpi 渲染图解码 = `https://event-t04.besafr.app/s/lhp-walk`；PDF 读回 8 项关键信息齐全；0 个广告法禁用词 |
| 说明完整 | 15 | 本 README、页面内「说明」、每个数字的悬停解释、[完整样例](../samples/README.md) | 样例 10 个文件齐全；小结中英文各 **1 页**；53 项自动化测试全部通过 |
| 红线：报名信息只用于本活动 | 碰了 0 分 | `lib/auth.mjs` 主办方 PIN + 会话；`lib/privacy.mjs`、`lib/masking.mjs`、`server.mjs` 无导出路由 | 不带 PIN 调用 21 个后台接口全部 **401**（列表、读取、删除、签到、清除……）；错 PIN 403，连错 10 次 429；参与者只能凭自己的确认码查自己的报名，重复报名不回显任何信息；导出探测地址全部 404；后台手机号 100% 打码；不勾选同意提交 → 400；删除时间一到个人信息 → 0 条；新活动不带旧报名人 |

页面右下角「评审演示」按钮把以上每一行当场重跑一遍并给出数字。

## 工作原理

```mermaid
flowchart LR
  A[输入主题 日期 人数] --> B[plan.mjs<br>按形式排流程/人手/物料/预算]
  B --> C[plan-checks.mjs<br>9 项可执行性检查]
  B --> D[copy.mjs<br>模板文案 + Grok 润色<br>禁用词/数字来源检查]
  B --> E[poster.mjs<br>A3+3mm 出血 PDF]
  E --> F[poster-check.mjs<br>渲染 量尺寸 解码二维码]
  B --> G[报名页 /s/slug]
  G --> H[signup.mjs<br>名额 候补 递补 签到]
  H --> I[reminders.mjs<br>T-24h T-2h 结束+1h]
  J[调度器 每 15 秒] --> I
  J --> K[privacy.mjs<br>结束 72h 自动删除]
  H --> L[summary.mjs<br>一页小结 PDF]
```

- **一个活动 = 一个 JSON 对象**（`data/events.json`，原子写入），包含策划案、文案、报名、提醒队列、发送记录、反馈和实际花费。
- **时间都按北京时间算**（`lib/china-time.mjs`），服务器在哪个时区都一样。
- **模拟时间**只改这一个活动的时钟偏移量；快进时，调度器按预定时间补发这段时间里到点的提醒，所以发送记录和真实运行时一样，只是多一个「模拟时间」标记。
- **海报预览就是印刷 PDF 渲染出来的图**（poppler `pdftoppm`），所见即所印。

## 规则里的数字和理由

| 数字 | 用在哪 | 为什么 |
|---|---|---|
| 每 10 位参与者 1 位带队 | 漫步的讲解员 + 安全员 | 街区步行要有队首和队尾，过马路时一人最多照看 10 人 |
| 每 15 人 1 位工作坊带领 | 手作环节 | 一人巡回指导 2–3 桌（每桌 6 人） |
| 每 40 人 1 个签到岗 | 签到台 | 20 分钟签到时间，每人约 30 秒 |
| 物料 +10%、雨披 50% | 物料清单 | 画坏可以换；多数人自带伞 |
| 应急备用金 10% | 预算 | 小型活动常用比例 |
| 单价 | `lib/plan-library.mjs` | 2026 年武汉市场参考价（估算），可以按实际报价改 |
| 报名截止：前一天 20:00 | 倒排期 | 留一晚打印签到表 |
| 报名窗口 ≥ 3 天 | 检查项 | 少于 3 天宣传来不及，给「注意」 |
| 雨天预案：提前 26 小时决定 | 倒排期、提醒 | 比 24 小时提醒早 2 小时，决定能写进提醒里 |
| 提醒：前 24 小时、前 2 小时、结束后 1 小时 | 提醒计划 | 前一天确认能不能来、出门前提醒、趁热收反馈 |
| 调度器每 15 秒 | `SCHEDULER_TICK_MS` | 「准时」= 预定时间 15 秒内发出 |
| 签到：开始前 3 小时开放 | `signup.mjs` | 布场期间就能提前签到 |
| 每次最多 3 人 | 报名表 | 防止一人占满名额 |
| 结束不晚于 21:30、不早于 8:00 开始 | 检查项 | 参与者能赶上公交地铁回家 |
| 删除：结束后 72 小时 | `RETENTION_HOURS` | 留出发感谢短信、收反馈、出小结的时间，然后立刻删 |
| 海报：安全区 10 mm、最小字号 14 pt、对比度 ≥ 4.5:1、二维码 ≥ 25 mm 且每格 ≥ 0.5 mm | `poster-check.mjs` | 裁切偏差不切到字；A3 张贴 1.5 米外可读；WCAG AA；手机在 1 米内能扫 |
| 文案：短信 70 字、朋友圈 140 字 | `copy.mjs` | 一条短信的长度；朋友圈不折叠 |

## 代码地图

```
server.mjs              薄路由层：静态文件 + JSON 接口 + 每 15 秒的调度器
lib/plan.mjs            主题 → 策划案（流程、分工、物料、预算、倒排期、风险、雨天预案、路线）
lib/plan-library.mjs    活动形式、节令主题库（冬至、中秋、春节……）、角色、单价、比例等常量
lib/auth.mjs            主办方 PIN、会话 cookie、错误次数锁定
lib/plan-checks.mjs     9 项可执行性检查
lib/plan-pdf.mjs        策划案 PDF（中/英）
lib/copy.mjs            文案模板、广告法禁用词、数字来源检查、Grok 润色 + 缓存
lib/llm.mjs             xAI 接口（密钥只从环境变量或仓库外的文件读取）
lib/poster.mjs          A3 + 3 mm 出血海报（pdf-lib 绘制、CMYK、二维码）
lib/poster-check.mjs    海报复核：量盒子、渲染查白边、安全区、字号、对比度、解码二维码、读回文字
lib/signup.mjs          报名校验、名额、候补、取消递补、签到、打码视图
lib/reminders.mjs       提醒排程、到点发送、只发一次
lib/messages.mjs        7 种短信模板（中/英）
lib/privacy.mjs         红线声明、自动/手动删除
lib/stats.mjs           统计（删除后保留的只有这些数字）
lib/summary.mjs         一页小结（数据 + PDF）
lib/events.mjs          活动对象、模拟时间、快照
lib/sample-event.mjs    样例活动和虚构报名人
lib/pdf-doc.mjs         A4 文档排版（表格、色块、柱状图）
lib/pdf-text.mjs        中英文换行、CMYK、对比度
lib/fonts.mjs           找系统中文字体并嵌入子集
lib/pdf-render.mjs      调用 poppler 渲染 PNG、读回文字
content/jiangan-stops.json   5 个讲解点、9 条有出处的史实（来自订单 #23）
content/llm-cache.json       样例的 AI 回答缓存
public/                 页面：app.js（路由）、tabs-make.js（策划/文案/海报）、tabs-run.js（报名提醒/小结）、
                        signup-page.js（报名页）、judge.js（评审演示）、tour.js（演示教程）、admin.js、i18n.js
scripts/make-sample.mjs 生成 samples/ 全套样例
scripts/check-code.mjs  代码规则检查（不许注释、lib/public 不许 console、不许空 catch、只用 ===）
test/                   53 项测试（node:test），含一个启动真服务器的端到端测试
samples/                完整样例
```

## 技术栈与工具

- Node.js ≥ 20，原生 `http`，不用框架；前端是原生 ES 模块，**不加载任何外部资源**（无 CDN、无网络字体）。
- [pdf-lib](https://github.com/Hopding/pdf-lib) + [fontkit](https://github.com/foliojs/fontkit)：画海报、策划案、小结；嵌入系统里的思源黑体（Noto Sans CJK SC）子集。
- [qrcode](https://github.com/soldair/node-qrcode) 生成二维码；[jsQR](https://github.com/cozmo/jsQR) + [pngjs](https://github.com/pngjs/pngjs) 在复核时解码二维码。
- poppler（`pdftoppm`、`pdftotext`）：渲染预览、读回 PDF 文字。
- xAI Grok（`grok-4.20-0309-non-reasoning`）：只用来润色文案，答案缓存在 `content/llm-cache.json`。
- 自己做的工具：`scripts/check-code.mjs`（代码规则）、`lib/poster-check.mjs`（海报印前复核）、`scripts/make-sample.mjs`（一键生成样例）、评审演示面板。
- 订单 #29 的印刷思路（出血、盒子、字体子集）和订单 #23 的江岸老建筑资料库。

## 一键运行

```bash
npm install
npm start        # 打开 http://127.0.0.1:5808，输入主办方 PIN（演示：2026）
npm test         # 53 项测试
```

- 需要系统里有中文字体（Linux：`fonts-noto-cjk`；macOS 自带）和 poppler（`poppler-utils` / `brew install poppler`）。
- AI 润色可选：设 `XAI_TOKEN_FILE`（指向仓库外的密钥文件）或 `XAI_API_KEY`。不设也能完整运行，文案用模板。环境变量见 `.env.example`。
- `npm test`：53 项测试；`npm run lint`：代码规则；`npm run sample`：重新生成 `samples/`。

## 红线保证：报名信息只用于本活动

| 怎么保证 | 在哪 | 怎么验证 |
|---|---|---|
| 主办方后台要 PIN（演示 PIN 2026，可用 `ORGANISER_PIN` 改），HttpOnly 会话 cookie；不带会话所有后台接口返回 401；错 PIN 连错 10 次锁 10 分钟 | `lib/auth.mjs`、`server.mjs` `requireOrganiser` | 测试逐个调用 21 个后台接口都是 401；评审演示红线一步当场显示 |
| 公开报名页只有活动时间、地点和报名表；参与者只能凭自己的确认码看自己的报名；同一手机号重复报名不回显任何信息；乱试确认码 10 次锁 10 分钟 | `server.mjs` `publicRoute`、`findOwnBooking` | 测试 |
| 报名表写明用途和删除时间，必须勾选才能提交（服务器也校验） | `public/signup-page.js`、`lib/signup.mjs` `validateRegistration` | 测试：不勾选 → 400，`field: hasConsent` |
| 只收称呼、手机号、人数三项 | `lib/signup.mjs` | 代码里没有其他字段 |
| 没有导出按钮、没有导出接口 | `server.mjs` | 测试扫描所有路由名；5 个导出地址探测都是 404 |
| 主办方只看到打码数据（王*、138****1234），发送记录里的名字也打码 | `lib/masking.mjs`、`server.mjs` `organiserJson` | 测试：快照里找不到完整手机号 |
| 活动结束 72 小时后自动删除（调度器每 15 秒检查），也可以随时手动删除 | `lib/privacy.mjs` | 测试：删除后个人信息 0 条，统计数字还在，再报名返回 410 |
| 新活动不会带上旧活动的报名人 | `lib/events.mjs` | 测试 |
| 反馈匿名，不关联报名人 | `lib/events.mjs` `addFeedback` | 只存星级和一句话 |

演示里的姓名和手机号全部是虚构的；短信通道是模拟的，内容与真实发送一致。

## English (full)

**What it does.** Type an event theme and get a run-of-show plan, promo copy (WeChat, social, SMS) and an A3 print poster with 3 mm bleed, plus a sign-up form. A server-side scheduler sends reminders 24 h and 2 h before the event and a thank-you with a feedback link afterwards; a one-page wrap-up PDF is produced after the event. Sign-up data is used for that one event only: no export exists, the organiser sees masked data, and everything personal is deleted 72 hours after the event.

**Rubric → measured results.** Plan executable (35): the sample passes 9/9 rule-based checks (contiguous timeline, sensible hours, owners, staff ratios, materials, budget that adds up exactly, prep schedule, rain plan, sign-up window); a planted ¥1000 budget for 80 people is flagged as ¥3475 over; a free theme like 冬至 becomes a tangyuan workshop ending by 21:30. Sign-up & reminders (30): in the sample 23/23 confirmed bookings got each of the 24-hour, 2-hour and thank-you messages exactly once, with waitlist and automatic promotion. Poster usable (20): 8/8 checks, including a QR code decoded from a 100 dpi render that equals the sign-up URL, zero white pixels in the bleed, 14 pt minimum type and 6.58:1 minimum contrast. Write-up (15): this README, an in-app guide, hover explanations for every number, 10 sample files, 53 passing tests. Red line: the organiser side needs a PIN session (demo PIN 2026); all 21 organiser endpoints return 401 without it; guests only see their own booking by code; every export probe returns 404, 100% masking, deletion leaves 0 personal records.

**How it works.** Deterministic code builds the plan, budget, reminders and deletion; Grok only rewords two pieces of copy and is rejected if it adds a number that is not in the plan or uses a banned superlative. A simulated clock per event lets judges fast-forward to watch reminders go out. The poster preview is rendered from the print PDF itself.

**Judge demo:** https://event-t04.besafr.app (enter demo PIN 2026, then the 评审演示 button reruns every rubric line live).

**Run.** `npm install && npm start`, then open http://127.0.0.1:5808 and enter the organiser PIN (demo: 2026). Needs a CJK system font and poppler. Optional AI: `XAI_TOKEN_FILE` or `XAI_API_KEY`. `npm test` runs 53 tests, `npm run lint` checks the code rules, `npm run sample` rebuilds `samples/`.

**Known weak spots.** The SMS channel is simulated (no real SMS provider); unit prices are 2026 Wuhan estimates; posters need a CJK font and poppler; free themes outside the built-in library map to the closest format; data lives in one JSON file, fine for a single organiser.

MIT licence. All people and phone numbers in the demo are fictional.
