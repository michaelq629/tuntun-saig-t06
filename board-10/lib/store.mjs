// Append-only storage. Two JSONL files:
//   alerts.jsonl — one line per received alert (never rewritten)
//   audit.jsonl  — one line per human/system action, SHA-256 hash-chained (never rewritten)
// Current status of an alert is derived by replaying audit.jsonl, so nothing is ever overwritten.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ACTIONS } from './common.mjs';

// 防篡改原理（中文说明）：每条记录的指纹 = SHA-256(上一条指纹 + 本条内容)，第一条接在 'GENESIS' 之后。
// 因此改动、删除或插入任何一行，都会让之后所有指纹对不上；verify() 从头重算即可发现，并报出断点序号。
// 文件只追加（appendFileSync），程序里没有任何改写或删除记录的代码。
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

export class Store {
  constructor(dir) {
    this.dir = dir;
    fs.mkdirSync(path.join(dir, 'uploads'), { recursive: true });
    this.alertsFile = path.join(dir, 'alerts.jsonl');
    this.auditFile = path.join(dir, 'audit.jsonl');
    this.alerts = new Map();
    this.events = [];
    this.lastHash = 'GENESIS';
    this.load();
  }
  // 启动时回放：提示的当前状态不单独保存，而是按记录链顺序重放得出——状态与留痕永远一致。
  load() {
    for (const line of readLines(this.alertsFile)) { const a = JSON.parse(line); this.alerts.set(a.id, { ...a, status: 'open', history: [] }); }
    for (const line of readLines(this.auditFile)) { const e = JSON.parse(line); this.apply(e); this.lastHash = e.hash; }
  }
  isEmpty() { return this.alerts.size === 0; }
  apply(e) {
    this.events.push(e);
    const a = e.alertId && this.alerts.get(e.alertId);
    if (!a) return;
    a.history.push(e);
    if (e.to) a.status = e.to;
    if (ACTIONS[e.action] !== undefined && e.action !== 'received' && !a.firstActionAt) a.firstActionAt = e.at;
    a.lastActionAt = e.at;
  }
  nextId(timeMs) {
    const n = this.alerts.size + 1;
    return `A${new Date(timeMs + 8 * 3600e3).toISOString().slice(2, 10).replace(/-/g, '')}-${String(n).padStart(4, '0')}`;
  }
  // 收到提示本身也记一条“系统接收”记录，并附内容摘要：日后能证明看板收到的原始内容没有被改过。
  addAlert(alert, { at = new Date().toISOString(), sim = false } = {}) {
    const rec = { ...alert, receivedAt: alert.receivedAt || at };
    fs.appendFileSync(this.alertsFile, JSON.stringify(rec) + '\n');
    this.alerts.set(rec.id, { ...rec, status: 'open', history: [] });
    this.appendEvent({ at: rec.receivedAt, officer: '系统', alertId: rec.id, action: 'received', from: null, to: 'open', note: `收到来自 #${rec.source} 的提示（内容摘要 ${sha(JSON.stringify(rec)).slice(0, 12)}）`, sim });
    return this.alerts.get(rec.id);
  }
  appendEvent({ at, officer, alertId = null, action, from = null, to = null, note = '', sim = false }) {
    const body = { seq: this.events.length + 1, at, officer, alertId, action, from, to, note, sim };
    // 链式指纹：把上一条的指纹拼进本条一起算，形成一条不可悄悄改动的链。
    const hash = sha(this.lastHash + JSON.stringify(body));
    const e = { ...body, prev: this.lastHash, hash };
    fs.appendFileSync(this.auditFile, JSON.stringify(e) + '\n');
    this.lastHash = hash;
    this.apply(e);
    return e;
  }
  // 校验时直接读磁盘文件（而不是内存），这样即使有人在程序外手工改了 audit.jsonl 也能被发现。
  verify() {
    let prev = 'GENESIS'; let n = 0;
    for (const line of readLines(this.auditFile)) {
      const e = JSON.parse(line); n++;
      const { prev: p, hash, ...body } = e;
      if (p !== prev || sha(prev + JSON.stringify(body)) !== hash) return { ok: false, count: n, brokenAt: e.seq };
      prev = hash;
    }
    return { ok: true, count: n, lastHash: prev };
  }
}

function readLines(f) {
  if (!fs.existsSync(f)) return [];
  return fs.readFileSync(f, 'utf8').split('\n').filter(Boolean);
}
