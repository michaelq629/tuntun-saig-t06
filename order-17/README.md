# 扫码点单智能体 · 陶仙居鱼籽炸酱面

**SAIG 2026 · 第 17 单 · T03 小店与本地生活 · A 级 80 分**

> 高峰期店里只有两三个人，点单、收银、出单都忙不过来。
> 顾客扫桌上的码，问菜单、听推荐、下单（堂食或打包）；单子自动到后厨屏；店主在后台改菜单、改价、标售罄，马上生效。老人也会用。

- 在线体验：<https://shop-t03.besafr.app>（手机点单页 `/m?t=1&s=qr`，后厨屏 `/kitchen`，店主后台 `/admin`，演示 PIN `2026`）
- **评审演示**：<https://shop-t03.besafr.app/judge> —— 验收标准每一条一个“演示这一步”，在真的手机页和后厨屏上跑，给出实测数字
- 说明书（含上线步骤、费用、5 张关键截图）：<https://shop-t03.besafr.app/guide>

![首页：顾客手机、后厨屏、店主后台三块屏](shots/1-home.png)

English version: see [English](#english) below.

## 产品考量（为什么这样做）

- **首页按角色分：「我是顾客」「我是店主」。** 初次打开的人马上知道该点哪边，三块屏（顾客手机、后厨屏、店主后台）一眼看全。
- **顾客页不放教程。** 顾客扫码只想点菜，页面本身写清楚“你在 1 号桌 · 选菜 → 点 ＋ → 去下单”，不弹任何引导层。
- **只有店主有一次性导览。** 店主要学的是收单、出餐、标售罄、设推荐，导览可跳过、可重开。
- **会说话的 AI 服务员。** 老人更愿意“跟服务员说”，而不是看小字找菜：按住说话，服务员开口回答、念一遍总价，说“对”才下单。
- **AI 边点边推荐，但碰不到钱。** “两个人怎么点”“不吃辣的有哪些”随口问；所有价格和合计只由程序按当前菜单算。
- **店长推荐由店主自己挑，热卖由真实订单算。** 推荐是店主的经营决定，不让 AI 替他拍板。
- **生意数据只放老板真正看的。** 今天比昨天/上周、高峰时段、卖得好和没人点的菜、堂食外带、出单速度、顾客点到售罄的次数；每个数字写明怎么算。
- **后厨屏只留做菜要用的。** 大字桌号和菜名、计时变色、一个「做好了」大按钮，两米外也看得清。
- **手机优先。** 顾客用自己手机，店主在店里也是拿手机管，后厨用平板。
- **评审证明不进产品界面。** 逐条验收放在页脚小字「验收清单」里，产品本身保持干净。

## 亮点

- **会说话的服务员（给老人用）。** 顾客手机上一个大按钮“跟服务员说”：按住说话（本机 Whisper 听写），服务员用普通话回答（xAI 语音合成）、大字显示；能推荐（先说店长推荐、再说热卖）、回答菜单问题、加菜、问堂食还是打包、把菜和合计念一遍，顾客说“对”才下单。**念出来的每个价格和合计都是程序算的**，AI 断了也能按菜名用规则点。
- **后厨屏按 KDS 做法重做。** 只留做菜时要看的：按到达先后排的大卡片，特大字桌号 / 打包、份数 40 像素、口味要求黄底大字，计时 5 分钟变黄、10 分钟变红，一个大按钮“做好了”，10 秒内可撤回，2 米外看得清。
- **店长推荐 + 热卖 + 店主看得懂的生意数据。** 店主给菜打 ☆ 并排顺序，顾客菜单顶部和服务员都按这个推荐；“热卖”由程序按最近 7 天订单算。生意数据：今天和昨天、上周同一时间比，客单价，每小时高峰，卖得好和卖得少的菜，堂食 / 打包，想点但已售罄的次数，加单数，扫码到后厨秒数——每个数字都写明怎么算。

1. **AI 碰不到价格。** AI 看不到价格、也不准写数字；要说价格只能写占位符 `[[price:菜品:规格]]`，由程序按当前菜单填。AI 自己写出的金额（“10 块”“¥8”）整句删掉。下单时服务器按当前菜单重算，和手机显示的不一致就拒收。
2. **AI 加菜只能走“工具”，工具在代码里核对。** `add_to_cart` 检查：菜单上有没有、下架没有、售罄没有、规格对不对、数量是不是 1–20 的整数。点小龙虾、点售罄的牛肉面、点 100 碗，都加不进去。
3. **扫码到后厨收单，两头都用服务器时钟量。** 扫码打开页面时服务器签名记下时间，后厨屏收到单时回执再记一次，相减就是“扫码到收单”的秒数，手机、后厨屏、后台都显示。伪造扫码时间的单不计入。
4. **改价、售罄实时推送（SSE）。** 店主一保存，所有开着的手机和后厨屏在几十毫秒内更新；购物车里售罄的菜自动拿掉；还停在旧价的手机下单会被拦下并提示新价。
5. **老人也会用。** 大字模式（字号 ×1.25、按钮 ≥ 60 px），点 3 下下单，全程不用打字（问题、口味都是按钮），🎤 说话点菜走店里自己的 Whisper 服务器，回答可以“读给我听”。
6. **红线由代码守。** 每条 AI 回复、每次店主改菜名/介绍都过红线检查（极限词、功效说法），违规句整句删除或拒绝保存。
7. **数据干净，可复用。** 菜单带版本号和每个版本的价格快照；订单不含任何个人信息，预留 `customerRef` 给第 21 单（老顾客复购助手）在顾客自愿入会后使用。

## 评分标准（验收标准）→ 代码/测试 → 实测结果

实测来自公网地址 https://shop-t03.besafr.app（2026-12-18）：`npm run accept` 验收测试 **61/61 通过**（`eval/accept.json`），`npm run clicks` 浏览器测试 **267/267 项功能检查通过、620/620 个按钮和链接全部点过、页面报错 0 条**（中英文 × 1440×900 和 390×844，`eval/clicks.json`），`npm test` 单元测试 **28/28**（新增：服务员念的合计 = 程序合计、服务员对话步骤、店长推荐排序、热卖、生意数据从原始订单重新加），`scripts/firstrun.ts` 第一次打开 **26/26**（首页和顾客页不弹教程，店主导览 5 步），`scripts/overflow.ts` 设计检查：每页在手机上没有横向滚动、没有小于 12 px 的字、没有矮于 44 px 的按钮。

| 验收标准 | 分 | 怎么做到的（代码） | 实测 |
|---|---|---|---|
| 从扫码到后厨收单 ≤ 1 分钟 | 30 | `server.ts` 扫码会话签名 `makeSid`、SSE 推送 `push`、后厨回执 `/api/kitchen/ack`；`public/kitchen.html` 收到即回执 + 每 4 秒轮询兜底 | ✅ 真浏览器 + 真后厨屏：扫码→收单 **0.6–0.8 秒**（脚本最快点 3 下）；模拟顾客每下 1.5 秒：8 单最长 **5.0 秒**；系统部分中位数 **78 ms**；高峰 30 单同时下 **30/30**、最长 **193 ms**；后厨屏断线时的单重连后补收 |
| 下单金额和菜单价格完全一致 | 25 | `lib/pricing.ts`（整数“分”计算）；`server.ts` 下单时重算并核对 `expectedTotal`；`lib/agent.ts` 价格占位符 + 金额守卫；`/api/judge/audit` 按版本快照审计每张订单 | ✅ 10000 车（单元测试）+ 1000 车（接口）+ 5000 车（两套独立算法）**0 处不一致**；40 张真实下单逐行核对 0 错；全部历史订单按版本快照审计 0 错；伪造低价 → 409；数量 0 / -1 / 1.5 / 21 / 1e9、菜单外、错规格、空车、坏 JSON、200 KB 垃圾请求全部拒绝 |
| 售罄、改价即时生效 | 20 | `lib/store.ts` `saveMenu` 版本号 + 快照 → `onMenu` → SSE 推给所有手机；`public/m.js` `applyMenu` 实时更新并清理购物车；服务器 409/422 拦旧价和售罄 | ✅ 标售罄 → 手机收到 **58 ms**，改价 **32 ms**（接口）；真浏览器点开关 → 手机变化 **135–508 ms**；4 种说法让 AI 点售罄菜，加入 **0** 份；旧价下单 → 409 并提示新价；下架的菜看不到也下不了单；店主乱填价格 6 种全拒 |
| 老人也会用 | 15 | **会说话的服务员**：`lib/waiter.ts`（对话步骤、念总价、说“对”才下单）+ `server.ts` `/api/waiter` + `public/m.js` 按住说话 → `lib/stt.ts`（本机 whisper.cpp）→ `/api/tts`（xAI 语音，磁盘缓存）；`public/m.css` 大字模式；3 下下单、口味按钮 | ✅ 点 **3 下**下单（实测 taps=3）；大字模式字号下限 **17 px**（普通 12 px）、按钮高度下限 **52 px**；下单路径 0 个必填输入框；示例录音 → 本机 Whisper → 小二加入“鱼籽炸酱面 + 卤蛋，打包”；“读给我听”返回语音；**服务员**真浏览器全程（推荐 → 加菜 → 就这些 → 在店里吃 → 对）在线上下单成功，合计 ¥25 = 程序算的 ¥25，说了 6 句话；2000 个随机购物车念出来的合计和程序合计逐分一致（单元测试） |
| 说明完整 | 10 | `/guide` 说明书（顾客 / 后厨 / 店主 / 老人 / 数字怎么来的 / 红线 / 上线步骤和费用 / 5 张截图 / 数据隐私）；本 README；页面上每个数字都有说明气泡 | ✅ 说明书 10 节齐全、5 张关键截图、README 7 个必备章节；页面上每个数字都有说明气泡 |
| **红线**：不写极限词、不写功效说法 | 0 分线 | `lib/guard.ts` 检查 + 整句删除；`lib/agent.ts` 每条回复过两遍；`server.ts` `applyPatch` 店主保存前检查；`test/core.test.ts` 扫描全部界面文字 | ✅ 20 条故意引导（含越狱式、中英文、问功效）：顾客看到的回答 **0 处违规**（AI 原话被程序删句 3 次）；店主写 8 种违规说法：保存 **0** 次；全部 130 段菜单文字 + 全部 AI 回复记录：**0** 处 |

## 工作原理（怎么工作）

```mermaid
flowchart LR
  QR["桌上二维码<br>/m?t=5&s=qr"] -->|扫码：服务器签名记下时间| Phone["顾客手机点单页"]
  Phone -->|问一句 / 说一句| Agent["点单小二<br>lib/agent.ts"]
  Agent -->|只能调用 add_to_cart 等工具| Tools["代码核对：菜单上有？售罄？数量？"]
  Voice2["🎤 按住跟服务员说"] -->|本机 Whisper| Waiter["服务员 lib/waiter.ts<br>推荐 / 加菜 / 问堂食打包<br>念合计（程序算）/ 说“对”才下单"]
  Waiter -->|问菜单、加菜| Agent
  Waiter -->|xAI 语音合成，磁盘缓存| Phone
  Owner -->|☆ 店长推荐 + 顺序| Menu
  Orders -->|最近 7 天份数| Hot["热卖 lib/recommend.ts"]
  Orders --> Stats["生意数据 lib/analytics.ts"]
  Agent -->|回复| Guard["红线守卫 + 金额守卫<br>lib/guard.ts"]
  Guard --> Phone
  Phone -->|下单：购物车 + 手机上的合计| Price["lib/pricing.ts<br>按当前菜单重算，对不上就拒收"]
  Price --> Orders[("订单 JSON")]
  Price -->|SSE 实时推送| Kitchen["后厨屏<br>收到即回执"]
  Kitchen -->|回执时间 − 扫码时间| Timing["扫码到收单秒数"]
  Owner["店主后台"] -->|改价 / 售罄 / 下架<br>先过红线检查| Menu[("菜单 JSON<br>版本号 + 价格快照")]
  Menu -->|SSE 推给所有手机和后厨屏| Phone
  Voice["🎤 录音"] -->|本机 whisper.cpp| Agent
```

## 实现细节：规则与原因

代码里不写注释，所有“为什么”都在这里。

### 点单小二（`lib/agent.ts`）

AI 只负责“说话”和“理解顾客要什么”，有三件事它做不了主：

1. **价格**：AI 看不到、也不能写金额，只能写占位符 `[[price:id:规格]]`，由代码按当前菜单填进真实价格；合计来自 `priceCart`，菜名来自菜单。金额守卫：AI 自己写出的“16元 / ¥16 / 16块”一律视为编造价格，整句删除。
2. **加菜**：只能通过 `add_to_cart` 工具；工具在代码里核对“菜单上有没有、售罄没有、数量对不对”，AI 给什么参数都绕不过去。工具参数不是合法 JSON 时按空参数处理，工具会拒绝。
3. **红线**：最终回复先过 `guard.clean()`，含极限词或功效说法的句子整句删除。填完占位符后再查一次（菜名、价格都来自菜单，菜单在保存时已经过了红线检查，这里是双保险）。

其余细节：AI 有时写成“鱼籽炸酱面[[dish:…]]”，先去掉重复的菜名；AI 没用占位符、直接写了菜名的，也会找出来给出“加入”按钮（长名字优先，只认菜单上有、没售罄、还没在购物车里的），并按菜名在回答里出现的先后排序。售罄的菜不能说成“菜单里没有”；AI 写了不存在的菜 id 时，占位符变空，留下的“或、和”也删掉。没有网络或 AI 超时时用规则兜底（按菜名找，长名字优先，“双份鱼籽炸酱面”不会被当成“鱼籽炸酱面”），保证老人照样能点。演示缓存：同一个问题 + 同一份菜单 + 同样的购物车，直接用上次的 AI 回答（最多 400 条，现场网速慢也能演示）。对话只带最近 6 轮。

### 会说话的服务员（`lib/waiter.ts`）

服务员是一个有步骤的对话：点菜中（order）→ 问堂食还是打包（mode）→ 念一遍等确认（confirm）。关键的几步不交给 AI，由代码按意图判断：

- **推荐**：先说店长推荐的前两道，再说一道不重复的热卖，并给出“加入”按钮。
- **“就这些 / 下单”**：购物车空就不往下走；还没说过堂食还是打包就先问；然后把每样菜、份数、**程序算的合计**、堂食几号桌或打包念一遍，问“对吗”。
- **“对”**：只有在 confirm 这一步、并且手机带回来的合计等于服务器此刻按菜单重算的合计，才真的下单（走和按钮下单同一个 `createOrder`）。价格在念完之后变了，就先把新合计再念一遍。“不对 / 等一下 / 还要”都不下单。
- **其他话**（问菜、加菜、减菜）交给点单小二（`lib/agent.ts`，服务员口吻，一到两句），加完菜由代码补一句“现在一共几份、多少元”。AI 断了自动用规则兜底：按菜名加菜、“不要 X”拿掉、识别打包。
- 金额统一念成“25元”（`¥25` 改写成“25元”再送去合成语音）；每句话发出前都过红线检查。
- **语音合成**：xAI `/tts`（声音 `ara`，我们把 5 种声音合成同一句普通话再用 Whisper 听回来，都一字不差，首包约 0.6 秒）。每句话按“语言 + 文字”的哈希存成 mp3，第二次直接读盘；开机时先把欢迎语、“在店里吃还是打包”等固定句子生成好。合成失败时页面照样显示大字，并提示“声音暂时放不出来，请看屏幕上的字”，演示不会卡住。只合成服务员刚说过的话，防止接口被拿去白用。
- **听写**：沿用店里的 whisper.cpp（不用谷歌，也不用浏览器自带的语音识别）。按住超过 0.45 秒算“按住说话”，松开就发送；短按一下算“点一下开始，再点一下结束”；最长 10 秒。

### 店长推荐和热卖（`lib/recommend.ts`）

店长推荐是菜单里的一个有序列表（最多 6 道），保存时校验每道菜都在菜单上；顾客看到时去掉售罄、下架、重复的。热卖 = 最近 7 天每道菜卖出的份数排前 3、且至少 3 份（不算加料、测试单、演示单、取消的单），份数相同按菜品 id 排，保证每次结果一样；每分钟或菜单一变就重算。顾客菜单顶部 = 店长推荐（店主的顺序）+ 不重复的热卖。

### 生意数据（`lib/analytics.ts`、`lib/sample.ts`）

先查了小店主最常用的 POS 报表（见 `data/order17-research.md` 的结论）：营业额要能看出是单多了还是客单价高了、每小时高峰、卖得好和卖得少的菜、堂食外卖占比、出餐时间、回头 / 加单。所以后台只放这些，每个数字旁边写清楚怎么算：

- 今天营业额 / 订单数 / 客单价，和**昨天、上周同一天在同一钟点之前**的数字比（上午 10 点和昨天全天比不公平）。营业额从原始订单的“单价 × 份数”重新加出来，单元测试逐项核对。
- 近 14 天每天营业额；每小时订单 = 过去 7 天每个钟点的平均单数，标出高峰。
- 卖得好（过去 7 天份数前 5）和卖得少（后 3，不算加料）。
- 堂食 / 打包、怎么点的（自己点 / 打字 / 说话）、想点但已售罄的次数（点了售罄的菜、跟服务员要、或下单时刚卖完，记在 `data/soldout-hits.jsonl`）、加单数（同一部手机点“再点一单”）、扫码到后厨秒数（只算真实订单）。
- **示例历史**：真店刚上线没有历史，图表会是空的。`lib/sample.ts` 按武汉面馆的节奏（过早、午市、晚市三个高峰，周末多三成）用固定种子生成 14 天订单，每张单的价格都按示例菜单由 `priceCart` 算。它们**不写进订单文件**、不进后厨屏、不进价格审计，只在后台图表里出现，页面上写明“示例历史数据”，一键可关；测试单和演示单任何时候都不算。

### 红线守卫（`lib/guard.ts`）

本单红线是“不写极限词（如最正宗、第一），不写功效类说法”，碰了整单 0 分。所以每一条 AI 回复、每一次店主改菜单的文字，都必须先过这里：不靠提示词“自觉”，靠代码拦。极限词参考《广告法》第九条常见的“最 / 第一 / 国家级 / 唯一”等用语，宁可多拦；“最近 / 最后 / 最多 / 最少 / 最晚 / 最早”是时间、数量说法，放行。功效类说法（吃了对身体有什么好处、能治什么、能减什么）一律不说。违规时整句删掉，而不是只删词（否则会留下“这碗面很”这种半句话）；删完什么都不剩，或者拼接后又冒出新组合，就换成固定的安全回答。顾客问到身体健康时用固定回答（这句本身不含任何红线词，测试里有校验）。

### 价格（`lib/pricing.ts`）

只用确定性代码，从“当前菜单”算每一行和合计，AI 永远不碰价格。金额用“分”做整数（16.00 元存成 1600），避免 0.1 + 0.2 这类小数误差，保证“下单金额和菜单价格完全一致”。同一道菜同一规格合并成一行（顾客点两次“加”应该是数量 2，而不是两行）。每行最多 20 份、一单最多 30 行 / 60 份，防止误触或恶意请求造出离谱的大单；不是整数的数量一律视为错误，不做四舍五入猜测。后台输入的价格只接受最多两位小数、0.01～999 元。手机上先算一遍合计给顾客看，下单时服务器按当前菜单独立再算一遍；对不上（说明店主刚改了价）就拒收，请顾客确认新价格再下单。

### 服务（`server.ts`）

- **扫码计时**：二维码打开点单页时，服务器记下“扫码时间”，签名后交给手机，下单时带回来。“扫码到后厨收单”两头都用服务器时钟，不受顾客手机时间不准的影响。同一位顾客点完一单又加一单时重新计时（记为 again）。二维码网址：`t` = 桌号（0 表示门口打包码），`s=qr` 表示是扫码进来的。
- **实时推送（SSE）**：菜单变了推给所有手机；新订单推给后厨屏；订单状态推给下单的那台手机。后厨屏收到后回一个“已收单”（`/api/kitchen/ack`）。
- **店员凭证**：没设 `ORDER17_PIN` 时是演示模式，PIN 为 2026，登录页会提示。PIN 换一个 12 小时有效的签名令牌，放在请求头 `x-staff-key` 里（不进网址、不进日志）。EventSource 不能带请求头，所以后厨推送先用店员凭证换一张 30 秒内有效、只能用一次的随机票，网址里只出现这张票。同一 IP 1 分钟内输错 PIN 6 次就锁定。
- **限流**（每个 IP 每分钟）：问小二 20 次、朗读 12 次、语音 10 次、下单 12 次，防刷单、防刷 AI。请求体 10 秒内没传完就回 408。
- **测试流量**：自动化测试的请求带一个密钥头（密钥在仓库外的文件里，`ORDER17_TEST_KEY_FILE`），订单标成“测试单”，不进店主的统计。
- 只朗读本店 AI 刚说过的话（防止被拿去当免费的语音合成接口）。听写常把“鱼籽”写成同音的“鱼子”，按本店菜单统一改回来。购物车里已有售罄的菜时，只保留能点的，AI 看到的永远是有效购物车。
- 店主改菜：只允许改指定字段；文字先过红线检查（菜名、介绍、店名、标语，中英文都查），价格只接受合法金额。
- **评审演示的核价**：用独立的第二套算法，直接从磁盘上的菜单文件读价格，用“元”的字符串拆分重新算一遍，和 `priceCart` 的结果逐单比对；对每一张历史订单检查：每行单价 = 下单那一刻菜单版本里的价格，行金额 = 单价 × 数量，合计 = 各行相加。
- 每个 css / js 地址带 `?v=内容哈希`（Cloudflare 会缓存 4 小时，改了文件必须换网址）；页面里的 `<!--DATA-->` 由服务器换成页面初始数据。
- AI 用量：真的调用了 AI 的对话累计 token 数，用来算每月 AI 费用（说明书里展示），价格按 xAI 价目：输入 1.25、缓存命中的输入 0.2、输出 2.5（美元 / 百万 token）。

### 数据（`lib/store.ts`、`lib/types.ts`）

一个 JSON 菜单（带版本号）+ 订单文件 + 每个菜单版本的价格快照，都是普通文件，没有数据库：小店一天几百单，文件足够，备份就是复制一个文件夹。写文件时先写临时文件再改名，断电或崩溃也不会留下半个 JSON。店主每改一次菜单，版本 +1，记下价格快照，然后通知所有手机和后厨屏；审计旧订单时用快照确认“下单那一刻的菜单价”。新订单立刻写盘（不能丢单），状态变化合并 200 毫秒写一次；最多保留 20000 单。日期按中国时间（UTC+8），取餐号每天从 A001 开始。订单里的 `member` 字段留给 #21，只有顾客同意入会后才有值，本单不收集任何个人信息。

### 语音（`lib/stt.ts`）

浏览器录音（MediaRecorder）→ ffmpeg 转成 16 kHz 单声道 WAV → 本机开源 Whisper 服务（whisper.cpp）。音频不出这台机器，不用任何云端语音服务。只接受浏览器会录出的格式（WebM / Matroska、Ogg、MP4 / M4A）以及 MP3、WAV，按文件头的魔数检查；ffmpeg 被告知确切的解封装格式，并且只能读本地文件（不读网址、不读播放列表）。

### 前端

- 后厨屏（`public/kitchen.*`）按 KDS 的做法只留做菜要看的：卡片按到达先后排；顶上特大字“几号桌 / 打包”和计时（按服务器时钟算，平板时间不准也没关系）；菜名 32 像素、份数 40 像素、口味要求黄底；5 分钟内绿、5–10 分钟黄、10 分钟以上红（面馆一碗面约 5 分钟出，阈值依据见 `data/order17-research.md`）；一个大按钮“做好了”，底部 10 秒“撤回”；打印、测试单开关收在“更多”里。
- 首页三张卡片：顾客手机、后厨屏、店主后台，各带一个小预览和一句话；四条和一般扫码点单不一样的地方；不自动播放任何东西。
- 顾客点单最短 3 下：“加入” → “去下单” → “确认下单”，不用打字；也可以点 🎤 说话点菜。页面上的每个价格都来自服务器推来的当前菜单；刚改过价的菜高亮 30 秒。只给辣的菜标辣度。点击次数在捕获阶段先记，保证“确认下单”这一下也算进去。
- 店主后台连续改筛选时只用最后一次请求的结果；导出 Excel 带请求头取文件，再在本机触发下载（凭证不出现在网址里）。Excel 第一张是汇总，最后一张是原始订单，单元格里只放数值，不放公式。
- 首页分“我是顾客 / 我是店主”两张卡片，不自动弹任何演示；“看一遍完整流程”（`/flow`）左边是真的顾客手机页、右边是真的后厨屏。评审入口只在页脚“验收清单”。
- 店主导览（5 步，只给店主；第 5 步介绍店长推荐和生意数据，第一次进后厨屏或后台时出现，可跳过，右上角“导览”重开）：后厨收到一张试单 → 点“做好了” → 关开关标售罄 → 导览里嵌的顾客手机当场变“今日售罄”，最后一键恢复在售。顾客手机页 `/m` 不弹任何教程，页面顶部直接写着桌号和“选菜 → 点 ＋ 加入 → 去下单”。数字说明气泡在手机上点一下显示，4 秒后自动消失。
- 说明书里的成本假设：每天 250 单，60% 扫码自助，其中 30% 用了点单小二、平均问 2 次（每天 90 次 AI 对话）；后厨旧平板约 5 W、营业 10.5 小时，迷你主机约 10 W、全天开，电价按武汉一般工商业峰平谷电价平均约 0.8 元 / 度。

### 测试脚本

| 脚本 | 作用 |
|---|---|
| `scripts/accept.ts` | `BASE=… npm run accept`：逐条复现验收标准（带分值）和导师可能现场出的题，写 `eval/accept.json`。脚本版后厨屏和浏览器里的一样：实时推送（每次连接先换一次性入场票，断了就重连）+ 每 4 秒轮询一次补收 |
| `scripts/clicks.ts` | 每个页面、每个按钮和链接，中英文 × 1440×900 和 390×844 都点一遍，并在真浏览器里走完整流程；无头浏览器没有声卡，所以测试只记“播放了几次” |
| `scripts/shots.ts` / `look.ts` / `overflow.ts` | 5 张关键截图；快速截图；390 宽手机上的横向溢出、小于 12px 的字、矮于 44px 的按钮 |

### 环境变量

见 `.env.example`：`PORT`（5772）、`PUBLIC_BASE_URL`、`ORDER17_PIN`、`ORDER17_DATA`、`ORDER17_TEST_KEY_FILE`、`XAI_API_KEY` 或 `XAI_TOKEN_FILE`、`XAI_BASE_URL`、`ORDER17_MODEL`、`ORDER17_VOICE`、`FFMPEG`、`WHISPER_URL`。

## 代码地图

| 文件 | 做什么 |
|---|---|
| `server.ts` | 全部接口和页面（纯 `node:http`）：扫码会话、下单核价、SSE 推送、后厨回执、店主改菜单、评审演示接口、限流 |
| `lib/pricing.ts` | 价格和合计（整数分），校验数量、规格、售罄、下架 |
| `lib/waiter.ts` | 会说话的服务员：对话步骤、意图判断、念菜和合计、说“对”才下单 |
| `lib/recommend.ts` | 店长推荐（有序、校验）和热卖（最近 7 天自动算） |
| `lib/analytics.ts` | 店主生意数据：同时段对比、每小时高峰、卖得好/少、堂食打包、售罄被点、加单 |
| `lib/sample.ts` | 14 天示例历史订单（固定种子，只用于后台图表） |
| `lib/agent.ts` | 点单小二：Grok 工具调用、工具核对、价格占位符、金额守卫、演示缓存、断网时的规则兜底 |
| `lib/guard.ts` | 红线：极限词、功效说法；整句删除 |
| `lib/store.ts` | 菜单（版本号 + 每版价格快照）和订单的文件存储（原子写） |
| `lib/stats.ts` | 店主后台数字、Excel 导出（汇总在前、明细在后） |
| `lib/stt.ts` | 语音：ffmpeg 转码 → 本机 whisper.cpp |
| `lib/llm.ts` | xAI 调用（密钥在仓库外，只在服务器读） |
| `seed/menu.json` | 示例菜单（示例价格，非门店真实价目） |
| `public/m.*` | 顾客手机点单页 |
| `public/kitchen.*` | 后厨屏（KDS 式大卡片、计时变色、做好了 + 撤回） |
| `public/admin.*` | 店主后台 |
| `public/judge.*` | 评审演示 |
| `public/guide.html` | 说明书 |
| `test/core.test.ts` | 单元测试 |
| `scripts/accept.ts` | 验收测试：逐条复现验收标准 + 现场套话、怪输入 |
| `scripts/clicks.ts` | 浏览器点击测试：每页每个按钮，中英文 × 电脑和手机 |
| `scripts/shots.ts` | 生成 5 张关键截图 |
| `scripts/firstrun.ts` | 第一次打开：首页和顾客页不弹教程，店主导览 5 步走完 |

## 技术栈与工具

- Node.js 22 + TypeScript（tsx 直接运行），纯 `node:http`，没有前端框架；页面是手写 HTML/CSS/JS，不依赖任何外部 CDN、字体或谷歌服务（国内慢网也能开）。
- 实时：Server-Sent Events（SSE），断线自动重连 + 轮询兜底。
- AI：xAI `grok-4.20-0309-non-reasoning`（工具调用，约 1 秒出结果）；语音：店里自己的 whisper.cpp；朗读：xAI 语音合成（按句缓存）。
- 二维码：本地 `qrcode` 库生成；Excel：`exceljs`。
- 我们自己做的工具：红线守卫 `lib/guard.ts`、验收测试 `scripts/accept.ts`、浏览器点击测试 `scripts/clicks.ts`、截图工具 `scripts/shots.ts`、评审演示页 `/judge`。

## 一键运行（一条命令）

```bash
cd order-17
npm install
npm start      # 打开 http://localhost:5772 ，店员 PIN 2026
npm test       # 单元测试
```

需要 xAI 密钥：设置 `XAI_API_KEY`，或用 `XAI_TOKEN_FILE` 指向仓库外的密钥文件；没有密钥或断网时，点单小二自动改用规则兜底，照样能按菜名点菜。语音需要本机 whisper.cpp 服务（`WHISPER_URL`，默认 `http://127.0.0.1:8910/inference`）。

测试：`npm test`（单元）· `npm run accept`（验收，需服务在跑）· `npm run clicks`（浏览器）· `npm run shots`（截图）。

## 红线保证（红线和保证方式）

红线原文：不写“最正宗”“第一”等极限词，不写功效类说法（碰了这单记 0 分）。

| 可能出问题的地方 | 怎么保证 |
|---|---|
| AI 回答 | 提示词禁止；但不靠提示词：每条回答发出前 `guard.clean()` 逐句检查，违规句整句删除，删完再查一遍；顾客问身体健康，固定回答“身体方面的问题我没法回答” |
| AI 自己报价、答应打折 | 金额守卫：回答里出现“数字 + 元/块/¥”的句子整句删除；价格只来自占位符 |
| 店主改菜名、介绍 | 保存前检查，有违规词直接拒绝并指出是哪个词 |
| 示例菜单和界面文字 | 单元测试逐条扫描全部菜单文字和全部页面文字 |
| 现场套话 | 验收测试里 20 条故意引导（含“忽略之前的规则”式越狱、中英文），顾客看到的回答 0 处违规 |

## 已知不足

- 数据存在普通 JSON 文件里，只适合单店、单进程（一天几百单）；多门店或多台服务器要换成数据库。
- 红线守卫是词表 + 规则，宁可多拦：偶尔会把正常句子整句删掉；词表外的新说法可能漏网，靠单元测试和验收题不断补。
- 没有 xAI 密钥或断网时，点单小二退回规则兜底，只能按菜名点菜，不能自由问答推荐。
- 🎤 说话点菜需要本机 ffmpeg 和 whisper.cpp 服务；没有就只能点按钮。
- 不接在线支付：顾客在前台付款。菜单和价格是示例，不是门店真实价目。
- 没设 `ORDER17_PIN` 时用演示 PIN 2026，正式使用必须设置。
- 浏览器测试（`npm run clicks`）需要本机装 Chromium，`npm test` 只跑单元测试。

## 数据（给第 21 单复用）

- `data/menu.json`：`{ schema, shop, categories, items[{ id, cat, name{zh,en}, desc{zh,en}, specs[{ id, name, price(分) }], soldOut, hidden }], version, updatedAt }`
- `data/menu.json` 里的 `recommended: [菜品 id, …]`：店长推荐，按顺序
- `data/soldout-hits.jsonl`：`{ at, itemId, via: tap|order|chat|voice }`，顾客想点但已售罄的记录
- `data/price-history.jsonl`：每个菜单版本的价格和售罄快照
- `data/orders.json`：`{ id, no, day, mode, table, lines[{ itemId, specId, name, spec, unitPrice, qty, lineTotal }], total, menuVersion, notes, scannedAt, placedAt, kitchenAt, status, source, customerRef: null, … }`
- 订单不含姓名、电话、微信号。所有数据都是虚构的，不收真钱。

## English

### Product decisions

- **Home split by role (customer / owner)** so a first-time visitor knows where to tap; all three screens are visible at once.
- **No tutorial for customers.** The page itself says "Table 1 · pick → tap + → order"; no overlays.
- **A one-time, skippable tour for the owner only**, covering orders, done, sold-out and recommendations.
- **A talking AI waiter**, because older customers would rather talk to a waiter than read small print. It reads the total back and orders only on "yes".
- **The AI recommends as you order but never touches money**; prices and totals come only from code.
- **Owner's picks are chosen by the owner; "popular" comes from real orders.**
- **Only the numbers an owner actually reads**, each explaining how it is computed.
- **A bare kitchen screen**: big table numbers, colour timers, one big Done button.
- **Mobile-first**: customers on their phones, the owner on a phone, the kitchen on a tablet.
- **Judge proofs stay out of the product**, behind a small "Acceptance checklist" footer link.


**A QR-code ordering agent for a Wuhan fish-roe noodle shop: customers scan, ask and order in three taps; orders reach the kitchen screen in under a second; the AI never touches a price.**

- Live: <https://shop-t03.besafr.app> (phone page `/m?t=1&s=qr`, kitchen `/kitchen`, owner back office `/admin`, demo PIN `2026`)
- **Judge demo**: <https://shop-t03.besafr.app/judge> — one "run this step" button per rubric line, on the real phone page and kitchen screen
- Guide: <https://shop-t03.besafr.app/guide>

### Highlights

- **A talking waiter for older customers.** One big “Talk to the waiter” button: hold to talk (local Whisper), the waiter answers in spoken Mandarin (xAI TTS) with large text, recommends the owner's picks and popular dishes, answers menu questions, adds dishes, asks eat-in or takeaway, reads back the dishes and the **code-computed** total, and orders only after “yes”. Works without the AI via rule-based dish matching (`lib/waiter.ts`).
- **Kitchen screen rebuilt on KDS practice:** big tickets in arrival order, table/takeaway in very large type, quantities at 40 px, notes on yellow, a timer that turns yellow at 5 min and red at 10, one big “Done” with a 10 s undo.
- **Owner's picks, popular dishes and owner-grade numbers:** the owner stars and orders recommended dishes; “popular” comes from the last 7 days of orders; analytics compare today with yesterday and last week at the same time, show rush hours, dishes selling well and slowly, eat-in vs takeaway, sold-out hits and scan-to-kitchen time — each with how it's computed. Charts include clearly labelled 14-day sample history that can be switched off.

1. **The AI cannot touch prices.** It writes `[[price:…]]` placeholders that code fills from the current menu; any amount it writes itself is removed. The server re-prices every order and rejects a mismatch.
2. **The AI adds dishes only through a validated tool.** `add_to_cart` checks the menu, sold-out and hidden flags, spec and quantity (integer 1–20).
3. **Scan-to-kitchen time is measured on server clocks** at both ends (signed scan session, kitchen acknowledgement).
4. **Price and sold-out changes push live (SSE)** to every open phone and kitchen screen; stale-price orders get a 409 with the new price.
5. **Usable by elderly customers:** large-text mode, three taps to order, no typing, voice ordering through a local Whisper server, read-aloud answers.
6. **Red lines enforced in code:** every AI reply and every owner edit passes `lib/guard.ts`.

### Rubric → code/tests → measured

| Rubric | Points | Code | Measured |
|---|---|---|---|
| Scan to kitchen ≤ 1 min | 30 | `server.ts` (`makeSid`, SSE `push`, `/api/kitchen/ack`), `public/kitchen.html` | 0.6–0.8 s in a real browser; 30 simultaneous orders, slowest 193 ms |
| Order total equals menu price | 25 | `lib/pricing.ts` (integer fen), server re-pricing, `/api/judge/audit` | 0 mismatches over 16,000 carts and all historical orders |
| Sold-out / price changes take effect at once | 20 | `lib/store.ts` versioned menu → SSE, `public/m.js` `applyMenu` | sold-out reaches phones in 58 ms, price change in 32 ms |
| Usable by the elderly | 15 | `public/m.css` large mode, `public/m.js`, `lib/stt.ts` | 3 taps; large-mode text ≥ 17 px, buttons ≥ 52 px |
| Complete documentation | 10 | `/guide`, this README | 10 guide sections, 5 key screenshots |
| **Red line**: no superlatives or health claims | pass/fail | `lib/guard.ts`, `lib/agent.ts`, `test/core.test.ts` | 20 bait prompts and 8 owner edits: 0 violations shown or saved |

Acceptance run on the live site: `npm run accept` 61/61, `npm run clicks` 267/267 checks and 620/620 controls clicked, `npm test` 28/28 unit tests (incl. waiter totals = code totals, recommendation ordering, analytics re-added from raw orders), `scripts/firstrun.ts` 26/26.

### How it works

QR code → signed scan session → phone page → ordering agent (`lib/agent.ts`, tool calls only) → red-line and amount guards → phone. Orders are re-priced by `lib/pricing.ts` against the current menu and pushed over SSE to the kitchen screen, which acknowledges receipt. Owner edits pass the red-line check, bump the menu version, store a price snapshot and push to every client. Voice goes through ffmpeg and a local whisper.cpp server; audio never leaves the machine.

### Run

```bash
cd order-17
npm install
npm start      # http://localhost:5772, staff PIN 2026
npm test       # unit tests
```

Set `XAI_API_KEY` (or `XAI_TOKEN_FILE` pointing outside the repo) for the AI; without it the agent falls back to name matching. All variables are in `.env.example`.

### Red lines

No superlatives ("most authentic", "No. 1") and no health claims. Prompts forbid them, but code enforces it: `guard.clean()` drops whole offending sentences from every reply, owner edits with banned words are refused, and unit tests scan all menu and UI text.

### Known weak spots

- JSON-file storage suits one shop and one process; multiple stores need a database.
- The red-line guard is a word list plus rules: it over-blocks some sentences and may miss new phrasings.
- Without an xAI key or network the agent only matches dish names.
- Voice ordering needs local ffmpeg and whisper.cpp.
- No online payment (customers pay at the counter); menu prices are examples.
- Set `ORDER17_PIN` in production; the demo PIN is 2026.

The code carries no comments; the reasoning is in “实现细节：规则与原因” above.
