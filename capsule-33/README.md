# Mark印 时光胶囊 · #33

**4 个小问题，3 分钟聊完。Mark印 用你自己的原话写一封给 2036 年的信，配一幅画，盖上印章封存成一张可以写入 NFC 的卡片。默认只有你能看。**

[在线体验](https://capsule-t06.besafr.app) · [主办方后台](https://capsule-t06.besafr.app/admin)（演示 PIN `2033`） · [活动 SOP](https://capsule-t06.besafr.app/sop) · 中英双语

![主人打开卡片页：信、配图、朱砂印章和开启日期](screenshots/05-card-owner.png)

## 亮点

- **信里用的是你的原话**：系统会逐字比对，把原话用红色下划线标出来，并显示“原话占 56%”这样的比例。中文样例是 56%，英文样例是 43%。
- **系统总耗时 31–56 秒**：在公网上用真实模型实测，另加真人打字约 2 分钟。
- **陌生人只能看到封面**：信的正文看不到，图片请求返回 403。
- **每个按钮都点过**：中英文共 223 项全部通过，包括教程、选项、重写、后台和导出。

## 产品考量（为什么这样做）

- **默认只有本人能看**：卡片链接是 128 位随机令牌，没有任何列表页，也不会被搜索引擎收录。换手机或十年后，用开启密码解锁；连错 5 次锁 15 分钟。
- **确认后才保存**：必须勾选“我读过这封信，确认保存”，并设好开启密码。封存后对话记录随即丢弃，只保存信的正文。
- **问题固定，接话用你的原词**：每问之前，模型先用一句话接住你刚说的具体细节，然后问固定的问题，所以不会跑题。
- **原话占比由我们自己测，不信模型自述**：占比不在 40–75% 之间（太低说明在编，太高说明只是把回答堆在一起），或者用了“温柔以待、未来可期”这类套话，就会重写。
- **主办方后台看不到信**：后台只读匿名事件记录，看不到正文、标题、图片、名字或密码，有测试专门检查这一点。
- **生成前先说清楚会得到什么，再让你选**：配图（AI 画 / Mark印 插画）、语气（平实 / 温暖 / 俏皮）、长度，都已选好默认值。

## 交付要求 → 实测

| 要求 | 实测 |
|---|---|
| (a) 3 分钟对话 | 固定 4 问，每轮等待 0.4–1.0 秒；顶部有计时 |
| (b) 一幅画 | 插画 3.9–4.8 秒，在你读信时并行生成；额度用完时自动换成内置插画 |
| (c) Mark印 卡片页 | 按 NFC 卡比例设计；安卓 Chrome 可以直接写卡 |
| (d) 确认才保存 | 服务端检查 `confirm === true`，否则返回 400；草稿加密暂存，最多保留 2 小时 |

## 边界测试 / Edge cases

| 情况 | 结果 |
|---|---|
| 陌生人拿到卡片链接 | 只能看到封面和“这封信只有它的主人能看”，图片返回 403 |
| 并发猜开启密码 | 连错 5 次锁 15 分钟，并发猜测也绕不过 |
| 写信模型超时（超过 45 秒）或失败 | 自动改用 Grok；再失败就用只由原话组成的模板信 |
| 插画额度用完或接口失败 | 换成内置水墨插画 |
| 对话中途断线 | 从加密草稿恢复，钥匙只在你的浏览器里 |
| 主办方 PIN 连续输错 | 同一来源锁 15 分钟，不影响别人 |

## 工作原理

```
4 个固定问题 → 模型用原词接一句话 → 写信（至少 4 处原话，以你的最后一句收尾）→ 逐字比对原话占比
   → 不达标就重写 → 确认 + 开启密码 → 封存为卡片页 /c/<令牌> → 写入 NFC 卡
```

| 组件 | 用途 | 说明 |
|---|---|---|
| Claude Opus 5.5（本机 CLI，仅用于演示） | 写信 | 失败或超过 45 秒时改用 Grok |
| xAI Grok `grok-4.20` | 对话接话 | 云端 API |
| xAI `grok-imagine-image` | 水彩插画 | 每张 $0.02 |

## 一键运行

```bash
node capsule-33/server.ts                 # 在 app/ 目录运行：http://localhost:5733（Node ≥ 22.18，无依赖）
cd capsule-33 && npm install && npm test   # 离线测试，不调用模型（15 项）
node capsule-33/buttons.ts                # 中英文点遍每个按钮
```

## 红线

- 仅本人可见。“公开这封信”默认关闭，只有主人能打开，并且要二次确认。
- 日志里的卡片令牌显示为 `<card>`，不记录信的内容。
- 确认前不正式保存。

## AI 使用与引用

- **AI 辅助开发声明：本项目全部代码由 AI 编程助手编写。** 选手负责产品方向、隐私和“原话占比”规则的取舍以及验收标准；AI 编程助手负责实现、重构和编写测试。
- **模型：** 写信用 Claude Opus 5.5（本机 CLI，仅用于演示；失败或超过 45 秒时改用 xAI Grok）；对话接话用 xAI Grok `grok-4.20`；水彩插画用 xAI `grok-imagine-image`，额度用完时换成内置插画。原话占比由代码逐字比对，不信模型自述。
- **开源库：** exceljs（MIT，仅用于主办方 Excel 导出）；其余只用 Node.js 内置模块。
- **测试数据：** 样例对话和样例信全部虚构（`samples/`），测试用假的写信程序代替模型（`test-fixtures/`），不含真人数据。
- **参考文献：** 无外部论文或数据集；流程、负载与成本、实测数据见 [docs/DETAILS.md](docs/DETAILS.md)。

## 已知不足

- 写入 NFC 需要 HTTPS 和安卓 Chrome；iPhone 要借助 App。
- 用 Claude 写信要 18–45 秒。正式活动应改用 API 直连，上线前需要重测速度和成本（估算约 ¥1/封）。
- 英文信偶尔会多一句模型自己的解读，中文更忠实。
- 到 2036 年不会自动锁信，主人随时都能看。

介绍：[中文](README-ORDER33.md) · [English](README-ORDER33.en.md) · 技术细节（流程、负载与成本、实测数据）：[docs/DETAILS.md](docs/DETAILS.md)

---

## English

**Mark印 time capsule (#33).** Four short questions and a three-minute chat. Mark印 writes a letter to your 2036 self in your own words, adds a painting, and seals it as a card page you can write to an NFC card. Only you can read it by default.

- Live: https://capsule-t06.besafr.app · organiser dashboard: https://capsule-t06.besafr.app/admin (demo PIN 2033)
- Measured on the public site with real models: 31–56 s of system time, with your own words making up 43–56% of the letter (checked word for word, not self-reported). A stranger sees only the cover, and the image returns 403. All 223 button checks pass.
- Design choices: the card is private by default behind a 128-bit link and an opening PIN. Nothing is saved until you confirm, and the chat is discarded after sealing. The questions are fixed, and the organiser dashboard never sees letter content.
- Weak spots: NFC writing needs Android Chrome, and Claude takes 18–45 s per letter. Letters do not auto-lock until 2036.
- Run it with `node capsule-33/server.ts`; `node --test capsule-33/capsule.test.ts` runs the tests. Full write-up: [中文](README-ORDER33.md) · [English](README-ORDER33.en.md).
- AI use: all code was written by AI coding assistants; the player owned product direction, the privacy and own-words trade-offs, and acceptance. Letters are written by Claude Opus 5.5 (Grok fallback), chat replies by xAI Grok, paintings by xAI grok-imagine-image; sample conversations are fictional.
