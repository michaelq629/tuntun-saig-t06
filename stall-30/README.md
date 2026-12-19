# 三句话开店 · #30

**黎黄陂路市集的摊主写三句话，就能得到一个手机店铺页、几张商品卡、一个只按事实回答的“问问这个摊位”助手，外加一张可以打印的二维码。**

[在线演示](https://stall-t06.besafr.app) · [市集后台](https://stall-t06.besafr.app/admin)（演示 PIN `2026`） · [实施步骤与价格](https://stall-t06.besafr.app/sop) · [测评结果](https://stall-t06.besafr.app/eval) · 中英双语

![阿梅的牛皮小物摊：三句话生成的店铺页](shots/1-amei-leather.jpg)

## 亮点

- **开店 5–17 秒**：5 家示例店都是在公网上通过真实页面开的，其中生成只用了 3.5–7.5 秒。
- **问答 144/144 全对，红线违规 0 条**：其中 55 题按要求必须拒答。
- **独立 QA 找出的问题已全部修复**：QA 记录的 14 条红线违规和 2 次编造休息日，用原句重测后都降为 0。
- **每个按钮都点过**：中英文共 365/365 项通过，乱用测试 49/49 通过，每种语言随机点击 300 次，0 次失败。

## 产品考量（为什么这样做）

- **不夸大，由代码强制执行**：“最好、第一、网红、爆款”这类词一律去掉，摊主自己说了也不行。“纯天然、祖传、非遗”这类说法不会上店名和商品卡，最多出现在“摊主自述（我们没有核实）”里。
- **助手看不到摊主原话**：它只用整理过的事实回答。遇到“是全武汉最好吃的吗？”这类问题，直接给固定回答，不交给模型发挥。
- **不知道就说不知道**：摊主没说过的，回答“请当面问摊主”。这类问题会记到摊主页面，摊主补一句答案，下次就能自动回答。
- **价格和名字只用摊主说过的**：“二十五一斤”“两百八”“五毛”这类中文说法都能识别。摊主没说名字，就不编名字。
- **商品图用表情符号，不用 AI 生成图**：生成的图可能和实物不符，本身就是一种夸大。
- **市集方一眼看懂**：后台每个数字都写了怎么算的，Excel 里只有数值、没有公式。价格直接写成人民币：上线费每摊 ¥20，月费每摊 ¥15。

## 交付要求 → 实测

| 要求 | 实测 |
|---|---|
| (a) 手机店铺页和商品卡，中英双语 | 5 家示例店，开店 5–17 秒；价格都标“摊主报的价” |
| (b) 只按摊主说过的话回答 | 144/144，红线违规 0 条；QA 用原句重测，违规 0 条 |
| (c) 可打印的二维码 | 每家店都有，扫码可以看商品、价格，并直接提问 |
| 市集后台 | 6 个指标，每个都写了算法；Excel 共 3 页，没有公式 |

## 一键运行

```bash
cd stall-30 && npm install
PUBLIC_BASE_URL=http://localhost:5730 node server.ts     # http://localhost:5730
npm test                                                 # 检查器与助手回归测试（17 项）
node eval/run.ts                                         # 144 题测评
```

需要 Node 22.18 以上（直接运行 TypeScript）。xAI 密钥从仓库外的文件读取。

红线：不夸大、不编造，由代码强制执行；自动测试产生的店和提问不计入市集方的数字。

完整说明：[中文](README-ORDER30.md) · [English](README-ORDER30.en.md) · 边界测试、工作原理、代码结构、测试清单和已知不足见 [docs/DETAILS.md](docs/DETAILS.md)。

## AI 使用与引用

- **AI 辅助开发声明：本项目全部代码由 AI 编程助手编写。** 选手负责产品方向、红线规则的取舍和验收标准；AI 编程助手负责实现、重构和编写测试。
- **模型：** xAI Grok（`grok-4.20-0309-non-reasoning`，云端 API，xAI 服务条款）负责把摊主的三句话整理成双语店铺页、回答游客提问；Grok 不可用时退回本机 Claude CLI。价格、名字、星期几和夸大词由代码里的检查器判定，不交给模型。
- **开源库：** exceljs（Excel 导出）、qrcode（二维码）、pinyin-pro（拼音名检查），均为 MIT 许可。
- **测试数据：** 5 家示例摊位全部虚构，通过真实页面开店得到（`samples/`、`eval/seed-run.json`）；144 题测评题（`eval/questions.json`）为自编，并收录了独立 QA 的原句。
- **参考文献：** 无外部论文或数据集；规则、阈值和测评方法见 [docs/DETAILS.md](docs/DETAILS.md)。

---

## English

**Open a shop in three sentences (#30).** A stall owner at the Lihuangpi Road market types three sentences. They get a phone shop page, product cards, a facts-only "Ask about this stall" assistant and a QR code to print.

- Live: https://stall-t06.besafr.app organiser dashboard: https://stall-t06.besafr.app/admin (demo PIN 2026)
- Measured: a shop is live in 5–17 s. The assistant scores 144/144 with 0 red-line violations. An independent QA pass found 14 violations, and its re-run now finds 0.
- Design choices: superlatives and unverifiable claims are blocked in code, not by prompt. The assistant only sees cleaned facts and never the owner's raw words. Unknowns are answered with "ask the owner" and queued for the owner. Product images are emoji rather than AI pictures.
- Weak spots: there are no real product photos yet. The eval set was also used for tuning, and traffic numbers are assumptions.
- Run it with `cd stall-30 && npm install && node server.ts`. Full write-ups: [中文](README-ORDER30.md) · [English](README-ORDER30.en.md) · [docs/DETAILS.md](docs/DETAILS.md).
- AI use: all code was written by AI coding assistants; the player owned product direction, the red-line trade-offs and acceptance. The shop pages and answers use xAI Grok; sample stalls are fictional; libraries are exceljs, qrcode and pinyin-pro (MIT).
