import fs from 'node:fs';
import path from 'node:path';
import { cleanSettings, DEFAULTS } from '../public/rules.js';
import { HEADS } from './detect.mjs';
import { setDefaultThresholds } from '../public/rules.js';

setDefaultThresholds({ cover: HEADS.cover.thr, bundle: HEADS.bundle.thr });

export const STATUS = ['待人工复核', '已复核·需关注', '已复核·正常'];
const BOARD = process.env.BOARD_URL ?? 'http://localhost:5744/api/alerts';
const BOARD_SNAPSHOT_MAX_BYTES = 200 * 1024;
const BOARD_TIMEOUT_MS = 2500;
const LOG_PAGE = 500;

export function createStore(dir) {
  fs.mkdirSync(path.join(dir, 'snaps'), { recursive: true });
  const f = (n) => path.join(dir, n);
  const readLines = (n) => (fs.existsSync(f(n)) ? fs.readFileSync(f(n), 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean) : []);
  const id = (p) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  let settings = (() => { try { return cleanSettings({ ...DEFAULTS, ...JSON.parse(fs.readFileSync(f('settings.json'), 'utf8')) }); } catch { return cleanSettings(DEFAULTS); } })();
  const prompts = readLines('prompts.jsonl');

  const store = {
    settings: () => settings,
    saveSettings(next) {
      const before = settings;
      settings = cleanSettings({ ...settings, ...next });
      fs.writeFileSync(f('settings.json'), JSON.stringify(settings, null, 1));
      if (before.enabled !== settings.enabled) store.log({ kind: 'switch', zh: settings.enabled ? '值班人员打开了提示开关' : '值班人员关闭了提示开关', en: settings.enabled ? 'Duty officer switched prompts ON' : 'Duty officer switched prompts OFF' });
      else store.log({ kind: 'settings', zh: '值班人员修改了时段/时长/阈值设置', en: 'Duty officer changed periods / duration / thresholds' });
      return settings;
    },
    log(rec) {
      const r = { id: id('L'), at: new Date().toISOString(), ...rec };
      fs.appendFileSync(f('log.jsonl'), JSON.stringify(r) + '\n');
      return r;
    },
    logs: (limit = LOG_PAGE) => readLines('log.jsonl').slice(-limit).reverse(),
    prompts: () => [...prompts].reverse(),
    async addPrompt(p, jpeg) {
      const rec = { id: id('P'), created: new Date().toISOString(), status: STATUS[0], ...p };
      if (jpeg) { fs.writeFileSync(f(`snaps/${rec.id}.jpg`), jpeg); rec.snap = `/api/snap/${rec.id}.jpg`; }
      rec.board = await forward(rec, jpeg);
      prompts.push(rec);
      fs.appendFileSync(f('prompts.jsonl'), JSON.stringify(rec) + '\n');
      return rec;
    },
    setStatus(pid, status) {
      const p = prompts.find((x) => x.id === pid);
      if (!p) throw Object.assign(new Error('没有这条提示 / no such prompt'), { code: 404 });
      if (!STATUS.includes(status)) throw Object.assign(new Error('状态无效 / bad status'), { code: 400 });
      p.status = status; p.reviewed = new Date().toISOString();
      fs.writeFileSync(f('prompts.jsonl'), prompts.map((x) => JSON.stringify(x)).join('\n') + '\n');
      return p;
    },
    snapPath: (name) => f(`snaps/${name}`),
  };
  return store;
}

async function forward(rec, jpeg) {
  if (!BOARD) return 'off';
  try {
    const body = { source: '08', type: rec.type === 'cover' ? '全脸遮挡持续停留' : '超大件不明包裹', level: 'yellow', camera: rec.camera, time: new Date().toISOString(),
      location: rec.location, title: `${rec.type === 'cover' ? `全脸遮挡持续 ${rec.spanSec} 秒` : '携带超大件不明包裹'}（图片时间 ${rec.clock}，提示，待人工复核）`.slice(0, 120),
      confidence: rec.score, count: null, snapshot: jpeg && jpeg.length < BOARD_SNAPSHOT_MAX_BYTES ? `data:image/jpeg;base64,${jpeg.toString('base64')}` : null };
    const r = await fetch(BOARD, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(BOARD_TIMEOUT_MS) });
    return r.ok ? 'ok' : `HTTP ${r.status}`;
  } catch (e) { return `未连接 / offline`; }
}
