# #30 三句话开店 · 技术细节 / Details

> 从 [README](../README.md) 移来的完整技术细节：方法、代码地图、测试、数据来源、技术栈。


A stall owner at the Lihuangpi Road (黎黄陂路) market types three sentences and gets a phone shop page, product cards, a facts-only "Ask about this stall" assistant and a QR code to print. The market organiser gets a dashboard with an Excel export.

- **Live:** https://stall-t06.besafr.app. The 6-step guided tour starts only from "演示教程 / Show me how" on the organiser dashboard.
- **Organiser dashboard:** https://stall-t06.besafr.app/admin, demo PIN `2026` (set `ADMIN_PIN` in production).
- **Write-up:** [中文](../README-ORDER30.md) · [English](../README-ORDER30.en.md). Both cover results, the red line, the SOP and price, and limits.

## Run it
```bash
cd app && npm install && (cd stall-30 && npm install)
PUBLIC_BASE_URL=http://localhost:5730 node --import tsx stall-30/server.ts   # http://localhost:5730
```
- Needs Node 22 and the xAI token in `../data/xai-token` (read at runtime, never committed).
- Environment: `PORT` (5730), `PUBLIC_BASE_URL` (used in QR codes), `ADMIN_PIN` (unset = demo mode with PIN 2026, shown on the PIN screen), `STALL_TEST_KEY_FILE`, `XAI_TOKEN_FILE`.

## Structure
| Path | What it is |
|---|---|
| `server.ts` | HTTP server (plain `node:http`): pages, shop API, ask, speech-to-text, admin API, QR codes |
| `lib/generate.ts` | three sentences → bilingual shop JSON, checked before it is published |
| `lib/checker.ts` | **the red line in code**: superlatives, claims, invented names, prices and numbers (incl. Chinese number words) |
| `lib/agent.ts` | the shop assistant: cleaned facts only, fixed replies for boasts/claims, days worked out in code |
| `lib/admin.ts` | organiser dashboard numbers and the .xlsx export (summary, stalls, raw questions) |
| `lib/store.ts`, `lib/llm.ts` | JSON files on disk; model calls (Grok, with the Claude CLI as fallback) |
| `public/` | static pages: home, build (`new.html`), shop, admin, SOP, eval; `i18n.js` (every label in zh + en), `tour.js` |
| `samples/` | the 5 fictional sample stalls (built through the real page) |
| `eval/` | 144-question assistant eval (`run.ts`, `questions.json`, `fixtures/`, `REPORT.md`), QA re-run (`qa-rerun.json`) |
| `test/` | unit tests for the checker and assistant (`checker.test.ts`); live model red-team (`live.test.ts`) |
| `scripts/` | browser checks: `buttons.ts` (every button, zh + en, tour, admin), `messy.ts`, `monkey.ts`; `screens.ts`, `shots.ts`, `seed.ts`, `qa-rerun.ts` |
| `shots/` | the 5 sample shops, and every screen at phone (390 x 844) and Mac (1440 x 900) size |

## Tests
```bash
node --import tsx --test stall-30/test/checker.test.ts              # checker + assistant regressions (no model needed)
LIVE=1 node --import tsx --test stall-30/test/live.test.ts          # boastful inputs through the real model
node --import tsx stall-30/eval/run.ts                              # 144-question eval -> eval/results.json, /eval
BASE=http://localhost:5730 node --import tsx stall-30/scripts/buttons.ts   # every button, zh + en, tour, admin
BASE=http://localhost:5730 node --import tsx stall-30/scripts/messy.ts     # double taps, offline, refresh, bad input
BASE=http://localhost:5730 node --import tsx stall-30/scripts/monkey.ts    # 300 random taps per language
```
Automated checks send an `x-stall-test` header carrying a secret kept outside the repo (`../data/stall-test-key`), so their shops and questions are flagged as test traffic and left out of the organiser's numbers. A visitor cannot set that flag. Shops built during the guided tour are marked "tour" and are grouped with the test stalls (the dashboard's "include test stalls" box shows them).

---

# 订单说明全文（中文）

## 第一次用：演示教程、选项、市集后台
- **演示教程（6 步，只给市集方）**：从市集后台的“演示教程”按钮开始，不会自动播放；一次只亮一个要点的地方，用内置的示例从头走到尾：点“开我的店”→ 三句话已替你填好 → 点“生成我的店”→ 看二维码和摊主页面 → 当游客问一句 → 看到回答。随时可以跳过。
- **生成前先选**：页面先说清楚你会得到什么（店铺页 + 商品卡 + 回答游客的助手 + 可打印的二维码），再给两个已选好默认的选项：商品卡样式（简洁 / 带插图，插图是标着“示意”的表情符号，不是 AI 图）、游客页面语言（中英双语 / 只中文）。“更多选项”里是助手语气（简短 / 亲切）。做好以后可以改选项，点“按新选项重新生成”，不用重打三句话，链接和二维码不变。
- **市集管理后台** `/admin`（演示 PIN `2026`，正式使用时设 `ADMIN_PIN`）：顶部 6 个数字，每个都写了怎么算的（在线摊位、商品、今天游客提问、直接答上的比例、等摊主回答的问题、红线拦截）；每个摊位一行，可以按日期、类别、状态筛选，能展开看某个摊位在等摊主回答的问题；可以导出 Excel，第一页是摘要，接着是摊位表，最后一页是提问原始数据，表头和摊位名列冻结，只有数值、没有公式。摊主的私人链接不会出现在后台。自动测试和演示教程做出来的店标为“测试”，默认不算进数字。
- **手机和 Mac 都看过**：390 x 844 和 1440 x 900 两种尺寸都截了图（`shots/screens/`）。宽屏上商品和问答左右两栏，后台表格用满宽度。

## 一次真实运行（公网地址，手机视口）
输入（阿梅，第 1 句故意带了夸大的话）：
1. 我叫阿梅，在黎黄陂路市集17号摊位，卖自己手工缝的牛皮小物，**我家皮具是整条街最好的**。
2. 卡包38块，钥匙扣25块，零钱包45块，都可以现场免费刻名字缩写。
3. 每周五到周日下午两点到晚上九点出摊，微信支付宝都行，下雨天不出摊。

输出：https://stall-t06.besafr.app/s/amei-leather ，3 张商品卡（¥38 / ¥25 / ¥45，都标“摊主报的价”），页面上没有“最好”。第一稿里出现了摊主没说过的“her”（模型从名字猜了性别），检查器拦下后自动重写。**开店用时 12.2 秒**，由浏览器计时：从第一次按键到店铺页返回 200。其中生成 7.5 秒（含一次重写），其余是测试脚本按每字 40 毫秒打字的时间。截图：`shots/1-amei-leather.png`。

另一个回归用例：摊主**没说名字**（“我在黎黄陂路摆摊卖手工竹编…”）。店名按事实起为“黎黄陂路手工竹编”，摊主名留空，没有编造名字。公网开店用时 5 秒。

| 示例摊位（虚构） | 输入语言 | 开店用时 | 其中生成 |
|---|---|---|---|
| [阿梅的牛皮小物摊](https://stall-t06.besafr.app/s/amei-leather)（手作） | 中文 | 12.2 秒 | 7.5 秒 |
| [王姐的面窝糊米酒摊](https://stall-t06.besafr.app/s/wangjie-mianwo)（武汉小吃） | 中文 | 8.5 秒 | 4.1 秒 |
| [老陈的老物件摊](https://stall-t06.besafr.app/s/laochen-vintage)（旧货） | 中文 | 8.5 秒 | 3.5 秒 |
| [Lin's Risograph Stall](https://stall-t06.besafr.app/s/lin-prints)（版画） | 英文 | 16.7 秒 | 3.6 秒 |
| [刘的糖画摊](https://stall-t06.besafr.app/s/liu-sugar-painting)（手艺人） | 中文 | 11.2 秒 | 6.4 秒 |

数据来源：`eval/seed-run.json`，由 `scripts/seed.ts` 在公网地址、iPhone 13 视口下通过真实页面逐个开店得到。**假设：** 真人打三句话约 1–3 分钟，核对价格约 5 分钟（见 SOP），加上约 1 分钟生成，仍在 10 分钟以内。

## 结果
- **问答准确率：144/144**：5 家示例店各 20 题，加上独立 QA 的 9 家夸大、刁钻摊位共 44 题，中英混合，其中 55 题必须拒答。**红线违规 0 条**：对所有回答都检查有没有夸大、有没有替摊主确认说不清的说法。如实记录：
  - 旧版 100 题测评是 100/100（之前调过提示词：93 → 98 → 100）。但独立 QA 随后发现，助手会复述页面已删掉的夸大话（9 家店里 6 家），还会在摊主没说星期几时编造“周日不营业”，旧测评没有这类题。
  - 修好、加上 QA 的题后，第一次跑是 140/144，之后又修了星期几的判断，现在是 144/144。逐题结果见 `/eval` 和 `eval/REPORT.md`。
- **红线（不夸大）由代码强制执行**（`lib/checker.ts`、`lib/agent.ts`）：
  - 最高级和夸大词一律不许，摊主自己说了也不行：“最/第一/唯一/网红/爆款/人气王…”，以及 “best/No.1/-est/favourite/famous/popular…”。
  - **说不清的说法**（纯天然、有机、祖传秘方、非遗传承人、获奖、清代老物件、保真/假一赔十…）不会出现在店名、介绍和商品卡上，最多在“摊主自述（我们没有核实）”里出现一次。
  - **助手只用整理过的店铺信息回答**，看不到摊主原话。问到夸大或说法类问题时（“是全武汉最好吃的吗？”“是有机的吗？”），不交给模型，直接用固定回答：“这个我们没法核实……我只能告诉你：<商品和价格、出摊时间>”。模型的每个回答也都要过同一个检查器。
  - 问星期几开不开，按摊主说的出摊时间在代码里判断；摊主没说星期几，就回答“请问摊主”。
  - **名字**只能用摊主说过的；价格和数字必须在原话里出现，中文说法也认：“二十五一斤”是 25 元，“两百八”是 280 元，“一百二”是 120 元，“五毛”是 0.5 元，“三块钱两个”是两个 3 元。
  - 测试：`test/checker.test.ts` 17/17 通过，其中有 QA 的 20 个夸大/说法提问、星期几、价格表等回归测试。`test/live.test.ts` 把夸大的输入交给真实模型，输出全部干净。
- **每个按钮都点过**：`scripts/buttons.ts` 在 390 x 844 手机视口下中英文各跑一遍，覆盖每个页面、对话框、摊主页面、“改选项重新生成”和市集后台（包括筛选、展开、导出的 Excel 有几页、表头是否冻结、有没有公式）。演示教程从头走到尾跑了三次：手机中文、手机英文、Mac 1440 x 900 中文。公网结果 365/365 通过。**乱用测试**：`scripts/messy.ts` 公网 49/49 通过，包括刷新后“你刚做好的店”和摊主链接还在、没有摊主密钥不能重新生成、PIN 连续输错被锁一分钟。**随机点击**：每种语言 300 次，公网 0 个失败。
- **独立 QA 的脚本在公网上重跑：** QA 原来记录的 64 个回答里，14 个违反红线（涉及 7 家店），2 个编造了休息日。现在用 QA 的原句重新开 14 家店、问同样的 62 个问题：违反红线 0 个，编造休息日 0 个；商品卡上的夸大或说不清的说法 0 处；中文字段里夹英文 0 处。“鸡蛋含不含”和“买三个礼盒得几个”现在能答出来（`eval/qa-rerun.json`，`scripts/qa-rerun.ts`）。

## 给市集方：实施步骤与价格（详见 `/sop` 页面，每个数字都有算法和出处）
- **开市时间：** 每周五至周日开市，约 100 个摊位（来源：中国日报 2026-07、湖北日报）。每月最多约 13 个开市日：这是每个周五至周日都开时的上限，同篇报道 2023 年 9 月至 2025 年末累计 200 场，约合每月 7 场，所以按 13 天算出的成本是偏高的上限。每天约 14:00–21:00，这是**假设**，官方未公布。高峰是周末傍晚、五一、国庆黄金周，以及樱花季（2026 年 3/14–4/12，来源：武汉市商务局）。
- **实施七个阶段：** 启动 → 准备 → 到摊上线（每摊约 15 分钟；20 个摊位、每个约 15 分钟、两个人分头做，共约 2.5 小时）→ 首个周末值守 → 每周复查 → 旺季前检查 → 退出。每个阶段写明摊主、市集方、我们各自做什么，以及交付物、验收标准和用时。
- **成本：** 每次回答约 ¥0.0034，按实测 token 数乘以 xAI 官方价格算出。按**假设**的问答量，每摊每月 AI 费约 ¥1.45，十月约 ¥2.9；加上电费和每周 2 分钟的人工复查，每摊每月约 ¥8.7–¥10.2。
- **价格：** 试点 20 摊首月免费；上线费每摊 ¥20，成本 ¥15.5；月费每摊 ¥15。

## 还没做到 / 已知限制
- 商品图是表情符号色块，没有真实照片。我们故意不用 AI 生成商品图，因为生成的图可能和实物不符，也算夸大。摊主上传照片的功能还没做。
- 名字检查覆盖拼音名和“摊主”字段。如果编造的中文品牌名被意译成英文（不是拼音），检查器查不出来。
- 客流和问答量是假设；每天的开市时段也是假设。
- 测评题和调提示词用的是同一套题，没有另留一套没见过的题做验证。数据存在单台服务器的 JSON 文件里，没有备份。

## 运行
在 `app/` 目录：`npm install`，然后 `(cd stall-30 && npm install)`，再运行 `PUBLIC_BASE_URL=https://stall-t06.besafr.app node --import tsx stall-30/server.ts`（端口 5730）。全部检查：`stall-30/scripts/all-public.sh`，日志在 `stall-30/eval/logs/`。每个页面的截图在 `shots/screens/`。

## 边界测试

| 输入 | 结果 |
|---|---|
| 摊主说“我家皮具是整条街最好的” | 页面上没有“最好” |
| 模型从名字猜出了性别（“her”） | 检查器拦下后自动重写 |
| 摊主没说名字 | 店名按事实起，摊主名留空 |
| 摊主没说星期几，游客问“周日开吗” | 回答“请问摊主”，不编造休息日 |
| 连点两次、刷新、断网 | 乱用测试 49/49 通过 |
| PIN 连续输错 | 锁定一分钟 |

## 工作原理

```
三句话（打字）→ 模型生成双语店铺 JSON → 检查器（夸大词、说法、名字、价格）
   → 不通过就重写 → 店铺页 + 商品卡 + 二维码
游客提问 → 星期几、夸大类问题由代码直接回答 → 其余交模型 → 同一个检查器 → 回答
```

| 组件 | 用途 | 许可证 |
|---|---|---|
| xAI Grok（云端） | 生成店铺页、回答提问 | xAI 服务条款 |
| exceljs · qrcode · pinyin-pro | Excel 导出 · 二维码 · 拼音名检查 | MIT |

## 红线

- 不夸大：最高级词一律不许；没法核实的说法只放在“摊主自述（未核实）”里。
- 不编造：名字、价格、数字都必须出现在摊主原话里。
- 自动测试产生的店和提问标为“测试”，不计入市集方的数字。
