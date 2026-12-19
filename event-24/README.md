# 文化活动策划和报名助手

输入一个活动主题，几秒钟出策划案、宣传文案和能直接印的 A3 海报，并同时生成报名表。到点自动发提醒；活动结束后出一页小结。报名信息只用于这一场活动。

**▶ 在线试用：** https://event-t04.besafr.app（主办方演示 PIN `2026`） · [样例报名页](https://event-t04.besafr.app/s/lhp-walk) · [完整样例](samples/README.md) · 验收清单：输入 PIN 后点右下角“评审演示”
SAIG 2026 订单 #24 · 发单方：江岸区墨以文化 · 报名人全部虚构

![首页](docs/shots/1-home.png)

## 亮点

- **策划案能照着办。** 流程精确到分钟、首尾相接，每个环节都有负责人，人手和物料按人数算，预算逐项相加。9 项可执行性检查由程序算，不靠 AI 自评。
- **提醒真的按时发。** 服务器每 15 秒跑一次调度器，活动前 24 小时、前 2 小时各提醒一次，每条只发一次。满额自动候补，有人取消就自动递补。
- **海报拿去就能印。** A3，四边各留 3 mm 出血，CMYK。生成后重新渲染并解码二维码，确认扫出来就是报名页。
- **讲解内容有出处。** 样例路线的 9 条史实全部来自政府和博物馆的公开网页，复用 #23 的资料库。
- **AI 只管措辞。** 改写的文案必须通过广告法禁用词检查，每个数字都要在策划案里出现过，否则退回模板。

## 产品考量（为什么这样做）

- **报名只收称呼、手机号、人数三项**：办一场活动用不着更多信息。
- **没有导出按钮，主办方只看到打码数据**（王*、138****1234）：报名人的信息不会被拿去做别的事。
- **结束 72 小时后自动删除**：留出发感谢短信、收反馈、出小结的时间，然后立刻删掉。
- **每次报名至多 3 人**：防止一个人占满名额。
- **提醒放在前 24 小时、前 2 小时和结束后 1 小时**：分别用来确认能不能来、提醒出门、趁热收反馈。
- **评审可以用“模拟时间”快进**：亲眼看着提醒依次发出，不用等一天。

## 验收标准 → 实测

| 验收标准 | 分 | 实测 |
|---|---|---|
| 策划案可执行 | 35 | 样例 9/9 项检查通过；预算 7 项相加 ¥4446 = 合计；故意给 80 人 ¥1000 预算，指出超支 ¥3475 |
| 报名和提醒跑通 | 30 | 30 人满额、3 组候补、1 组取消后自动递补；24 小时、2 小时、感谢短信各 23/23，每条只发一次（[发送记录](samples/reminder-log.md)） |
| 海报可用 | 20 | 8/8：尺寸和出血正确，0 白边，最小字号 14 pt，对比度 ≥ 6.58:1，二维码解码正确 |
| 说明完整 | 15 | 本 README + 页面内说明 + 每个数字的悬停解释 + 10 个样例文件；53 项测试通过 |
| 红线：报名信息只用于本活动 | 碰了 0 分 | 不带 PIN 调 21 个后台接口全部 401；导出探测全部 404；删除后个人信息 0 条 |

## 怎么工作

```
主题、日期、人数 → 策划案（流程、人手、物料、预算、倒排期）→ 9 项检查
                 ├→ 文案（模板 + AI 润色，过禁用词和数字检查）
                 ├→ A3 海报 PDF → 渲染复核、解码二维码
                 └→ 报名页 → 名额 / 候补 / 签到 → 调度器每 15 秒：发提醒、到期删除 → 一页小结
```

## 代码地图与技术栈

Node ≥ 20，原生 `http`，不加载任何外部资源；pdf-lib 画海报和 PDF，poppler 渲染复核，xAI Grok 只润色文案。`lib/plan.mjs` 出策划案，`lib/signup.mjs` 管报名，`lib/reminders.mjs` 管提醒，`lib/privacy.mjs` 管删除。完整代码地图、每个规则数字的理由见 [docs/DETAILS.md](docs/DETAILS.md)。

## 一键运行

```bash
npm install && npm start     # http://127.0.0.1:5808，PIN 2026；需要中文字体和 poppler，不需要 AI 密钥
npm test                     # 53 项测试
```

## 红线：报名信息只用于本活动

| 措施 | 验证 |
|---|---|
| 后台要 PIN 会话；连错 10 次锁 10 分钟 | 21 个后台接口不带会话都是 401 |
| 没有导出按钮和导出接口 | 测试扫描所有路由；5 个导出地址都是 404 |
| 报名表写明用途和删除时间，必须勾选同意 | 不勾选提交返回 400 |
| 结束 72 小时后自动删除 | 删除后个人信息 0 条，只留统计数字 |

## AI 使用与引用

- **AI 辅助开发声明：本项目全部代码由 AI 编程助手编写。** 选手负责产品方向（报名只收三项、没有导出、72 小时自动删除、模拟时间快进看提醒）、需求取舍、验收和测试标准；AI 编程助手负责实现、重构和编写测试。
- **运行时模型：** xAI Grok（`grok-4.20-0309-non-reasoning`）只润色导语和朋友圈文案；结果必须通过广告法禁用词检查、每个数字都要在策划案里出现过，否则退回模板。样例的回答缓存在 `content/llm-cache.json`，不设密钥也能完整运行。策划案、预算、提醒、海报复核和删除全部是确定性代码。
- **资料来源：** 样例路线 5 个讲解点、9 条史实摘自武汉市政府、江岸区政府、人民网等公开网页（原网址逐条写在 `content/jiangan-stops.json`，复用订单 #23 的资料库）。
- **开源依赖：** Node.js、pdf-lib、fontkit、qrcode、jsQR、pngjs（MIT）；poppler（GPL，仅作为系统命令调用）；思源黑体 / Noto Sans CJK（OFL）。
- **参考：** 文案禁用词表参照《广告法》对绝对化用语的限制；海报对比度参照 WCAG 2.1 AA（4.5:1）；物料单价为 2026 年武汉市场估算价。报名人和手机号全部虚构。

## 已知不足

- 短信通道是模拟的，没有接真实短信服务商。
- 物料单价是 2026 年武汉市场估算价，要按实际报价修改。
- 内置库以外的主题只能套最接近的活动形式，需要主办方再细调。

## English

**Culture event planner and sign-up.** Type an event theme and get a run-of-show plan, promo copy, a print-ready A3 poster and a sign-up form. Reminders go out on time, and a one-page wrap-up follows the event.

- **Live:** https://event-t04.besafr.app (organiser PIN `2026`; judge demo at the bottom right)
- The plan passes 9/9 rule-based checks: a contiguous timeline, an owner for every task and a budget that adds up exactly. Overspending is flagged.
- A scheduler runs every 15 s. Each of the 24 h, 2 h and thank-you messages went to 23/23 guests exactly once, with waitlist promotion.
- The poster is A3 with a 3 mm bleed. Its QR code is decoded from a render of the print PDF to confirm the sign-up link.
- Red line: sign-up data serves this one event only. There is no export, the organiser sees masked data, and personal data is deleted 72 h after the event.
- Run it with `npm install && npm start`, then `npm test`. Details: [docs/DETAILS.md](docs/DETAILS.md).
