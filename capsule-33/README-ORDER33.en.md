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
| **(d) Save only after confirmation** | The draft and any edits live in memory only. Saving needs the "I've read this letter" tick plus a 4–8 digit PIN, and the server itself refuses anything without `confirm === true` (400). Once sealed, the chat is discarded; only the letter is stored. |

## Red line: visible only to its owner

- The card link is a 128-bit random token, served with `noindex`, `no-store` and `no-referrer`, and nothing lists it.
- The owner's phone holds an HttpOnly cookie (a 256-bit key; the server keeps only its SHA-256). On another phone, or in ten years, the PIN unlocks it (scrypt with salt). Five wrong PINs lock it for 15 minutes, and parallel guessing can't get past the lock.
- A stranger who taps the card sees only the cover and "Only the owner of this card can read it"; the picture returns 403.
- "Make this letter public" is off by default. Only the owner can turn it on, it asks for confirmation first, and it can be turned off again at any time. The owner can also delete the letter.

## "The words say what you mean"

The drafter must reuse your exact phrases, may only use what you said, and ends with your last answer. **We measure this ourselves rather than trusting the model:** the letter is compared word for word with your answers, your own words are underlined in red, and the page shows "63% your words". If the letter uses a platitude from the banned list, or is outside 35–85% your own words, it is redrafted once. If that also fails, a template built only from your answers is used instead.

## Measured (Grok, through the public URL, phone viewport)

Each chat turn took 0.4–0.6 s, the letter 3.3 s and the picture 3.9 s, for 14.2 s of system time end to end (plus about 2 minutes of human typing). A stranger could not read the letter and got a 403 on the picture. `node capsule-33/buttons.ts` clicks every button, link, toggle and dialog in zh and en: 128/128 checks pass (104 clicks plus 24 language audits). The screenshots are in `screenshots/` and the transcripts in `samples/`.

## Run

```bash
PUBLIC_BASE_URL=https://capsule-t06.besafr.app node capsule-33/server.ts   # port 5733, Node ≥ 22.18, no deps
node --test capsule-33/capsule.test.ts                                     # 8 offline tests
node capsule-33/buttons.ts                                                 # every control, zh + en
```
The token is read at runtime from `../data/xai-token` and is never committed. The old SAIG path is used only when `CAPSULE_PROVIDER=saig` is set (off by default).

## Limits

- grok-4.7 and the reasoning model took 22–51 s to write a letter, so the fast non-reasoning model drafts it. That model leans towards quoting your answers verbatim.
- Writing NFC from the page needs HTTPS and Android Chrome; on an iPhone, use an NFC app.
- There is no time lock: the owner can read the letter before 2036.
