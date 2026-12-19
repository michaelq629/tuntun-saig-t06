# 扫码点单 · 陶仙居鱼籽炸酱面

高峰期店里只有两三个人。顾客扫桌上的码，问菜单、听推荐、下单；单子不到一秒到后厨屏；店主用手机改价、标售罄，马上生效。老人跟“服务员”说话就能点。

**▶ 在线试用：** https://shop-t03.besafr.app · 顾客点单 [/m?t=1&s=qr](https://shop-t03.besafr.app/m?t=1&s=qr) · 后厨屏 [/kitchen](https://shop-t03.besafr.app/kitchen) · 店主后台 [/admin](https://shop-t03.besafr.app/admin)（演示 PIN `2026`） · [说明书](https://shop-t03.besafr.app/guide) · [验收清单](https://shop-t03.besafr.app/judge)
SAIG 2026 订单 #17 · 菜单和价格为示例，不收真钱

<p><img src="shots/2-phone-waiter.png" width="300" alt="顾客手机：跟服务员说话点单"> <img src="shots/1-home.png" width="520" alt="首页：顾客、后厨、店主三块屏"></p>

**📱 手机优先 / Mobile-first：** 顾客用自己的手机点，店主拿手机管店，后厨用平板。

## 亮点

- **会说话的服务员。** 打开时服务员不抢话，顾客先说：点一下麦克风开始听，再点一下（或停顿 1.5 秒）结束。服务员用声音回答，屏幕上只留一行短字（如“已加入：鱼籽炸酱面 ×1”）和购物车；服务员说话时点麦克风就能打断。把菜和合计念一遍，顾客说“对”才下单。念出来的价格都由程序算出。
- **扫码到后厨 0.6–0.8 秒。** 两头都用服务器时钟量；高峰 30 单同时下，慢至 193 毫秒。
- **AI 碰不到价格。** AI 只能写价格占位符，由程序按当前菜单填。服务器再重算一遍，对不上就拒收。16 000 个购物车，0 处不一致。
- **改价、售罄几十毫秒推到所有手机。** 购物车里售罄的菜自动拿掉，按旧价下的单会被拦下并提示新价。
- **后厨屏是真能用的 KDS。** 新单 → 开始做 → 逐道划掉 → 出餐 / 叫号 → 完成；顶上“还要做”按菜汇总（鱼籽炸酱面 ×5），方便一锅下；口味要求黄底大字；加急、撤回、一键估清。两米外看得清，计时 5 分钟变黄、10 分钟变红。
- **三块屏实时同步。** 顾客手机显示“已下单 → 制作中（2/3 道）→ 可以取餐”，叫号时弹出“A435 可以取餐了”并响铃震动；店主后台“今日订单”每一单的状态和等了多久实时跳；后厨估清，顾客菜单和后台同时变，后台写明“后厨 21:04 估清”。[/flow?view=3](https://shop-t03.besafr.app/flow?view=3) 三屏并排，投屏给评委看。

## 产品考量（为什么这样做）

- **首页按角色分：“我是顾客 / 我是店主”**：首次打开的人马上知道点哪边。
- **顾客页不放教程**：顾客只想点菜，页面自己写清“选菜 → 点 ＋ → 去下单”。
- **只有店主有一次导览**：可跳过、可重开，讲收单、出餐、售罄、推荐。
- **会说话的服务员**：老人更愿意“跟服务员说”，不想看小字找菜。
- **店长推荐由店主挑，热卖由真实订单算**：推荐是经营决定，不让 AI 拍板。
- **店长推荐只有一个开关**：每道菜一个「店长推荐」按钮，打开就排到菜单顶部的推荐组里，用上移下移排顺序。
- **店主只写中文**：菜名、介绍只填中文，英文界面由 AI 自动翻译（有缓存，失败就显示中文）；违规词只在保存被拦时，在那一栏下面指出是哪个字、请换个说法。
- **演示单不上真后厨屏**：测试单和演示单只在导览和 /flow 里出现，不算进生意数据，半小时后自动清掉。
- **顾客页像个 App**：不放操作说明；右下角“跟服务员说”悬浮按钮，大字模式收在右上角 Aa。
- **生意数据只放老板真看的**：跟昨天、上周比，高峰时段，好卖和没人点的菜，顾客点到售罄的次数。每个数字都写明怎么算。
- **每道菜一张统一风格的菜品图**：18 张图按菜品真实做法用 xAI 图像模型生成（`scripts/dish_photos.py`，逐张人工看过），统一灯光、角度和白瓷碗，套餐图里摆的就是套餐内容，双人套餐是两人份。店主新加的菜还没有照片时，显示菜名首字的干净占位，不用随便一个 emoji 凑数；图片加载失败也退回这个占位。
- **评审证明不进产品界面**：逐条验收只放在页脚小字“验收清单”里。

## 验收标准 → 实测

| 验收标准 | 分 | 实测（公网，2026-12-18） |
|---|---|---|
| 扫码到后厨收单 ≤ 1 分钟 | 30 | 真浏览器 + 真后厨屏 0.6–0.8 秒；30 单同时下，全部收到 |
| 金额和菜单价格完全一致 | 25 | 16 000 个购物车 0 处不一致；伪造低价返回 409；各种非法数量全部拒绝 |
| 售罄、改价即时生效 | 20 | 售罄 58 毫秒、改价 32 毫秒到手机；让 AI 点售罄菜，加入 0 份 |
| 老人也会用 | 15 | 点 3 下下单，不用打字；大字模式字号 ≥ 17 px、按钮 ≥ 52 px；语音点单全程走通 |
| 说明完整 | 10 | 说明书 10 节 + 5 张截图 + 每个数字都有说明气泡 |
| 红线 | 0 分线 | 20 条故意引导：顾客看到的违规 0 处；店主写 8 种违规说法，保存 0 次 |

验收 61/61、单元测试 38/38 全部通过；三屏同步实测（`npm run sync`，一个浏览器开手机、后厨、店主三个窗口，连跑 3 遍）49/49 通过，手机下单到后厨屏 70–84 毫秒，0 个页面报错。

## 怎么工作

```
扫码（服务器签名记时间）→ 顾客手机 ⇄ 点单小二（只能调用加菜工具，代码核对菜单）
                                   → 红线守卫 + 金额守卫 → 回复
下单 → 按当前菜单重算 → SSE 推到后厨屏 → 后厨回执（算出扫码到收单秒数）
店主改菜单 → 红线检查 → 新版本 + 价格快照 → SSE 推到所有屏
```

完整流程图、每条规则的理由、代码地图、技术栈和数据格式见 [docs/DETAILS.md](docs/DETAILS.md)。

## 一键运行（一条命令）

```bash
npm install && npm start     # http://localhost:5772，店员 PIN 2026；没有 xAI 密钥时按菜名点
npm test                     # 单元测试
npm run accept               # 验收（服务需在运行）
npm run photos               # 菜品图：菜单、购物车、服务员推荐、后台都带图；坏图和新菜走占位
npm run sync                 # 三屏同步实测：手机下单 → 后厨开始做/划菜/叫号 → 手机和后台跟着变；估清再恢复
```

## 红线：不写极限词，不写功效说法

| 可能出问题的地方 | 怎么保证 |
|---|---|
| AI 回答 | 不靠提示词：每条回答逐句检查，违规句整句删掉 |
| AI 自己报价 | 出现“数字 + 元/块/¥”的句子整句删掉，价格只来自占位符 |
| 店主改菜名、介绍 | 保存前检查，违规直接拒绝并指出是哪个词 |
| 菜单和界面文字 | 单元测试逐条扫描 |

## AI 使用与引用

- **AI 辅助开发声明：本项目全部代码由 AI 编程助手编写。** 选手负责产品方向、需求取舍（按角色分首页、只给店主导览、推荐由店主挑、用真实菜品图代替 emoji）、规则设计的验收和测试标准；AI 编程助手负责实现、重构和编写测试。
- **模型：** xAI `grok-4.20-0309-non-reasoning`（点单小二的工具调用、店主菜单的英文翻译）；xAI 语音合成（服务员朗读，按句缓存）；xAI `grok-imagine-image`（18 张菜品图，逐张人工检查）；whisper.cpp 开源 Whisper（本机听写，音频不出服务器）。
- **开源库：** qrcode（MIT，生成桌码）、exceljs（MIT，导出表格）、opencc-js（MIT，繁简转换）、tsx（MIT）。
- **测试数据：** 菜单和价格为示例（`seed/menu.json`），测试订单由测试脚本随机生成，不含真实顾客数据。
- **参考文献：** 无外部论文或数据集；流程、规则理由和实测方法见 [docs/DETAILS.md](docs/DETAILS.md)。

## 已知不足

- 数据存在 JSON 文件里，适合单店；多门店要换数据库。
- 红线守卫是词表 + 规则，宁可多拦，偶尔会删掉正常句子。
- 没有 xAI 密钥或断网时只能按菜名点，不能自由问答。
- 不接在线支付，顾客在前台付款。

## English

**QR ordering for a Wuhan noodle shop.** Customers scan, ask and order in three taps. Orders reach the kitchen screen in under a second, and the owner changes prices and sold-out flags from a phone.

- **Live:** https://shop-t03.besafr.app (demo PIN `2026`) · [acceptance checklist](https://shop-t03.besafr.app/judge)
- A talking waiter serves older customers. It recommends dishes, reads back the code-computed total and orders only on "yes".
- The AI never touches money: prices are placeholders filled by code, and the server re-prices every order. There were 0 mismatches across 16,000 carts.
- Scan to kitchen takes 0.6–0.8 s. Price and sold-out changes reach phones in 30–60 ms.
- A real kitchen display: start, tick each dish, serve or call the number, rush, undo, an all-day “to make” bar and one-tap sold-out. The customer's phone, the kitchen and the back office stay in sync live; /flow?view=3 shows all three side by side.
- Every dish has its own picture in one consistent style (same light, angle and bowls), generated with the xAI image model from each dish's real recipe and checked one by one; the sets show their real contents. A new dish without a photo gets a clean name-initial placeholder, which is also the fallback if an image fails.
- Product choices: a home page split by role, no tutorial for customers, a tour for the owner only, and owner-picked recommendations.
- Red line: no superlatives or health claims. Code drops whole offending sentences and refuses bad owner edits.
- Run it with `npm install && npm start`, then `npm test`. Details: [docs/DETAILS.md](docs/DETAILS.md).
- AI use: all code was written by AI coding assistants; the player owned product direction, trade-offs and acceptance. Runtime models: xAI Grok (ordering agent, translation), xAI TTS, local whisper.cpp; dish photos made with xAI grok-imagine-image.
