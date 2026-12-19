# Order #33 · Mark印 Time Capsule: a letter to yourself in ten years

[中文](README-ORDER33.md) · English · Live: https://capsule-t06.besafr.app

**Client:** 数命SPU Community · **Judged at:** mentor table T06 · **Setting:** the Guinness time-capsule challenge. Many people stand at the capsule and don't know what to write.

**In one line:** four small questions and a 3-minute chat. Mark印 turns **your own words** into a letter to yourself in 2036, adds one picture, and seals it as a card page you can write to an NFC card. **Only you can read it by default.**

## The flow (requirements a–d)

| | How |
|---|---|
| **(a) 3-minute chat** | Four fixed questions: you right now → what matters most → what to ask your future self → one sentence you want to read in ten years. Before each question the model picks up one concrete detail you just said; the questions themselves are fixed, so the chat never drifts. A `0:42 / 3:00` timer sits at the top, and starter chips help people begin a sentence. |
| **(b) One picture** | The drafter turns your details into one scene, and Grok `grok-imagine-image` paints it in about 4 s while you read. If the quota is spent or the call fails, a built-in ink-wash illustration (SVG) is used. "Another version" keeps the same picture, so no extra quota is spent. |
| **(c) Mark印 card page** | `/c/<128-bit random token>`: one link per card, mobile-first and server-rendered, so it works without JS. The card face uses NFC card (ID-1) proportions, with a cinnabar seal, the sealed and opening dates, and a number. The owner can tap "Write to NFC card" (Web NFC on Android Chrome) or copy the link into an NFC app. |
| **(d) Save only after confirmation** | Nothing is saved for good before confirmation: the draft is kept encrypted for up to 2 hours (AES-256-GCM, with the key only in your browser) so a dropped connection doesn't lose it, then deleted on sealing or expiry. Saving needs the "I've read this letter" tick plus a 4–8 digit PIN, and the server itself refuses anything without `confirm === true` (400). Once sealed, the chat is discarded; only the letter is stored. |

## New: tour, choices, organiser dashboard (rules 12–16)

- **Guided tour (organiser side only):** a 6-step tour opened from "Show me how" on the organiser dashboard, never by itself, with a spotlight on exactly where to tap. It runs on built-in sample answers, with no typing, all the way to the card page. It can be skipped.
- **Say what they'll get, then let them choose:** after the chat, the page says what they'll get (a letter in their own words, one picture, and an NFC card page). Then they choose the **picture** (AI picture / Mark印 illustration, no AI), the **tone** (plain / warm / playful) and the **length** (short / medium), with defaults picked. The AI picture style (watercolour / ink wash / woodcut) is under More options. After the draft, "Change choices" rewrites it without redoing the chat.
- **Organiser dashboard `/admin`:** behind an organiser PIN (env `CAPSULE_ADMIN_PIN`; the demo default is **2033**, change it for a real event).
  - Headline numbers: letters sealed, average time to seal, share that chose an AI picture, NFC cards written on the page, public vs private, estimated cost. Each says in one line how it is worked out.
  - Below them: per-day and per-hour tables (click a date for its hours), date and tutorial filters, and an Excel export.
  - **Red line:** the dashboard reads only an anonymised events log and never opens a card. No letter text, title, picture, name or PIN can appear, and a test checks this.
  - Five wrong PINs from one source lock that source for 15 minutes without locking anyone else out.
- **Excel export:** "Summary" first, then "Per hour", then "Events (anonymised)" last. Each has a frozen header, set column widths, number and time formats and light banding. Cells hold values only, no formulas.
- **Mac:** at 1440×900 the intro, draft, card, SOP and dashboard use two columns or a wider layout; phones stay single-column. Screenshots exist at both sizes (`screenshots/*-mac.png`).
- Numbers on the pages are explained in words, never as formulas.

## Red line: visible only to its owner

- The card link is a 128-bit random token, served with `noindex`, `no-store` and `no-referrer`, and nothing lists it.
- The owner's phone holds an HttpOnly cookie (a 256-bit key; the server keeps only its SHA-256). On another phone, or in ten years, the PIN unlocks it (scrypt with salt). Five wrong PINs lock it for 15 minutes, and parallel guessing can't get past the lock.
- A stranger who taps the card sees only the cover and "Only the owner of this card can read it"; the picture returns 403.
- "Make this letter public" is off by default. Only the owner can turn it on, it asks for confirmation first, and it can be turned off again at any time. The owner can also delete the letter.

## "The words say what you mean"

The drafter must reuse your exact phrases, may only use what you said, and ends with your last answer. **We measure this ourselves rather than trusting the model:** the letter is compared word for word with your answers, your own words are underlined in red, and the page shows "63% your words". If the letter uses a platitude from the banned list, or is outside 40–75% your own words, it is redrafted once. If that also fails, a template built only from your answers is used instead.

## Measured (real models, through the public URL, phone viewport)

| | zh sample | en sample |
|---|---|---|
| Chat turns (Grok `grok-4.20-0309-non-reasoning`) | 1.0 / 0.4 / 0.6 s | 0.4 / 0.4 / 0.5 s |
| Letter (Claude Opus 5.5 via the local Claude CLI; Grok if it fails or takes over 45 s) | 44.6 s, 56% own words | 19.9 s, 43% own words |
| Picture (Grok `grok-imagine-image`, loads while you read) | 3.9 s | 4.8 s |
| Total system time (plus about 2 min of human typing) | 55.6 s | 31.2 s |
| Stranger | no letter, picture 403 | same |
| Every control | `node capsule-33/buttons.ts`: 223/223 checks in zh + en (187 clicks + 36 language audits, including the tour, choices, rewrite, dashboard and export) | |

Before this change, a Grok letter was 93% pasted answers. Claude now restructures it ("可一忙起来，这一阵就没完过" / "once I'm busy, 'this stretch' never ends") and keeps only the key phrases word for word.

## Event load and cost per letter (technical, for judges)

- Stations: 8 phones/tablets [assumption]; each person holds a station for about 5 min [assumption]: the 3-min letter flow (target), about 1 min writing the card and about 1 min changeover, so 12 people per station per hour
- An 8-hour event (10:00–18:00) [assumption]; the opening hour and the Guinness count hour at full use (96/hour), the other 6 hours at 50% [assumption] → about 480 letters a day
- Peak load: 96 letters/hour ≈ 1.6/min; a letter takes 20–45 s (measured) → 0.5–1.2 running on average; provision 4
- Letter model: $0.20 ≈ ¥1 [measured estimate: the total_cost_usd the local Claude CLI reported for one real letter, at API prices, not an invoice; mostly the CLI's own context. The CLI is for demos and tests only; a real event would call the API directly, expected to cost less; re-measure before quoting]
- Chat model: about $0.0014: three turns of about 300 input and 30 output tokens each, at $1.25 per million input and $2.50 per million output tokens (Grok `grok-4.20-0309-non-reasoning` published price)
- Picture model: $0.02 ≈ ¥0.14 [xAI's published price for grok-imagine-image, docs.x.ai, checked Dec 2026]
- Per letter ≈ $0.22; a 480-letter day ≈ $107.02 ≈ ¥771; worst case (every letter redrafted once) $203.78 ≈ ¥1467 [exchange rate 7.2 is an assumption]
- Electricity: not applicable. All models are cloud APIs, with no self-hosted GPU.
- The full SOP (6 phases, who does what, deliverables, acceptance checks, durations) and what every number on the pages means are on the live `/sop` page.

## Run

```bash
PUBLIC_BASE_URL=https://capsule-t06.besafr.app node capsule-33/server.ts   # port 5733, Node ≥ 22.18, no deps
node --test capsule-33/capsule.test.ts                                     # 8 offline tests
node capsule-33/buttons.ts                                                 # every control, zh + en
```
The token is read at runtime from `../data/xai-token` and is never committed. The old SAIG path is used only when `CAPSULE_PROVIDER=saig` is set (off by default).

## Limits

- Claude Opus 5.5 writes the letter through the local Claude CLI (demo and test runs only) in 18–45 s. If it fails or times out, Grok takes over (69% own words with the new prompt, about 1.5 s). Grok also handles the chat turns and the picture.
- Writing NFC from the page needs HTTPS and Android Chrome; on an iPhone, use an NFC app.
- There is no time lock: the owner can read the letter before 2036.
