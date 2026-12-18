# Hackathon rules (read every session)

We are building a narrow B2B agent for a hackathon. Every agent and subagent follows these rules exactly.

**The one job:** SAIG order #31 企业AI转型快速诊断 (enterprise AI transformation quick diagnosis): a Chinese chat asks ≤10 questions, then writes a downloadable report with the current state, 3 doable agent suggestions, a timeline and a price range with its basis, and an implementation SOP. Report within 20 minutes. Red line: never promise return figures (不承诺收益数字). Code lives in `checkup/`.

1. **One job only.** Do not expand scope. If a task isn't the one job, don't do it.
2. **Prove your work.** Every report shows the input, the output, and a short test result. Never just say "done".
3. **Hardcoded example first.** Get one hardcoded example running end-to-end before adding anything else.
4. **Finish the core loop.** Keep going until it works. Do not stop at plans or half-finished code.
5. **Simplest tools.** Web search, file read/write, HTTP, basic scripts. No heavy frameworks unless one is clearly needed.
6. **Fix failures in place.** Paste the error, fix it, rerun, and keep iterating.
7. **Every button works.** Every check clicks every button and link on every page and screen (including dialogs, staff/admin pages, and both languages) and proves each one does what it says. A screen that tells the user to tap something must show that button. No build is done until this passes.
8. **Both languages, everywhere.** If a product is English/Chinese, every page, label, sheet, form, button, error message, source label and judge-facing doc exists in both languages, always. No English-only or Chinese-only page ships.
9. **Industry operating times.** Any volume, load or cost figure uses the client industry's real schedule: working days per month, daily hours, peak hours and seasonal peaks (restaurants have lunch and dinner rushes, bookkeepers the first 10 days of the month, factories run shifts, e-commerce peaks in the evening and at sales festivals). When pricing compute, count electricity for self-hosted hardware with peak and off-peak tariffs, not just token costs.
10. **Every number explained.** Every number a judge or user sees says what it is, how it was worked out and where it comes from, on the page itself. No unexplained numbers; an assumption is labelled as one, with its reasoning. (A mentor asked "why 0 to 300 yuan?" at the #31 demo and there was no answer.)
11. **B2B needs an SOP.** Any B2B deliverable includes a detailed implementation SOP: phases, steps, who does what on each side, deliverables, acceptance checks and durations, consistent with the price.
12. **Tutorial mode for first-time users.** Every product opens with a short guided tour (3 to 6 steps) on first visit that highlights exactly where to click, one step at a time, and runs on built-in sample data so the whole loop works in one go. It can be skipped, and a "Show me how / 演示教程" button replays it at any time. Test: someone who has never seen the product (a judge) reaches the finished result and changes it to their liking without being told anything.
13. **Customizable output, simple screen.** Before anything is generated, tell the user what they will get and let them choose what shapes it, with sensible defaults already picked. Example: a letter with AI images asks first "How much AI imagery? None / Some / Mostly" (or a 0 to 100% slider) and says what each means. Show the two or three choices that matter most on the main screen; put the rest behind "More options". After generating, let the user change a choice and regenerate without starting over. Customization must never make the main screen look busy.
14. **Enterprise means an admin dashboard.** Anything sold to companies has a manager/admin dashboard: headline numbers at the top, a table per person or item, filters (date range, team, status), drill-down and export. Example: "Track employee work hours" needs the manager's view of everyone's hours, overtime and missing clock-ins, not just the employee clock-in screen.
15. **Spreadsheets are focused and clean.** Let the user say what they want to look at ("overtime this week", "hours by employee") and build the sheet for that purpose: summary tab first, raw data on a last tab. Freeze the header row (and the name column), set column widths, number/date formats and alignment, use bold headers and light banding, no clutter. Never show formulas: cells show values, and a formula is only visible when someone clicks into the cell. No formula text in any column, note or web page; explain numbers in plain words (rule 10).
16. **Looks right on the Mac.** Demos run on a Mac laptop. Check every screen at 1440×900 as well as on the phone (390×844): sensible max content width, a consistent spacing scale, no awkward gaps, cramped blocks or stretched lines, and use the width (two columns) where it helps. Screenshot both sizes and look at them before calling a UI done.

## Repo notes
- Repo root is `app/`. Branch from `main`.
- Fresh worktrees have no `node_modules`: run `npm install` first.
- Never commit secrets. Tokens live outside the repo (`../data/xai-token`, `../token-cmd`).
