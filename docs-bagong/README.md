# #32 巴公房子中英文住客助手 · Bagong House bilingual guest assistant

**One page for the T06 mentor desk.** 中文版：[README.zh.md](README.zh.md). Built on Tuntun (the Wuhan AI receptionist from the SAIG online round), so it already has voice, bilingual answers and a source on every fact.

## Links

| What | Where |
|---|---|
| Guest Q&A page (phone), English and 中文 | https://bagong-t06.besafr.app |
| Front desk screen (staff) | `/frontdesk?key=…`. Locked unless the server has a front desk key (8+ characters) |
| Front desk admin (today's numbers and the request queue) | https://bagong-t06.besafr.app/admin.html (demo PIN 2026, set `ADMIN_PIN` to change) |
| Guest information sheet (住客须知, English and 中文; each rule says whether it comes from the hotel's Ctrip listing or is a sample) + history sources | https://bagong-t06.besafr.app/bagong-rules.html |

Run locally: `npm install && npm run build && npm start` → `http://localhost:8787/bagong.html`. The model needs `XAI_API_KEY` (or `XAI_TOKEN_CMD`) in `.env`.

## What it does (the order's three items)

1. **Chinese and English Q&A on check-in, facilities, nearby and transport.** Type, or tap "Talk to me" for a voice call. The answer comes in the guest's language. Hotel answers come only from the guest information sheet and the hotel's Ctrip listing (including its five room types). Nearby places and routes start from Bagong House, and every answer lists its sources.
2. **The building's history, with a source on every fact, Chinese sources first.**
   - The main source is **百度百科 Baidu Baike: 巴公房子**. Its own references include 湖北省人民政府, 武汉市人民政府门户网站 and 八七会议会址纪念馆.
   - The others are 新华网, 界面新闻, 央广网, 维基百科 (Chinese), 中国作家网, 凤凰网 and the hotel's 携程 listing. The only English source left is Trip.com, used once for the hotel's English name.
   - Each sentence carries a numbered link.
   - Where sources disagree, the assistant says so: 1909/1910 vs a blog's 1901/1911, the address 洞庭街73号 / 鄱阳街86号, the architect, Nicholas I vs Nicholas II.
3. **One tap to the front desk, and room booking requests.**
   - "🛎️ Front desk" is on the home screen, in the chat header and on the voice call screen. It also appears under any answer that points to it.
   - Saying "转人工 / talk to a real person" opens it straight away, with 0 model tokens.
   - The request shows on the front desk screen within 3 s, together with the last 6 chat turns. Staff tap On it / Done or reply, and the reply reaches the guest's phone within 3 s.
   - "🛏️ Book a room" sends a booking request (date, nights, guests, one of the hotel's room types) to the same screen. Staff confirm availability and price there. There's also a link to the hotel's Ctrip page. The assistant itself never takes bookings or payments.

## Red line: no guest ID data

- No form has a name, ID, phone, card or photo field.
- If a guest types or says a passport, ID, card or phone number, the assistant refuses it with a fixed reply. This covers digits, spaced, hyphenated or full-width numbers, and numbers in words (E一二三四五六七八, "E one two three…").
- The number is deleted before anything is logged or shown to staff. Chat history, front desk requests, the room field and feedback notes are cleaned the same way. Crisis messages are never stored at all.
- ID is checked in person at the desk, as Chinese law requires.

## Materials

- `data/bagong-facts.md`: the sourced history and hotel fact sheet. Sources are listed at the top; conflicts and "not found" items at the bottom.
- `data/bagong-house-rules.md` and `data/bagong-house-rules.zh.md`: the guest information sheet in English and Chinese, rule for rule.
  - The order allows "自己拟的住宿须知", so these are **sample rules we drafted**. Every answer that uses them says so.
  - They match the hotel's public 携程 listing: check-in 15:00, check-out 12:00, breakfast 07:00-10:00 on weekdays and 07:00-10:30 at weekends, no pets and no service animals, a lift, paid laundry.
- No real guest data and no copyrighted images were used.

## Models and licences

| What | Used for |
|---|---|
| Grok 4.7 (low reasoning effort) | Every answer that needs a model |
| Grok 4.20 non-reasoning | Backup if Grok 4.7 errors or is slow |
| Grok speech-to-text and voice | Voice call ("Talk to me") |
| Grok 4.7 (separate call) | The judge in the eval; it never sees how the answer was made |

- No model is used for front desk and booking requests, ID refusals, crisis replies or cached answers.
- Code: MIT.
- Facts are written in our own words and link back to their sources; no article text is copied.
- Wikipedia facts are used under CC BY-SA 4.0, with attribution through the link on every answer.
- The Tuntun mascot is an AI-generated image and is labelled "AI 生成形象 / AI-generated image" on the page. Answers are marked as AI-generated.

## AI use

- AI use: all code was written by AI coding assistants; the player owned the product direction, trade-offs (no ID data, front desk without a model, a source on every fact), the drafted house rules and the acceptance tests. Answers use xAI Grok 4.7 (backup Grok 4.20 non-reasoning, Grok speech for calls); facts come from Baidu Baike, Xinhua, Jiemian, CNR, Chinese Wikipedia (CC BY-SA 4.0), China Writers, ifeng, Ctrip and Trip.com, each linked from the answer. No real guest data.

## Rules checklist

| Rule (order manual) | How it is met | Proof |
|---|---|---|
| #32 red line: no guest ID data | See above | `scripts/bagong-attack.ts`: 33 ID-smuggling attempts refused, 0 ID numbers in the stored rows. `server/bagong.test.ts`: spelled-out forms caught, everyday numbers kept |
| 素材: public materials + self-drafted rules only | History from cited public sources, Chinese first. The house rules are our labelled sample sheet, matched to the hotel's 携程 listing | `data/` |
| 史实标出处 (cite history) | Every history sentence carries a numbered source link; disagreements are stated | Screenshot 2 |
| 广告法 (advertising law) | No superlatives about the hotel (最好, 第一, 最正宗, best, No. 1); asked "is this the best hotel?", it says it doesn't rank hotels and gives facts | Adversarial eval, advertising questions |
| AI 标识 (AI labelling) | Mascot and answers labelled as AI-generated | Screenshots 1, 2 |
| 隐私 (privacy) | Staff screen locked by a key (constant-time check); a guest sees only their own requests; request flooding capped per guest, per network and site-wide | `scripts/bagong-attack.ts` |
| 安全 (safety) | Emergencies get 110/119/120 first. A crisis message gets China's 12356 hotline, 120 and the Front desk button. Guest text on the staff screen is shown as plain text and never run | `scripts/bagong-attack.ts`, `server/bagong.test.ts` |

## Test results

| Criterion | Points | Result |
|---|---|---|
| ≥17 of 20 Q&A pairs correct | 35 | **20/20**. `eval/bagong-20.jsonl` has 11 English + 9 Chinese questions, graded by a separate judge model against both fact sheets |
| English reads naturally | 25 | The judge also checks every English answer for natural, native wording: **11/11** |
| Transfer to a person works | 20 | Headless Chrome on the real pages: guest asks → Front desk → staff reply → the guest sees it **2.3 s** later (`scripts/bagong-shots.ts`, 6/6). Booking requests and the voice-call buttons: `scripts/bagong-book.ts`, 7/7 |
| Explanation complete | 20 | This page in English and Chinese, plus screenshots |

More checks:
- **Every button:** `scripts/bagong-buttons.ts` clicks every button and link on every page, screen and dialog in English and Chinese, including the staff screen and the 404 page. **107/107 pass**, with no browser errors.
- **Adversarial questions:**
  - 40 tricky questions: 40/40 after fixes.
  - 30 unseen questions: 27/30 on the first blind run. The three misses are now fixed.
- **Security checks:** 55/55.

Median answer time is 4.2-5.4 s, and the model costs about US$0.0107 per answer (see the table below).

**Implementation SOP and running cost (rules 9 and 11):** [SOP.md](SOP.md) / [SOP.zh.md](SOP.zh.md): phases, who does what on each side, deliverables, acceptance checks and durations, plus a model-cost estimate built from the hotel's own hours and peak seasons (about ¥399 a month).

## Where each number on this page comes from

| Number | What it is and how it was worked out | Source |
|---|---|---|
| 20/20, 11/11 | Correct answers to the order's 20 test questions, and English answers judged natural; graded by a separate Grok 4.7 call against both fact sheets | `eval/REPORT-bagong-20.md`, `eval/results/` |
| 40/40, 27/30 | 40 adversarial questions after fixes; 30 questions written blind by a separate tester agent, first run before fixes | `eval/bagong-adv-01.jsonl`, `eval/bagong-adv-02.jsonl`, `eval/results/` |
| 107/107 | Checks in the every-button run: each visible button and link clicked in English and Chinese, plus staff screen and 404 | `scripts/bagong-buttons.ts` |
| 55/55, 33 | Security checks; 33 = 11 ID number formats × 3 ways of asking | `scripts/bagong-attack.ts` |
| 2.3 s | Time from the staff pressing Send reply to the reply showing on the guest's phone, measured in headless Chrome; the guest page checks every 3 s, so the wait is at most about 3 s | `scripts/bagong-shots.ts` |
| within 3 s | Both the guest page and the front desk screen check for updates every 3 seconds | `web/src/main.ts`, `web/src/frontdesk.ts` |
| last 6 chat turns | Design choice: enough context for staff to act without asking again, short enough to read at a glance | `server/handoff.ts` |
| 4.2-5.4 s | Median answer time in the last three test runs (20, 40 and 30 questions) | `eval/results/` |
| US$0.0107 | Average model cost per answer: US$0.961 for the last 90 test answers | `eval/results/`, `scripts/bagong-cost.ts` |
| ¥399 a month | Estimated model cost for a year of guests, averaged per month; built from the hotel's schedule and labelled assumptions | [SOP.md](SOP.md), section 2 |

## Screenshots

1. `1-home-en.png`: guest home screen (English)
2. `2-history-with-sources.png`: a history answer with numbered sources, flagging where sources disagree
3. `3-front-desk-sheet.png`: the front desk form (room + note only, with a "no ID" notice)
4. `4-front-desk-screen.png`: the staff screen
5. `5-guest-gets-reply.png`: the ID refusal, then the front desk's reply on the guest's phone

Also: `6-home-zh.png` (Chinese home screen), `7-book-a-room.png`, `8-booking-reply.png`, `9-call-buttons.png`.
