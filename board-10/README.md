# #10 统一预警看板与人工复核闭环

> **一句话：** 把 #01–#09 各子系统的 AI 提示汇到一块屏上，由值班员看图逐条确认，每一步都留下改不了的记录，交班时日报自动生成。

**离线运行** · **不识别人脸** · **全部人工复核** · **防篡改记录链** · **日报自动生成**

| 🖥 在线演示 | 📖 说明（含验收标准与演示脚本） | 📊 值班日报 |
|---|---|---|
| **https://board-t01.besafr.app** | https://board-t01.besafr.app/guide.html | https://board-t01.besafr.app/report.html |

发单方：江岸区公安分局 · 导师席 T01 · 难度 A · 80 分

![统一预警看板：街区点位图、提示列表、截图与复核按钮同屏联动（1920×1080 大屏）](docs/img/hero-big-screen.jpg)

<sub>大屏 1920×1080 实拍：左为街区点位图，中为提示列表，右为截图与“确认 / 误报 / 已处置”按钮。截图均为 AI 生成的模拟画面（已标注），未使用任何真实监控图像。</sub>

---

## 亮点 · 与众不同之处

| | 做了什么 | 为什么重要 |
|---|---|---|
| 🔗 **防篡改记录链 + 一键校验** | 每条处置记录的指纹 = SHA-256(上一条指纹 + 本条内容)，文件只追加；台账里点“校验”即从头重算整条链 | 改、删、插任何一行都会报出断点序号——“谁在何时把什么改成什么”经得起事后核查 |
| 🗺 **地图 · 列表 · 截图三者联动** | 点地图点位、列表行、截图条任意一处，其余两处同步选中并高亮；同一点位的其他截图一起列出 | 值班员不用在三个系统间切换，一眼看到“在哪、是什么、长什么样” |
| 📡 **真实在用的实时推送接口** | `POST /api/alerts` 收提示，SSE `/api/stream` 秒级推到所有打开的看板；**#01、#02、#05、#09 已真实对接推送**（线上看板可见其来源记录） | 不是静态演示：其他子系统现在就在往这里送数据 |
| 📊 **值班日报自动生成** | 网页版可打印 / 存 PDF；Excel 8 张工作表，**单元格只有结果值、没有公式**，每个指标旁写明“含义与算法” | 交班不用手工统计；表格转给领导也不会因公式被改而变数 |
| 💬 **每个数字都会自我解释** | 悬停（手机上轻点）任何数字，显示它是什么、怎么算、来自哪些记录 | 评审和领导看得懂，不需要培训 |
| 📱 **大屏 + 笔记本 + 手机** | 同一套页面自适应 1920 大屏到 390 宽手机，手机上无横向滚动 | 指挥室上大屏，巡逻民警在手机上复核 |

## 验收标准 → 代码位置

| 验收标准（分值） | 如何满足 | 代码位置 |
|---|---|---|
| ① 地图、列表、截图三者联动（30） | 任一处选中，其余同步；按状态 / 类型 / 级别 / 点位筛选 | [`public/app.js` → `select()`](public/app.js#L137) · [`public/map.js` → `drawMap()`](public/map.js#L23) |
| ② 人工复核与可追溯（30） | 确认 / 误报 / 已处置 / 补充记录；误报和改结论必须写说明；只追加的链式记录；一键校验 | [`server.mjs` 复核接口](server.mjs#L120) · [`lib/store.mjs` → `appendEvent()` / `verify()`](lib/store.mjs#L53) · [`public/app.js` → `openReview()` / `verify()`](public/app.js#L203) |
| ③ 值班日报（15） | 按存档记录自动统计（不用 AI），网页可打印，Excel 下载无公式 | [`lib/report.mjs` → `buildReport()`](lib/report.mjs#L11) · [`lib/xlsx.mjs` → `buildXlsx()`](lib/xlsx.mjs#L80) · [`public/report.js`](public/report.js) |
| ④ 大屏和手机都能用（15） | 1920 大屏、笔记本、390 宽手机三套布局 | [`public/app.css`](public/app.css)（`@media` 断点）· [`tests/ui.test.mjs`](tests/ui.test.mjs) 大屏与手机两轮实测 |
| ⑤ 说明文档（10） | 中英双语说明页：验收标准对照、值班 SOP、接入方法 | [`public/guide.html`](public/guide.html) · 本 README |

## 实测结果

```bash
node tests/api.test.mjs                 # 无需安装依赖，自起一个临时服务器，不碰 data/
npm install && node tests/ui.test.mjs   # 需要 playwright-core + 本机 Chromium（可设 CHROME_PATH）
```

| 测试 | 结果 | 覆盖内容 |
|---|---|---|
| [`tests/api.test.mjs`](tests/api.test.mjs) | **50 通过 / 0 失败**（2026-12-18 复跑） | 接收与白名单、截图落盘、SSE 推送、13 种拒收、复核规则、记录链校验与篡改检测、日报与 Excel、静态红线检查 |
| [`tests/ui.test.mjs`](tests/ui.test.mjs) | **117 通过 / 0 失败**（2026-12-18 记录） | 真实浏览器点遍每个按钮：首次教程、三向联动、复核弹窗、台账校验、第二块看板实时同步、日报每个开关与 Excel 下载、中英文切换、大屏与手机全流程、页面无报错 |

## 边界测试 · Edge cases

以下每一条都有对应的自动化测试（[`tests/api.test.mjs`](tests/api.test.mjs)），不是口头承诺：

- **非法提示拒收（422）**：级别 / 来源 / 坐标越界 / 未来时间 / 空标题 / 非 data:image 截图 / 置信度 > 1，全部拒收并给出中文原因。
- **超大内容拒收**：截图解码后 > 600 KB → 422；请求体 > 1 MB → 413；JSON 数组请求体 → 400。
- **身份信息拒收（红线）**：标题含身份证号、手机号、“人脸比对” → 422；处置说明里写身份证号 → 422；子系统多带的 `faceId`、`personName` 等字段被白名单直接丢弃。
- **注入防护**：摄像头编号里的脚本、类型里的 HTML 标签 → 422。
- **复核规则**：没有值班员身份 → 401；误报不写说明 → 400；同一结论重复提交 → 409；`__proto__` 等异常动作 → 400；非 JSON 的表单伪造请求 → 415。
- **防篡改**：测试直接改写磁盘上的 `audit.jsonl` 一行 → 校验报出断点；删除一行 → 校验失败；恢复原文件 → 校验通过。
- **离线与红线（静态扫描源码）**：运行时代码中没有任何外呼；没有任何人脸 / 视觉模型代码；状态只有两条写入路径，且都要求值班员身份。

另有两项在代码中实现、暂无单独测试：按来源限流（每个子系统每分钟 ≤ 60 条，超出 429，见 [`server.mjs` → `rateOk()`](server.mjs#L93)）；跨站页面无法伪造复核（复核接口不开放 CORS，见 [`server.mjs`](server.mjs#L186)）。

## 工作原理

```mermaid
flowchart LR
  A["#01–#09 子系统<br/>POST /api/alerts"] --> B["入口校验<br/>字段白名单 · 身份信息拒收 · 限流"]
  B --> C["只追加存储<br/>alerts.jsonl + audit.jsonl"]
  C --> D["SSE 实时推送<br/>/api/stream"]
  D --> E["看板：地图 · 列表 · 截图联动"]
  E --> F["值班员复核<br/>确认 / 误报 / 已处置"]
  F --> G["SHA-256 记录链<br/>一键校验"]
  G --> C
  C --> H["值班日报<br/>网页 + Excel（无公式）"]
```

1. 子系统把提示 `POST` 到看板；服务器逐字段校验，只保留白名单字段，含身份信息的直接拒收。
2. 提示写入 `alerts.jsonl`，同时在 `audit.jsonl` 记一条“系统接收”（附内容摘要）；新提示一律是 **待复核**——服务器里没有任何自动确认或自动处置的路径。
3. 通过 SSE 推到所有打开的看板（另有 20 秒轮询兜底），有声音和弹条提醒。
4. 值班员看图后按按钮；每次操作在记录链末尾追加一条“谁、何时、从什么改成什么、说明”，**状态从不覆盖**，当前状态由记录回放得出。
5. 日报由代码按“统计截止时刻”回放记录得出，同样的记录永远得到同样的数字。

## 代码地图

| 文件 | 作用 | 关键函数 |
|---|---|---|
| [`server.mjs`](server.mjs) | HTTP 服务（零依赖）：校验、复核规则、SSE、日报接口、静态文件 | `validateAlert()` · `ingest()` · `rateOk()` · `api()` |
| [`lib/store.mjs`](lib/store.mjs) | 只追加 JSONL 存储、SHA-256 记录链、状态回放 | `Store.addAlert()` · `appendEvent()` · `verify()` |
| [`lib/report.mjs`](lib/report.mjs) | 值班日报统计与 Excel 工作表定义 | `buildReport()` · `reportSheets()` |
| [`lib/xlsx.mjs`](lib/xlsx.mjs) | 自研零依赖 .xlsx 写出器（冻结表头、格式、无公式） | `buildXlsx()` |
| [`lib/common.mjs`](lib/common.mjs) | 9 类提示、级别、状态、10 个摄像头点位、值班日计算 | `TYPES` · `CAMERAS` · `dutyWindow()` |
| [`lib/seed.mjs`](lib/seed.mjs) | 两天模拟数据（固定随机种子，标“模拟”） | `seed()` |
| [`public/app.js`](public/app.js) | 看板：联动、复核弹窗、台账、实时连接 | `select()` · `openReview()` · `verify()` · `connectLive()` |
| [`public/map.js`](public/map.js) | 内置街区示意图（不联网取地图） | `drawMap()` |
| [`public/report.js`](public/report.js) · [`report.html`](public/report.html) | 值班日报页面（可打印、可下钻） | `render()` |
| [`public/tip.js`](public/tip.js) · [`tour.js`](public/tour.js) · [`i18n.js`](public/i18n.js) | 数字悬停说明 · 首次使用教程 · 中英文 | — |
| [`public/guide.html`](public/guide.html) | 中英双语说明页 | — |
| [`tests/`](tests/) | API 测试、浏览器 UI 测试 | — |
| [`scripts/gen-snaps.mjs`](scripts/gen-snaps.mjs) | 仅构建时用：生成 18 张模拟截图（运行时从不调用） | — |

## 一键运行（Mac）

```bash
brew install node        # 需要 Node 18 以上；已安装可跳过
cd board-10
./run-mac.sh             # 自动打开 http://localhost:5744
```

- 运行时**零依赖**，不需要 `npm install`，不联网。运行所需文件约 1 MB（不含 `shots/` 和 `docs/` 里的截图）。
- 首次启动自动生成两天模拟数据（标“模拟”）；数据在 `data/`（只追加），删掉 `data/` 即重置。
- 可选环境变量：`PORT`（默认 5744）、`DATA_DIR`、`INGEST_KEY`（设置后子系统推送须带 `X-Ingest-Key`）、`NO_SEED=1`。
- 值班员身份是选名字（需求写明“无需真正登录”）；正式部署应接分局统一认证并设置 `INGEST_KEY`。

### 子系统接入

```
POST /api/alerts  {"source":"01".."09","type":"驶入禁行区","level":"blue|yellow|orange|red|info","camera":"C02",
  "time":"2026-12-18T14:03:00+08:00","location":{"x":0.5,"y":0.27},"title":"电动车驶入步行区",
  "snapshot":"data:image/jpeg;base64,...","confidence":0.83,"count":null}
→ 201 {"ok":true,"id":"A261218-0065","status":"open"}
```

`location` 为街区示意图上的 0–1 坐标（C01–C10 坐标见 [`lib/common.mjs`](lib/common.mjs)）。截图解码后 ≤ 600 KB，请求体 ≤ 1 MB，每个来源每分钟 ≤ 60 条。

## 红线保证

| 红线 | 如何保证 | 如何验证 |
|---|---|---|
| 不做人脸识别、不做身份比对 | 代码里没有任何视觉 / 人脸模型；接口白名单字段，含身份证号 / 手机号 / “姓名：” / “人脸比对”的内容拒收 | API 测试的拒收用例 + 源码静态扫描 |
| AI 结果只是“提示” | 新提示一律“待复核”；服务端没有自动确认 / 自动处置的代码路径；页面处处标注“AI 提示，不是结论” | 静态检查：状态只有两条写入路径，都要求值班员身份 |
| 处置可追溯、不可抵赖 | 只追加 + SHA-256 链式指纹，一键校验 | 测试改写 / 删除记录均被发现 |
| 离线、数据不出本机 | 运行时零外呼；地图是内置示意图；日报不用 AI | 源码静态扫描：无外部网络调用 |
| 不使用真实监控画面 | 截图全部为 AI 生成的模拟画面，并标注“AI 生成·模拟画面” | 见 `public/snaps/` |

## 更多截图

| 复核弹窗（必须写说明） | 处置台账 + 一键校验 |
|---|---|
| ![复核弹窗](docs/img/review-dialog.jpg) | ![处置台账与记录链校验](docs/img/audit-ledger.jpg) |

| 值班日报（每个数字可悬停查看算法） | 手机 390 宽 |
|---|---|
| ![值班日报](docs/img/daily-report.jpg) | ![手机列表](docs/img/phone-list.jpg) |

完整的测试截图在 [`shots/`](shots/)（由 UI 测试自动生成），Excel 样例：[`shots/sample-duty-report.xlsx`](shots/sample-duty-report.xlsx)。

## 技术栈与工具

- **Node.js 18+**，仅用内置模块（`http`、`fs`、`crypto`），运行时零第三方依赖。
- 前端原生 HTML / CSS / JavaScript，无框架、无构建步骤；地图为内置 SVG 示意图。
- 自研 .xlsx 写出器（ZIP + CRC32 手写），无公式。
- 测试：Node 原生脚本 + `playwright-core`（仅测试时用）。
- 模拟截图：xAI Grok Imagine，**仅构建时**生成一次，运行时从不调用。
- **AI 辅助编程（Claude），全部代码经自动化测试**（API 50 项 + 浏览器 UI 117 项）。

## AI 使用与引用

- **AI 辅助开发声明：本项目全部代码由 AI 编程助手编写。** 选手负责产品方向、需求取舍（全部人工复核、只追加的记录链、日报不用 AI、Excel 无公式、大屏与手机同一套页面）、验收和测试标准；AI 编程助手负责实现、重构和编写测试。
- **模型：** 看板运行时不使用任何 AI 模型，也没有人脸或视觉模型；提示来自 #01–#09 子系统，日报由代码按记录统计。
- **测试数据：** 18 张模拟截图由 xAI Grok Imagine 仅在构建时生成（`scripts/gen-snaps.mjs`），标注“AI 生成·模拟画面”，不含真实监控图像；两天模拟提示由固定随机种子生成（`lib/seed.mjs`）。
- **参考标准：** NIST FIPS 180-4 *Secure Hash Standard*（SHA-256，记录链指纹）；WHATWG HTML Living Standard · Server-sent events（实时推送）；ECMA-376 *Office Open XML*（自研 .xlsx 写出器）。

---

## English

**#10 Unified Alert Board with Human Review.** One board for all AI alerts from sub-systems #01–#09: map, list and snapshots linked; every alert stays a *hint* until an officer presses Confirm / False alarm / Handled, and every action is appended to a SHA-256 hash-chained log that can be verified in one click. The duty report (printable page + formula-free Excel) is generated by code, not AI. Works on a 1920 big screen, laptop and phone. Fully offline; no face recognition.

- **Live demo:** https://board-t01.besafr.app · [guide](https://board-t01.besafr.app/guide.html) · [duty report](https://board-t01.besafr.app/report.html)
- **Run on a Mac:** `brew install node`, then `cd board-10 && ./run-mac.sh` → http://localhost:5744. Zero runtime dependencies, no network. Delete `data/` to reset the simulated days. Optional env: `PORT`, `DATA_DIR`, `INGEST_KEY`, `NO_SEED=1`.
- **Integration:** `POST /api/alerts` (JSON, whitelist fields, identity content rejected, ≤ 60/min per source); new alerts reach every open board via SSE `/api/stream`. #01, #02, #05 and #09 push to the live board today.
- **Tests:** `node tests/api.test.mjs` → 50 passed, 0 failed (re-run 2026-12-18). `tests/ui.test.mjs` (Playwright, real browser) → 117 passed, 0 failed.
- **Red lines:** no face / identity code or fields; no automatic confirm or close path on the server; zero outbound calls at runtime; all snapshots are AI-generated and labelled as simulated.
- Built with AI-assisted coding (Claude); all code is covered by automated tests.
- AI use: all code was written by AI coding assistants; the player owned product direction, trade-offs and acceptance testing. Simulated snapshots were generated with xAI Grok Imagine at build time only.
