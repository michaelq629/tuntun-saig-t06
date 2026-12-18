# Hackathon rules (read every session)

We are building a narrow B2B agent for a hackathon. Every agent and subagent follows these rules exactly.

**The one job:** _TBD — fill in once defined._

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
