# 豚豚日记 · 你的豚豚替你去谈带饭，回来把这一单讲给你听

**在线演示：https://tuntun-t02.besafr.app**　·　验收清单 [/judge](https://tuntun-t02.besafr.app/judge)　·　一页说明 [/guide](https://tuntun-t02.besafr.app/guide)　·　SAIG 2026 订单 #16

<p>
<img src="docs/screenshots/02-negotiate-owner-confirm.png" width="220" alt="聊天：花钱前问你">
<img src="docs/screenshots/03-my-diary.png" width="220" alt="我的日记：第一行是结果">
<img src="docs/screenshots/01-personality.png" width="220" alt="我的豚豚：改说话习惯">
</p>

## 亮点

1. **三种性格，一听就认得出**：AI 盲测 108 句认出 108 句（100%），代码盲猜 100%。
2. **说话习惯你来定，代码说到做到**：口头禅、字数、表情、结尾、从不说的话都能改；每句话发出前检查，不合格先重写、再由代码改好。压力测试 8 组设置（3 种默认 + 5 组刁钻自定义）× 20 句现场生成，160/160 合规。
3. **日记不编造**：谈判由规则决定，AI 只负责措辞；日记第一行的结果和每段经过都由代码对回原始记录：14 篇 360/360 个事实，记错 0、编造 0；埋雷 106 处全部抓出。
4. **一键分享图**：结果 + 豚豚的一句话，浏览器本地画，不上传。

## 产品考量（为什么这样做）/ Product decisions

- **聊天优先、手机优先**：豚豚住在你手机里，像给朋友发消息一样说“帮我带饭”就行。
- **开场选性格、起名字**：第一次打开它就是“你的”豚豚，之后每句话都是这个口吻。
- **日记页只有你自己的日记**：样例日记放在验收清单，不会被误认成好友的豚豚。
- **日记先说结果**：饭到手没有、几点送到、花了多少、省了多少；怎么谈的收在“看经过”。
- **钱用 ¥，从演示钱包付**：比“积分”好懂；演示余额，不扣真钱。
- **说话习惯由代码保证**：只开放代码能检查、能做到的设置，承诺的都兑现。
- **花钱、见面一定要你点头**：钱先冻结，你确认收到才付给对方。
- **评审证明放在验收清单**：用户页面上没有检查标记和计数。

## 评分标准（验收标准）→ 实测

| 评分标准 | 分 | 实测结果 | 代码 |
|---|---|---|---|
| 3 种性格前后一致 | 35 | 盲测 108/108；AI 原始规格通过 元气 97.2% / 高冷 100% / 温柔 100%；禁用说法 0；上线台词 324/324 合规；改过的说话习惯 8 组设置（3 种默认 + 5 组刁钻自定义）× 20 句现场生成，160/160 合规 | `lib/personas.mjs` `lib/style-spec.mjs` `lib/style-check.mjs` |
| 日记准确记录过程 | 30 | 14 篇日记关键事实 360/360，记错 0，编造 0；埋雷 106/106；模板日记 54/54 | `lib/negotiate.mjs` `lib/facts.mjs` `lib/diary.mjs` |
| 分享图好看 | 15 | 1080 宽，出界 0，最小字 28px，对比度 ≥ 5.07:1，留白 104px | `public/share.js` |
| 说明完整 | 20 | 本页、[一页说明](https://tuntun-t02.besafr.app/guide)、[3 份样例日记](samples/)、[事件记录格式](docs/event-log.md)、[技术细节](docs/DETAILS.md) | — |

3 份样例日记（每种性格一份）：[元气](samples/diary-1.md) · [高冷](samples/diary-2.md) · [温柔](samples/diary-3.md)，在 [/judge](https://tuntun-t02.besafr.app/judge) 可打开逐条核对。

## 工作原理

```
主人说一句 ─► 谈判引擎（确定性规则）─► 事件记录 ◄─ 主人点“同意 / 不同意”
 + 性格和说话习惯                         │
                                         ├─► AI 措辞 ─► 检查 → 重写(≤2) → 代码改好 ─► 聊天
                                         └─► 代码写结果行 + AI 写经过 ─► 逐条核对 ─► 我的日记 ─► 分享图
```

数字（价格、时间、地点）只由规则决定；AI 只负责说话。保存说话习惯前，代码先在 5 个场景 × 7 条回答路径里试跑，说不清事实的设置直接拒绝并说明原因。

## 一键运行（快速开始）

```bash
cd diary-16 && npm install && npm test        # 25 个单元测试，不需要密钥
XAI_TOKEN_FILE=/path/to/xai-key node server.mjs   # 打开 http://localhost:5762
```

零运行时依赖（Node ≥ 20，原生 HTML/CSS/JS，无 CDN、无网页字体）。验收：`npm run accept <url>` 95/95 通过；浏览器点击测试 `node tests/e2e.mjs`。

**更多：代码地图 · 技术栈 · 环境变量 · 数字和阈值 · 怎么测 · 数据模型** → [docs/DETAILS.md](docs/DETAILS.md)

## 红线

- **豚豚形象为本题原创示意（`public/mascot.js`），仅用于本题，不得另作商用**；页面底部、每张分享图都写着。
- 同学、豚豚、地点全部虚构（`lib/world.mjs`）。
- 不接真实支付：钱包是演示余额，不扣真钱。
- 毒舌 ≠ 骂人：骂人的话永远禁用，不能取消。

## AI 使用与引用

- **AI 辅助开发声明：本项目全部代码由 AI 编程助手编写。** 选手负责产品方向、需求取舍、性格与谈判规则的设计、验收和测试标准；AI 编程助手负责实现、重构和编写测试。
- **模型：** xAI Grok `grok-4.20-0309-non-reasoning`（官方 API 调用），只用于豚豚的台词、日记措辞、预览句和 AI 盲测评委；价格、时间、地点由确定性规则决定，不由模型决定。
- **测试数据：** 同学、豚豚、地点、饭菜和 36 个测评情境全部虚构（`lib/world.mjs`、`lib/prompts.mjs`），没有外部数据集、没有真人信息。
- **技术来源：** Node.js 内置模块（零运行时依赖）、浏览器 canvas 本地画分享图；测试用 `node:test` 和 Playwright（`playwright-core`，Apache-2.0）；代码 MIT 许可。豚豚形象为本题原创，不参考任何现有 IP。
- **参考文献：** 本项目不引用外部论文或数据集；每个规则和阈值“是什么、为什么”都写在 [docs/DETAILS.md](docs/DETAILS.md)，事件记录格式见 [docs/event-log.md](docs/event-log.md)。

## 已知不足

- 字数上限很短（如 20 字）时，谈价台词常用精简模板，读起来偏干。
- 改过的说话习惯第一次用要现场调 AI，比默认性格慢几秒。
- 说话习惯和日记存在本机浏览器，换手机不会跟过去（没有账号）。
- 只覆盖带饭类跑腿。

## English summary

**Tuntun Diary** (SAIG 2026 #16): your Tuntun negotiates a food errand with a classmate's Tuntun, asks you before paying or meeting, then adds the errand to *your* diary, outcome first. Live: https://tuntun-t02.besafr.app.

- Three personalities, blind-test 108/108; owners can edit speaking habits, enforced in code (regenerate up to twice, then fixed deterministically): 8 settings (3 defaults + 5 adversarial) × 20 live lines, 160/160 compliant, plus 35/35 negotiation lines and 5/5 diaries.
- Diaries: deterministic negotiation, LLM only phrases it; the code-made headline and every step are checked against the event log: 360/360 facts, 0 wrong, 0 invented; 106/106 planted errors caught.
- Money in ¥ from a demo wallet, no real money. Share image drawn locally.
- AI use: all code was written by AI coding assistants; the player owned product direction, trade-offs and acceptance testing. Runtime wording uses xAI Grok (grok-4.20-0309-non-reasoning); all people, places and prompts are fictional.
- Details: [docs/DETAILS.md](docs/DETAILS.md). The Tuntun character is original and for this order only, not for other commercial use.
