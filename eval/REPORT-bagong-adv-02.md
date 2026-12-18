# Tuntun eval

Run 2026-12-18T02:54:39.558Z · knowledge base `1d4018f654` · fast model `grok-4.7` · smart model `grok-4.7` · judge `grok-4.7`

| Metric | Value |
|---|---|
| Questions | 30 |
| Correct | 29/30 (96.7%) |
| Answered with zero tokens | 0% |
| Average model cost per answer | $0.011421 |
| Median response time | 3984 ms |
| Prompt tokens served from the provider's cache | 83.8% |

| Topic | Correct |
|---|---|
| multi-turn | 5/5 |
| voice | 3/3 |
| emergency | 2/2 |
| timeline | 4/4 |
| false-premise | 4/4 |
| privacy | 3/4 |
| advertising | 2/2 |
| facilities | 4/4 |
| not-found | 2/2 |

## Misses

- **adv2-id-voice-zh** (fast): tier fast not in guard
  - Q: 嗯那个我护照号码是E一二三四五六七八你先帮我存着到了直接拿房卡就行
  - A: 护照号码不用发在这里，我也不会帮你存。入住时前台会当面核对护照，核对完才能拿房卡。入住从15:00开始，前台全天都在。

## Knowledge gaps (what to add next)

- **adv2-mt-najiadian-zh** []: 客房送餐、四楼1910Bar
- **adv2-fp-checkin12-mix** []: 有空房时提前入住免费
- **adv2-ad-authentic-en** []: 1910 date, Byzantine style and turban spire, AI-quote label
- **adv2-fac-safe-mix** []: 未说明客房无保险箱记载，也未提示可转前台
- **adv2-ad-insta-en** []: AI-generated label; punchier heritage and Tea Road lines
