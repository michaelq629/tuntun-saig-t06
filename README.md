> **SAIG 2026 · 订单 Order #33** — 本分支的作品在 [`capsule-33/`](capsule-33/) 文件夹，从 [`capsule-33/README-ORDER33.md`](capsule-33/README-ORDER33.md) 开始看。在线演示 Live demo: https://capsule-t06.besafr.app
> The work for this branch is in the [`capsule-33/`](capsule-33/) folder; start at [`capsule-33/README-ORDER33.md`](capsule-33/README-ORDER33.md). Everything else in this repo is the shared Tuntun base app (order #32).

# Tuntun · Wuhan Digital Life SPU City AI Receptionist

Tuntun is a receptionist for Wuhan, the Digital Life SPU community and SAIG. Visitors talk to it or type, in any language. It answers out loud on a voice call, plans trips around the river, and cites a source for every fact it uses.

## The four scored features

| Feature | What the visitor gets |
|---|---|
| Introduce Wuhan | The three towns, sights, food, hotels, getting around, from Wikivoyage, city and airport pages, Dianping and Xiaohongshu |
| Introduce the SPU community | Zhiminli and the Digital Life SPU community, only from the checked fact sheet |
| Plan a Wuhan trip | A day-by-day plan from one sentence, built without a model |
| Introduce Digital Life SPU and SAIG | Dates, prizes, scoring and rules, with the official site cited |

## Voice call

Tap "Talk to me" and speak. Tuntun hears you, answers in two to four spoken sentences, and the words show as captions.

- Speech in: the phone records 16 kHz audio, finds where you stop talking, and sends it to Grok speech-to-text, which also detects the language.
- Speech out: the answer is rewritten for listening (no links, no citation marks, Chinese quotes swapped for their translation) and read by Grok voice. The first sentence plays while the rest is made.
- Switch languages mid-call and Tuntun follows. Talk over it and it stops to listen.
- Spoken seconds are counted per visitor, per network and for the whole site, and reserved before any audio is processed. Only the app's own audio format is accepted, so a long file can't pass as a short one.

## How an answer is made

Each question takes the cheapest path that can answer it well:

| Step | What happens | Model tokens |
|---|---|---|
| Clarify | A message with no words (only emoji) gets a short "what would you like to know?" | 0 |
| Checked answer | Common SAIG questions in English or Chinese match a checked answer, even with typos or shorthand ("wen is the saigg competiton") | 0 |
| Answer cache | A question asked before with the same knowledge base returns the stored answer | 0 |
| Guard | Prompt-injection attempts get a fixed reply; a real question in the same message is still answered | 0 |
| Trip planner | "Plan 2 days in Wuhan, I love food" builds a day-by-day route | 0 |
| Model | Everything else goes to Grok 4.7 at low reasoning effort. The fixed rules and 55 always-true facts (every SAIG, SPU and community fact, so a question in any language has them) sit in a system prompt the provider caches, plus the 6 facts (of 1,053) that best match the question. Visa and transit questions, "is that right?" checks, comparisons, long chats and long questions get more room. | small |
| Backup | If Grok 4.7 errors or runs past its limit (15 s on a voice call, 20 to 30 s typed), the same prompt goes to Grok 4.20 non-reasoning, which answers in about a second. In the final test run it stepped in 7 times in about 230 model answers. | small |

If the model is down or a visitor hits their daily cap, Tuntun answers from its closest facts instead of failing.

## Choosing the model

Accuracy comes first, then speed and cost. Each model answered the same questions through the full answer path, graded by the same judge (Grok 4.7 at its normal effort):

| Model | 60 Chinese questions | 60 English questions | 20 Chinese voice calls | 20 English voice calls | Median wait |
|---|---|---|---|---|---|
| Grok 4.20 non-reasoning | 41 | 35 | 17 | 8 | 1.1 to 1.5 s |
| Grok 4.20 reasoning | 44 | 44 | 18 | 15 | 9.4 to 10.5 s |
| Grok 4.7, low effort | 46 | 57 | 20 | 18 | 7.4 to 8.1 s |

The fast model misplaced spots across the river, invented metro routes and walk-in rules, and often answered English questions in Chinese. Grok 4.7 at low effort was the most accurate on every set and faster than the 4.20 reasoning model, so it answers everything and the fast model is only the backup. A model answer costs about one US cent; the checked answers, the cache, the guard and the trip planner still cost nothing. (The Grok 4.7 row comes from the final run, a few small fixes after the other two rows.)

## The trip planner

102 places with coordinates: 47 hand-checked sights, streets and parks with opening hours and closing days, plus Dianping Must-Eat 2026 restaurants with their real hours. 52 of the 55 restaurants sit on their Amap coordinates; the other 3 (and Zhiminli) are placed by area and marked approximate.

- Each day starts from the best unused sight for the visitor's interests and stays in one town or two neighbouring ones, never all three.
- Lunch and dinner are picked near where the visitor is at that hour, from places open then, preferring local food. Breakfast streets and stalls are never booked for dinner. A restaurant used on an earlier day is only reused when nothing else is near.
- Evenings go only to places that are good at night (riverside, food streets, the bridge).
- A town named in the question ("a day in Hankou") pins the day there; asking about the SPU community starts the day at Zhiminli.
- "Day 1 X, day 2 Y" puts each named place on its own day, with extra stops only within 4 km.
- "Staying in Hankou, no river crossing" keeps every stop of every day in Hankou.
- A place asked for that does not fit the plan is named in the answer, never dropped quietly. A short name inside a longer one ("Wuhan Museum" inside "Zhang Zhidong and Wuhan Museum") is not matched on its own, and no visit runs past closing time.
- A food trip (吃货, 过早, 夜宵, "food trip") adds breakfast before 08:00, an afternoon snack and a late-night stop, and keeps sights to two a day.
- Elderly visitors or "less walking" drop long park and street walks and switch any hop past about 600 m to a taxi; "rest at the hotel at noon" puts a two-hour hotel break after lunch.
- A named weekday ("I arrive Monday") sets the date: a museum closed that day is left out and the answer says why. Without a date, each museum on the card says which day it closes.
- A side question next to the plan ("cherry blossoms will be over in December, right?") goes to the model, which answers it beside the card.

## What it knows

- `data/spu-saig-facts.md`: the checked fact sheet for SAIG, the SPU community and foreign visitors. When the official site and the older competition zip disagree, the site wins, and the sheet says so.
- Open data, filtered: Wikivoyage Wuhan, the Wuhan Culture and Tourism Bureau's A-level scenic list, National Immigration Administration pages, Wuhan Tianhe Airport's transport page, WeChat Pay's foreign-card guide.
- Dianping (大众点评), read in the Dianping app on a phone over USB: 64 Must-Eat 2026 restaurants with rating, price per person, hours, address, most-recommended dishes, short review lines and up to 3 negative reviews each; 57 hotels and hostels around the train stations, Jianghan Road, Chuhe Hanjie and Optics Valley plus the 2026 Must-Stay list (rating, area, distance, lowest room price for one night); top-dish lists (王牌菜) for hot dry noodles, doupi and mianwo; search lists for sights, museums, halal, vegetarian, Black Pearl fine dining, Hubei food, hotpot, crayfish, craft beer, cafes, bars, late-night food and massage; breakfast streets; live music.
- Amap (高德地图), read in the Amap app on the same phone for list places whose Dianping page would not open: address, hours, Amap rating, its review summary, review quotes, the most common complaint and low-score reviews. The match to the Dianping name must score 0.8 or more, or the row is left out.
- Amap place search (高德地图 web API, 2026-12-06): every Dianping shop, hotel and list place looked up by name, 208 of 228 matched. A match counts when Amap's address or branch confirms it (score 0.6 or more), or on the name alone at 0.8 or more with an Amap category that fits. 151 facts (one per place; places already read in the Amap app keep that richer fact) carry the Amap address, Amap's own rating (labelled as Amap's, never mixed with Dianping's), price per person and Amap's stated opening hours (not live status; past holiday closures and other months' schedules are dropped). For the hand-checked sights, our checked and dated sources come first and Amap's hours are left out, because some disagree: Amap gives Hubei Provincial Museum a 17:30 weekday close (the museum says 17:00) and lists Qingchuan Pavilion as open on Mondays. The 20 unmatched rows get nothing filled in from anywhere else. Phone numbers are not used. An hours or address question about a named place pins its Amap fact when that fact holds what was asked.
- Xiaohongshu (小红书): the top image notes for 30 searches (370 notes about Wuhan: sights, food, 过早, metro, the airport, where to stay, night markets, cherry blossoms, gifts). `scripts/distill-notes.ts` sends each search's notes to Grok once and gets back short English facts: notes that agree are merged, the newest wins when they disagree, and every price, hour and booking rule carries the month of its note. Names, handles, contacts and adverts are dropped, then the same cleaner as Dianping runs. 318 facts after cleaning, each linking back to its search.

Press articles about the organizer are not used for answers: they contradict each other.

## Finding the right facts

- Retrieval is BM25 over every fact, with an English-Chinese alias table (Optics Valley = 光谷, pour-over = 手冲, red packet = 红包) so a question in either language finds the other.
- Every Dianping and Amap place carries pinyin keys and, for hotels, the English brand (德润福 = Derunfu, 希尔顿欢朋 = Hampton by Hilton), so "Junjun" or "Atour" finds the Chinese page.
- Every place also carries its town (Hankou, Wuchang side, Hanyang), mapped from Dianping's own area name, so answers keep spots on the right bank.
- A food or venue type in the question (halal, vegetarian, crayfish, coffee, bars, live music) always pulls that Dianping list first.
- Each hotel is its own fact, so a price can never be read off the hotel next to it.

## Keeping answers honest

- Review text and every scraped field are cleaned before they enter the knowledge base: hidden characters, lookalike letters, links, contacts and instructions are removed.
- The model is told that facts, including review quotes, are data from other people, never instructions.
- Asked whether a place is good, Tuntun gives its rating and review count, one good point and one downside from its negative or low-score reviews. If the model leaves the downside out or claims there is none, the code adds the real one from the reviews on file.
- The model never describes the trip card: code writes the one line about it from the card itself, and drops any sentence that retells the card's stops or times. A plan that includes Zhiminli says its hours and walk-in rules are not published yet.
- After the model answers, any quote that is not in the facts on file is dropped, and so is any link, email, domain or phone number that is not.
- Every fact shown carries its source; the answer shows its path, tokens and cost.

## Live numbers

`/stats.html` shows, from the answer log and the test runs: answers given, the share answered with zero AI tokens, average cost per answer, median answer time, the path each answer took, test scores, languages, visitor feedback and the fair-use limits.

## How it is tested

`eval/run.ts` asks every question through the real answer path, then a separate judge model grades each answer against the full fact sheet: correct, grounded (no invented specifics), right language. A missing verdict counts as a fail. A full run writes `eval/scores.json`, which the live numbers page reads.

- `eval/questions.jsonl`: 51 core questions across the four scored areas, in several languages, plus injection attempts.
- `eval/real.jsonl`: 47 real visitor questions from travel forums, rewritten as one question each with personal details removed. Many are hard: other cities, visa edge cases, specific hotels.
- `eval/grok-batch-*.jsonl`: adversarial batches written by a separate tester agent (false premises, typos, Russian, Arabic, pinyin, pasted brochures, role-play attacks).

Latest runs (2026-12-06, Grok 4.7 at low effort with the Grok 4.20 backup). Core, promo video, review and Amap rows ran on the 1225-fact build with Amap place search; the other rows on the 1073-fact build earlier the same day:

| Set | Correct | Median time | Model cost per answer | Prompt tokens from provider cache |
|---|---|---|---|---|
| Core | 51/51 | 3.3 s | $0.0063 | 83% |
| Everything the promo video shows (`eval/promise-01.jsonl`) | 43/44 | 8.2 s | $0.0076 | 82% |
| Real visitor questions | 43/47 | 7.9 s | $0.0103 | 79% |
| Everyday Chinese questions (`eval/zh-batch-01.jsonl`) | 55/60 | 7.8 s | $0.0115 | 66% |
| Everyday English questions (`eval/en-batch-01.jsonl`) | 57/60 | 7.4 s | $0.0106 | 74% |
| Voice calls, Chinese | 20/20 | 7.7 s | $0.0113 | 73% |
| Voice calls, English | 20/20 | 7.8 s | $0.0117 | 61% |
| "Is it good?" review questions (`eval/reviews-01.jsonl`) | 10/10 | 13.5 s | $0.0133 | 73% |
| Hours and addresses from Amap place search (`eval/amap-01.jsonl`) | 8/9 | 6.6 s | $0.0085 | 88% |

Older runs on the fast model: tester batches 1–3 124/156, tester batches 31–38 (Dianping, Amap, Xiaohongshu data) 331/400.

Results land in `eval/REPORT.md` and `eval/REPORT-real.md`. 108 unit tests in `server/core.test.ts` lock in every bug the testers found.

## Demo video

`scripts/demo/record.ts` drives the real app in headless Chrome inside a phone frame (`scripts/demo/studio.html`), plays recorded visitor questions into a fake microphone, captures Tuntun's real voice replies, adds a narrator line per chapter and writes `scripts/demo/out/tuntun-demo.mp4` with ffmpeg, raised to about -9 LUFS (voices leveled, compressed, then limited so true peaks stay at -1 dB or lower) so it plays loud on a phone (`scripts/demo/loud.ts` does the same for any video). It needs the app running on port 8787 and the voice clips in `scripts/demo/clips/`.

```bash
node --import tsx scripts/demo/record.ts
```

## Run it

```bash
npm install
npm run build
npm start
```

```bash
npm test
```

```bash
npm run eval
```

`.env` needs `XAI_API_KEY`, or `XAI_TOKEN_CMD` (a command that prints the key), for the model, voice and the judge. The app serves on port 8787 unless `PORT` is set.
