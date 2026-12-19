import fs from 'node:fs';
import path from 'node:path';
import { httpError } from './http.mjs';

export const ALERT_SOURCE = '05';
export const ALERT_LEVELS = new Set(['orange', 'yellow']);
const DEFAULT_CAMERA = 'C04';
const DEFAULT_LOCATION = { x: 0.5, y: 0.52 };
const MAX_SNAPSHOT_CHARS = 280000;
const BOARD_TIMEOUT_MS = 2500;
const REVIEW_STATUS = '待人工复核';

const isUnitPoint = (point) => point && [point.x, point.y].every((v) => typeof v === 'number' && v >= 0 && v <= 1);
const clip = (value, max) => String(value ?? '').slice(0, max);

export function normalizeAlert(input, now = new Date()) {
  if (input.source !== ALERT_SOURCE) throw httpError(400, `source 必须是 ${ALERT_SOURCE} / source must be ${ALERT_SOURCE}`);
  if (!ALERT_LEVELS.has(input.level)) throw httpError(400, 'level 必须是 orange 或 yellow / level must be orange or yellow');
  const time = Number.isFinite(Date.parse(input.time)) ? new Date(input.time) : now;
  return {
    source: ALERT_SOURCE,
    type: clip(input.type, 40),
    level: input.level,
    camera: clip(input.camera || DEFAULT_CAMERA, 12),
    time: time.toISOString(),
    location: isUnitPoint(input.location) ? { x: +input.location.x, y: +input.location.y } : DEFAULT_LOCATION,
    title: clip(input.title, 120),
    confidence: Math.max(0, Math.min(1, Number(input.confidence) || 0)),
    count: input.count == null ? null : Number(input.count),
    zone: clip(input.zone, 40),
    detail: clip(input.detail, 400),
    status: REVIEW_STATUS,
  };
}

export function snapshotOf(input) {
  const snapshot = input.snapshot;
  const isJpeg = typeof snapshot === 'string' && snapshot.startsWith('data:image/jpeg;base64,');
  return isJpeg && snapshot.length < MAX_SNAPSHOT_CHARS ? snapshot : null;
}

export function createAlertLog({ dataDir, boardUrl, fetchImpl = fetch }) {
  const logFile = path.join(dataDir, 'alerts.jsonl');
  const snapsDir = path.join(dataDir, 'snaps');

  async function forward(alert, snapshot) {
    try {
      const { source, type, level, camera, time, location, title, confidence, count } = alert;
      const response = await fetchImpl(boardUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ source, type, level, camera, time, location, title, snapshot, confidence, count }),
        signal: AbortSignal.timeout(BOARD_TIMEOUT_MS),
      });
      const reply = await response.json().catch(() => ({}));
      return response.ok ? `ok ${reply.id || ''}`.trim() : `HTTP ${response.status}`;
    } catch (error) {
      return `未连接 (${error.name})`;
    }
  }

  async function record(body) {
    let input;
    try {
      input = JSON.parse(body.toString('utf8'));
    } catch {
      throw httpError(400, '不是有效的 JSON / invalid JSON');
    }
    const alert = { id: `L${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, ...normalizeAlert(input) };
    const snapshot = snapshotOf(input);
    alert.board = boardUrl && input.forward !== false ? await forward(alert, snapshot) : 'off';
    if (snapshot) {
      fs.mkdirSync(snapsDir, { recursive: true });
      fs.writeFileSync(path.join(snapsDir, `${alert.id}.jpg`), Buffer.from(snapshot.split(',')[1], 'base64'));
      alert.snap = `/api/snap/${alert.id}.jpg`;
    }
    fs.appendFileSync(logFile, JSON.stringify(alert) + '\n');
    return alert;
  }

  function list() {
    if (!fs.existsSync(logFile)) return [];
    return fs.readFileSync(logFile, 'utf8').split('\n').filter(Boolean).flatMap((line) => {
      try {
        return [JSON.parse(line)];
      } catch {
        return [];
      }
    });
  }

  const snapPath = (name) => (/^L[a-z0-9]+\.jpg$/.test(name) ? path.join(snapsDir, name) : null);

  return { record, list, snapPath };
}
