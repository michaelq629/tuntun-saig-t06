# Hackathon rules (read every session)

We are building a narrow B2B agent for a hackathon. Every agent and subagent follows these rules exactly.

**The one job:** SAIG order #31 — AI check-up for companies (企业AI快速体检): a chat asks ≤10 questions, then writes a downloadable report with where the company stands, 3 buildable agent ideas, and a timeline and price range for each with the basis shown. Report done within 20 minutes. Red line: never promise revenue or ROI figures. Code lives in `checkup/`.

1. **One job only.** Do not expand scope. If a task isn't the one job, don't do it.
2. **Prove your work.** Every report shows the input, the output, and a short test result. Never just say "done".
3. **Hardcoded example first.** Get one hardcoded example running end-to-end before adding anything else.
4. **Finish the core loop.** Keep going until it works. Do not stop at plans or half-finished code.
5. **Simplest tools.** Web search, file read/write, HTTP, basic scripts. No heavy frameworks unless one is clearly needed.
6. **Fix failures in place.** Paste the error, fix it, rerun, and keep iterating.

## Repo notes
- Repo root is `app/`. Branch from `main`.
- Fresh worktrees have no `node_modules`: run `npm install` first.
- Never commit secrets. Tokens live outside the repo (`../data/xai-token`, `../token-cmd`).
