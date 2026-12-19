import fs from 'node:fs';
import path from 'node:path';

const BOARD = process.env.BOARD_URL ?? 'http://localhost:5744/api/alerts';
const ALERT_TYPES = ['疑似倒地'];
const LEVELS = new Set(['blue', 'yellow', 'orange', 'red']);
const BOARD_TIMEOUT_MS = 2500;
const MAX_SNAPSHOT_DATA_URL = 280000;
const MAX_TITLE = 120;
const MAX_LOCATION_NAME = 60;
const JPEG_DATA_URL = 'data:image/jpeg;base64,';
const bad = (msg) => Object.assign(new Error(msg), { code: 400 });
const inUnit = (v) => typeof v === 'number' && v >= 0 && v <= 1;

export async function createAlert(dir, input) {
  if (!ALERT_TYPES.includes(input.type)) throw bad('type 无效');
  if (!LEVELS.has(input.level)) throw bad('level 无效');
  const record = {
    id: `A${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    source: '03', type: input.type, level: input.level,
    camera: /^C(0[1-9]|10)$/.test(input.camera) ? input.camera : 'C01',
    time: new Date(Math.min(Date.now(), Number.isFinite(Date.parse(input.time)) ? Date.parse(input.time) : Date.now())).toISOString(),
    location: input.location && inUnit(input.location.x) && inUnit(input.location.y) ? { x: input.location.x, y: input.location.y } : { x: 0.5, y: 0.5 },
    title: String(input.title || '').slice(0, MAX_TITLE),
    confidence: Math.max(0, Math.min(1, Number(input.confidence) || 0)),
    count: null,
    downSince: Number.isFinite(Date.parse(input.downSince)) ? new Date(input.downSince).toISOString() : null,
    downSec: Number.isFinite(input.downSec) ? Math.round(input.downSec * 10) / 10 : null,
    location_name: String(input.locationName || '').replace(/^[=+\-@\t\r]+/, '').slice(0, MAX_LOCATION_NAME),
    status: '待人工复核',
  };
  const snapshot = typeof input.snapshot === 'string' && input.snapshot.startsWith(JPEG_DATA_URL) && input.snapshot.length < MAX_SNAPSHOT_DATA_URL ? input.snapshot : null;
  record.board = 'off';
  if (BOARD && input.forward !== false) {
    try {
      const response = await fetch(BOARD, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...record, id: undefined, status: undefined, board: undefined, downSince: undefined, downSec: undefined, location_name: undefined, snapshot }), signal: AbortSignal.timeout(BOARD_TIMEOUT_MS) });
      record.board = response.ok ? 'ok' : `HTTP ${response.status}`;
    } catch (error) { record.board = `未连接 / offline (${error.name})`; }
  }
  if (snapshot) {
    fs.mkdirSync(path.join(dir, 'snaps'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'snaps', `${record.id}.jpg`), Buffer.from(snapshot.split(',')[1], 'base64'));
    record.snap = `/api/snap/${record.id}.jpg`;
  }
  fs.appendFileSync(path.join(dir, 'alerts.jsonl'), JSON.stringify(record) + '\n');
  return record;
}

export function listAlerts(dir) {
  const f = path.join(dir, 'alerts.jsonl');
  if (!fs.existsSync(f)) return [];
  return fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((line) => { try { return JSON.parse(line); } catch { return null; } }).filter(Boolean).reverse();
}
