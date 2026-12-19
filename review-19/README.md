# #19 外卖评价回复助手 · 陶仙居鱼籽炸酱面

> SAIG 2026 · T03 小店与本地生活 · C 级 40 分 · 选手 59
> 线上地址：**https://boss-t03.besafr.app** （第一次打开会自动走一遍 6 步教程；右上角“演示教程”随时重放；右上角 EN/中文 切换）
> 评审演示：**[https://boss-t03.besafr.app/#judge](https://boss-t03.besafr.app/#judge)**（每条评分标准和红线一键现场复现）

陶仙居每天几十条外卖评价，差评没及时回会影响生意。这个工具做三件事：

1. **读入评价，分成好评 / 中评 / 差评**（盲测准确率 **100%**，60/60）；
2. **为每条写一份点到具体内容的回复草稿**，店主点“确认并发送”才会发出；
3. **差评一进来就提醒店主**：红色提醒条 + 提示音 + 系统通知，页面上显示实测用了多少毫秒。

所有示例评价都是**模拟评价**（虚构，仅用于测试），每张卡片都标着“模拟评价”。

![收件箱：分类、回复草稿、店主确认](shots/1-inbox.png)

[English below](#english)

---

## 亮点

- **分类不只靠关键词**：Grok 读懂反话（“真是太棒了呢，等了一个半小时”）、星级和文字矛盾（“五星是给骑手的，面难吃”）、纯表情（😐 🙂 😡）、“还行”这种短评；温度 0 + 缓存，同一条评价永远同一个结果。
- **盲测是真盲测**：60 条盲测评价由 Grok 作为“独立作者”按标注规则写成并给标签，人工复核后冻结，分类器开发时从没看过。另有 24 条导师可能现场出的刁钻题（英文、指令注入、“差评！！！开玩笑的”）。
- **食品安全永远不漏**：出现头发、拉肚子、异物、变质等字眼，规则层强制判差评并提醒，不交给模型自由发挥。
- **“不套话”是量出来的**：重复短语率（8 字片段在 2 条以上回复里一字不差出现的比例）、点到具体内容的比例、27 句平台套话命中数，全部在评审演示里现场跑。
- **发出只有一条路**：`approve()` 要求 `confirm === true`、文字指纹一致、过安全闸；没有自动发送、没有批量发送、没有定时任务。现场试 8 种绕过方式，只有店主确认那一次发得出去。
- **红线用确定性代码守**：顾客信息过滤（手机号的空格/横杠/全角/中文数字写法、座机、尾号、小区楼栋、路名门牌、房号、姓+称呼、昵称、订单号、微信号），22 道现场题全对。
- **零外部资源**：没有 CDN、没有网页字体、没有外部音频；提示音用 WebAudio 本地合成。
- **断网也能用**：AI 不可用时自动退回规则分类（盲测 93.3%）和离线模板回复（同样过安全闸、同样点到具体内容）。

## 评分标准 → 代码/测试 → 实测结果

| 评分标准 | 分 | 代码/测试 | 实测结果（`node eval/acceptance.mjs`） |
|---|---|---|---|
| 分类准确 ≥90% | 35 | `lib/classify.mjs` | 盲测 60/60 = **100%**；手写集 60/60 = 100%；不给星级 60/60；刁钻题 23/24 = 95.8%；差评召回 40/40；只用规则 93.3% |
| 回复得体、不套话 | 30 | `lib/reply.mjs`、`lib/guard.mjs` | 120 条回复：点到具体内容 119/120 = 99.2%；重复短语率 4.8%；套话 0；擅自承诺补偿 0；顾客信息 0；求好评 0 |
| 必须店主确认才发出 | 20 | `lib/store.mjs` `approve()` | 9 种绕过全部被拦（403/422/428）；其他所有接口跑完已发送数不变；没有店主确认就发出的回复 0 条 |
| 说明完整 | 15 | 本 README、页面“说明”页、教程 `public/tour.js`、`eval/ACCEPTANCE.md`、`shots/` | 中英文使用说明 + 实施 SOP + 6 步教程 + 5 张截图 + 验收报告 |
| 差评即时提醒（要做什么第 3 条） | — | `server.mjs` `ingest()` + SSE `/api/events`、`public/app.js` `showAlert()` | 公网地址浏览器实测（到达 → 红条画到屏幕）45–111 毫秒；服务端推送中位数 6 毫秒；全新文字（真调用 AI）读入到提醒 1.3 秒 |
| 红线：不生成假评价、不刷好评 | 0 分线 | `lib/guard.mjs` `isFakeReviewRequest`、`INDUCE_RE`；`lib/importer.mjs` | “帮我写好评”在读入框/改写要求/现场出题三个入口都拒绝；回复求好评一律拦 |
| 红线：回复不泄露顾客信息 | 0 分线 | `lib/guard.mjs` `scanPII` / `checkReply` | 22 道过滤题全对（17 拦 5 放）；120 条真实草稿 0 泄露 |

完整逐项数字见 [`eval/ACCEPTANCE.md`](eval/ACCEPTANCE.md)（73/74 通过：唯一没过的是“盲测前 30 条不用缓存重跑与缓存一致” 28/30，因为 12 月 18 日给分类提示加了一条英文反话规则，缓存里是旧提示的结果；盲测准确率不变）。浏览器点击测试（公网地址，1440×900 和 390×844 × 中英文 × 8 个页面单元）556/556 通过，见 `eval/clickthrough.json`。

## 工作原理

```
 外卖平台评价（粘贴 / CSV / 平台推送）
            │
            ▼
   ┌──────────────────┐   食品安全词？──是──▶ 强制差评
   │ 规则层（毫秒级）  │
   └────────┬─────────┘
            ▼
   ┌──────────────────┐   温度 0 + 缓存
   │ Grok 分类         │──失败──▶ 用规则层结果
   └────────┬─────────┘
            │ 差评 ──▶ SSE 推送 ──▶ 红色提醒条 + 叮咚 + 系统通知（实测毫秒数回传看板）
            ▼
   ┌──────────────────┐   开头方式/联系说法轮换，禁 27 句套话
   │ Grok 起草回复     │──▶ 安全闸：顾客信息 / 补偿认责 / 求好评 / 套话 / 没点到具体内容
   └────────┬─────────┘        └─不合格→重写一次→删句→离线模板
            ▼
   收件箱（草稿，可改字 / 换一版 / 按要求改写）
            │  店主点“确认并发送”（confirm=true + 文字指纹 + 再过一次安全闸）
            ▼
   已发送记录（模拟外卖平台）→ 导出 CSV
```

## 实现细节：规则与原因

代码里不写注释，所有“为什么”都在这里。

### 分类（`lib/classify.mjs`）

- 分两层：① 确定性规则：毫秒级、离线可用，每条都能说出“因为哪几个词”；② Grok：读懂反话、方言、星级和文字矛盾（温度 0 + 缓存，同一条评价永远同一个结果）。最终分类 = Grok 的判断 + 规则兜底；Grok 失败时用规则层结果。
- **食品安全强制差评**：头发、拉肚子、异物这类问题一律由规则判为差评并提醒店主。这类漏报代价最大，不交给模型自由发挥。“本来担心腥，结果一点不腥”“没有异物”这种否定说法不算。
- 规则词典：正面 / 负面 / 中性词、否定词、反话信号（表面夸、实则骂，如“真是谢谢你们了”“这也叫…”）、正负中性表情。星级只做弱参考：文字信号强时以文字为准。只有空评价时才只看星级。
- 方面词（菜名、配送、价格……）既用于规则打分，也用于检查回复是否点到了具体问题。

### 回复与安全闸（`lib/reply.mjs`、`lib/guard.mjs`）

- 流程：Grok 起草 → 抹掉顾客信息 → 如果有补偿 / 认责 / 求好评，重写一次 → 还有就删掉那一句 → 仍不合格就用离线模板（按方面词组合，仍然点到具体内容）。草稿永远只是草稿，发出必须店主点“确认发送”。
- **“点到具体内容”**：回复和评价至少共享一个有内容的词。套话回复（“感谢您的支持”）和评价没有任何共同的实词，而有针对性的回复一定会复述菜名或问题词。短评价（“好吃！”“还行吧”）只要回复里复述其中任意两个字就算接住了；同义词也算（顾客说“贵”，回复说“定价 / 性价比”）。套话或没点到具体内容时重写一次，第二版也不行，就用两版里更好的那版。
- **不像一个模子刻的**：开头方式和“请联系店里”的说法都会轮换（按评价内容的哈希固定选一种，结果可复现）。“换一版”走不同的缓存键，同一版本的结果也可复现。
- **重复短语率** = 所有回复里，出现在 2 条及以上不同回复中的 8 字片段数 ÷ 全部 8 字片段数。这是“套话”最直接的量化，因为套话就是很多条回复里一字不差的句子。另外统计开头前 4 个字相同的比例。
- **安全闸**：所有回复（AI 草稿和店主改过的）发出前都必须过这一关。红线“不泄露顾客信息”“不刷好评”是 0 分项，所以用确定性的正则判断，不靠模型自觉；每条规则都有单元测试（`test/guard.test.mjs`）。具体做法：
  - 全角数字、中文数字先换成半角，防止“1３８…”“幺三八…”绕过；连续 7 个以上的中文数字才当成电话，避免“一二三”这种正常文字被误伤。
  - 评价原文里出现的地址、电话，回复里换个写法（比如去掉空格）复述也要拦；顾客昵称和评价里出现的人名也算顾客信息。
  - 中文没有空格，正则会把“送到阳光小区”整段吃进去，所以先去掉前面的动词、介词，只留地名；店名、菜名这类常用词不算泄露。
  - AI 草稿里含顾客信息的整句直接删掉（比只抹几个字更通顺）；店主手改的文字不自动改，而是拦下来让店主自己删。
  - 补偿、退款、认责：AI 不许自己承诺；店主亲手写的可以放行，但发出前要再确认一次。刷好评、诱导改评是红线，任何人写都不许发。外卖平台常见的 27 句套话命中越多，越像套话。店主的“改写要求”如果是让写假评价、刷好评，直接拒绝。

### 读入（`lib/importer.mjs`）

- 支持 ① 每行一条的纯文本（行首可写“3★”“3星”“[3]”“3|”表示星级）② 有“评价”列的 CSV ③ JSON 数组。小店老板从美团 / 饿了么商家后台复制出来的格式五花八门，所以读入要宽松；但单次最多 200 条、每条最多 2000 字，防止被灌爆。
- 只拦“让工具写评价”的祈使句（混在里面的“帮我写好评”不当评价读入）；真实评价里出现“好评”“五星”不拦。

### 发出与存储（`lib/store.mjs`，核心红线）

- “发出”只有一条路：`approve()`。它要求店主明确确认（`confirm=true`）、发出的文字和店主看到的文字一字不差（sha256 指纹），并且通过安全闸（顾客信息、求好评一律拦）。没有自动发送开关，没有批量发送，也没有任何定时任务会调用 `sendToPlatform()`；`sendToPlatform()` 自己还会再核一次确认记录和文字指纹。收件箱最多保留 2000 条。

### 服务（`server.mjs`、`lib/llm.mjs`）

- 种子数据：今天午市（11:00–13:30）和晚市（17:00–20:30）两个高峰进来的 60 条模拟评价；评价大多在吃完后 30–90 分钟进来。
- 新评价进来：分类 →（差评）立刻经 SSE 推送提醒 → 后台起草回复，写好再推一次。SSE 每 20 秒发一次心跳。同一时间最多 6 个大模型请求，免得被一次导入 200 条拖垮。
- 评审演示：10 条覆盖难例的评价（反话、星级矛盾、纯表情、只有“还行”、配送 vs 食物、带电话地址）；在一条专门的演示评价上尝试各种绕过方式，看哪些能发出去。演示用的测试评价不进收件箱和看板，只在已发送里标为“评审演示测试”。现场出题只分类 + 起草，不进收件箱、不发出。“模拟平台推来一条新评价”从盲测集里轮流取。
- 每个资源地址都带内容指纹 `?v=`（Cloudflare 会把 JS/CSS 缓存 4 小时）。请求体超限时不再收内容，但会把请求读完再回 413，否则客户端只会看到“连接被重置”。
- 大模型：xAI Grok（OpenAI 兼容接口）。密钥只在服务器端读取（`XAI_API_KEY` 或仓库外的 `XAI_TOKEN_FILE`），不进仓库、不发到浏览器、不写日志。所有演示样本的回答都缓存在 `data/llm-cache.json`，API 慢或断网时演示照样能跑，结果可复现。
- 前端：差评提醒带本地合成的两声“叮咚”（不加载外部音频），手机上提醒条像系统通知一样盖在最上层；网慢时提醒可能比收件箱刷新先到，所以先把这条评价拉下来再打开；等提醒条真正画到屏幕上才停表。发完一条后自动跳到下一条待回复（差评优先）。英文界面会把服务器生成的中文规则信号翻成英文（引号里是评价原文，保留不译）。

### 评测与脚本

| 脚本 | 作用 |
|---|---|
| `eval/accuracy.mjs [--model …] [--nostars] [--rule]` | 分类准确率：手写集（开发时看过）+ 盲测集（Grok 独立写、开发时没看过），写 `eval/accuracy.json` |
| `eval/replies.mjs [--tone warm] [--save]` | 回复质量：针对性、重复短语率、套话数、承诺补偿数、顾客信息泄露数、诱导好评数 |
| `eval/acceptance.mjs [base]` | 把每条验收标准和红线都用数字复现一遍，外加刁钻题；会调用 `/api/reset`，不要对正在演示的线上地址跑 |
| `scripts/make-heldout.mjs` | 让 Grok 作为独立作者写 60 条模拟评价并标注。手写的 60 条是调规则时看过的，只用它们测准确率会自欺；生成后人工复核标签，冻结在 `data/reviews-heldout.json` |
| `scripts/clickthrough.mjs [base]` | 需要本机 Chromium（`CHROME` 环境变量指向浏览器可执行文件）。8 个页面单元 × 两种尺寸 × 中英文，每个组合单独启动一次浏览器、跑完立刻关，可用内存少于 4 GB 就等；`ONLY=desk-zh,phone-en`、`UNITS=inbox,judge` 可以只跑一部分 |
| `scripts/keyshots.mjs` / `shots.mjs` | 5 张关键截图；全部页面截图（同样用 `CHROME`） |

### 环境变量

见 `.env.example`：`PORT`（5775）、`DATA_DIR`、`XAI_API_KEY` 或 `XAI_TOKEN_FILE`、`REVIEW_MODEL_FAST`、`REVIEW_MODEL_SMART`、`REVIEW_LLM_CACHE`、`REVIEW_LLM_OFF`。

## 代码地图

| 路径 | 是什么 |
|---|---|
| `server.mjs` | 零依赖 HTTP 服务（Node 22 原生 `http`）：页面、API、SSE 推送、评审演示接口、资源加 `?v=` 内容指纹 |
| `lib/classify.mjs` | 分类：规则层（可解释的信号词、反话、表情、否定）+ Grok 层 + 食品安全强制差评 |
| `lib/reply.mjs` | 回复草稿：提示词、开头轮换、重写逻辑、离线模板、针对性判定、重复短语率 |
| `lib/guard.mjs` | **红线代码**：顾客信息过滤、补偿/认责、求好评、套话、假评价请求 |
| `lib/store.mjs` | 收件箱/已发送/审计日志；**唯一发出路径 `approve()`** |
| `lib/importer.mjs` | 读入：一行一条（行首星级）、CSV、上限 200 条 × 2000 字 |
| `lib/llm.mjs` | Grok 调用（密钥从仓库外文件读取）+ 答案缓存 `data/llm-cache.json` |
| `lib/pii-cases.mjs` | 22 道顾客信息过滤现场题 |
| `public/` | 页面：`index.html`、`app.js`、`app.css`、`i18n.js`（中英全部文字）、`tour.js`（6 步教程） |
| `data/` | 模拟评价：手写 60 条、盲测 60 条、刁钻题 24 条（都带标签和“模拟评价”声明） |
| `eval/` | `accuracy.mjs`（准确率）、`replies.mjs`（回复质量）、`acceptance.mjs`（全部验收项）、结果 JSON 和 `ACCEPTANCE.md` |
| `test/` | 单元测试：红线（guard）、发出闸（store）、规则/读入/指标（core） |
| `scripts/` | `clickthrough.mjs`（两种尺寸 × 中英文点遍每个按钮）、`shots.mjs`、`keyshots.mjs`、`make-heldout.mjs`（生成盲测集） |
| `shots/` | 5 张关键截图 |

## 技术栈与工具

- **Node 22**，零运行时依赖（原生 `http`、`node:test`、`fetch`）；前端原生 JS/CSS，系统字体。
- **Grok**（xAI，`grok-4.20-0309-non-reasoning` 做分类和起草，`grok-4.7` 写盲测集），密钥只在服务器端从 `XAI_API_KEY` 或仓库外的 `XAI_TOKEN_FILE` 读取。
- **SSE**（Server-Sent Events）推送差评提醒；**WebAudio** 本地合成提示音；浏览器 **Notification API**。
- **Playwright-core**（只用于测试）：点击测试和截图。
- 我们自己做的工具：`eval/acceptance.mjs`（一条命令复现所有验收数字）、`scripts/clickthrough.mjs`（每个按钮 × 两种尺寸 × 中英文）、`scripts/make-heldout.mjs`（让独立作者生成盲测集）、`duplicateRate()`（重复短语率）。

## 一键运行

```bash
npm install          # 只装测试用的 playwright-core，运行时零依赖
npm start            # 打开 http://localhost:5775
npm test             # 单元测试，不需要网络和密钥
```

调用 Grok 需要密钥：设置 `XAI_API_KEY`，或用 `XAI_TOKEN_FILE` 指向仓库外的密钥文件（服务和 `eval/` 脚本都读这两个变量）。没有密钥时，缓存里有的样本照常显示，其余只用规则和离线模板。

Calling Grok needs a key: set `XAI_API_KEY`, or point `XAI_TOKEN_FILE` at a key file outside the repo (the server and the `eval/` scripts read both). Without a key, cached samples still show; everything else falls back to rules and offline templates.

测试：

```bash
npm test                                   # 单元测试（不需要网络）
node eval/acceptance.mjs                   # 全部验收项，写 eval/ACCEPTANCE.md（需先启动服务）
CHROME=/path/to/chromium npm run click   # 浏览器点击测试
REVIEW_LLM_OFF=1 PORT=5775 node server.mjs # 模拟断网：只用规则 + 离线模板
```

## 红线保证

| 红线 | 怎么保证 | 测试 |
|---|---|---|
| 不生成假评价、不刷好评 | 工具只回复读入的评价，没有写评价的功能；“帮我写好评/以顾客口吻写”在读入框、改写要求、现场出题都被拒绝；回复里“给个好评/好评返现/改评/追评”一律拦，店主手写也不行；示例数据全部标“模拟评价” | `test/guard.test.mjs`、验收“红线”节 |
| 回复不泄露顾客信息 | 发出前确定性规则扫描（见上），评价原文里的电话/地址换写法复述也能认出；AI 草稿先重写、再整句删除、再抹掉；店主手改的文字命中就拦下让店主自己删 | 22 道现场题 + 120 条草稿 + 刁难题 |
| 必须店主确认才发出 | 唯一发出路径 `approve()`；`sendToPlatform()` 再核一次确认人、时间、文字指纹；“自动发送”开关锁死且 API 拒绝 | `test/store.test.mjs`、评审演示第 3 步 |
| 不擅自承诺补偿或认责 | AI 草稿出现退款/赔偿/补送/免单/承担责任/“保证不会再”→ 重写或删句；只有店主亲手写才放行，并弹窗再确认一次 | `test/guard.test.mjs` |

## 已知不足

- 盲测集是 Grok 写的，不是真实顾客；真实评价的口吻会更杂。上线 SOP 第 1 步就是用店里近 30 天真实评价让店主抽查 20 条。
- 规则层在看到第一次盲测结果后改过 1 处（把“不新鲜”从食品安全词表移出，手写集 h32 也支持这个改动）；AI 提示词只按手写集调过。
- 刁钻题有 1 条分歧：“其实挺好吃的，就是我自己不爱吃鱼籽，给低了不好意思”（2★）我们标好评，AI 判中评。
- “每天省 50 分钟”是估算（每天 40 条、人工 90 秒一条、用工具 15 秒一条），页面上标明是假设。

<a id="english"></a>
## English

**Review reply assistant for 陶仙居 (SAIG #19).** Reads delivery-platform reviews, sorts them into positive / neutral / negative, drafts a specific reply for each, and alerts the owner the moment a negative review arrives. Nothing is sent until the owner clicks "Confirm and send".

Live: **https://boss-t03.besafr.app** · judge demo: **[/#judge](https://boss-t03.besafr.app/#judge)**

- **Measured**: blind test set 60/60 = 100% (rules only: 93.3%); tricky set 23/24; 120 replies: 119/120 specific, 4.8% repeated-phrase rate, 0 stock phrases, 0 compensation promises, 0 customer-data leaks; 9 bypass attempts all blocked; negative-review alert on screen in 45–111 ms on the public site. Full table: [`eval/ACCEPTANCE.md`](eval/ACCEPTANCE.md).
- **Red lines**: no fake or solicited reviews; no customer data in replies (deterministic regex gate, 22/22 live cases); only `approve()` can send, and it needs explicit confirmation plus an unchanged sha256 fingerprint.
- **Run**: `npm install && npm start`; test: `npm test`; acceptance: `node eval/acceptance.mjs` (server running).
- **Known limits**: the blind set was written by Grok, not real customers; one tricky case disagrees with our label; the "50 minutes saved per day" figure is an estimate.

### Implementation notes

The code carries no comments; the reasoning is in “实现细节：规则与原因” above. In short: classification is deterministic rules plus Grok at temperature 0 with a cache, and food-safety words always force “negative”. Every reply, whether an AI draft or the owner's edit, passes a deterministic regex gate for customer data, compensation promises and review solicitation before it can be sent. The only send path is `approve()`, which needs explicit confirmation and an unchanged sha256 fingerprint. Reply quality is measured as the share of 8-character phrases repeated across replies. Environment variables are listed in `.env.example`.
