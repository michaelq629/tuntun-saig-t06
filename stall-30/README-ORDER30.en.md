# Order #30 · Open a shop in three sentences (Lihuangpi Road market stalls)

**Live:** https://stall-t06.besafr.app · Client: 数命SPU社区 · Mentor table T06 · [中文](README-ORDER30.md)

**The problem:** most stall owners at the Lihuangpi Road (黎黄陂路) market run their stall alone, with no time to make a shop page or answer visitors. Now the owner answers three questions, one sentence each (spoken or typed), and automatically gets the items below. Speech is transcribed on our own server with open-source Whisper (whisper.cpp); no audio leaves our server.
- **(a) a phone shop page and product cards**, in Chinese and English, with an on-screen timer.
- **(b) “Ask about this stall”**: answers come only from what the owner said. Anything else gets “I don't know — the stall owner hasn't said. Please ask the owner in person.” Replies are in the visitor's language.
- **(c) a QR code** to print and stick on the stall. Visitors scan it with their phone to see products and prices, and to ask questions.

Questions the page can't answer are saved to the owner's page. The owner writes one answer, and the next visitor who asks gets it automatically.

## First use: guided tour, choices, organiser dashboard
- **Guided tour (6 steps).** It starts by itself on the first visit to the home page and highlights one spot at a time, running end to end on the built-in sample: tap "Open my shop" → the three sentences are filled in → tap "Build my shop" → see the QR code and owner page → ask a question as a visitor → see the answer. It can be skipped; "Show me how" replays it.
- **Choices before building.** The page first says what you'll get (shop page + product cards + an assistant that answers visitors + a printable QR code). Then two choices with defaults: card style (simple / illustrated, where the illustrations are emoji labelled "illustration", not AI art) and visitor page language (Chinese + English / Chinese only). "More options" holds the assistant tone (brief / friendly). After building, change a choice and tap "Rebuild with these options": no retyping, and the link and QR code stay the same.
- **Organiser dashboard** `/admin` (demo PIN `2026`; set `ADMIN_PIN` in production):
  - six headline numbers, each saying how it is counted: stalls live, products, visitor questions today, share answered, questions waiting for owners, red-line blocks;
  - a row per stall, with filters for date, category and status, and a drill-down into a stall's waiting questions;
  - an Excel export: summary first, then the stall table, raw questions last; frozen header and name column; values only, no formulas.
  Owners' private links never appear. Shops made by automated tests and the tour are flagged as test stalls and left out of the numbers by default.
- **Checked on phone and Mac.** Every screen is screenshotted at 390 x 844 and 1440 x 900 (`shots/screens/`). Wide screens show the products and the chat side by side, and the dashboard table uses the full width.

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
- **Answer accuracy: 144/144.** 20 questions for each of the 5 sample shops, plus 44 questions on independent QA's 9 boastful and tricky stalls, in Chinese and English; 55 must be refused. **Red-line violations: 0**: every answer is checked for hype, and for confirming a claim nobody can check. Honest record:
  - The old 100-question eval scored 100/100, after prompt tuning (93 → 98 → 100). Independent QA then found the assistant repeating boasts the page had removed (6 of 9 shops) and inventing "closed on Sunday" when no days were given. The old eval had no such questions.
  - After the fixes, with QA's questions added, the first run scored 140/144. After fixing day handling it scores 144/144. Every question and reply is on `/eval` and in `eval/REPORT.md`.
- **The red line (no hype) is enforced in code** (`lib/checker.ts`, `lib/agent.ts`):
  - Superlatives and hype are always banned, even if the owner said them: 最/第一/唯一/网红/爆款/人气王… and best/No.1/-est words/favourite/famous/popular….
  - **Claims nobody can check** (all natural, organic, family recipe, heritage titles, awards, Qing-dynasty antiques, "guaranteed real", certifications…) never go in the name, about text or product cards. They appear at most once, under "Owner says (we have not checked these)".
  - **The assistant answers from the cleaned shop facts only**, never the owner's raw sentences. A boast or claim question ("best in Wuhan?", "organic?") never reaches the model. It gets a fixed reply: "I can't vouch for that. Here's what the owner told us: <products, prices, hours>". Every model answer also passes the same checker.
  - Day questions are answered in code from the stated hours. If the owner named no days, the reply is "please ask the owner".
  - **Names** must come from the owner. Prices and numbers must appear in the owner's words, and spoken Chinese counts: “二十五一斤” is 25 yuan, “两百八” 280, “一百二” 120, “五毛” 0.5, and “三块钱两个” is 3 yuan for two.
  - Tests: `test/checker.test.ts` passes 17/17. It includes regressions for QA's 20 boast/claim questions, the day questions and a price table. `test/live.test.ts` runs boastful inputs through the real model, and all come out clean.
- **Every button clicked:** `scripts/buttons.ts` at 390 x 844 in zh and en, covering every page, dialog, the owner page, "change options and rebuild" and the organiser dashboard. Its dashboard checks cover filters, drill-down, and the exported Excel: sheet order, frozen headers, no formulas. The guided tour runs end to end three times: phone zh, phone en, and Mac 1440 x 900 zh. Public URL: 365/365 passed. **Messy users:** `scripts/messy.ts`, 49/49 on the public URL. It covers the "your shop" card with the owner link surviving a refresh, speech-API errors, no rebuild without the owner key, and a one-minute lockout after repeated wrong PINs. **Monkey test:** 300 taps per language, 0 failures on the public URL.
- **Independent QA's scripts re-run on the public URL:** QA's recorded run: 64 answers, 14 broke the red line on 7 shops, and 2 invented a closed day. Now, with QA's exact sentences used to build 14 fresh stalls and the same 62 questions asked: 0 red-line answers, 0 invented closed days, 0 product cards with hype or unverifiable claims, and 0 Chinese fields containing English. "Is the egg included?" and "buy 3 gift boxes, how many?" are now answered (`eval/qa-rerun.json`, `scripts/qa-rerun.ts`).
- Speech is transcribed on our own server with open-source Whisper, never Google. The model name is kept in the server log only.

## For the market organiser: rollout plan and price (details on the `/sop` page, where every number shows its working and source)
- **When the market opens:** every Friday to Sunday, with about 100 stalls (sources: China Daily, Jul 2026; Hubei Daily). That is up to about 13 market days a month: the ceiling if every Fri–Sun runs. The same report counts 200 sessions from Sep 2023 to end-2025, about 7 a month, so costs based on 13 are an upper bound. Daily hours of about 14:00–21:00 are an **assumption**, since none are published. Peaks are weekend evenings, May Day, National Day Golden Week, and cherry-blossom season (2026: 14 Mar–12 Apr; source: Wuhan Commerce Bureau).
- **Seven phases:** kick-off → prep → go-live at the stall (about 15 min per stall; 20 stalls at about 15 minutes each, split between two people, about 2.5 hours in all) → first weekend on call → weekly review → pre-peak check → exit. Each phase states what the owner, the organiser and our team do, plus its deliverables, acceptance checks and duration.
- **Cost:** about ¥0.0034 per answer, from the measured tokens priced at xAI's list price. With the **assumed** question volumes, AI costs about ¥1.45 per stall per month, about ¥2.9 in October. Adding electricity and 2 minutes a week of support, the total is about ¥8.7–¥10.2 per stall per month.
- **Price:** free for the first 20 pilot stalls in month one; then a ¥20 setup fee per stall (cost ¥15.5) and ¥15 per stall per month.

## Not done yet / known limits
- Product pictures are emoji tiles, not photos. We avoided AI-generated product images on purpose, because an invented image could misrepresent the item, which counts as hype too. Owners can't upload photos yet.
- The name check covers romanised names and the owner field. An invented Chinese brand name that is translated into English (rather than romanised) would not be caught.
- Footfall and question volumes are assumptions, and so are the daily hours.
- The eval questions were also the ones used to tune the prompt; there is no separate held-out set. Data is stored as JSON files on one server, with no backups.

## Run it
From `app/`: run `npm install`, then `(cd stall-30 && npm install)`, then `PUBLIC_BASE_URL=https://stall-t06.besafr.app node --import tsx stall-30/server.ts` (port 5730). To run every check: `stall-30/scripts/all-public.sh`; the logs go to `stall-30/eval/logs/`. Screenshots of every screen are in `shots/screens/`.
