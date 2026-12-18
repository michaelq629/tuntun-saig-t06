import re
APPN=str(open('server/core.test.ts').read().count('APP_DATA, '))
p='README.md'; s=open(p).read()
intro_end=s.index('## The four scored features')
s=s[:intro_end]+'''Try it: https://tuntun.michaelque.com (no sign-up; type or tap "Talk to me").

## What this copy leaves out

This repository is the full app code, tests and checked facts. Three things are not in it:

- The data read from the Dianping, Amap and Xiaohongshu apps (about 500 facts with ratings, prices, hours and review lines, plus 44 Dianping Must-Eat restaurants the planner uses for meals). The live site uses them. Here, `kb/kb.json` holds the 552 facts and 47 places from open sources (Wikivoyage, OpenStreetMap, Wikidata, city, airport and immigration pages, the SAIG site), and the {APPN} tests that need app data are skipped.
- The 47 real visitor questions, which are rewritten travel-forum posts.
- The demo video tooling.

'''+s[intro_end:]
a=s.index('## Demo video'); b=s.index('## Run it')
s=s[:a]+s[b:]
s=re.sub(r'- `eval/real\.jsonl`:[^\n]*\n','- Real visitor questions: 47 travel-forum questions, rewritten as one question each with personal details removed (not in this copy). Many are hard: other cities, visa edge cases, specific hotels.\n',s,1)
s=s.replace('Results land in `eval/REPORT.md` and `eval/REPORT-real.md`.','Results land in `eval/REPORT.md`.',1)
s=re.sub(r'(\d+) unit tests in `server/core\.test\.ts` lock in every bug the testers found\.',lambda m: m.group(1)+' unit tests in `server/core.test.ts` lock in every bug the testers found ({APPN} need the app data and skip in this copy).',s,1)
s=s.replace('''```bash
npm install
npm run build
npm start
```''','''```bash
npm install
npm run build
npm start
```

`kb/kb.json` ships prebuilt. `npm run kb` rebuilds it from `kb/places.json`, `kb/faq.json`, the fact sheet and any collected data under `data/`.''',1)
s=s.replace('- Dianping (大众点评), read in the Dianping app on a phone over USB: ','- Dianping (大众点评), live site only: ',1)
s=s.replace('- Amap (高德地图), read in the Amap app on the same phone for list places whose Dianping page would not open: ','- Amap (高德地图), live site only, for list places whose Dianping page would not open: ',1)
s=s.replace('- Xiaohongshu (小红书): ','- Xiaohongshu (小红书), live site only: ',1)
assert 'over USB' not in s and 'same phone' not in s
s=s.replace('{APPN}',APPN)
assert '{APPN}' not in s
assert 'Demo video' not in s and 'REPORT-real' not in s and 'record.ts' not in s
open(p,'w').write(s)
print('readme ok', len(s.split()))
