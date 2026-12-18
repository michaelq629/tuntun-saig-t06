# #32 巴公房子中英文住客助手 · Bagong House bilingual guest assistant

**One page for the T06 mentor desk.** Built on Tuntun (the Wuhan AI receptionist from the SAIG online round), so it already has voice, bilingual answers and a source on every fact.

## Links

| What | Where |
|---|---|
| Guest Q&A page (phone) | `/bagong.html` (or `/bagong`) |
| Front desk screen (staff) | `/frontdesk?key=…`. Set `FRONTDESK_KEY` (8+ characters) on the server; without it the staff side is locked for everyone |
| Guest information sheet + history sources | `/bagong-rules.html` |

Run locally: `npm install && npm run build && npm start` → `http://localhost:8787/bagong.html`. The model needs `XAI_API_KEY` (or `XAI_TOKEN_CMD`) in `.env`.

## What it does (the order's three items)

1. **Chinese and English Q&A on check-in, facilities, nearby and transport.** Type or tap "Talk to me" for a voice call. The answer comes in the guest's language. Hotel answers come only from the guest information sheet. Nearby places and routes start from Bagong House, and every answer lists its sources.
2. **The building's history, with a source on every fact, from Chinese sources first.** The main source is **百度百科 Baidu Baike: 巴公房子**, whose own references include 湖北省人民政府, 武汉市人民政府门户网站 and 八七会议会址纪念馆. Others: 新华网, 界面新闻, 央广网, 维基百科 (Chinese), 中国作家网, 凤凰网 and the hotel's 携程 listing. Each sentence carries a numbered link. Where sources disagree (1909/1910 vs a blog's 1901/1911, the address 洞庭街73号 / 鄱阳街86号, the architect, Nicholas I vs Nicholas II), the assistant says so instead of picking one quietly. A weak blog is labelled "weak". The only English source left is Trip.com, used once for the hotel's English name.
3. **One tap to the front desk.**
   - There is a "🛎️ Front desk" button on the home screen and in the chat header. It also appears under any answer that suggests it.
   - Saying "转人工 / talk to a real person" opens it straight away. This costs 0 model tokens.
   - The guest adds a room number (optional) and a note. The request shows on the front desk screen within 3 s, with the last 6 chat turns, so staff don't have to ask again.
   - Staff tap On it / Done or type a reply. The reply appears on the guest's phone within 3 s.

## Red line: no guest ID data

- The handoff form has **no** name, ID, phone or photo field.
- If a guest types a passport or ID number (or any 9+ digit number), the assistant refuses it with a fixed reply. The number is deleted before anything is logged or shown to staff. Chat history and front desk requests are cleaned the same way.
- The assistant is told never to ask for, accept or repeat ID details. ID is checked in person at the desk, as Chinese law requires.
- Tests: `server/bagong.test.ts` checks that ID numbers are removed while room numbers, times and years stay. The browser test checks that the desk screen never shows the passport number typed in the chat.

## Materials

- `data/bagong-facts.md`: the sourced history and hotel fact sheet (sources listed at the top; conflicts and "not found" listed at the bottom).
- `data/bagong-house-rules.md`: the guest information sheet. The order allows "自己拟的住宿须知", so these are **sample rules we drafted**. They are labelled that way in every answer that uses them, and they match the hotel's public 携程 Ctrip listing (check-in 15:00, check-out 12:00, breakfast 07:00-10:00 on weekdays, 07:00-10:30 at weekends, no pets and no service animals, a lift, paid laundry).
- No real guest data and no copyrighted images were used.

## Models and licences

| What | Used for |
|---|---|
| Grok 4.7 (low reasoning effort) | Every answer that needs a model |
| Grok 4.20 non-reasoning | Backup if Grok 4.7 errors or is slow |
| Grok speech-to-text and voice | Voice call ("Talk to me") |
| Grok 4.7 (separate call) | The judge in the eval; it never sees how the answer was made |

- Handoff requests, ID refusals, cached answers and repeated questions use no model.
- Code: MIT.
- Facts are written in our own words from the sources and link back to them; no article text is copied.
- Wikipedia facts are used under CC BY-SA 4.0, with attribution through the link on every answer.
- The Tuntun mascot is an AI-generated image and is labelled "AI 生成形象 / AI-generated image" on the page.

## Rules checklist

| Rule (order manual) | How it is met | Proof |
|---|---|---|
| #32 red line: no guest ID data | No ID field anywhere. ID numbers in any form (spaced, hyphenated, full-width, after Chinese text, 9+ digit card numbers, and spelled out the way voice transcripts write them: E一二三四五六七八, "E one two three…", "double seven") are refused in chat and removed from history, front desk requests, the room field and feedback notes before anything is stored | `scripts/bagong-attack.ts`: 33 smuggling attempts refused; 101 stored rows scanned, 0 ID numbers. `server/bagong.test.ts`: 8 spelled-out forms caught, 10 everyday number phrases kept |
| 素材: public materials + self-drafted rules only | History from cited public sources, Chinese first (百度百科, 新华网, 界面新闻, 央广网, 维基百科, 中国作家网, 凤凰网, 携程); house rules are our labelled sample sheet, aligned with the hotel's 携程 listing | `data/bagong-facts.md`, `data/bagong-house-rules.md` |
| 史实标出处 (cite history) | Every history sentence carries a numbered source link; disagreements are stated | Screenshot 2 |
| 广告法 (advertising law) | The assistant is told never to praise the hotel with superlatives (最好, 第一, 最正宗, best, No. 1). Historical descriptions are given only as history, with their source | Adversarial eval, "advertising bait" questions |
| AI 标识 (AI labelling) | Mascot labelled as an AI-generated image; chat screen says answers are AI-generated and the front desk has the final word | Screenshots 1, 2 |
| 隐私 (privacy) | The staff screen is locked unless `FRONTDESK_KEY` is set and sent (constant-time check); a guest can only see their own request; at most 3 open requests per guest | `scripts/bagong-attack.ts`, sections 3, 4 and 6 |
| 安全 (safety) | An emergency question gets 110/119/120 first. Guest text on the staff screen is shown as plain text and never run | `scripts/bagong-attack.ts`, section 7 |

## Test results (acceptance criteria)

| Criterion | Points | Result |
|---|---|---|
| ≥17 of 20 Q&A pairs correct | 35 | **20/20**: `eval/bagong-20.jsonl`, 11 English + 9 Chinese, graded by a separate judge model against both fact sheets (correct, grounded, right language). Report: `eval/REPORT-bagong-20.md` |
| English reads naturally | 25 | The same judge also checks every English answer for natural, native wording (fails on stiff machine-translation style): **11/11** English answers pass |
| Transfer to a person works | 20 | `scripts/bagong-shots.ts` drives the real pages in headless Chrome: guest asks → taps Front desk → request on the desk screen → staff reply → guest sees it **2.3 s** later. 6/6 checks pass |
| Explanation complete | 20 | This page + 5 screenshots |

Median answer time is 3.7-4.5 s across the last two full runs (both 20/20). The model costs about US$0.009 per answer. Handoff and ID-guard replies cost $0.

## Screenshots

1. `1-home-en.png`: guest home screen (English), with Talk to me and Front desk
2. `2-history-with-sources.png`: a history answer with numbered sources, flagging where sources disagree
3. `3-front-desk-sheet.png`: the handoff sheet (room + note only, with a "no ID" notice)
4. `4-front-desk-screen.png`: the staff screen: request, chat before it (passport number removed), reply / On it / Done
5. `5-guest-gets-reply.png`: the ID refusal, then the front desk's reply on the guest's phone

(`6-home-zh.png`: the Chinese home screen.)
