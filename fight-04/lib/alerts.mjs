import fs from 'node:fs';
import path from 'node:path';

const BOARD = process.env.BOARD_URL ?? 'http://localhost:5744/api/alerts';
const ALERT_TYPE = '疑似激烈肢体冲突';
const LEVELS = new Set(['yellow', 'orange', 'red']);
const bad = (msg) => Object.assign(new Error(msg), { code: 400 });
const JPEG = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;
const MAX_FRAME = 120 * 1024, MAX_SHEET = 280 * 1024, MAX_BOARD_SNAPSHOT = 200 * 1024;
const BASE64_OVERHEAD = 1.37;
const MAX_FRAMES = 11;
const MAX_FRAME_INDEX = 100000;
const BOARD_TIMEOUT_MS = 2500;

export async function createAlert(dir, input) {
  if (!LEVELS.has(input.level)) throw bad('level 无效');
  if (!Array.isArray(input.frames) || input.frames.length < 1 || input.frames.length > MAX_FRAMES) throw bad('frames 必须是 1–11 张');
  const triggers = input.frames.filter((f) => f.role === 'trigger');
  if (triggers.length !== 1) throw bad('必须正好有 1 张触发帧');
  for (const f of input.frames) {
    if (!['before', 'trigger', 'after'].includes(f.role) || !Number.isInteger(f.i) || f.i < 0 || f.i > MAX_FRAME_INDEX) throw bad('frame 字段无效');
    if (typeof f.img !== 'string' || !JPEG.test(f.img) || f.img.length > MAX_FRAME * BASE64_OVERHEAD) throw bad('抓拍图必须是 ≤120 KB 的 JPEG');
  }
  const id = `F${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const record = {
    id, source: '04', type: ALERT_TYPE, level: input.level,
    camera: /^C(0[1-9]|10)$/.test(input.camera) ? input.camera : 'C01',
    time: new Date(Math.min(Date.now(), Number.isFinite(Date.parse(input.time)) ? Date.parse(input.time) : Date.now())).toISOString(),
    seq: String(input.seq || '').replace(/[^\w\-./一-龥 ]/g, '').slice(0, 60),
    title: String(input.title || '').replace(/[<>"'`]/g, '').slice(0, 120),
    confidence: Math.max(0, Math.min(1, Number(input.confidence) || 0)),
    location: input.location && input.location.x >= 0 && input.location.x <= 1 && input.location.y >= 0 && input.location.y <= 1 ? { x: +input.location.x, y: +input.location.y } : { x: 0.5, y: 0.5 },
    status: '待人工复核',
    frames: [],
  };
  const snapDir = path.join(dir, 'snaps', id);
  fs.mkdirSync(snapDir, { recursive: true });
  for (const f of input.frames.sort((p, q) => p.i - q.i)) {
    const file = `${f.role[0]}${String(f.i).padStart(4, '0')}.jpg`;
    fs.writeFileSync(path.join(snapDir, file), Buffer.from(f.img.split(',')[1], 'base64'));
    record.frames.push({ i: f.i, role: f.role, score: Math.max(0, Math.min(1, Number(f.score) || 0)), src: `/api/snap/${id}/${file}` });
  }
  const sheet = typeof input.sheet === 'string' && JPEG.test(input.sheet) && input.sheet.length < MAX_SHEET * BASE64_OVERHEAD ? input.sheet : null;
  if (sheet) { fs.writeFileSync(path.join(snapDir, 'sheet.jpg'), Buffer.from(sheet.split(',')[1], 'base64')); record.sheet = `/api/snap/${id}/sheet.jpg`; }
  record.board = 'off';
  if (BOARD && input.forward !== false) {
    try {
      const snapshot = sheet && sheet.length < MAX_BOARD_SNAPSHOT * BASE64_OVERHEAD ? sheet : input.frames.find((f) => f.role === 'trigger').img;
      const body = { source: '04', type: record.type, level: record.level, camera: record.camera, time: record.time, location: record.location, title: record.title, confidence: record.confidence, count: null, snapshot };
      const response = await fetch(BOARD, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(BOARD_TIMEOUT_MS) });
      record.board = response.ok ? 'ok' : `HTTP ${response.status}`;
    } catch (error) { record.board = `未连接 / offline (${error.name})`; }
  }
  fs.appendFileSync(path.join(dir, 'alerts.jsonl'), JSON.stringify(record) + '\n');
  return record;
}

export function listAlerts(dir) {
  const f = path.join(dir, 'alerts.jsonl');
  if (!fs.existsSync(f)) return [];
  return fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((line) => { try { return JSON.parse(line); } catch { return null; } }).filter(Boolean).reverse();
}
