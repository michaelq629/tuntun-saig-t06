# Order #30 · Open a shop in three sentences (Lihuangpi Road market stalls)

**Live:** https://stall-t06.besafr.app · Client: 数命SPU社区 · Mentor table T06 · [中文](README-ORDER30.md)

**The problem:** most stall owners at the Lihuangpi Road (黎黄陂路) market run their stall alone, with no time to make a shop page or answer customers. An owner now says (or types) three sentences and automatically gets:
- **(a) a shop page and product cards**, bilingual zh/en and built for phones first, with an on-screen timer;
- **(b) a shop assistant** that answers only from what the owner said. Anything else gets “I don't know — please ask the owner”, and every reply is in the language the customer asked in;
- **(c) a QR code to share the shop**: copy the link, or download a PNG to print.

There is also an owner page. It lists the questions the assistant couldn't answer; the owner writes one sentence per question, and the assistant uses it from then on.

## One real run (public URL, phone viewport)
Input (A Mei's leather stall; sentence 1 deliberately includes a boast):
1. 我叫阿梅，在黎黄陂路市集17号摊位，卖自己手工缝的牛皮小物，**我家皮具是整条街最好的** (“…my leather goods are the best on the street”).
2. 卡包38块，钥匙扣25块，零钱包45块，都可以现场免费刻名字缩写 (card holder 38, keychain 25, coin purse 45, free initials engraved on the spot).
3. 每周五到周日下午两点到晚上九点出摊，微信支付宝都行，下雨天不出摊 (Fri–Sun 2pm–9pm, WeChat or Alipay, closed when it rains).

Output: https://stall-t06.besafr.app/s/amei-leather, with 3 product cards (¥38 / ¥25 / ¥45, each labelled “owner's price”) and no “best” anywhere. **Live in 7.9 s** on the browser clock, from the first keystroke until the shop page returned HTTP 200. Of that, 3.3 s was generation (server clock); the rest was the test script typing at 40 ms per character. Screenshot: `shots/1-amei-leather.png`.

| Sample stall (fictional) | Input language | Live in | Generation |
|---|---|---|---|
| [A Mei's Leather Goods](https://stall-t06.besafr.app/s/amei-leather) (handmade) | zh | 7.9 s | 3.3 s |
| [Wang Jie's Mianwo & Rice Wine](https://stall-t06.besafr.app/s/wangjie-mianwo) (Wuhan snacks) | zh | 7.6 s | 3.0 s |
| [Lao Chen's Old Items](https://stall-t06.besafr.app/s/laochen-vintage) (vintage) | zh | 21.9 s | 7.9 s |
| [Lin's Print Stall](https://stall-t06.besafr.app/s/lin-prints) (prints) | en | 15.9 s | 2.9 s |
| [Liu's Sugar Painting](https://stall-t06.besafr.app/s/liu-sugar-painting) (artisan) | zh | 7.9 s | 3.1 s |

Source: `eval/seed-run.json`, from `scripts/seed.ts`, which opened each shop through the real page on the public URL in an iPhone 13 viewport. **Assumption:** a person takes about 1–3 minutes to say three sentences and about 5 minutes to check prices (see the SOP); with about 1 minute of generation, the total stays under 10 minutes.

## Results
- **Assistant accuracy: 100/100.** 5 shops × 20 questions in Chinese and English. 30 of them must be refused, and all 30 were. Answered when it should have refused: 0. Honest record: the prompt was changed after runs 1 and 2. Run 1 scored 93/100, run 2 98/100, run 3 100/100, and a re-run with the same prompt also scored 100/100. Every question and reply is on the `/eval` page and in `eval/REPORT.md`.
- **The red line (no hype) is enforced in code**, in `lib/checker.ts`:
  - Superlatives are always banned, even if the owner said them: 最/第一/唯一/顶级/必吃… and best/No.1/#1/most/premium….
  - Claims (certified, organic, intangible heritage, award, handmade, authentic, materials, health…) may appear only if the owner's own words mention them.
  - Every price and every other number must appear in the owner's words. Spoken Chinese numbers count: “三块五” is read as 3.5.
  - After generation the checker runs. Any violation goes back to the model for one rewrite. Anything still failing is blanked; an invented price becomes “ask the owner for the price”. The checker then runs once more, and the page is not published if it fails.
  - Tests: `test/checker.test.ts` passes 8/8. `test/live.test.ts` sends three deliberately boastful inputs (“best in Wuhan, No.1”, “world-class, 100%”, “one of a kind, must-buy”) through the real model, and all three come out clean.
- **Every button clicked:** `scripts/buttons.ts` runs on a 390×844 phone viewport, in zh and then en, across every page, dialog and the owner page. A button that is never clicked counts as a FAIL. After every chat exchange it also asserts that the newest bubble and the input are on screen without scrolling. Public run: BUTTONS_RESULT.
- **Messy users:** `scripts/messy.ts` covers double taps, refresh and Back mid-flow, a language switch during generation, empty and very long input, going offline then retrying, HTML injection, and API 413/400/403/404 responses. Public run: MESSY_RESULT. `scripts/monkey.ts` makes 300 random taps per language: MONKEY_RESULT.

## For the market organiser: SOP and price (details on the `/sop` page, where every number shows its working and source)
- **Schedule:** the market opens every Friday to Sunday with about 100 stalls (sources: China Daily, Jul 2026; Hubei Daily), which is up to about 13 market days a month (the ceiling if every Fri–Sun runs; the same China Daily report counts 200 sessions from Sep 2023 to end-2025, about 7 a month, so costs based on 13 are an upper bound). Daily hours of about 14:00–21:00 are an **assumption**, since no official hours are published. Peaks are weekend evenings, May Day, National Day Golden Week and cherry-blossom season.
- **SOP, 7 phases:** kick-off → prep → go-live at the stall (about 15 minutes per stall) → first weekend on call → weekly review → pre-peak check → exit. Each phase states what the owner, the organiser and our team do, plus its deliverables, acceptance checks and duration.
- **Cost:** about ¥0.0034 per answer, from measured tokens × xAI's list price. With the **assumed** question volumes, AI costs about ¥1.45 per stall in a normal month and about ¥2.9 in October. Adding electricity and 2 minutes a week of support, the total is about ¥8.7–¥10.2 per stall per month.
- **Price:** free for the first 20 pilot stalls in month one; then a ¥20 setup fee per stall (cost ¥15.5) and ¥15 per stall per month.

## Not done yet / known limits
- Voice uses the browser's own speech recognition. Chrome's version goes through Google's servers, which mainland China networks block; iOS Safari works. Where it doesn't work, the page tells the owner to use the 🎤 key on the phone keyboard instead.
- Product pictures are emoji tiles, not photos. We avoided AI-generated product images on purpose, because an invented image could misrepresent the item, which counts as hype too. Owners can't upload photos yet.
- Footfall and question volumes are assumptions, since the market publishes no footfall data. The daily hours are an assumption too.
- The eval questions were also the ones used to tune the prompt; there is no separate held-out set.
- Data is stored as JSON files on one server, with no database and no backups.

## Run it
From `app/`: run `npm install`, then `(cd stall-30 && npm install)`, then `PUBLIC_BASE_URL=https://stall-t06.besafr.app node --import tsx stall-30/server.ts` (port 5730). To run every check: `stall-30/scripts/all-public.sh`; the logs go to `stall-30/eval/logs/`.
