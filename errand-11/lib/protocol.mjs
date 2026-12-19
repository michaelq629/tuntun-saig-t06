import crypto from 'node:crypto';
import { PLACE_IDS } from './campus.mjs';

export const PROTOCOL = 'tuntun-a2a/1.0';
export const SCHEMA_BASE = 'https://errand-t02.besafr.app/schemas/';

const str = (min, max, extra = {}) => ({ type: 'string', minLength: min, maxLength: max, ...extra });
const D = {
  msgId: str(8, 40, { pattern: '^m_[A-Za-z0-9]{6,37}$', description: '消息编号，发送方生成，全局唯一 / unique message id' }),
  agent: str(4, 40, { pattern: '^tt:[a-z0-9_-]{2,36}$', description: '豚豚地址 / a Tuntun agent address' }),
  owner: str(7, 40, { pattern: '^owner:[a-z0-9_-]{2,33}$', description: '主人手机地址 / an owner\'s phone address' }),
  thread: str(4, 40, { pattern: '^o_[A-Za-z0-9]{4,37}$', description: '一张互助单的会话编号 / one errand = one thread' }),
  ts: str(20, 35, { pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(\\.\\d{1,3})?(Z|[+-]\\d{2}:\\d{2})$', description: 'ISO 8601 时间，带时区 / ISO 8601 with offset' }),
  nonce: str(16, 64, { pattern: '^[0-9a-f]{16,64}$', description: '随机数，防重放 / random hex, anti-replay' }),
  sig: str(134, 134, { pattern: '^es384:[A-Za-z0-9_-]{128}$', description: 'ECDSA P-384 + SHA-384 签名，r‖s 共 96 字节，base64url / ES384 signature (IEEE P1363 r||s), base64url' }),
  hash: str(71, 71, { pattern: '^sha256:[0-9a-f]{64}$', description: '条件指纹 = sha256(规范化 JSON(terms)) / terms fingerprint' }),
  pts: { type: 'integer', minimum: 1, maximum: 50, description: '金额，单位元（¥），整数，单笔上限 ¥50；从豚豚钱包的演示余额付，不扣真钱 / amount in yuan (¥), integer, cap ¥50; paid from the demo wallet, no real money' },
  place: { type: 'string', enum: PLACE_IDS, description: '地点编号（见 /a2a/v1/places）/ place id' },
  promptId: str(4, 40, { pattern: '^p_[A-Za-z0-9]{2,37}$' }),
  escrowRef: str(7, 7, { pattern: '^HZ-\\d{4}$', description: '担保单号（#13 账本）/ escrow order id in the #13 ledger' }),
  i18n: { type: 'object', additionalProperties: false, required: ['zh', 'en'], properties: { zh: str(1, 400), en: str(1, 600) } },
};
export const CATEGORIES = ['food', 'drink', 'parcel', 'shop'];
export const PROMPT_KINDS = ['post', 'take', 'deal', 'release', 'rate'];
export const REJECT_CODES = ['OFFLINE', 'CATEGORY', 'QUOTA', 'BUSY', 'TOO_FAR', 'LATE', 'FEE_LOW', 'OWNER_DECLINED', 'OWNER_TIMEOUT', 'FILLED', 'TERMS_CHANGED', 'CANCELLED'];
export const STAGES = ['posted', 'matching', 'deal', 'heading_out', 'picked_up', 'on_the_way', 'arrived', 'delivered', 'paid', 'rated', 'cancelled'];
export const ERROR_CODES = ['SCHEMA', 'BAD_JSON', 'UNKNOWN_SENDER', 'UNKNOWN_RECIPIENT', 'BAD_SIGNATURE', 'REPLAY', 'STALE', 'NOT_ALLOWED', 'CONSENT_MISSING', 'TOO_BIG'];

const TERMS = {
  type: 'object', additionalProperties: false,
  required: ['requester', 'what', 'category', 'pickup', 'dropoff', 'spot', 'fee', 'deliver_by'],
  properties: {
    requester: D.agent, runner: D.agent,
    what: str(1, 60, { description: '要什么 / what to bring' }), category: { type: 'string', enum: CATEGORIES },
    pickup: D.place, dropoff: D.place, spot: str(1, 30, { description: '具体交接位置，如“楼下大厅” / handover spot' }),
    fee: D.pts, deliver_by: D.ts, meet_time: D.ts,
  },
};
const ESCROW = { type: 'object', additionalProperties: false, required: ['ref', 'frozen_pts'], properties: { ref: D.escrowRef, frozen_pts: D.pts } };
const body = (required, properties) => ({ type: 'object', additionalProperties: false, required, properties });

export const TYPES = {
  owner_message: { dir: 'owner→tt', zh: '主人对自己的豚豚说一句话（如“谁能帮我带份饭”）', en: 'Owner tells their own Tuntun something in plain words',
    body: body(['text'], { text: str(1, 300) }) },
  chat: { dir: 'tt→owner', zh: '豚豚回主人一句话（按性格说话；进度 stage 让主人随时看到走到哪一步）', en: 'Tuntun replies to its owner in its own voice; stage = progress',
    body: body(['say'], { say: D.i18n, stage: { type: 'string', enum: STAGES } }) },
  confirm_request: { dir: 'tt→owner', zh: '豚豚请主人拍板：发单（冻结跑腿费）、接单（去见面）、选人成交、付款、评价', en: 'Tuntun asks its owner to decide: post (hold the fee), take (go meet), deal, pay, rate',
    body: body(['prompt_id', 'kind', 'say', 'options'], {
      prompt_id: D.promptId, kind: { type: 'string', enum: PROMPT_KINDS }, say: D.i18n,
      options: { type: 'array', minItems: 1, maxItems: 6, items: body(['id', 'label'], { id: str(1, 48), label: D.i18n, terms_hash: D.hash }) },
      terms: TERMS, terms_hash: D.hash,
    }) },
  owner_confirm: { dir: 'owner→tt', zh: '主人的回答（手机签名）。花钱和见面的每一步，没有它豚豚什么都做不了', en: 'The owner\'s answer, signed by the phone. No spend or meet step can happen without one',
    body: body(['prompt_id', 'kind', 'decision'], {
      prompt_id: D.promptId, kind: { type: 'string', enum: PROMPT_KINDS }, decision: { type: 'string', enum: ['yes', 'no'] },
      choice: str(1, 48), terms_hash: D.hash, stars: { type: 'integer', minimum: 1, maximum: 5 },
    }) },
  task_card: { dir: 'tt→tt', consent: 'post', zh: '任务卡：要什么、从哪取、送到哪、几点前、跑腿费；跑腿费已冻结在担保账户', en: 'Task card: what, from, to, by when, fee; the fee is already frozen in escrow',
    body: body(['task', 'terms_hash', 'escrow', 'consent_ref', 'reply_by'], { task: TERMS, terms_hash: D.hash, escrow: ESCROW, consent_ref: D.msgId, reply_by: D.ts }) },
  offer: { dir: 'tt→tt', consent: 'take', zh: '愿意按卡上的价接单，附上见面时间（对方主人已同意）', en: 'Will do it at the card\'s fee, with a meet time (that owner has agreed)',
    body: body(['ref', 'terms', 'terms_hash', 'consent_ref', 'eta'], { ref: D.msgId, terms: TERMS, terms_hash: D.hash, consent_ref: D.msgId, eta: D.ts }) },
  counter: { dir: 'tt→tt', consent: 'take', zh: '愿意接，但想改条件（如加价、改时间）', en: 'Will do it, but on different terms (e.g. higher fee, other time)',
    body: body(['ref', 'terms', 'terms_hash', 'consent_ref', 'eta', 'changed'], {
      ref: D.msgId, terms: TERMS, terms_hash: D.hash, consent_ref: D.msgId, eta: D.ts,
      changed: { type: 'array', minItems: 1, maxItems: 3, items: { type: 'string', enum: ['fee', 'meet_time', 'spot'] } }, reason: D.i18n,
    }) },
  ack: { dir: 'tt→tt', zh: '收到任务卡，规则筛过了，正在问主人（类似开放 A2A 协议里的 input-required 状态）', en: 'Got the card, passed the rules, now asking the owner (like A2A "input-required")',
    body: body(['ref', 'state'], { ref: D.msgId, state: { type: 'string', enum: ['asking_owner'] } }) },
  reject: { dir: 'tt→tt', zh: '婉拒（附原因编码，不泄露对方主人的隐私细节）', en: 'Decline, with a reason code (no private details)',
    body: body(['ref', 'reason'], { ref: D.msgId, reason: { type: 'string', enum: REJECT_CODES }, why: D.i18n }) },
  accept: { dir: 'tt→tt', consent: 'deal', zh: '发单方选中这个报价：最终价格、时间、地点（发单方主人已同意）', en: 'Requester picks this offer: final fee, time, place (requester\'s owner agreed)',
    body: body(['ref', 'terms', 'terms_hash', 'consent_ref', 'escrow'], { ref: D.msgId, terms: TERMS, terms_hash: D.hash, consent_ref: D.msgId, escrow: ESCROW }) },
  confirm: { dir: 'tt→tt', consent: 'take', zh: '接单方核对条件指纹一致，成交锁定', en: 'Runner checks the terms fingerprint matches; the deal is locked',
    body: body(['ref', 'terms_hash', 'consent_ref'], { ref: D.msgId, terms_hash: D.hash, consent_ref: D.msgId }) },
  status: { dir: 'tt→tt', zh: '进度：出发、取到、在路上、到楼下', en: 'Progress: heading out, picked up, on the way, arrived',
    body: body(['stage', 'at'], { stage: { type: 'string', enum: ['heading_out', 'picked_up', 'on_the_way', 'arrived'] }, at: D.ts, note: D.i18n }) },
  deliver: { dir: 'tt→tt', zh: '已送到交接点', en: 'Delivered to the handover spot',
    body: body(['at', 'spot'], { at: D.ts, spot: str(1, 30) }) },
  receipt: { dir: 'tt→tt', consent: 'release', zh: '发单方主人确认收到，担保账户放款给跑腿人', en: 'Requester\'s owner confirmed receipt; escrow released to the runner',
    body: body(['ref', 'paid_pts', 'escrow_ref', 'terms_hash', 'consent_ref'], { ref: D.msgId, paid_pts: D.pts, escrow_ref: D.escrowRef, terms_hash: D.hash, consent_ref: D.msgId }) },
  rate: { dir: 'tt→tt', consent: 'rate', zh: '完成后互评（1–5 星 + 标签）', en: 'Rate each other after completion (1–5 stars + tags)',
    body: body(['stars', 'consent_ref'], { stars: { type: 'integer', minimum: 1, maximum: 5 }, tags: { type: 'array', maxItems: 3, items: { type: 'string', enum: ['on_time', 'friendly', 'careful', 'clear', 'late', 'rude'] } }, consent_ref: D.msgId }) },
  cancel: { dir: 'tt→tt', zh: '取消（没人接、主人不要了），冻结的跑腿费原路退回', en: 'Cancel (no taker, owner changed mind); the held fee goes back',
    body: body(['reason'], { reason: { type: 'string', enum: ['NO_TAKER', 'OWNER_CANCEL', 'EXPIRED'] }, refund_pts: { type: 'integer', minimum: 0, maximum: 50 }, escrow_ref: D.escrowRef }) },
  error: { dir: 'bus→any', zh: '总线拒收某条消息时回给发送方（不会投递给收件人）', en: 'Sent by the bus to the sender when a message is refused (never delivered)',
    body: body(['code', 'detail'], { code: { type: 'string', enum: ERROR_CODES }, detail: str(1, 500), ref: str(0, 64) }) },
};
export const TYPE_NAMES = Object.keys(TYPES);

export const ENVELOPE = {
  type: 'object', additionalProperties: false,
  required: ['a2a', 'id', 'type', 'from', 'to', 'thread', 'ts', 'nonce', 'body', 'sig'],
  properties: {
    a2a: { const: PROTOCOL }, id: D.msgId, type: { type: 'string', enum: TYPE_NAMES },
    from: { type: 'string', pattern: '^(tt|owner):[a-z0-9_-]{2,36}$|^bus$' }, to: { type: 'string', pattern: '^(tt|owner):[a-z0-9_-]{2,36}$' },
    thread: D.thread, reply_to: D.msgId, ts: D.ts, nonce: D.nonce, body: { type: 'object' }, sig: D.sig,
  },
};

export function schemaFor(type) {
  const t = TYPES[type];
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema', $id: `${SCHEMA_BASE}${type}.schema.json`,
    title: `${PROTOCOL} · ${type}`, description: `${t.zh} / ${t.en}. Direction: ${t.dir}${t.consent ? `. Needs owner consent of kind "${t.consent}".` : ''}`,
    ...ENVELOPE, properties: { ...ENVELOPE.properties, type: { const: type }, body: t.body },
  };
}

const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v);
export function check(schema, v, path = '$', errs = []) {
  if (errs.length > 20) return errs;
  const t = typeOf(v);
  if (schema.const !== undefined && v !== schema.const) errs.push(`${path}: must be ${JSON.stringify(schema.const)}`);
  if (schema.type) {
    const ok = schema.type === 'number' ? (t === 'integer' || t === 'number') : schema.type === t;
    if (!ok) { errs.push(`${path}: must be ${schema.type}, got ${t}`); return errs; }
  }
  if (schema.enum && !schema.enum.includes(v)) errs.push(`${path}: must be one of ${schema.enum.slice(0, 12).join('|')}${schema.enum.length > 12 ? '|…' : ''}`);
  if (t === 'string') {
    const len = [...v].length;
    if (schema.minLength != null && len < schema.minLength) errs.push(`${path}: shorter than ${schema.minLength}`);
    if (schema.maxLength != null && len > schema.maxLength) errs.push(`${path}: longer than ${schema.maxLength}`);
    if (schema.pattern && !new RegExp(schema.pattern, 'u').test(v)) errs.push(`${path}: does not match ${schema.pattern}`);
  }
  if (t === 'integer' || t === 'number') {
    if (schema.minimum != null && v < schema.minimum) errs.push(`${path}: below minimum ${schema.minimum}`);
    if (schema.maximum != null && v > schema.maximum) errs.push(`${path}: above maximum ${schema.maximum}`);
  }
  if (t === 'object') {
    for (const k of schema.required || []) if (!(k in v)) errs.push(`${path}.${k}: required`);
    for (const [k, val] of Object.entries(v)) {
      if (schema.properties?.[k]) check(schema.properties[k], val, `${path}.${k}`, errs);
      else if (schema.additionalProperties === false) errs.push(`${path}.${k}: unknown field`);
    }
  }
  if (t === 'array') {
    if (schema.minItems != null && v.length < schema.minItems) errs.push(`${path}: fewer than ${schema.minItems} items`);
    if (schema.maxItems != null && v.length > schema.maxItems) errs.push(`${path}: more than ${schema.maxItems} items`);
    if (schema.items) v.forEach((x, i) => check(schema.items, x, `${path}[${i}]`, errs));
  }
  return errs;
}
export function validate(msg) {
  if (typeOf(msg) !== 'object') return ['$: message must be a JSON object'];
  const errs = check(ENVELOPE, msg);
  if (errs.length) return errs;
  return check(TYPES[msg.type].body, msg.body, '$.body');
}

export const canonical = (v) => (Array.isArray(v) ? `[${v.map(canonical).join(',')}]` : v && typeof v === 'object' ? `{${Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}` : JSON.stringify(v));
export const termsHash = (terms) => `sha256:${crypto.createHash('sha256').update(canonical(terms)).digest('hex')}`;
export const signingInput = (msg) => { const { sig, ...rest } = msg; return canonical(rest); };

const SIG_OPTS = { dsaEncoding: 'ieee-p1363' };
export function newKeys() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-384' });
  const j = publicKey.export({ format: 'jwk' });
  return { publicKey: `${j.x}.${j.y}`, privateKey };
}
export function sign(msg, privateKey) {
  return { ...msg, sig: `es384:${crypto.sign('sha384', Buffer.from(signingInput(msg)), { key: privateKey, ...SIG_OPTS }).toString('base64url')}` };
}
const pubCache = new Map();
export function publicKeyObject(pk) {
  let k = pubCache.get(pk);
  if (!k) {
    const [x, y] = String(pk).split('.');
    k = crypto.createPublicKey({ key: { kty: 'EC', crv: 'P-384', x, y }, format: 'jwk' });
    pubCache.set(pk, k); if (pubCache.size > 4000) pubCache.clear();
  }
  return k;
}
export function verify(msg, pk) {
  try {
    if (!/^es384:/.test(String(msg.sig))) return false;
    return crypto.verify('sha384', Buffer.from(signingInput(msg)), { key: publicKeyObject(pk), ...SIG_OPTS }, Buffer.from(String(msg.sig).slice(6), 'base64url'));
  } catch { return false; }
}

let seq = 0;
export const newId = (p = 'm') => `${p}_${Date.now().toString(36)}${(seq++ % 1296).toString(36).padStart(2, '0')}${crypto.randomBytes(4).toString('hex')}`;
export const nonce = () => crypto.randomBytes(12).toString('hex');
export const iso = (ms) => new Date(ms + 8 * 3600e3).toISOString().replace('Z', '+08:00');
export const fromIso = (s) => Date.parse(s);

export function envelope({ type, from, to, thread, body: b, reply_to, now = Date.now() }) {
  const m = { a2a: PROTOCOL, id: newId('m'), type, from, to, thread, ts: iso(now), nonce: nonce(), body: b };
  if (reply_to) m.reply_to = reply_to;
  return m;
}

export function directionOk(msg) {
  const d = TYPES[msg.type]?.dir;
  const [fk, fid] = msg.from.split(':'), [tk, tid] = msg.to.split(':');
  if (d === 'owner→tt') return fk === 'owner' && tk === 'tt' && fid === tid;
  if (d === 'tt→owner') return fk === 'tt' && tk === 'owner' && fid === tid;
  if (d === 'tt→tt') return fk === 'tt' && tk === 'tt' && fid !== tid;
  if (d === 'bus→any') return msg.from === 'bus';
  return false;
}
