# 豚豚帮我找人带饭

对自己的豚豚说一句“谁能帮我带份饭”，它去找顺路的同学，谈好价钱，送到付款。每一步花钱、见面都要你在手机上点头。

**▶ 在线试用：** https://errand-t02.besafr.app · [验收清单](https://errand-t02.besafr.app/?judge=1) · [协议文档](https://errand-t02.besafr.app/protocol) · [一页说明](https://errand-t02.besafr.app/guide)
SAIG 2026 订单 #11 · 同学全部虚构，钱包是演示余额，不扣真钱

![一单跑完：左边发单人，右边三位同学的手机](public/shots/4-done.png)

**📱 手机优先 / Mobile-first：** 每个同学的豚豚住在自己手机里：说一句话发需求，看商量进度，一键同意付钱和见面。

## 亮点

- **24 个真智能体，走真 HTTP 总线。** 每个豚豚有自己的状态、性格和主人规则，彼此只能发签名 JSON 消息。
- **主人签名是硬门槛。** 5 种花钱/见面消息必须引用主人的签名同意，总线查一遍，担保账本放款前再查一遍。随机 60 单 984/984 步都带有效签名。
- **别的团队能照着接。** 17 种消息都有 JSON Schema、ES384 签名、真实示例和在线校验器；一个只用 Node 标准库的外部豚豚照文档接入，跑完了一整单。
- **AI 只管听懂话。** 筛人、定价、排序、记账全是确定性代码；大模型（Grok）改写口语时加进来的数字一律丢掉。

## 产品考量（为什么这样做）

- **花钱和见面必须主人点头**：豚豚替你跑腿，但钱和人身安全不能替你决定。
- **一次最多问 8 位最近的同学**：再多就是刷屏；15 分钟以上的绕路也不算“顺路”。
- **没人接就立刻全额退款**：不让钱在担保里卡一天。
- **差价 ≤ ¥3 才问主人要不要加价**：差得多就不打扰。
- **单笔上限 ¥50**：Schema、账本、代码三道关，防止变成真交易。
- **每个豚豚有自己的性格**：沿用 #16 的三种性格，但句子里的数字只来自代码。
- **首页先选角色**：我要带饭、我来帮忙、校园后台。四部手机和验收数字不铺在第一屏。
- **发单人自己也能走完**：同学不在身边时，附近豚豚按规则自己回复；要真人接，再出二维码。
- **顾客页不自动放教程**：下一步就在页面上。教程只在「看全程」里，要点了才出现。
- **后台登录页写着演示版 PIN：2026**。钱一律是 ¥ 演示余额，不扣真钱。

## 验收标准 → 实测

数字来自 `npm run accept`，全部走真实 HTTP。

| 评分标准 | 分 | 实测 |
|---|---|---|
| 一句话到完成一单 | 35 | 随机 60 单 60/60 走到终点，47 单完成（78%），其余全额退款；任务卡 5 个字段解析 100% 正确 |
| 花钱、见面都经主人确认 | 20 | 984/984 步 = 100% 带签名；6 组捣乱用例全部拦下 |
| 消息格式别人能照着接 | 20 | 17/17 种消息有 Schema；4 362 条消息格式和签名 100% 合格；外部豚豚独立接入跑完一单 |
| 对话自然、进度看得见 | 15 | 9 个阶段推送进度；38/38 句符合性格；全部双语 |
| 说明完整 | 10 | README + 一页说明 + 协议文档 + 5 张关键截图（中英各一套） |

## 怎么做到的（工作原理）

```
主人手机 ×24 ──签名同意──▶ A2A 总线 ◀──签名 JSON──▶ 豚豚 ×24（规则代码：筛选 · 定价 · 排序）
                        （格式 · 签名 · 防重放 · 方向 · 主人授权）       │
外部豚豚 ──同一个地址──▶       │                                 #13 担保账本（冻结 / 放款前再查签名）
```

总线逐条检查：Schema → 发送方已注册 → 签名 → 5 分钟内 → 没用过的 nonce → 方向 → 主人授权。任何一项不过，收件人什么都收不到。消息时序见 [PROTOCOL.md](PROTOCOL.md)。

## 代码地图与技术栈

Node 20+，运行时零依赖，前端原生 ES Module。`server.mjs` 是入口；`lib/world.mjs` 管智能体和总线，`lib/protocol.mjs` 管 Schema 和签名，`lib/rules.mjs` 管筛选和定价。完整代码地图、每个常量的来历见 [docs/DETAILS.md](docs/DETAILS.md)。

## 一键运行（一条命令）

```bash
npm install && npm start      # http://localhost:5768，不给密钥时大模型关闭，规则照常工作
npm test                      # 单元测试 + 一整单端到端
npm run accept                # 逐条复现验收标准，写 docs/test-report.json
```

## 两部手机实时演示 / Two-phone live demo

两个人、两部真手机，同一个世界：

1. 发单人在首页选 **我要带饭**，再点 **请同学用手机接**。出现 6 位邀请码和二维码。
2. 另一个人用手机相机扫码，或在首页 **我来帮忙** 输入那 6 位。TA 变成王可可：自己的豚豚、自己的聊天、自己的同意卡片。
3. 发单人说一句“谁能帮我带份热干面”。两只豚豚按协议实时商量（王可可最低 ¥6，会还价），接单、成交、付款、互评各自在自己手机上点，两边不用刷新就同步。

服务器核对每次点击的座位令牌，A 手机点不了 B 手机的卡片。第三个人扫码只能旁观。钱显示为 ¥ 演示余额，不扣真钱。`npm run two-phone -- https://errand-t02.besafr.app` 用两个独立浏览器跑完一整单（13 项检查）。

*Two people, two real phones: one posts, the other scans a QR code or types the 6-character code and becomes the runner. Each approves only on their own phone, and the server enforces it.*

## 红线

| 红线 | 怎么保证 |
|---|---|
| 不用真实学生信息 | 24 位同学和校园地图全部虚构；协议里没有手机号、学号字段，多出来的字段直接拒收 |
| 不接真实支付 | 代码里没有支付接口；钱是演示余额，只在 #13 沙盒账本里；提到微信、支付宝会提醒不接真钱 |

## AI 使用与引用

- **AI 辅助开发声明：本项目全部代码由 AI 编程助手编写。** 选手负责产品方向（首页按角色分三块、花钱和见面必须主人本人点头、两部手机各自确认、钱一律显示为 ¥ 演示余额）、需求取舍、验收和测试标准；AI 编程助手负责实现、重构和编写测试。
- **运行时模型：** 只在“听懂一句话”这一步调用 xAI Grok（`grok-4.20-0309-non-reasoning`），把口语改写成标准任务卡；模型给出的数字一律丢掉。筛人、定价、排序、签名校验和记账全是确定性代码；不给密钥时模型关闭，规则照常工作。
- **测试数据：** 24 位同学、楼栋和校园地图全部虚构；钱包是演示余额，不接任何支付接口。
- **复用自己的项目：** 豚豚的三种性格沿用 #16，担保账本沿用 #13。
- **开源依赖：** 运行时零依赖（Node.js 标准库）；二维码生成用 Project Nayuki QR Code generator（MIT，`lib/vendor/qrcodegen.mjs`）；playwright-core（Apache-2.0）和 acorn（MIT）只在测试中使用。
- **参考：** 消息格式用 JSON Schema（Draft 2020-12）描述；签名用 ECDSA P-384（ES384，RFC 7518）。未使用论文或外部数据集。

## 已知不足

- 同学和地图是模拟世界，距离按公式估算，不是真实定位。
- 签名私钥由服务器替模拟豚豚保管；真实部署要放在每位主人自己的设备上。
- 不给大模型密钥时，英文和很乱的口语会请用户换个说法。

## English

**Tuntun Errands.** Tell your Tuntun "can someone bring me lunch?" It finds classmates who are already heading that way, agrees a price, and closes the errand with payment and ratings. Every spend or meet-up needs your tap on your phone.

- **Live:** https://errand-t02.besafr.app · [acceptance checklist](https://errand-t02.besafr.app/?judge=1)
- 24 real agents talk only through signed JSON (ES384, a JSON Schema for each message) over an HTTP bus. An outside agent built only from [PROTOCOL.md](PROTOCOL.md) completed a full errand.
- Owner consent is enforced by the bus and again by the #13 escrow ledger: 984/984 steps were signed across 60 random errands.
- 60/60 errands reach an end: 78% were delivered and the rest fully refunded.
- The LLM only rewrites speech. Pricing, matching and the ledger are deterministic code.
- Red lines: classmates are fictional; money is a demo balance in ¥ (nothing real is charged), capped at ¥50 per errand.
- Run it with `npm install && npm start`, then `npm test`. Details: [docs/DETAILS.md](docs/DETAILS.md).
