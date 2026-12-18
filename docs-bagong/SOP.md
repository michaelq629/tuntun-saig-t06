# Bagong House guest assistant: implementation SOP and running cost

中文版：[SOP.zh.md](SOP.zh.md). Every number below says where it comes from. An **assumption** is marked as one, with its reasoning, and gets replaced with the hotel's real figure in Phase 0. The numbers are reproduced by `scripts/bagong-cost.ts`.

## 1. The hotel's schedule (what the load is built on)

| Fact | Value | Source |
|---|---|---|
| Rooms | 45 | 百度百科, 界面新闻 (fact sheet) |
| Front desk | 24 hours | Hotel's 携程 listing |
| Check-in / check-out | after 15:00 / before 12:00 | Hotel's 携程 listing |
| Breakfast | 07:00-10:00 weekdays, 07:00-10:30 weekends | Hotel's 携程 listing |
| Crowds outside | more than 100,000 visitors a day on holidays in front of Bagong House | 央广网 (CNR), 2025-10-28 |
| Cherry blossom season | Wuhan University bookings for 10-28 March | Xiaohongshu notes, Nov 2026 (Tuntun knowledge base) |

**When guests ask:**
- **Morning peak, 07:00-12:00:** breakfast, getting around, check-out.
- **Afternoon and evening peak, 15:00-20:00:** arrival after the 15:00 check-in, dinner, nearby sights.
- **Overnight, 22:00-07:00:** quiet, but the assistant and the front desk screen stay on, because the desk is staffed 24 hours.

**Busy times of year:**
- Spring Festival
- Cherry blossom season (10-28 March)
- May Day holiday
- Summer-holiday weekends (July-August)
- National Day Golden Week

## 2. Load and running cost

| Item | Normal day | Peak day | How it is worked out |
|---|---|---|---|
| Occupied rooms | 31.5 | 42.75 | 45 rooms × occupancy. **Assumption:** 70% normal, 95% peak. These are typical for a small heritage hotel in a busy district; the hotel's real occupancy replaces them in Phase 0 |
| Guests | 50 | 68 | × 1.6 guests per room. **Assumption:** most rooms are doubles or suites |
| Questions to the assistant | 151 | 274 | × 3 questions per guest per day, 4 at peak. **Assumption:** check-in, breakfast and one outing question; holidays bring more sightseeing questions |
| Busiest hour | 30 | 55 | 20% of the day's questions. **Assumption:** arrivals bunch up after the 15:00 check-in |
| Model cost per answer | US$0.0107 | US$0.0107 | **Measured:** the last 90 test answers cost US$0.961 in model fees (`eval/results`) |
| Model cost per day | ¥11.6 | ¥21.0 | questions × US$0.0107 × ¥7.2 per US$ (**assumption:** exchange rate, use the day's rate) |

**Over a year:**
- **Peak days:** 58. **Assumption** built from dated events: Spring Festival holiday 8, cherry blossom 10-28 March 19, May Day 5, National Day 8, summer-holiday weekends 18.
- **Normal days:** the other 307.
- **Questions:** 62,287 a year.
- **Model cost:** about **¥4,791 a year**, or **¥399 a month** on average.

**Not included, and why:**
- **Voice calls:** xAI bills these per second of audio. We haven't measured voice use yet, so the pilot (Phase 3) measures it before we quote it.
- **Electricity:** there is no self-hosted model and no GPU, so there's no model electricity to count. The model runs on xAI's servers and is paid per answer, as above.
- **Server:** the web app is a small Node.js server, capped at 768 MB of memory in the deploy config (`deploy/public/box.sh`). Its hosting fee depends on where the hotel wants it and is quoted in Phase 0.

**Usage limits must match this load:** all guests on the hotel Wi-Fi share one network address.
- **Per-network limit:** at least 274 a day. It's set to **400 a day and 30 a minute**, which covers a peak day plus head-room.
- **Site-wide cost guard:** 1,500 answers a day (`server/caps.ts`), which a peak day doesn't come near.

## 3. Implementation SOP

**Effort:** about 7 person-days on our side for setup and the 14-day pilot, adding up the phases below. Each duration is our **estimate** from building this version. No price is quoted here: the order gives points, and the hotel chooses a partner after the event. Whatever price is agreed should come from this effort and the running cost above.

### Phase 0. Kick-off and hotel data (days 1-2)

| Who | Does what |
|---|---|
| Us (1 person-day) | Kick-off meeting. Send the gap list: hotel phone number, invoices (发票), deposit amount, restaurant, bar and exhibition hours, toiletries, baby cots, wheelchair access, parking. Walk through every rule tagged "sample" on the guest information sheet |
| Hotel (manager, half a day; front desk lead, 1 hour) | Answer the gap list. Confirm, change or delete each sample rule. Give room-type names, the booking policy, real occupancy, and the hotel Wi-Fi's public network address. Choose the device for the front desk screen |

**Deliverable:** the confirmed fact sheet and guest information sheet, in English and Chinese.
**Acceptance:** no rule still tagged "sample" and no open gaps; the manager signs off.

### Phase 1. Build and test (days 3-5)

| Who | Does what |
|---|---|
| Us (2 person-days) | Load the confirmed facts. Hotel branding. QR codes for 45 rooms and the lobby. Set the staff key and the usage limits for the hotel Wi-Fi (section 2). Run every test |
| Hotel (half a day) | Write 20 of its own guest questions (10 Chinese, 10 English) and review the answers |

**Acceptance:**
- At least 17 of the hotel's 20 questions are answered correctly (the order's own bar).
- The every-button check passes in both languages (`scripts/bagong-buttons.ts`).
- The security checks pass, and 0 ID numbers are stored (`scripts/bagong-attack.ts`).

### Phase 2. Front desk set-up and training (day 6)

| Who | Does what |
|---|---|
| Us (half a day, on site) | Install the front desk screen on the desk PC or tablet. Train each shift (30 minutes per shift): On it, reply, Done. Show how to handle a booking request: check availability in the hotel's own system, then reply with the price. Explain the privacy rule: ID is only ever checked in person, never in the chat |
| Hotel (every front desk staff member, 30 minutes) | Take the training; each shift handles 5 test requests |

**Acceptance:** every shift handles its 5 test requests, with a median reply under 2 minutes. That target is an **assumption**, and the hotel can set its own.

### Phase 3. Pilot (days 7-20, 14 days)

| Who | Does what |
|---|---|
| Us (2 hours a day in week 1, 1 hour a day in week 2) | Read every 👎 and every unanswered question each day; update facts weekly. Measure questions per hour, cost per day, voice minutes and front desk reply time |
| Hotel (duty manager, 15 minutes a day) | Pass on guest feedback and any changed hours or prices |

**Acceptance:**
- 90% or more correct, from 30 real questions graded each week.
- 0 ID numbers in the stored data.
- A median front desk reply time of 5 minutes or less (**assumption:** the hotel can tighten it).
- The real cost per day is compared with section 2, and the estimate is corrected.

### Phase 4. Go-live and hand-over (day 21)

| Who | Does what |
|---|---|
| Us (1 person-day) | Hand-over notes, a monthly report template (questions, cost, reply time, top unanswered questions) and a contact for problems |
| Hotel | Name an owner for the fact sheet |

### Ongoing

**Every month (us, about 2 hours):**
- Refresh facts, hours and prices.
- Send the monthly report.

**Before each busy period (us, half a day each):**
- Busy periods: Spring Festival, cherry blossom season, May Day, summer and National Day.
- Update hours and events.
- Check the usage limits against the expected load.
- Rerun the tests.

**How the effort adds up:**

| Phase | Person-days (ours) |
|---|---|
| Phase 0 | 1 |
| Phase 1 | 2 |
| Phase 2 | 0.5 |
| Phase 3 pilot | 2.6 (14 h in week 1 + 7 h in week 2 = 21 h, at 8 h a day) |
| Phase 4 | 1 |
| **Total** | **≈ 7.1** |
