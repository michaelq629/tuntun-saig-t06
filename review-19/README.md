# #19 外卖评价回复助手 · 陶仙居鱼籽炸酱面

**陶老板在出餐间隙用手机两三分钟回完外卖评价：差评排在前面、草稿是他自己的口吻、点“发送”下一条就滑进来。没有他点发送，什么都不会发出去。**

线上地址：**https://boss-t03.besafr.app** · 评委用：页脚小链接 [验收清单 / Acceptance checklist](https://boss-t03.besafr.app/#judge) · SAIG 2026 T03 · C 级 40 分 · 所有评价都是标明的示例数据

<p><img src="shots/phone-1-queue.png" width="240" alt="回复队列，差评排在前面"> <img src="shots/phone-2-bad-card.png" width="240" alt="差评卡片，发送/改一改/跳过在底部"> <img src="shots/phone-5-week.png" width="240" alt="这周顾客在说什么"></p>

## 亮点

- **收件箱清零**：“待回复 20 · 差评 7 · 今天已回 3”，差评排在前面，写着“已经等了 1 小时 35 分 · 回复越快越好”。
- **一次一张卡片**：点了什么菜、哪里出了问题（口味/分量/慢/配送/包装/服务/价格）、写好的回复；发送 / 改一改 / 跳过 在拇指够得到的底部。
- **不用打字**：更诚恳、更简短、说明原因、邀请再来、加道歉，一点就改；AI 分错类，一点就改。
- **这周顾客在说什么**：“等太久 ×6 → 午晚高峰前备好两锅炸酱”“面坨了 ×5 → 打包时汤面分装”，带顾客原话，一键复制给后厨。
- **差评即时提醒**：红色横幅 + 叮咚 + 系统通知，“马上回复”直接打开那条。

## 产品考量（为什么这样做）

- **进门先选身份**：店主进去回评价；后台单独一扇门，页面上写着演示版 PIN：2026，管记录、读入、导出和重置。
- **手机优先**：老板从不坐在电脑前，回评价是出餐间隙的两三分钟。
- **店主这边不自动播教程**：进了回复队列才有可跳过的导览，首页只问你是谁。
- **一个队列，差评在前**：平台看差评回复速度，越快越能保住评分和下单。
- **一次一张卡片，只有 发送 / 改一改 / 跳过**：不用想下一步点哪，滑动只切换、永远不发送。
- **一键改语气，不给空白输入框**：忙的时候不用打字，想打也可以。
- **一键确认好评仍是店主确认**：先预览、可取消勾选，再逐条走同一个发送关口；只收好评。
- **店铺口吻设一次**：落款、热情程度、相关时提一句、不要用的词，每条都像老板本人写的。
- **“这周顾客在说什么”**：把抱怨变成后厨今天能改的事。
- **顾客信息打码**：手机号、地址、姓名在服务器上就打码，屏幕上和回复里都不出现。
- **评审证明放在“验收清单”**：主屏只给老板干活，评委的数字在页脚小链接里现场跑。

## 验收标准 → 实测

| 评分标准 | 分 | 实测（`node eval/acceptance.mjs`） |
|---|---|---|
| 分类准确 ≥90% | 35 | 盲测 60/60 = **100%**；刁钻题 23/24；差评召回 40/40；断网只用规则 93.3% |
| 回复得体、不套话 | 30 | 120 条：点到具体内容 **120/120**；重复短语率 5.2%；套话 0；补偿承诺 0 |
| 必须店主确认才发出 | 20 | 9 种绕过全拦；一键确认没带确认 403、混进差评被拒、只发勾选的；未确认发出 0 条 |
| 说明完整 | 15 | 本页 + 页面使用说明/SOP + 5 步导览 + 10 张截图 + [`eval/ACCEPTANCE.md`](eval/ACCEPTANCE.md) |

## 工作原理（怎么工作）

```
评价（平台推送 / 粘贴 / CSV）
  → 规则层：食品安全强制差评 + 问题标签        → Grok 分类（温度 0 + 缓存，失败用规则）
  → 差评：SSE 推送 → 横幅 + 叮咚 + 通知
  → Grok 按店铺口吻起草 → 安全闸（顾客信息/补偿/求好评/套话/没点到具体）
  → 手机队列：一张卡片 → 改一改 / 改分类 / 一键确认好评
  → 店主点“发送”：approve()（confirm=true + sha256 指纹 + 再过安全闸）→ 已回复记录
  → 这周顾客在说什么：抱怨计数 → 原话 → 后厨改法
```

## 一键运行

```bash
npm install && npm start      # http://localhost:5775（Node ≥22，运行时零依赖）
npm test                      # 单元测试，不需要网络和密钥
node eval/acceptance.mjs      # 复现全部验收数字（先启动服务）
```

Grok 密钥：`XAI_API_KEY` 或仓库外的 `XAI_TOKEN_FILE`；没有密钥时用缓存 + 规则 + 离线模板。代码地图、技术栈、数据模型、规则与原因：[`docs/DETAILS.md`](docs/DETAILS.md)。

## 红线

- **不生成假评价、不刷好评**：没有写评价的功能；“帮我写好评”在三个入口都拒绝；回复里求好评、返现、改评一律拦。
- **不泄露顾客信息**：发出前确定性规则扫描（各种手机号写法、地址、姓名、昵称、订单号），22/22 现场题；页面上的评价也先打码。
- **必须店主确认**：唯一发出路径 `approve()`，没有自动发送和定时任务；补偿/认责只有店主亲手写才行，并再确认一次。

## AI 使用与引用

- **AI 辅助开发声明：本项目全部代码由 AI 编程助手编写。** 选手负责产品方向（手机优先、差评在前、一次一张卡片）、需求取舍、安全规则的设计和验收标准；AI 编程助手负责实现、重构和编写测试。
- **模型：** xAI Grok（`grok-4.20-0309-non-reasoning` 分类与起草，`grok-4.7` 备用），温度 0 + 缓存；没有密钥时用规则 + 缓存 + 离线模板。
- **测试数据：** 所有评价都是标明的示例数据（`data/`）：示例集、手写刁钻题、Grok 生成的盲测留出集；不含真实顾客信息。
- **技术来源：** Node.js ≥22 标准库（运行时零依赖），浏览器端原生 JavaScript；截图与点检用 playwright-core（Apache-2.0）。

## 已知不足

- 盲测集是 Grok 写的，不是真实顾客；上线第一步用店里近 30 天真实评价让老板抽查 20 条。
- 刁钻题 1 条有分歧（“其实挺好吃的，就是我不爱吃鱼籽，给低了”我们标好评，AI 判中评）。
- 本周主题按关键词计数，方言说法可能数漏；每个主题都附原话方便核对。
- 现在发到的是模拟平台；真实上线需要接美团/饿了么开放平台。

## English

**A phone-first review reply helper for a noodle shop owner.** The door asks who you are: the owner replies, and the back office (demo PIN 2026, written on the page) holds the records. Negative reviews come first, and each card shows the dish, auto issue tags and a draft in the owner's voice, with Send / Edit / Skip under the thumb. One-tap tone chips replace typing, and the AI's label can be fixed in one tap. Positive replies are batch-confirmed from a preview. Negative reviews trigger a banner and a chime. "What customers said this week" turns complaints into kitchen fixes. Customer info is masked. Nothing is sent until the owner taps Send.

- Live: https://boss-t03.besafr.app · proofs: footer link "Acceptance checklist" (`/#judge`).
- Measured: blind set 60/60; 120/120 replies specific, 0 stock phrases, 0 leaks; 9/9 bypass attempts blocked.
- AI use: all code was written by AI coding assistants; the player owned product direction, trade-offs and acceptance. Runtime model: xAI Grok; all reviews are labelled sample data.
- Run: `npm install && npm start`; `npm test`; details in [`docs/DETAILS.md`](docs/DETAILS.md).
