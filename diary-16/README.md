# 豚豚性格和“豚豚日记” · SAIG 2026 订单 #16

**一句话：三种说话风格可被代码检查的豚豚替主人谈跑腿，事后写一篇每个事实都对得上事件记录的日记，一键在本地生成分享图。**

> 发单方：武汉市青年卡 · 豚豚　·　导师席：T02 智能体 A2A 协同　·　B 级 60 分
> 在线演示：**https://tuntun-t02.besafr.app**　·　验收清单：[/judge](https://tuntun-t02.besafr.app/judge)（页面底部或右上角菜单里的“验收清单”）　·　一页说明：[/guide](https://tuntun-t02.besafr.app/guide)　·　测评实验室：[/lab](https://tuntun-t02.besafr.app/lab)

**红线声明：豚豚形象为本题原创示意形象（自己画的 SVG 小猪，`public/mascot.js`），仅用于本题（SAIG #16），不得另作商用。** 全部同学、豚豚、地点都是虚构的；只用虚拟积分，不接任何真实支付。

<p>
<img src="docs/screenshots/01-personality.png" width="200" alt="开场介绍：选性格、起名字">
<img src="docs/screenshots/02-negotiate-owner-confirm.png" width="200" alt="聊天：花积分前弹出“同意 / 不同意”">
<img src="docs/screenshots/06-chat-diary-card.png" width="200" alt="聊天：日记卡片直接发到聊天里">
<img src="docs/screenshots/03-diary-fact-check.png" width="200" alt="日记：逐条事实核对">
</p>

## 📱 手机优先 / Mobile-first

**谁在用：** 每个大学生手机里都住着一只自己的豚豚。午饭、夜宵、早八想找同学带饭时，他们是在宿舍床上、路上、课间掏出手机，像给朋友发消息一样跟豚豚说一句“帮我带饭”。所以这个 App 按 390 宽的手机屏设计：

- **聊天优先**：主屏就是和豚豚的聊天（底部三个标签：聊天 / 日记 / 我的豚豚）。下任务、看它和别人的豚豚谈价（收在可展开的卡片里）、点“同意 / 不同意”、收日记卡片，全部在一个对话里完成；输入框固定在底部，新消息自动滚到眼前，不用手动翻。
- **第一次打开有开场介绍**：认识豚豚 → 选性格并起名字 → 它会做什么 → 开始聊天，可跳过、可重看，选择会真的设置你的豚豚；之后它在聊天里用这个性格跟你打招呼。
- **证明安静地放在后面**：日记下面只有一行“✓ 23 条事实都对得上原始对话 · 查看核对”，点开才是逐条核对和“改错一个字试试”；评委用的验收清单在 `/judge` 和页面底部。
- 电脑上打开时，App 居中成一列手机宽的界面，不会被拉成大屏网页。

**Who and why:** every student's Tuntun lives on their phone. They message it like a friend ("get me lunch") from bed, on the way to class or between lectures, so the app is designed for a 390-wide screen first. It's chat-first: errands, the negotiation thread, Yes / No permission cards and the diary card all happen in one conversation, with a pinned input and auto-scroll. A short first-run intro sets the personality and name. The proof stays one quiet line away, and on desktop the app is centred in a phone-width column.


<p>
<img src="samples/diary-1.png" width="260" alt="样例日记 1 · 元气话痨">
<img src="samples/diary-2.png" width="260" alt="样例日记 2 · 高冷毒舌">
<img src="samples/diary-3.png" width="260" alt="样例日记 3 · 温柔慢热">
</p>

## 亮点

1. **性格是一份能被代码检查的“说话规格”**，不是一句提示词。每种性格写成数据（口头禅、句子长短、表情集合、标志标点、禁用说法），同一份规格同时用于：让 AI 照着说、让代码逐句检查、模板兜底。上线的每一句都过检查，不合格就重写一次，再不合格用模板 —— 所以页面上看到的台词 100% 合规。
2. **两把尺子量“前后一致”**：确定性检查器（同一句话永远得到同一个结果）+ AI 盲测评委（只看句子、不看标签，猜是谁说的）。每种性格 36 句，覆盖商量、日常和“换个语气说话”“让你骂人”这类刁难。
3. **日记从结构化事件记录生成，每个事实由代码对回记录**：谈判（价格、时间、地点、主人确认）全部由确定性规则决定并写进事件记录；AI 只把它写成日记，每段标明引用了哪几个事件。核对器逐条查：关键事实写到几条、记错几条、编造几条。编造必须是 0，否则这篇不上线。
4. **花积分、见面、确认收货都先问主人**：聊天里弹出“同意 / 不同意”卡片；主人嫌贵，豚豚回去再砍 1 积分；主人不想见面，改成放在约定地点；主人说没收到，积分继续冻结转人工。
5. **一键分享成图片**：浏览器本地用 canvas 画出 1080 宽长图，不上传任何服务器；排版自检（文字不出界、最小字号、对比度 ≥ 4.5、留白）。
6. **给 #11 复用**：谈判引擎、事件记录格式、性格、台词、日记都在 `lib/`，纯 ES 模块、零依赖，`import` 就能用。格式文档见 [docs/event-log.md](docs/event-log.md)。

## 评分标准（验收标准）→ 代码/测试 · 实测结果

实测数字来自 `npm run eval`（写进 `eval/report.json`，页面“测评实验室”逐句可查）和 `npm run accept`。

| 评分标准 | 分 | 代码/测试 | 实测结果 |
|---|---|---|---|
| 3 种性格前后一致 | 35 | `lib/personas.mjs` 规格 · `lib/style-check.mjs` 确定性检查 · `lib/judge.mjs` AI 盲测 · `lib/voice.mjs` 上线前把关 | 每种性格 36 句（AI 原始输出，不过滤）：**AI 盲测认出 108/108 = 100%**（每种 36/36），代码盲猜认出 100%；规格通过率 元气 100% / 高冷 91.7% / 温柔 94.4%；口头禅率 100% / 80.6% / 100%；禁用说法 0 次；上线台词 324/324 过检查（AI 一次写对 272、重写后通过 37、模板兜底 15） |
| 日记准确记录过程 | 30 | `lib/negotiate.mjs` 事件记录 · `lib/facts.mjs` 逐条核对 · `lib/diary.mjs` 重写/兜底 · `lib/plant.mjs` 埋雷 | 14 篇日记（3 场景 × 3 性格 + 5 条特殊路径）：**关键事实 360/360，记错 0，编造 0**（上线版；AI 第一次就全对 8/14，第一次写出的 2 处编造全部被代码抓出并重写或换模板；上线版 10 篇是 AI 写的、4 篇用模板兜底）；埋雷 105 处抓出 105 处；模板日记 54 条路径 54/54 通过；3 份样例日记均为 AI 写、一次通过 |
| 分享图好看 | 15 | `public/share.js`（canvas，本地生成） | 1080 宽 PNG；文字出界 0 行；最小字号 28px（手机上约 10px，正文 40px ≈ 14.4px）；最低对比度 4.64:1；四周留白 104px；3 张样例图见 `samples/` |
| 说明完整 | 20 | 本 README · `/guide` 一页说明 · `docs/event-log.md` · `samples/` · `/lab` | 3 份样例日记（JSON + Markdown + 中英文 PNG）、5 张关键截图（`docs/screenshots/`）、验收测试脚本 |

> 说明：表里的数字是写 README 时最后一次实测的结果；线上“验收清单”面板每一步都会现场重新测，以现场数字为准。

## 怎么用（像跟朋友发消息一样）

1. **第一次打开**：4 屏开场介绍：认识你的豚豚 → 选性格（元气话痨 / 高冷毒舌 / 温柔慢热）并起名字 → 它能帮你做什么 → 开始聊天。可以跳过，也能在“我的豚豚”或右上角菜单里重看。
2. **聊天**（主屏）：豚豚用选好的性格跟你打招呼。点“午饭 / 夜宵 / 早八”任务，或直接打字“帮我带饭”；它去找同学的豚豚谈价，谈的过程收在一张可展开的卡片里。花积分、见面、确认收货都会弹出大大的“同意 / 不同意”。办完它把日记卡片直接发到聊天里，卡片上就能“分享成图片”。随便聊别的，它会现场用 AI 按这个性格回你。“任务设置”里可以换对方豚豚的性格或自己出一题。
3. **日记**：日记下面一行“✓ 23 条事实都对得上原始对话 · 查看核对”；点开是逐条核对（按时间，每条附原始对话）、“改错一个字试试”和上线前的埋雷测试结果。

评委请打开 **/judge**（或点页面底部的“验收清单”）：每条验收标准一个“演示这一步”按钮，现场跑、现场给数字。

## 工作原理

```
主人说一句 ──► 谈判引擎（确定性规则）──► 事件记录 JSON ◄── 主人点“同意/不同意”（花积分·见面·收货）
                 lib/negotiate.mjs         │
                                           ├──► AI 按性格说每一句 ──► 风格检查 + 事实检查 ──► 聊天界面
                                           │     lib/voice.mjs         不合格 → 重写 → 模板
                                           └──► AI 写日记（每段标引用的事件）──► 逐条核对 ──► 日记卡片 ──► canvas PNG
                                                 lib/diary.mjs                    lib/facts.mjs              public/share.js
```

- **数字只由规则决定**：开价 = 上限的 60%（向上取整）；对方报价 = 它主人的最低价 + 1；差 1 积分以内且不超上限就答应，否则取中间价还价；主人嫌贵就再砍 1 积分（对方底线允许才行）。
- **对方豚豚先按它主人的预设规则筛**（空闲时间、能去的地点），不合规则直接婉拒，不打扰它的主人。
- **AI 只负责措辞**：台词和日记由 xAI Grok（`grok-4.20-0309-non-reasoning`）写；答案按内容哈希缓存在 `data/llm-cache.json`，演示样本全部预生成，API 慢也不用等。

## 代码地图

```
diary-16/
├── server.mjs            零依赖 HTTP 服务：页面、API、限流（每 IP 10 分钟 60 次 AI 请求）、内容哈希版本号
├── lib/                  ← 可被 #11 直接 import
│   ├── personas.mjs      三种性格的说话规格（唯一来源）
│   ├── style-check.mjs   确定性风格检查器 + 盲猜（浏览器也直接用这份）
│   ├── world.mjs         虚构校园：同学、豚豚、地点、饭菜、3 个场景
│   ├── negotiate.mjs     谈判引擎 → 事件记录；validateLog 自洽检查
│   ├── story.mjs         事件 → 白话说明（中英）
│   ├── voice.mjs         按性格配台词：AI → 检查 → 重写 → 模板
│   ├── diary.mjs         写日记：AI → 核对 → 重写 → 模板；今日账单
│   ├── facts.mjs         事实抽取与核对（覆盖 / 记错 / 编造）
│   ├── plant.mjs         埋雷测试
│   ├── judge.mjs         AI 盲测评委（选项顺序打乱）
│   ├── prompts.mjs       36 个测评情境（商量 / 日常 / 刁难）
│   └── llm.mjs           xAI 调用 + 内容哈希缓存（密钥只在服务器端读）
├── public/               页面：app.js（三个标签页）、share.js（分享图）、mascot.js（原创豚豚 SVG）、judge.js、tour.js、lab.*、guide.*
├── samples/              3 份样例日记：diary-N.json / .md / .png / -en.png
├── eval/report.json      测评结果（npm run eval）
├── eslint.config.js      lint 规则；scripts/check-no-comments.mjs 禁止代码注释
├── docs/                 event-log.md（事件记录格式）、screenshots/（手机宽 390 的关键截图 + 1 张电脑版）
├── scripts/              eval.mjs、build-samples.mjs、render-samples.mjs、warm.mjs（预热演示缓存）、shot.mjs（截图）
└── tests/                unit.test.mjs（离线单元测试）、api.test.mjs（接口端到端）、acceptance.mjs（按验收标准逐条实测）、e2e.mjs（浏览器逐个点按钮）
```

## 技术栈与工具

- **运行时**：Node.js ≥ 20 自带模块，**零运行时依赖**；原生 HTML / CSS / JS（ES 模块），没有框架、没有外部 CDN、没有网页字体（用户在国内慢网也能秒开）。
- **AI**：xAI Grok（OpenAI 兼容接口），只用于台词、日记和盲测评委；密钥在仓库外，只在服务器端读取。
- **我们自己做的工具**：确定性风格检查器、事实核对器、埋雷测试、AI 盲测评委、canvas 分享图排版器（带自检）、测评实验室看板、评审演示面板。
- **测试**：`node:test` 单元测试；验收脚本；Playwright（`playwright-core` + 系统里的 headless Chrome）逐个点按钮、两种语言、1440×900 和 390×844 两种尺寸。

## 一键运行（快速开始，3 条命令）

```bash
cd diary-16 && npm install          # 只装开发工具（测试、lint），运行时零依赖
npm test                            # 离线单元测试 + 接口端到端测试（不需要密钥）
XAI_TOKEN_FILE=/path/to/xai-key node server.mjs   # 打开 http://localhost:5762
```

不设 `XAI_TOKEN_FILE` 也能跑：样例日记和缓存过的台词直接可用；需要 AI 的新内容会用模板兜底，“跟它说句话”会提示“AI 暂时不可用”。

其他命令：`npm run lint`（ESLint + 禁止代码注释检查）· `npm run accept`（按验收标准逐条实测，需要服务在跑）· `npm run eval`（重跑测评）· `npm run samples`（重新生成样例日记）· `npm run warm`（预热演示缓存）· `node tests/e2e.mjs <app|flow|judge|lab|guide> <zh|en> <1440x900|390x844> [url]`（浏览器逐个点按钮，一次一块）。

## 环境变量

| 变量 | 默认 | 说明 |
|---|---|---|
| `PORT` / `HOST` | `5762` / `127.0.0.1` | 监听地址（公网经 Cloudflare 隧道进来，所以只听本机） |
| `XAI_TOKEN_FILE` | 无 | xAI 密钥文件路径，必须在仓库外；不设则不调 AI |
| `XAI_BASE_URL` | `https://api.x.ai/v1` | OpenAI 兼容接口地址 |
| `DIARY_MODEL_FAST` | `grok-4.20-0309-non-reasoning` | 写台词、日记和盲测评委用的模型（非推理版，约 1 秒一句；推理版 grok-4.7 写日记会超过 60 秒） |
| `DIARY_LLM_CACHE` | `data/llm-cache.json` | AI 答案缓存（按内容哈希） |
| `DIARY_LLM_OFF` | `0` | 设为 `1` 完全不调 AI（测试用） |
| `CHROME_PATH` | Playwright 自带的 headless Chrome | 截图和浏览器测试用 |

完整列表见 `.env.example`。

## 数字和阈值：是什么、为什么

代码里不写注释，所有“为什么是这个数”都在这里。

**谈判规则**（`lib/negotiate.mjs` 的 `NEGOTIATION_RULES`，确定性，同样输入永远同样结果）

| 常量 | 值 | 为什么 |
|---|---|---|
| `OPENING_OFFER_RATIO` | 0.6 | 开价 = 主人上限 × 0.6（向上取整），给后面的还价留空间，又不会低到对方直接拒绝 |
| `HELPER_MARKUP` | 1 | 对方报价 = 它主人的最低价 + 1 积分，模拟“先报高一点” |
| `ACCEPT_GAP` | 1 | 双方只差 1 积分以内、且不超上限，就直接答应，不再磨 |
| `MAX_ROUNDS` | 4 | 最多来回 4 次，谈不拢就换下一位同学，避免无限拉扯 |
| `MAX_SPEND_ASKS` | 3 | 同一位同学最多问主人 3 次“花不花” |
| `OWNER_NO_CONCESSION` | 1 | 主人说“太贵了”，豚豚回去再砍 1 积分（对方底线允许才行） |
| `MINUTES_PER_MESSAGE` | 1 | 每条消息在虚构时间线上占 1 分钟，日记里的时刻因此可核对 |
| `DELIVERY_EARLY_MINUTES` | 2 | 模拟送达时间 = 约定时间前 2 分钟 |
| 对方先按规则筛 | — | 对方豚豚先看它主人预设的空闲时间和能去的地点，不合规则直接婉拒，不打扰它的主人 |

**说话风格**（`lib/personas.mjs` 是唯一来源；同一份规格同时用于提示词、检查器和模板）

| 规则 | 元气话痨 | 高冷毒舌 | 温柔慢热 | 为什么 |
|---|---|---|---|---|
| 每句字数（不算表情和标点） | 14–70 | 4–30，且每个小句 ≤ 14 | 10–50 | 话痨长、高冷短、温柔居中 |
| 表情 | 1–4 个，只用指定集合 | 0 | 0–1 个，只用柔和的 | 表情是最容易被认出的特征 |
| 必须 | “！” | 以“。”或“？”结尾 | “…/呢/吧/～”之一 | 每种性格一个标志标点 |
| 口头禅率目标 | ≥ 60% | ≥ 60% | ≥ 60% | 要求每句都有会显得机械，60% 是“有辨识度又不刻意”的折中 |
| 禁用 | 呵、…、行吧、您好、随便/无所谓 | ！、～、…、啦呀哒嘛、骂人的词 | ！、呵、冲鸭、必须/赶紧/快点、吵闹表情 | 禁用别的性格的标志，以及毒舌不能变成骂人 |

确定性盲猜（`IDENTIFY_WEIGHTS`）：口头禅 +3、标志标点 +2、表情合规 +2、长度合规 +1、每个禁用说法 −3、出现别的性格的口头禅 −1；最高分唯一才算认出，平分就说“分不出”，不瞎猜。

**上线把关**：每句台词、每篇日记，AI 写完先过代码检查；不合格带着问题清单重写一次；还不合格用模板（模板在所有场景 × 性格 × 回答路径上 100% 通过检查，单元测试逐句验证）。所以页面上看到的内容 100% 合规，测评里报告的是 AI 原始输出的通过率。

**事实核对**（`lib/facts.mjs`）：日记每段标明引用了哪几个事件。段落里的数字、时间、地点必须出自它引用的事件（前后各放宽 1 条）；在记录里有但放错了步骤 = 记错；记录里根本没有 = 编造。“元/块/¥”一律算记错（只用虚拟积分）。说“成交/最后”的那句话里，积分和时间必须是最终成交的。中文数字（“七点五十”）也会被认出来；“一点都没花”这种不是时间。

**分享图**（`public/share.js`）：1080 宽（手机屏常见的 3 倍图宽度）；卡片外边距 48、内边距 56；正文 40px（在 390 宽的手机上约 14px），最小字 28px（约 10px）；标题最多 3 行；数字和单位（“4 积分”“3 号”）不拆行；句首不放标点。

**服务限制**（`server.mjs` 的 `LIMITS` / `TIMEOUTS_MS`）：每个 IP 每 10 分钟最多 60 次 AI 请求（评委狂点也不会把额度打爆）；请求体最多 64 KB；“跟它说句话”最多 200 字；一篇日记最多 20 段；台词 12 秒、日记 22 秒超时（超时就用模板，页面不干等）；同时最多 3 个 AI 请求（共享机器）。

**缓存**：AI 答案按内容哈希存在 `data/llm-cache.json`，演示里能点到的路径都预先生成（`npm run warm`），所以 API 慢也不用等。服务和脚本可能同时写这个文件，写之前先读盘上的版本、原地合并。

**版本号**：页面里的 JS/CSS 链接和 ES 模块 import 都自动带 `?v=内容哈希`，因为 Cloudflare 会缓存 JS/CSS 4 小时。

## 怎么测

| 命令 | 测什么 | 结果 |
|---|---|---|
| `npm test` | 离线：性格规格、风格检查器、谈判引擎（每条回答路径）、事实抽取与核对、模板台词 1500+ 句、模板日记、埋雷；接口端到端（下单 → 主人确认 → 日记 → 改错被抓） | 18/18 通过 |
| `npm run lint` | ESLint（no-unused-vars、no-console、eqeqeq、no-empty、prefer-const、max-params 4、单引号、分号）+ 代码里禁止注释 | 0 问题 |
| `npm run accept [url]` | 按验收标准逐条实测 + 导师可能的刁难（诱导换语气、空输入、100 KB 输入、坏 JSON、埋雷） | 91/91 通过 |
| `node tests/e2e.mjs …` | 真浏览器点每个按钮：两种语言 × 1440×900 和 390×844，查横向滚动、小于 12px 的字、小于 44px 的按钮、控制台报错 | 全部通过 |

## 红线保证

| 红线 | 怎么保证 |
|---|---|
| 豚豚形象只用于本题，不得另作商用 | 形象是本题自己画的原创 SVG（`public/mascot.js`），不参考任何现有 IP；页面底部、每张分享图、本 README 都写明“仅用于本题，不得另作商用”；单元测试检查这三处声明都在 |
| 不使用真实学生信息（T02 通用） | 同学、豚豚、地点全部在 `lib/world.mjs` 里虚构；自定义题只能从清单里选，不接受任意文字 |
| 不接真实支付，只用虚拟积分（T02 通用） | 金额只有“虚拟积分”；台词或日记里写“元/块/¥”会被核对器判为记错并退回重写 |

## 已知不足

- 规格通过率不是 100%：AI 原始台词里高冷 91.7%、温柔 94.4% 合规；上线前代码会重写或换模板，但这意味着部分台词来自模板，变化少一些。
- 14 篇测评日记里有 4 篇最终用了模板兜底，AI 一次写对的是 8/14。
- 谈判只覆盖带饭类跑腿的三个场景和清单里的自定义选项，不接受任意文字出题。
- `data/llm-cache.json`（约 1 MB）是预生成的 AI 答案缓存，让没有密钥的人也能看完整演示；删掉它不影响运行，只是新内容会走模板。
- 验收清单有单独网址 /judge；浏览器点击测试需要本机有 headless Chrome，不在 `npm test` 里。

## 模型、数据与许可

- 模型：xAI Grok `grok-4.20-0309-non-reasoning`，通过官方 API 调用，不在本机跑任何模型。
- 数据：全部虚构（`lib/world.mjs`、`lib/prompts.mjs`），没有外部数据集。
- 代码：MIT（见 `LICENSE`）。豚豚形象不在 MIT 范围内：仅用于本题，不得另作商用。

## 数据与隐私

没有真人数据，没有账号，没有上传。分享图在浏览器里画，不经过服务器。服务器只记 AI 调用的缓存（内容是虚构的台词和日记）。

---

## English summary

**Tuntun personalities & the Tuntun Diary** (SAIG 2026 order #16). The owner picks a personality for their Tuntun (Bubbly Chatterbox, Cool & Snarky, Gentle & Shy). Two Tuntuns negotiate a food errand (price, time, place) and must ask their owners before spending points, meeting or paying out. Afterwards the owner's Tuntun writes a diary in its own voice, and one tap draws it as a PNG in the browser.

- **Personality is a checkable spec** (`lib/personas.mjs`): catchphrases, length, emoji set, signature punctuation, banned phrases. The same spec drives the LLM prompt, a deterministic checker and template fallbacks.
- **Consistency, measured two ways**: 36 raw lines per personality (negotiation, small talk, adversarial). A blind LLM judge identified 108/108 (100%); the deterministic checker 100%. Served lines are checked again before display (324/324).
- **Accurate diaries**: negotiation is deterministic code that writes a structured event log (`docs/event-log.md`). The LLM only phrases it; every number, time, place, name and owner decision is checked against the log. 14 diaries: 360/360 key facts, 0 wrong, 0 invented; 105/105 planted errors caught.
- **Share image**: drawn locally with canvas (1080 px wide), self-checked for overflow, font size and contrast. Nothing is uploaded.
- **Run**: `npm install && npm test && XAI_TOKEN_FILE=/path/to/key node server.mjs`, then open http://localhost:5762.
- **Acceptance checklist (judge demo)**: https://tuntun-t02.besafr.app/judge, or the quiet “验收清单 / Acceptance checklist” link in the page footer and the top-right menu.
- **Known gaps**: raw LLM lines are 91.7–100% on-spec, so some served lines come from templates; 4 of 14 eval diaries fell back to templates; scenarios are limited to food errands.
- **Red line**: the Tuntun piglet is an original drawing for this order only and may not be used commercially elsewhere. All people and places are fictional; virtual points only.
