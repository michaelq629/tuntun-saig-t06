import { $, esc, L, T, initLang, initTips, getJSON, sheet, applyLang } from '/ui.js';
import { mascotSvg } from '/mascot.js';

let SCH, EX;
const ERR = [
  ['SCHEMA', 400, '字段缺失、类型不对、多了未知字段、数值超范围（比如跑腿费 > 50）', 'Missing field, wrong type, unknown field, value out of range (e.g. fee > 50)'],
  ['BAD_JSON', 400, '请求体不是合法 JSON', 'Body is not valid JSON'],
  ['TOO_BIG', 413, '消息超过 32 KB', 'Message over 32 KB'],
  ['UNKNOWN_SENDER', 400, 'from 没有在这条总线上注册', 'from is not registered on this bus'],
  ['UNKNOWN_RECIPIENT', 400, 'to 没有在这条总线上注册', 'to is not registered on this bus'],
  ['BAD_SIGNATURE', 400, '签名和发送方公钥对不上（消息被改过，或用错了钥匙）', 'Signature does not match the sender\'s public key'],
  ['STALE', 400, 'ts 和总线时钟相差超过 5 分钟', 'ts is more than 5 minutes off the bus clock'],
  ['REPLAY', 409, '这个 nonce 或消息 id 已经用过', 'This nonce or message id was already used'],
  ['NOT_ALLOWED', 403, '这种消息不能从这个地址发到那个地址（比如豚豚替主人发 owner_confirm）', 'This type cannot go from that sender to that recipient (e.g. a Tuntun faking an owner_confirm)'],
  ['CONSENT_MISSING', 403, '需要主人授权的消息没有有效的 owner_confirm', 'A consent-carrying message has no valid owner_confirm'],
];
const KIND_NAME = { post: { zh: '发单（冻结积分）', en: 'post (freeze points)' }, take: { zh: '接单（去见面）', en: 'take (go meet)' }, deal: { zh: '选人成交（花积分 + 见面）', en: 'deal (spend + meet)' }, release: { zh: '付款', en: 'pay' }, rate: { zh: '评价', en: 'rate' } };

function fieldsTable(schema, prefix = '') {
  const req = new Set(schema.required || []);
  const rows = [];
  for (const [k, v] of Object.entries(schema.properties || {})) {
    const type = v.const !== undefined ? `= ${JSON.stringify(v.const)}` : v.enum ? `enum(${v.enum.length > 8 ? `${v.enum.slice(0, 8).join('|')}|…` : v.enum.join('|')})` : v.type === 'array' ? `array<${v.items?.type || 'object'}>` : v.type || 'any';
    const lim = [v.minimum != null ? `≥${v.minimum}` : '', v.maximum != null ? `≤${v.maximum}` : '', v.maxLength ? `≤${v.maxLength} ${L('字', 'chars')}` : '', v.maxItems ? `≤${v.maxItems} ${L('项', 'items')}` : ''].filter(Boolean).join(', ');
    rows.push(`<tr><td class="mono">${esc(prefix + k)}</td><td>${req.has(k) ? L('必填', 'required') : L('可选', 'optional')}</td><td class="mono">${esc(type)}</td><td>${esc(v.description || '')}${lim ? ` <span class="muted">${esc(lim)}</span>` : ''}</td></tr>`);
    if (v.type === 'object' && v.properties && k !== 'body') rows.push(...fieldsTable(v, `${prefix}${k}.`).rows);
    if (v.type === 'array' && v.items?.properties) rows.push(...fieldsTable(v.items, `${prefix}${k}[].`).rows);
  }
  return { rows, html: `<table class="t"><thead><tr><th>${L('字段', 'Field')}</th><th>${L('必填', 'Req.')}</th><th>${L('类型', 'Type')}</th><th>${L('说明', 'Notes')}</th></tr></thead><tbody>${rows.join('')}</tbody></table>` };
}

function render() {
  $('#curl').textContent = `# 1) register (keys: P-384, "x.y" = JWK x and y, base64url)
curl -X POST ${location.origin}/a2a/v1/worlds/{world}/agents -H 'content-type: application/json' -d '{
  "id": "team42", "zh": "外部豚豚", "en": "Team 42", "building": "d3",
  "rules": { "minFee": 3, "maxWalk": 12 },
  "agent_public_key": "<x>.<y>", "owner_public_key": "<x>.<y>" }'
# 2) listen
curl -N "${location.origin}/a2a/v1/worlds/{world}/agents/team42/inbox?token=<token>"
# 3) send a signed message
curl -X POST ${location.origin}/a2a/v1/worlds/{world}/messages -H 'content-type: application/json' -d @offer.json
# → 202 {"ok":true,"id":"m_…"}   or   403 {"ok":false,"code":"CONSENT_MISSING","detail":"…"}`;
  $('#envTable').innerHTML = fieldsTable(SCH.envelope).html.replace('<tbody>', '<tbody>');
  $('#consentTable').innerHTML = `<thead><tr><th>${L('消息', 'Message')}</th><th>${L('谁发', 'Sent by')}</th><th>${L('需要主人哪种同意', 'Consent needed')}</th></tr></thead><tbody>${Object.entries(SCH.types).filter(([, t]) => t.consent).map(([k, t]) => `<tr><td class="mono"><a href="#t-${k}">${k}</a></td><td>${esc(t.dir)}</td><td>${esc(T(KIND_NAME[t.consent]))}</td></tr>`).join('')}</tbody>`;
  $('#typeList').innerHTML = Object.entries(SCH.types).map(([k, t]) => `<details class="card" id="t-${k}" style="margin-top:8px;padding:16px"><summary style="cursor:pointer;min-height:44px;display:flex;align-items:center;gap:12px;flex-wrap:wrap"><b class="mono" style="font-size:14px">${k}</b><span class="st">${esc(t.dir)}</span>${t.consent ? `<span class="st acc">${esc(L('要主人同意：', 'consent: '))}${t.consent}</span>` : ''}<span class="small muted" style="flex-basis:100%">${esc(T(t))}</span></summary><div class="tablewrap">${fieldsTable(t.schema.properties.body).html}</div><details class="more"><summary>JSON Schema</summary><pre class="json">${esc(JSON.stringify(t.schema, null, 2))}</pre></details></details>`).join('');
  $('#errTable').innerHTML = `<thead><tr><th>${L('错误码', 'Code')}</th><th class="n">HTTP</th><th>${L('什么时候', 'When')}</th></tr></thead><tbody>${ERR.map(([c, h, zh, en]) => `<tr><td class="mono">${c}</td><td class="n">${h}</td><td>${esc(L(zh, en))}</td></tr>`).join('')}</tbody>`;
  $('#seq').innerHTML = seqSvg();
  if (EX) {
    $('#exHint').textContent = L(`林小雨说：“${EX.text}”。下面是这一单在总线上的全部 ${EX.messages.length} 条消息（服务器启动时真实跑出来的，签名都能用页面里的公钥验证）。`, `Lin Xiaoyu said "${EX.text}". These are all ${EX.messages.length} bus messages of that errand (really run at server start; every signature verifies with the published keys).`);
    $('#exList').innerHTML = EX.messages.map((m, i) => `<details class="card" style="margin-top:8px;padding:12px 16px"><summary style="cursor:pointer;min-height:44px;display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:14px"><span class="muted num">#${i + 1}</span><b class="mono">${m.type}</b><span class="muted">${esc(m.from)} → ${esc(m.to)}</span></summary><pre class="json" style="margin-top:8px">${esc(JSON.stringify(m, null, 2))}</pre></details>`).join('');
  }
  applyLang();
}

function seqSvg() {
  const cols = [L('林小雨（手机）', 'Lin (phone)'), L('林小雨的豚豚', 'Lin\'s Tuntun'), L('总线', 'Bus'), L('王可可的豚豚', 'Wang\'s Tuntun'), L('王可可（手机）', 'Wang (phone)')];
  const steps = [
    [0, 1, 'owner_message', L('“谁能帮我带份热干面…”', '"Bring me noodles…"')],
    [1, 0, 'confirm_request', L('任务卡：发出要冻结 5 积分', 'Card: posting freezes 5 pts')],
    [0, 1, 'owner_confirm', L('同意（kind=post）', 'yes (post)')],
    [1, 3, 'task_card', L('冻结后发给附近 8 位', 'frozen, sent to 8 nearby')],
    [3, 1, 'ack / reject', L('规则筛：过了→ack，没过→reject', 'rules: pass → ack, fail → reject')],
    [3, 4, 'confirm_request', L('接吗？12:00 到 3 号楼', 'Take it? Dorm 3 at 12:00')],
    [4, 3, 'owner_confirm', L('同意（kind=take）', 'yes (take)')],
    [3, 1, 'offer', L('带着主人同意的指纹', 'with the owner\'s fingerprint')],
    [1, 0, 'confirm_request', L('选王可可？5 积分 12:00', 'Pick Wang? 5 pts 12:00')],
    [0, 1, 'owner_confirm', L('同意（kind=deal）', 'yes (deal)')],
    [1, 3, 'accept', L('最终条件 + 指纹', 'final terms + fingerprint')],
    [3, 1, 'confirm', L('指纹一致 → 成交', 'fingerprints match → deal')],
    [3, 1, 'status ×4 / deliver', L('出发、取到、在路上、到楼下、送到', 'heading out … delivered')],
    [1, 0, 'confirm_request', L('收到了吗？确认就付款', 'Got it? Confirm to pay')],
    [0, 1, 'owner_confirm', L('同意（kind=release）', 'yes (release)')],
    [1, 3, 'receipt / rate', L('放款 5 积分，互评', 'release 5 pts, rate')],
  ];
  const W = 720, colX = (i) => 72 + i * 144, top = 56, rowH = 40, H = top + steps.length * rowH + 16;
  const head = cols.map((c, i) => `<text x="${colX(i)}" y="24" text-anchor="middle" font-size="12" font-weight="600" fill="#1d1d1f">${esc(c)}</text><line x1="${colX(i)}" y1="36" x2="${colX(i)}" y2="${H - 8}" stroke="${i === 2 ? '#c2255c' : '#d2d2d7'}" stroke-dasharray="${i === 2 ? '' : '3 4'}"/>`).join('');
  const rows = steps.map(([a, b, ty, note], k) => {
    const y = top + k * rowH + 16; const x1 = colX(a), x2 = colX(b); const dir = x2 > x1 ? 1 : -1;
    return `<line x1="${x1}" y1="${y}" x2="${x2 - dir * 6}" y2="${y}" stroke="#6e6e73" stroke-width="1.4"/><path d="M${x2} ${y} l${-dir * 8} -4 v8 z" fill="#6e6e73"/>${(a === 1 && b === 3) || (a === 3 && b === 1) ? `<circle cx="${colX(2)}" cy="${y}" r="4" fill="#c2255c"/>` : ''}<text x="${(x1 + x2) / 2}" y="${y - 6}" text-anchor="middle" stroke="#fff" stroke-width="4" paint-order="stroke" font-size="12" font-family="ui-monospace,Menlo,monospace" font-weight="600" fill="${ty.includes('owner_confirm') ? '#1a7f37' : ty.includes('confirm_request') ? '#c2255c' : '#1d1d1f'}">${esc(ty)}</text><text x="${(x1 + x2) / 2}" y="${y + 14}" text-anchor="middle" stroke="#fff" stroke-width="4" paint-order="stroke" font-size="12" fill="#6e6e73">${esc(note)}</text>`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" style="min-width:640px;background:#fff;border-radius:16px" role="img" aria-label="${esc(L('一单的消息时序图', 'Sequence diagram of one errand'))}">${head}${rows}</svg>`;
}

async function validateBox() {
  const out = $('#valOut');
  out.textContent = L('校验中…', 'Checking…');
  const r = await fetch('/a2a/v1/validate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: $('#valIn').value }).then((x) => x.json());
  out.innerHTML = r.valid ? `<span class="pass">✓ ${esc(L('格式合格（签名要在总线上用发送方公钥验证）', 'Schema-valid (the signature is checked on the bus with the sender\'s key)'))}</span>` : `<span class="failc">✗ ${esc(L('不合格：', 'Invalid: '))}</span><ul style="margin:4px 0 0;padding-left:20px">${r.errors.map((e) => `<li class="mono">${esc(e)}</li>`).join('')}</ul>`;
}

async function boot() {
  initLang(render); initTips();
  $('#logo').innerHTML = mascotSvg('gaoleng', { size: 36, label: 'Tuntun' });
  [SCH, EX] = await Promise.all([getJSON('/a2a/v1/schemas'), getJSON('/a2a/v1/example').catch(() => null)]);
  render();
  const sample = () => JSON.stringify(EX?.messages.find((m) => m.type === 'offer') || EX?.messages[0], null, 2);
  $('#valSample').onclick = () => { $('#valIn').value = sample(); validateBox(); };
  $('#valBreak').onclick = () => { const m = JSON.parse(sample()); m.body.terms.fee = 80; delete m.nonce; m.body.surprise = true; $('#valIn').value = JSON.stringify(m, null, 2); validateBox(); };
  $('#valBtn').onclick = validateBox;
  if (location.hash.length > 1) { const t = document.getElementById(`t-${location.hash.slice(1)}`); if (t) { t.open = true; t.scrollIntoView(); } }
}
boot();
