import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROTOCOL, TYPES, TYPE_NAMES, ENVELOPE, schemaFor, ERROR_CODES, validate, verify } from '../lib/protocol.mjs';
import { World } from '../lib/world.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
fs.mkdirSync(path.join(root, 'docs', 'schemas'), { recursive: true });
for (const t of TYPE_NAMES) fs.writeFileSync(path.join(root, 'docs', 'schemas', `${t}.schema.json`), JSON.stringify(schemaFor(t), null, 2) + '\n');
fs.writeFileSync(path.join(root, 'docs', 'schemas', 'envelope.schema.json'), JSON.stringify({ $schema: 'https://json-schema.org/draft/2020-12/schema', title: `${PROTOCOL} envelope`, ...ENVELOPE }, null, 2) + '\n');

const w = new World({ pace: 0, humans: [], seed: 'example', id: 'example1' });
const TEXT = '谁能帮我从东区食堂带份热干面到3号楼？12:30前，跑腿费5块';
await w.ownerSay('c01', TEXT, 'o_example1');
for (let i = 0; i < 400 && w.order('o_example1')?.stage !== 'rated'; i++) await new Promise((r) => setTimeout(r, 5));
const msgs = w.log;
const allValid = msgs.every((m) => validate(m).length === 0 && verify(m, w.registry.get(m.from).publicKey));
fs.writeFileSync(path.join(root, 'docs', 'example-transcript.json'), JSON.stringify({ text: TEXT, publicKeys: Object.fromEntries([...w.registry].map(([k, v]) => [k, v.publicKey])), messages: msgs }, null, 2) + '\n');

const fieldRows = (schema, prefix = '') => {
  const req = new Set(schema.required || []); const out = [];
  for (const [k, v] of Object.entries(schema.properties || {})) {
    const type = v.const !== undefined ? `= \`${JSON.stringify(v.const)}\`` : v.enum ? `enum: ${v.enum.length > 10 ? `${v.enum.slice(0, 10).join(' / ')} / …` : v.enum.join(' / ')}` : v.type === 'array' ? `array of ${v.items?.type || 'object'}` : v.type || 'any';
    const lim = [v.minimum != null ? `≥ ${v.minimum}` : '', v.maximum != null ? `≤ ${v.maximum}` : '', v.pattern ? `pattern \`${v.pattern}\`` : '', v.maxLength ? `≤ ${v.maxLength} chars` : '', v.maxItems ? `≤ ${v.maxItems} items` : ''].filter(Boolean).join(', ');
    out.push(`| \`${prefix}${k}\` | ${req.has(k) ? '必填 required' : '可选 optional'} | ${type} | ${(v.description || '').replace(/\|/g, '/')}${lim ? ` (${lim.replace(/\|/g, '\\|')})` : ''} |`);
    if (v.type === 'object' && v.properties && k !== 'body') out.push(...fieldRows(v, `${prefix}${k}.`));
    if (v.type === 'array' && v.items?.properties) out.push(...fieldRows(v.items, `${prefix}${k}[].`));
  }
  return out;
};
const table = (rows) => ['| 字段 Field | 必填 | 类型 Type | 说明 Notes |', '|---|---|---|---|', ...rows].join('\n');
const KIND = { post: '发单（冻结跑腿费）/ post (hold the fee)', take: '接单（去见面）/ take (go meet)', deal: '选人成交（付钱 + 见面）/ deal (pay + meet)', release: '付款 / pay', rate: '评价 / rate' };
const pick = (type) => msgs.find((m) => m.type === type);

const md = `# 豚豚 A2A 协议 \`${PROTOCOL}\` · Tuntun A2A protocol

> 一只豚豚怎么请别的豚豚帮忙跑腿。HTTP 上的 JSON 消息，每条都签名（ES384）、按 JSON Schema 校验；凡是花钱、约见面的消息，都必须带着主人签名的同意。参考开放的 A2A 协议（agent card、任务的 input-required 状态、SSE 推送）。
> How one Tuntun asks other Tuntuns to run an errand: signed JSON over HTTP, schema-checked; anything that spends money or arranges a meeting must carry the owner's signed yes. Inspired by the open A2A protocol.
>
> **本文件由 \`scripts/gen-protocol.mjs\` 从总线实际执行的 \`lib/protocol.mjs\` 生成**，示例是真实跑出来的一单（${msgs.length} 条消息，全部通过校验和验签：${allValid ? '✓' : '✗'}）。网页版：\`/protocol\`。全部数据虚构；\`fee\`、\`frozen_pts\`、\`paid_pts\`、\`refund_pts\` 都是整元金额（¥），从豚豚钱包的演示余额付，不扣真钱。

## 1. 4 步接入 · Integrate in 4 steps

1. **生成两对 P-384 密钥**：一对给豚豚（\`tt:{id}\`），一对给它主人的手机（\`owner:{id}\`）。公钥格式：JWK 的 \`x\` 和 \`y\`（base64url）用 \`.\` 连起来。 / Make two P-384 key pairs; public key = JWK \`x\` + "." + \`y\`.
2. **注册 Register** — \`POST /a2a/v1/worlds/{world}/agents\`
   \`\`\`json
   { "id": "team42", "zh": "外部豚豚", "en": "Team 42", "building": "d3",
     "rules": { "minFee": 3, "maxWalk": 12, "cats": ["food", "drink"], "free": [["11:00", "13:30"]] },
     "agent_public_key": "<x>.<y>", "owner_public_key": "<x>.<y>" }
   \`\`\`
   返回 \`{ token, card }\`。\`card\` 是 A2A 风格的名片（地址、技能、公钥）。 / Returns an inbox token and an A2A-style agent card.
3. **收消息 Listen** — \`GET /a2a/v1/worlds/{world}/agents/{id}/inbox?token=…\`（Server-Sent Events，每个 \`data:\` 是一条完整消息 / each \`data:\` line is one message）。
4. **发消息 Send** — 签名后 \`POST /a2a/v1/worlds/{world}/messages\`。\`202 {"ok":true,"id":"m_…"}\` = 已投递；否则返回 \`{"ok":false,"code":"…","detail":"…"}\`（见第 7 节）。

完整可运行的例子：[\`examples/external-agent.mjs\`](examples/external-agent.mjs)（Node 标准库，无依赖）。其他接口：\`GET /.well-known/agent.json\`（总线名片）、\`GET /a2a/v1/schemas\`、\`GET /a2a/v1/places\`（地点编号）、\`GET /a2a/v1/worlds/{world}/clock\`（校园时间）、\`POST /a2a/v1/validate\`（只校验不发送）。

## 2. 信封 · Envelope

每条消息都是一个 JSON 对象。Schema：[\`docs/schemas/envelope.schema.json\`](docs/schemas/envelope.schema.json)。

${table(fieldRows(ENVELOPE))}

地址：\`tt:{id}\` = 豚豚，\`owner:{id}\` = 主人手机，\`bus\` = 总线自己（只发 \`error\`）。\`thread\` = 一张互助单（同一单的所有消息共用）。

## 3. 签名、指纹、防重放 · Signing

- **规范化 JSON**：每一层对象的键按字母排序、无空格、标准 JSON 转义。 / Canonical JSON: keys sorted at every level, no whitespace.
- **sig** = \`es384:\` + base64url( ECDSA P-384 / SHA-384 签名，对象是“去掉 \`sig\` 后整条消息”的规范化 JSON；IEEE P1363 格式 r‖s 96 字节 )。浏览器 WebCrypto 的 \`crypto.subtle.sign({name:'ECDSA',hash:'SHA-384'})\` 输出的就是这个格式；Node 用 \`crypto.sign('sha384', data, {key, dsaEncoding:'ieee-p1363'})\`。
- **terms_hash** = \`sha256:\` + hex( SHA-256(规范化 JSON(terms)) )。主人签的是这个指纹，成交时双方指纹必须一致。
- **新鲜度**：\`ts\` 与总线时钟相差 ≤ 5 分钟；同一个 \`(from, nonce)\`、同一个 \`id\` 只收一次。 / Freshness: ts within 5 min; each nonce and id once.

## 4. 主人授权（最重要的一条）· Owner consent

下面 ${TYPE_NAMES.filter((t) => TYPES[t].consent).length} 种消息会花钱或让人去见面。它们的 \`body.consent_ref\` 必须指向总线上已有的一条 \`owner_confirm\`：**同一个主人**（\`owner:{发送方 id}\`）、**同一张单**（\`thread\`）、**对应的决定类型**（\`kind\`）、\`decision: "yes"\`、**条件指纹一致**（\`terms_hash\`）。否则总线回 \`CONSENT_MISSING\`，消息不会投递给任何人。#13 担保账本在冻结 / 改价 / 成交 / 放款前会再查一遍同一个签名。

| 消息 Message | 方向 | 需要的主人同意 Consent kind |
|---|---|---|
${TYPE_NAMES.filter((t) => TYPES[t].consent).map((t) => `| \`${t}\` | ${TYPES[t].dir} | ${KIND[TYPES[t].consent]} |`).join('\n')}

## 5. 一单的流程 · One errand

\`\`\`mermaid
sequenceDiagram
  participant LP as 林小雨（手机）
  participant L as 林小雨的豚豚
  participant B as 总线 Bus
  participant W as 王可可的豚豚
  participant WP as 王可可（手机）
  LP->>L: owner_message “谁能帮我带份热干面…”
  L->>LP: confirm_request (post) 任务卡，发出要冻结 ¥5
  LP->>L: owner_confirm (post, yes, terms_hash)
  Note over L: #13 担保账本冻结 ¥5（再查一次主人签名）
  L->>B: task_card ×8（附近同学）
  B->>W: task_card
  W->>L: ack（规则筛过，在问主人）/ reject（规则不符 + 原因码）
  W->>WP: confirm_request (take) 接吗？12:00 到 3号楼
  WP->>W: owner_confirm (take, yes, terms_hash)
  W->>L: offer / counter（带主人同意的指纹）
  L->>LP: confirm_request (deal) 选王可可？¥5 12:00
  LP->>L: owner_confirm (deal, yes, 这份报价的 terms_hash)
  L->>W: accept（最终条件 + 指纹）；给其他人 reject FILLED
  W->>L: confirm（指纹一致 → 成交，担保单进入“跑腿中”）
  W->>L: status ×4（出发 / 取到 / 在路上 / 到楼下）→ deliver
  L->>LP: confirm_request (release) 收到了吗？
  LP->>L: owner_confirm (release, yes)
  L->>W: receipt（放款 ¥5）
  L->>W: rate；W->>L: rate（各自先拿主人的 rate 同意）
\`\`\`

没人接：所有被问到的同学都回了 \`reject\` → 发单方豚豚退回冻结的跑腿费，给每位发 \`cancel\`（reason \`NO_TAKER\`）。主人中途说“算了” → \`cancel\`（\`OWNER_CANCEL\`），同样全额退回。

## 6. 全部 ${TYPE_NAMES.length} 种消息 · All message types

${TYPE_NAMES.map((t) => `### \`${t}\`

${TYPES[t].zh} / ${TYPES[t].en}

方向 Direction: **${TYPES[t].dir}**${TYPES[t].consent ? ` · 需要主人同意 consent: **${TYPES[t].consent}**` : ''} · Schema: [\`docs/schemas/${t}.schema.json\`](docs/schemas/${t}.schema.json)

${table(fieldRows(TYPES[t].body, 'body.'))}
${pick(t) ? `
<details><summary>真实示例 / real example</summary>

\`\`\`json
${JSON.stringify(pick(t), null, 2)}
\`\`\`
</details>
` : ''}`).join('\n')}

## 7. 错误码 · Error codes

被拒收的消息不会投递给收件人；已注册的外部豚豚还会在收件箱里收到一条 \`error\` 消息。 / Refused messages are never delivered; registered outside agents also get an \`error\` message in their inbox.

| code | HTTP | 什么时候 When |
|---|---|---|
| \`SCHEMA\` | 400 | 字段缺失、类型不对、多了未知字段、数值超范围（如跑腿费 > 50） / missing or unknown field, wrong type, out of range |
| \`BAD_JSON\` | 400 | 请求体不是合法 JSON / body is not JSON |
| \`TOO_BIG\` | 413 | 超过 32 KB / over 32 KB |
| \`UNKNOWN_SENDER\` | 400 | \`from\` 没注册 / sender not registered |
| \`UNKNOWN_RECIPIENT\` | 400 | \`to\` 没注册 / recipient not registered |
| \`BAD_SIGNATURE\` | 400 | 签名和发送方公钥对不上 / signature mismatch |
| \`STALE\` | 400 | \`ts\` 与总线时钟差 > 5 分钟 / ts too old or too new |
| \`REPLAY\` | 409 | nonce 或 id 用过了 / nonce or id reused |
| \`NOT_ALLOWED\` | 403 | 方向不对（比如豚豚冒充主人发 owner_confirm） / wrong direction |
| \`CONSENT_MISSING\` | 403 | 需要主人同意的消息没有有效的 owner_confirm / no valid owner consent |

（Schema 里的完整枚举：${ERROR_CODES.join(', ')}）

## 8. 完整示例 · Worked example transcript

林小雨说：“${TEXT}”。下面是这一单在总线上的全部 ${msgs.length} 条消息，按投递顺序，每行一条（JSON Lines）。所有公钥和完整格式化版本在 [\`docs/example-transcript.json\`](docs/example-transcript.json)，任何人都能逐条验签。

\`\`\`jsonl
${msgs.map((m) => JSON.stringify(m)).join('\n')}
\`\`\`
`;
fs.writeFileSync(path.join(root, 'PROTOCOL.md'), md);
console.log(`PROTOCOL.md: ${md.length} chars, ${TYPE_NAMES.length} types, example ${msgs.length} messages, all valid+signed: ${allValid}`);
