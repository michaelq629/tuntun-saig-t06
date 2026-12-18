# Order #34 · 远程咖啡馆排班、培训与打卡 / Shifts, training and time clock for a remote-robot café

**中文版：[README-ORDER34.zh.md](README-ORDER34.zh.md)** · English below.

For 数命SPU社区 (mentor table T06). Team members work from home and run the café's robots remotely. This tool builds their shifts from each person's available hours, runs online training check-in, records clock-in and clock-out, and works out hours and pay. It works with a screen reader, large text and voice, in Chinese and English.

**Run it:** `cd app && npm install && node --import tsx cafe-34/server.ts`, then open **http://localhost:5734** (`?lang=en` for English). Run the tests with `node --import tsx --test cafe-34/test/*.test.ts`. The browser check is `node --import tsx cafe-34/scripts/e2e.ts` (the server must be running). Voice and typed commands are matched against the fixed phrases first; only a sentence that matches none of them is read by a language model on the server (the key stays on the server), and the model alone can never clock anyone in or out: the page asks to confirm. Scheduling, hours and pay are plain, deterministic code.

## What it does
- **(a) Automatic shifts.** The café is open 07:30 to 19:00, seven days a week, with 3 robots (barista, delivery, greeter) plus a second barista robot at the three peaks. The scheduler steps through each day in 30-minute slots. For each uncovered robot it picks a person who has finished that robot's training, is available for the whole stretch and is free. It prefers whoever has used the smallest share of their weekly hours, so work is spread fairly. Each shift runs 1 to 4 hours. Each person works at most 4 hours a day (stricter than the law: Labor Contract Law Art. 68 sets an average of no more than 4 hours a day) and no more than their own weekly limit, 24 hours at most (Art. 68). When nobody qualifies for a time, it is listed as a gap for a manager to fill; the scheduler never pushes anyone outside their hours.
- **(b) Training and time clock.** Each of the 5 online modules has "开始学习 / Start" and then "完成并签到 / Finish and check in". The session is recorded as paid training time, and finishing the module unlocks the robots that need it; the next "重新生成排班 / Rebuild schedule" includes the person. The clock refuses a second clock-in and a clock-out without a clock-in, and it marks a clock-in outside scheduled time. The pay sheet also downloads as a CSV file.
- **Pay rule, written so a person can check it by hand.** Each record counts whole minutes, rounded to the nearest minute; time is never cut to 15-minute blocks. Shift time and training time are paid at the same hourly rate. Per person, pay = round(minutes × rate in fen ÷ 60), rounded once. Money is kept as whole fen, so totals never drift. A record with no clock-out is not paid yet; it is shown in its own column.

## Accessibility (c)
- **Screen reader:** semantic landmarks (header, nav, main, region), one h1, and h2/h3 headings in order. Skip links lead to the main content and to the command box. ARIA tabs use arrow keys plus Home and End. Every control has a visible label, and the accessible name matches what is on screen. Tables have captions and header scopes, and they keep their table roles when they stack on narrow screens. Results are read out from a `role=status` live region; errors use `role=alert`. After a command that changes tab, focus moves to that tab's heading. Focus stays on a button when the page updates. The accessibility tree is in `docs/aria-tree-clock-zh.txt`.
- **Large text and zoom:** the "大字模式 / Large text" toggle (`aria-pressed`) sets the root font from 16px to 22px. All sizes are in rem/em. Tested: no sideways scrolling at 320px wide with large text on every tab (WCAG 1.4.10 reflow), or at 200% zoom. Touch targets are at least 44px. Focus rings are strong, and the page follows the system's dark mode.
- **Voice:** "语音指令 / Voice command" records a short clip in the browser (MediaRecorder; works on iOS Safari and Android Chrome; press again to stop, 15 s at most) and sends it to our own server, where open-source Whisper (running on the same machine) turns it into text. No audio leaves our server, and no Google or other outside speech service is used. The page shows "正在听… / Listening…" and then "正在识别… / Transcribing…". The text then runs as a command: fixed phrases first (查看我的排班 / show my shifts, 上班打卡 / clock in, 下班打卡 / clock out, 下一班, 培训, 工资, 全部排班, 放大字体, 英文/中文, 帮助); only a sentence that matches none of them is read by the language model, as text. Questions such as "明天几点上班" answer with the next shift instead of clocking in. The visible text box takes the same commands, and every voice error (no microphone access, speech service down, clip too long) says so in zh/en and puts the cursor in the text box. A short tone, not speech, marks the start of listening, so the screen reader's voice isn't picked up by the microphone. "朗读回复 / Read replies aloud" is optional. Expected but not tested by hand: because visible labels match accessible names, system voice control (Windows Voice Access supports Chinese; macOS/iOS Voice Control) should be able to press buttons by their visible names.

## Red lines
All 20 staff are invented (`data/staff.json` is marked fictional). Profiles store only work facts: hours, rate, training and how the person likes to use the app (screen reader, voice, large text). They hold no diagnosis, ID number or phone number, and a test enforces this. Wording is about the work and treats staff as colleagues. A test checks every UI string in both languages against a list of pitying, deficit or medical terms (可怜, 身残志坚, 患者, suffer, brave, wheelchair-bound…) and finds none.

## Proof
| Scoring item | Evidence |
|---|---|
| Shifts fit availability (30) | `test/schedule.test.ts`: 84 shifts for 20 staff, **0 outside available hours**. The check is written independently of the scheduler, and a planted bad shift proves it catches violations. A full rule check finds 0 problems (training, 1–4 h, 4 h/day, weekly limit, no double booking). Every opening slot is either covered once or listed as a gap (283.5 h needed = covered + 16 gap slots). The output is deterministic. |
| Hours and pay correct (25) | `test/pay.test.ts`, numbers worked out by hand: A 330 min × ¥30 = **¥165.00**; B 09:02–12:47 = 225 min × ¥27.50 = 103.125 → **¥103.13** (¥27.50 only tests rounding to the fen; the formula never produces it); C 240 min shift + 30 min training × ¥32 = **¥144.00**; D clocked in only → ¥0 and 1 open record; total 825 min = **13:45 h, ¥412.13**. Also 200 min × ¥31 = ¥103.33, and clock-in → clock-out → pay. |
| Screen reader and voice (25) | `scripts/e2e.ts` in headless Chromium, **208/208 PASS** (`docs/e2e-output.txt`). In both zh and en it clicks every one of the 25 controls on every tab (skip links, language, large text, read aloud, staff picker, mic with result/error/stop/unsupported, command box and Go, 7 tabs, clock in/out, 5 training Start/Finish, rebuild, CSV download), asserts the visible result, and fails if any control was not clicked. It also checks that every word on each tab is in the page language. It covers clock in and out with the keyboard only, voice commands through the real recognition-result code path (zh and en), the typed fallback, and **0 axe-core WCAG 2.2 AA violations on all 7 tabs** in zh at desktop size and in en with large text at 320px. It also checks reflow and that the page logs no console errors. |
| Write-up (20) | This page, plus 5 screenshots in `screenshots/`. |

Unit tests: `# tests 30 · pass 30 · fail 0`, including a check that every error message and schedule rule exists in both languages (`docs/test-output.txt`).

**Screenshots:** `1-my-shifts-zh.png` (my week, today highlighted, my hours) · `2-team-schedule-check-zh.png` (whole week, automatic check, gaps in red) · `3-voice-clock-in-zh.png` (voice "上班打卡" heard and confirmed) · `4-pay-sheet-zh.png` (pay sheet for all 20 with totals) · `5-training-large-text-en-phone.png` (English, large text, phone, training check-in).

**Limits:** this is a demo with no login (POSTs must be JSON from the same origin, and reset works only from this machine); anyone can pick a name in "我是 / I am" and see the manager views. A real deployment would add sign-in and separate staff and manager roles. Data lives in `cafe-34/.state/state.json`, and `POST /api/reset` restores the sample week. Voice was tested through the same code path a recognition result uses, not with a live microphone, and not with a physical screen reader (NVDA/VoiceOver) by hand.

## Operating times and assumptions (rule 9, 10)
The café opens 07:30–19:00, 7 days a week, about 30 days a month (assumption: community and office cafés open before work). Peaks are the morning rush 07:30–09:30, lunch 11:30–13:30 and afternoon tea 14:30–16:30 (assumption; check against the till's hourly sales). At peaks a **second barista robot** runs, with one more operator. That makes 40.5 operator-hours a day and 283.5 a week. Seasonal peaks (Spring Festival, May Day, the National Day Golden Week, weekends, school holidays) are handled by the manager two weeks ahead; this is not automated yet. Every number on the page says what it is and how it was worked out:
- **Rate:** base ¥26 + ¥2 per robot + ¥3 for a mentor (assumption; above the ¥24 part-time hourly minimum for Hubei tier-1 areas, including urban Wuhan, set by the Hubei Provincial Government's notice in force from 1 Dec 2025: https://www.wuhan.gov.cn/zwgk/tzgg/202512/t20251227_2703389.shtml; check the latest notice before going live). A unit test proves every rate follows this formula.
- **Hours and pay:** each pay row shows its working, e.g. `814 min × ¥32 ÷ 60 = ¥434.13; rate = 26 + 2×3` (Lin Xiaoyu, sample week).
- **Coverage and gaps:** coverage % = scheduled ÷ needed. The week has 84 shifts and 16 gap slots; a gap means no trained, free person is under their hour limit.
- The full list is on the **Assumptions / 假设与说明** tab, with each item tagged Assumption / Law / Rule / Sample data.

## Rollout SOP for the café owner (rule 11), also on the "Rollout SOP / 实施流程" tab
| Phase | When | Café | Our team | Staff | Deliverable | Acceptance check |
|---|---|---|---|---|---|---|
| 1 Kickoff and discovery | Week 1, 3 days | Opening hours, 3 months of hourly sales, robot accounts, one manager | Set peaks and stations from the data | Enter available hours and preferences | Signed-off assumptions | Owner signs off hours, peaks and pay formula |
| 2 Setup | Weeks 1–2, 4 days | Robot remote access, network | Deploy, import, configure, run checks | None | Working site and first schedule | 0 shifts outside availability; every button passes in zh and en |
| 3 Training | Week 2, 3 days | Manager attends 1 h | Two live practice sessions | 5 paid modules in their own way | Training records | Everyone clocks in and out once alone; manager exports the pay sheet |
| 4 Pilot | Weeks 3–4, one pay period (≤15 days) | Weekly check | Fix issues, tune peaks | Work as usual, give feedback | Pilot report | Hours and pay match the manual calculation to the fen |
| 5 Go-live and review | From week 5, monthly | 30-minute monthly review | Monthly gaps, coverage and hours report | Update hours monthly | Monthly report | Gaps fall month by month; pay settled within 15 days |

## Bug hunt on the live site (`scripts/bughunt.ts`, 227/227 PASS, `docs/bughunt-output.txt`)
It runs on https://cafe-t06.besafr.app, phone 390×844 and desktop, in zh and en. It covers the full staff and manager flows by click, voice and typed command, plus messy paths: double and triple clicks, refresh mid-request, Back and Forward, switching language, large text or person mid-flow, clocking in twice, clocking out with no clock-in, a shift across midnight, empty, garbage, 2000-character, emoji and HTML commands, offline and lost responses, and two tabs. It ends with 300 random clicks per language. Fixed bugs, each now a check:
- reset worked from the internet;
- an unknown action clocked a person in;
- `null` bodies gave a 500;
- double clicks sent duplicate actions and showed false errors;
- a double-clicked Start could finish a module;
- refresh forgot the person, language and tab;
- the screen could stay stale after a reload mid-request or in a second tab;
- empty commands did nothing;
- long commands echoed a wall of text;
- a shift started before midnight vanished from today's records;
- a failed first load left an empty page.
