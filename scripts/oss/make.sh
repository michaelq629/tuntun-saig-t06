#!/bin/zsh
set -e
R=/Users/michaelque/eclipse-workspace/saig-receptionist
O=${OSS_OUT:-$HOME/tuntun-oss}
rm -rf $O/tuntun && mkdir -p $O/tuntun
cd $R
git ls-files | grep -v -E "^(data/briefs/|eval/real\.jsonl|eval/REPORT-real\.md|SUBMISSION\.md|mvp/|scripts/demo/|scripts/distill-questions\.ts|\.claude/|scripts/oss/)" > $O/files.txt
rsync -a --files-from=$O/files.txt ./ $O/tuntun/
cd $O/tuntun
sed -i '' 's#data/dell#data/collected#g' kb/build.ts .gitignore deploy/public/exclude.txt
python3 - <<'P'
import json,re
kb=json.load(open('kb/kb.json'))
APP=re.compile(r'^(Dianping app|Amap app|Amap place search|Xiaohongshu)')
s=lambda x: any(APP.match(z.get('label','')) for z in x.get('sources',[]))
kb['facts']=[f for f in kb['facts'] if not s(f)]
kb['places']=[p for p in kb['places'] if not s(p)]
kb['version']='public-'+kb['version']
json.dump(kb,open('kb/kb.json','w'),ensure_ascii=False,indent=1)
print('public kb', len(kb['facts']), 'facts', len(kb['places']), 'places')
d=json.load(open('package.json')); d['scripts']['build']='vite build web'
open('package.json','w').write(json.dumps(d,indent=2)+'\n')
P
python3 $R/scripts/oss/readme.py
ln -s $R/node_modules node_modules
