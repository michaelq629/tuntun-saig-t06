// 提示（只是提示）只交人工复核：存在本机（追加写 JSONL），并转发到 #10 统一预警看板。
// 系统从不自行确认或处置；状态固定为“待人工复核”。不保存人脸、不做身份比对。
import fs from 'node:fs';
import path from 'node:path';

const BOARD = process.env.BOARD_URL ?? 'http://localhost:5744/api/alerts';
export const ALERT_TYPES = ['疑似刀具'];
const LEVELS = new Set(['blue', 'yellow', 'orange', 'red']);
const bad = (msg) => Object.assign(new Error(msg), { code: 400 });
const inUnit = (v) => typeof v === 'number' && v >= 0 && v <= 1;

export async function createAlert(dir, a) {
  if (!ALERT_TYPES.includes(a.type)) throw bad('type 无效');
  if (!LEVELS.has(a.level)) throw bad('level 无效');
  const rec = {
    id: `A${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    source: '06', type: a.type, level: a.level,
    camera: /^C(0[1-9]|10)$/.test(a.camera) ? a.camera : 'C01',
    time: new Date(Math.min(Date.now(), Number.isFinite(Date.parse(a.time)) ? Date.parse(a.time) : Date.now())).toISOString(), // 不允许未来时间
    location: a.location && inUnit(a.location.x) && inUnit(a.location.y) ? { x: a.location.x, y: a.location.y } : { x: 0.5, y: 0.5 },
    title: String(a.title || '').slice(0, 120),
    confidence: Math.max(0, Math.min(1, Number(a.confidence) || 0)),
    count: null,
    status: '待人工复核',
  };
  const snapshot = typeof a.snapshot === 'string' && a.snapshot.startsWith('data:image/jpeg;base64,') && a.snapshot.length < 275000 /* ≈200 KB JPEG */ ? a.snapshot : null;
  rec.board = 'off';
  if (BOARD && a.forward !== false) {
    try {
      const r = await fetch(BOARD, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...rec, id: undefined, status: undefined, board: undefined, snapshot }), signal: AbortSignal.timeout(2500) });
      rec.board = r.ok ? 'ok' : `HTTP ${r.status}`;
    } catch (e) { rec.board = `未连接 / offline (${e.name})`; } // the board is optional; failures never block the prompt
  }
  if (snapshot) {
    fs.mkdirSync(path.join(dir, 'snaps'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'snaps', `${rec.id}.jpg`), Buffer.from(snapshot.split(',')[1], 'base64'));
    rec.snap = `/api/snap/${rec.id}.jpg`;
  }
  fs.appendFileSync(path.join(dir, 'alerts.jsonl'), JSON.stringify(rec) + '\n');
  return rec;
}

export function listAlerts(dir) {
  const f = path.join(dir, 'alerts.jsonl');
  if (!fs.existsSync(f)) return [];
  return fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean).reverse();
}
