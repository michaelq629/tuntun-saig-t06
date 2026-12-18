# Order #30 · 三句话开店 / Open a shop in three sentences

A stall owner at the Lihuangpi Road (黎黄陂路) market says three sentences and gets a phone shop page, product cards, a facts-only "Ask about this stall" assistant and a QR code to print. The market organiser gets a dashboard with an Excel export.

- **Live:** https://stall-t06.besafr.app. The first visit starts a 6-step guided tour; "演示教程 / Show me how" replays it.
- **Organiser dashboard:** https://stall-t06.besafr.app/admin, demo PIN `2026` (set `ADMIN_PIN` in production).
- **Write-up:** [中文](README-ORDER30.md) · [English](README-ORDER30.en.md). Both cover results, the red line, the SOP and price, and limits.

## Run it
```bash
cd app && npm install && (cd stall-30 && npm install)
PUBLIC_BASE_URL=http://localhost:5730 node --import tsx stall-30/server.ts   # http://localhost:5730
```
- Needs Node 22, the xAI token in `../data/xai-token` (read at runtime, never committed), `ffmpeg`, and a local whisper.cpp server on `127.0.0.1:8910` for voice input.
- Environment: `PORT` (5730), `PUBLIC_BASE_URL` (used in QR codes), `ADMIN_PIN` (unset = demo mode with PIN 2026, shown on the PIN screen), `STALL_TEST_KEY_FILE`, `XAI_TOKEN_FILE`, `WHISPER_URL`, `FFMPEG`.

## Structure
| Path | What it is |
|---|---|
| `server.ts` | HTTP server (plain `node:http`): pages, shop API, ask, speech-to-text, admin API, QR codes |
| `lib/generate.ts` | three sentences → bilingual shop JSON, checked before it is published |
| `lib/checker.ts` | **the red line in code**: superlatives, claims, invented names, prices and numbers (incl. spoken Chinese) |
| `lib/agent.ts` | the shop assistant: cleaned facts only, fixed replies for boasts/claims, days worked out in code |
| `lib/admin.ts` | organiser dashboard numbers and the .xlsx export (summary, stalls, raw questions) |
| `lib/stt.ts` | voice: ffmpeg + local open-source Whisper (no audio leaves the server) |
| `lib/store.ts`, `lib/llm.ts` | JSON files on disk; model calls (Grok, with the Claude CLI as fallback) |
| `public/` | static pages: home, build (`new.html`), shop, admin, SOP, eval; `i18n.js` (every label in zh + en), `tour.js` |
| `samples/` | the 5 fictional sample stalls (built through the real page) |
| `eval/` | 144-question assistant eval (`run.ts`, `questions.json`, `fixtures/`, `REPORT.md`), QA re-run (`qa-rerun.json`) |
| `test/` | unit tests for the checker and assistant (`checker.test.ts`); live model red-team (`live.test.ts`) |
| `scripts/` | browser checks: `buttons.ts` (every button, zh + en, tour, admin), `messy.ts`, `monkey.ts`; `screens.ts`, `shots.ts`, `seed.ts`, `qa-rerun.ts` |
| `shots/` | the 5 sample shops, and every screen at phone (390 x 844) and Mac (1440 x 900) size |

## Tests
```bash
node --import tsx --test stall-30/test/checker.test.ts              # checker + assistant regressions (no model needed)
LIVE=1 node --import tsx --test stall-30/test/live.test.ts          # boastful inputs through the real model
node --import tsx stall-30/eval/run.ts                              # 144-question eval -> eval/results.json, /eval
BASE=http://localhost:5730 node --import tsx stall-30/scripts/buttons.ts   # every button, zh + en, tour, admin
BASE=http://localhost:5730 node --import tsx stall-30/scripts/messy.ts     # double taps, offline, refresh, bad input
BASE=http://localhost:5730 node --import tsx stall-30/scripts/monkey.ts    # 300 random taps per language
```
Automated checks send an `x-stall-test` header carrying a secret kept outside the repo (`../data/stall-test-key`), so their shops and questions are flagged as test traffic and left out of the organiser's numbers. A visitor cannot set that flag. Shops built during the guided tour are marked "tour" and are grouped with the test stalls (the dashboard's "include test stalls" box shows them).
