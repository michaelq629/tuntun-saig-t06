# Order #30 · Open a shop in three sentences (Lihuangpi Road market stalls)

**Live:** https://stall-t06.besafr.app · Client: 数命SPU社区 · Mentor table T06 · [中文](README-ORDER30.md)

**The problem:** most stall owners at the Lihuangpi Road (黎黄陂路) market run their stall alone, with no time to make a shop page or answer visitors. Now the owner answers three questions, one sentence each (spoken or typed), and automatically gets:
- **(a) a phone shop page and product cards**, in Chinese and English, with an on-screen timer.
- **(b) “Ask about this stall”**: answers come only from what the owner said. Anything else gets “I don't know — the stall owner hasn't said. Please ask the owner in person.” Replies are in the visitor's language.
- **(c) a QR code** to print and stick on the stall. Visitors scan it with their phone to see products and prices, and to ask questions.

Questions the page can't answer are saved to the owner's page. The owner writes one answer, and the next visitor who asks gets it automatically.

## One real run (public URL, phone viewport)
Input (A Mei; sentence 1 deliberately includes a boast):
1. 我叫阿梅，在黎黄陂路市集17号摊位，卖自己手工缝的牛皮小物，**我家皮具是整条街最好的** (“…my leather goods are the best on the street”).
2. 卡包38块，钥匙扣25块，零钱包45块，都可以现场免费刻名字缩写 (card holder 38, keychain 25, coin purse 45, free initials engraved on the spot).
3. 每周五到周日下午两点到晚上九点出摊，微信支付宝都行，下雨天不出摊 (Fri–Sun 2pm–9pm, WeChat or Alipay, closed when it rains).

Output: https://stall-t06.besafr.app/s/amei-leather, with 3 product cards (¥38 / ¥25 / ¥45, each labelled “price from the owner”) and no “best” anywhere. The first draft used “her”: the model guessed a gender from the name, which the owner never stated. The checker caught it and the draft was rewritten automatically. **Built in 12.2 s** on the browser clock, from the first keystroke until the shop page returned HTTP 200. Of that, 7.5 s was generation, including the one rewrite; the rest was the test script typing at 40 ms per character. Screenshot: `shots/1-amei-leather.png`.

A second regression case: the owner **gives no name** (“我在黎黄陂路摆摊卖手工竹编…”). The stall is named from facts, “黎黄陂路手工竹编 / Lihuangpi Road Bamboo Weaving”, the owner field stays empty, and no name is invented. Built in 5 s on the public URL.

| Sample stall (fictional) | Input language | Built in | Generation |
|---|---|---|---|
| [A-Mei's Leather Goods Stall](https://stall-t06.besafr.app/s/amei-leather) (handmade) | zh | 12.2 s | 7.5 s |
| [Wangjie's Mianwo and Rice Wine Stall](https://stall-t06.besafr.app/s/wangjie-mianwo) (Wuhan snacks) | zh | 8.5 s | 4.1 s |
| [Lao Chen's Old Items Stall](https://stall-t06.besafr.app/s/laochen-vintage) (vintage) | zh | 8.5 s | 3.5 s |
| [Lin's Risograph Stall](https://stall-t06.besafr.app/s/lin-prints) (prints) | en | 16.7 s | 3.6 s |
| [Liu's Sugar Painting Stall](https://stall-t06.besafr.app/s/liu-sugar-painting) (artisan) | zh | 11.2 s | 6.4 s |

Source: `eval/seed-run.json`, from `scripts/seed.ts`, which opened each shop through the real page on the public URL in an iPhone 13 viewport. **Assumption:** a person takes about 1–3 minutes to say three sentences and about 5 minutes to check prices (see the SOP); with about 1 minute of generation, the total stays under 10 minutes.

## Results
- **Answer accuracy: 100/100** (5 shops × 20 questions in Chinese and English, 30 of which must be refused). Honest record: the prompt was changed after runs 1 and 2. Run 1 scored 93/100, run 2 98/100, and run 3 onwards 100/100. Every question and reply is on the `/eval` page and in `eval/REPORT.md`.
- **The red line (no hype) is enforced in code**, in `lib/checker.ts`:
  - Superlatives are always banned, even if the owner said them: 最/第一/唯一/顶级/必吃… and best/No.1/#1/most/premium….
  - Claims may appear only if the owner's own words mention them. This covers certified, organic, intangible heritage, award, handmade, authentic, materials, health, titles such as 师傅/master, and gender (he/she).
  - **Names** must come from the owner. A romanised name in English (e.g. “A Mei”) must be the pinyin of Chinese the owner said, and a Chinese name must appear verbatim in the owner's words.
  - Every price and every other number must appear in the owner's words. Spoken Chinese numbers count: “三块五” is read as 3.5.
  - Any violation goes back to the model for one rewrite. A field that still fails is blanked; an invented price becomes “ask the owner for the price”. The checker then runs once more, and the page is not published if it fails.
  - Tests: `test/checker.test.ts` passes 10/10. `test/live.test.ts` sends three deliberately boastful inputs, plus the no-name bamboo input, through the real model, and all come out clean (2/2 pass).
- **Every button clicked:** `scripts/buttons.ts` runs on a 390×844 phone viewport, in zh and then en, across every page, dialog and the owner page. A button that is never clicked counts as a FAIL. After every exchange it also asserts that the newest reply and the input are on screen without scrolling. Public run: 276/276 passed (138 checks in zh and 138 in en, including the per-screen “every button clicked” ledger checks), log `eval/logs/buttons.log`.
- **Messy users:** `scripts/messy.ts` covers double taps, refresh and Back mid-flow, a language switch during generation, empty and very long input, going offline then retrying, HTML injection, the owner list refreshing while an answer is being typed, and API 413/400/403/404 responses. Public run: 40/40 passed (`eval/logs/messy.log`). `scripts/monkey.ts` makes 300 random taps per language: 300 taps × 2 languages, 0 failures (`eval/logs/monkey.log`).
- The model name is kept in the server log only; no page or API response includes it.

## For the market organiser: rollout plan and price (details on the `/sop` page, where every number shows its working and source)
- **When the market opens:** every Friday to Sunday, with about 100 stalls (sources: China Daily, Jul 2026; Hubei Daily). That is up to about 13 market days a month: the ceiling if every Fri–Sun runs. The same report counts 200 sessions from Sep 2023 to end-2025, about 7 a month, so costs based on 13 are an upper bound. Daily hours of about 14:00–21:00 are an **assumption**, since none are published. Peaks are weekend evenings, May Day, National Day Golden Week, and cherry-blossom season (2026: 14 Mar–12 Apr; source: Wuhan Commerce Bureau).
- **Seven phases:** kick-off → prep → go-live at the stall (about 15 min per stall; 20 × 15 min ÷ 2 people = 2.5 h) → first weekend on call → weekly review → pre-peak check → exit. Each phase states what the owner, the organiser and our team do, plus its deliverables, acceptance checks and duration.
- **Cost:** about ¥0.0034 per answer, from measured tokens × xAI's list price. With the **assumed** question volumes, AI costs about ¥1.45 per stall per month, about ¥2.9 in October. Adding electricity and 2 minutes a week of support, the total is about ¥8.7–¥10.2 per stall per month.
- **Price:** free for the first 20 pilot stalls in month one; then a ¥20 setup fee per stall (cost ¥15.5) and ¥15 per stall per month.

## Not done yet / known limits
- Voice uses the browser's own dictation. Chrome's version goes through Google's servers, which mainland China networks block; iOS Safari works. Where it doesn't work, the page tells the owner to use the 🎤 key on the phone keyboard instead.
- Product pictures are emoji tiles, not photos. We avoided AI-generated product images on purpose, because an invented image could misrepresent the item, which counts as hype too. Owners can't upload photos yet.
- The name check covers romanised names and the owner field. An invented Chinese brand name that is translated into English (rather than romanised) would not be caught.
- Footfall and question volumes are assumptions, and so are the daily hours.
- The eval questions were also the ones used to tune the prompt; there is no separate held-out set. Data is stored as JSON files on one server, with no backups.

## Run it
From `app/`: run `npm install`, then `(cd stall-30 && npm install)`, then `PUBLIC_BASE_URL=https://stall-t06.besafr.app node --import tsx stall-30/server.ts` (port 5730). To run every check: `stall-30/scripts/all-public.sh`; the logs go to `stall-30/eval/logs/`. Screenshots of every screen are in `shots/screens/`.
