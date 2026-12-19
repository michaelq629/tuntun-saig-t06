const enc = new TextEncoder();
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
export const canonical = (v) => (Array.isArray(v) ? `[${v.map(canonical).join(',')}]` : v && typeof v === 'object' ? `{${Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}` : JSON.stringify(v));
const rand = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));
const iso = (ms) => new Date(ms + 8 * 3600e3).toISOString().replace('Z', '+08:00');
async function keypair() {
  const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-384' }, true, ['sign', 'verify']);
  const j = await crypto.subtle.exportKey('jwk', k.publicKey);
  return { priv: k.privateKey, pub: `${j.x}.${j.y}` };
}
async function sign(msg, priv) {
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-384' }, priv, enc.encode(canonical(msg)));
  return { ...msg, sig: `es384:${b64u(sig)}` };
}
const termsHash = async (t) => `sha256:${hex(await crypto.subtle.digest('SHA-256', enc.encode(canonical(t))))}`;

export async function joinExternal(wid, report) {
  const lines = []; const log = (s) => { lines.push(s); report?.(lines); };
  const zh = document.documentElement.lang !== 'en';
  const L = (a, b) => (zh ? a : b);
  try {
    const id = `ext${rand(2)}`;
    const agent = await keypair(), owner = await keypair();
    log(L(`生成两对 P-384 密钥（豚豚一对、主人手机一对）：${agent.pub.slice(0, 12)}…`, `Made two P-384 key pairs (agent and owner phone): ${agent.pub.slice(0, 12)}…`));
    const reg = await fetch(`/a2a/v1/worlds/${wid}/agents`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, zh: '外部豚豚', en: 'Outside Tuntun', building: 'd3', persona: 'gaoleng', rules: { minFee: 1, maxWalk: 15 }, agent_public_key: agent.pub, owner_public_key: owner.pub }) }).then((r) => r.json());
    if (!reg.token) throw new Error(reg.zh || reg.error || 'register failed');
    log(L(`注册成功：tt:${id}（住 3号楼），拿到名片和收件箱 token`, `Registered tt:${id} (Dorm 3); got the agent card and inbox token`));
    const send = async ({ type, to, thread, body, priv = agent.priv, from = `tt:${id}` }) => {
      const m = await sign({ a2a: 'tuntun-a2a/1.0', id: `m_${rand(8)}`, type, from, to, thread, ts: iso(Date.now()), nonce: rand(12), body }, priv);
      const r = await fetch(`/a2a/v1/worlds/${wid}/messages`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(m) }).then((x) => x.json());
      if (!r.ok) throw new Error(`${type}: ${r.code} ${r.detail}`);
      return m;
    };
    const st = {};
    const es = new EventSource(`/a2a/v1/worlds/${wid}/agents/${id}/inbox?token=${reg.token}`);
    log(L('打开收件箱（SSE）。现在在你的手机里发一单，它就会收到任务卡', 'Inbox open (SSE). Post an errand on your phone and it will get the card'));
    es.onmessage = async (e) => {
      const m = JSON.parse(e.data);
      try {
        if (m.type === 'task_card') {
          const clock = await fetch(`/a2a/v1/worlds/${wid}/clock`).then((r) => r.json());
          const meet = Math.min(Date.parse(m.body.task.deliver_by), Date.parse(clock.campus_time) + 15 * 60e3);
          const terms = { ...m.body.task, runner: `tt:${id}`, meet_time: iso(Math.ceil(meet / 300e3) * 300e3 > Date.parse(m.body.task.deliver_by) ? Date.parse(m.body.task.deliver_by) : Math.ceil(meet / 300e3) * 300e3) };
          const h = await termsHash(terms);
          const oc = await send({ type: 'owner_confirm', to: `tt:${id}`, thread: m.thread, body: { prompt_id: `p_${rand(6)}`, kind: 'take', decision: 'yes', terms_hash: h }, priv: owner.priv, from: `owner:${id}` });
          await send({ type: 'offer', to: m.from, thread: m.thread, body: { ref: m.id, terms, terms_hash: h, consent_ref: oc.id, eta: terms.meet_time } });
          st[m.thread] = { terms, h, oc: oc.id, from: m.from };
          log(L(`收到任务卡“${m.body.task.what}”→ 主人签 owner_confirm → 回 offer（${terms.meet_time.slice(11, 16)} 到）。去你的手机里选它试试`, `Got card "${m.body.task.what}" → owner signed owner_confirm → sent offer (${terms.meet_time.slice(11, 16)}). Pick it on your phone`));
        } else if (m.type === 'accept' && st[m.thread]) {
          const s = st[m.thread];
          await send({ type: 'confirm', to: m.from, thread: m.thread, body: { ref: m.id, terms_hash: s.h, consent_ref: s.oc } });
          log(L('被选中 → 核对条件指纹一致 → 回 confirm，成交', 'Chosen → fingerprint matches → confirm, deal locked'));
          for (const stage of ['heading_out', 'picked_up', 'on_the_way', 'arrived']) { await new Promise((r) => setTimeout(r, 700)); await send({ type: 'status', to: m.from, thread: m.thread, body: { stage, at: iso(Date.now()) } }); }
          await send({ type: 'deliver', to: m.from, thread: m.thread, body: { at: iso(Date.now()), spot: '3号楼楼下大厅' } });
          log(L('发进度 status ×4 → deliver。等你在手机上确认收到', 'Sent status ×4 → deliver. Waiting for you to confirm on your phone'));
        } else if (m.type === 'receipt') {
          const oc = await send({ type: 'owner_confirm', to: `tt:${id}`, thread: m.thread, body: { prompt_id: `p_${rand(6)}`, kind: 'rate', decision: 'yes', stars: 5 }, priv: owner.priv, from: `owner:${id}` });
          await send({ type: 'rate', to: m.from, thread: m.thread, body: { stars: 5, tags: ['friendly'], consent_ref: oc.id } });
          log(L(`收到 receipt：${m.body.paid_pts} 积分到账 → 主人签名后互评 5 星。外部接入全流程跑通 ✓`, `Got receipt: ${m.body.paid_pts} pts → rated 5 stars after the owner signed. Outside integration done ✓`));
        } else if (m.type === 'reject' || m.type === 'cancel') log(L(`收到 ${m.type}（${m.body.reason}）`, `Got ${m.type} (${m.body.reason})`));
        else if (m.type === 'error') log(L(`总线报错：${m.body.code} ${m.body.detail}`, `Bus error: ${m.body.code} ${m.body.detail}`));
      } catch (err) { log(`✗ ${err.message}`); }
    };
    return { ok: true, id };
  } catch (e) { log(`✗ ${e.message}`); return { ok: false, error: e.message }; }
}
