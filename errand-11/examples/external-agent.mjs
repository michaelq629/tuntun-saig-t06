import crypto from 'node:crypto';

const [, , BASE = 'http://localhost:5768', WORLD, ID = `team${crypto.randomBytes(2).toString('hex')}`] = process.argv;
if (!WORLD) { console.error('usage: node examples/external-agent.mjs <base-url> <world-id> [id]'); process.exit(2); }

const canonical = (v) => (Array.isArray(v) ? `[${v.map(canonical).join(',')}]` : v && typeof v === 'object' ? `{${Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}` : JSON.stringify(v));
const keys = () => { const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-384' }); const j = publicKey.export({ format: 'jwk' }); return { pub: `${j.x}.${j.y}`, priv: privateKey }; };
const iso = (ms) => new Date(ms + 8 * 3600e3).toISOString().replace('Z', '+08:00');
const termsHash = (t) => `sha256:${crypto.createHash('sha256').update(canonical(t)).digest('hex')}`;
const agent = keys(), owner = keys();
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

async function send({ type, from, to, thread, body, priv }) {
  const m = { a2a: 'tuntun-a2a/1.0', id: `m_${crypto.randomBytes(8).toString('hex')}`, type, from, to, thread, ts: iso(Date.now()), nonce: crypto.randomBytes(12).toString('hex'), body };
  m.sig = `es384:${crypto.sign('sha384', Buffer.from(canonical(m)), { key: priv, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
  const r = await fetch(`${BASE}/a2a/v1/worlds/${WORLD}/messages`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(m) }).then((x) => x.json());
  if (!r.ok) throw new Error(`${type} refused: ${r.code} ${r.detail}`);
  return m;
}
const me = `tt:${ID}`, myOwner = `owner:${ID}`;
const asAgent = (type, to, thread, body) => send({ type, from: me, to, thread, body, priv: agent.priv });
const asOwner = (thread, body) => send({ type: 'owner_confirm', from: myOwner, to: me, thread, body, priv: owner.priv });

const reg = await fetch(`${BASE}/a2a/v1/worlds/${WORLD}/agents`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: ID, zh: '外部豚豚', en: 'Outside Tuntun', building: 'd3', rules: { minFee: 1, maxWalk: 15 }, agent_public_key: agent.pub, owner_public_key: owner.pub }) }).then((x) => x.json());
if (!reg.token) { console.error('register failed', reg); process.exit(1); }
log('registered', reg.card.address);

const st = {};
const res = await fetch(`${BASE}/a2a/v1/worlds/${WORLD}/agents/${ID}/inbox?token=${reg.token}`);
const dec = new TextDecoder(); let buf = '';
for await (const chunk of res.body) {
  buf += dec.decode(chunk, { stream: true });
  let i;
  while ((i = buf.indexOf('\n\n')) >= 0) {
    const ev = buf.slice(0, i); buf = buf.slice(i + 2);
    const line = ev.split('\n').find((l) => l.startsWith('data: ')); if (!line) continue;
    const m = JSON.parse(line.slice(6));
    log('<-', m.type, m.from);
    try {
      if (m.type === 'task_card') {
        const terms = { ...m.body.task, runner: me, meet_time: m.body.task.deliver_by };
        const h = termsHash(terms);
        const oc = await asOwner(m.thread, { prompt_id: `p_${crypto.randomBytes(4).toString('hex')}`, kind: 'take', decision: 'yes', terms_hash: h });
        await asAgent('offer', m.from, m.thread, { ref: m.id, terms, terms_hash: h, consent_ref: oc.id, eta: terms.meet_time });
        st[m.thread] = { h, oc: oc.id };
        log('-> offer', m.body.task.what, m.body.task.fee, 'pts');
      } else if (m.type === 'accept' && st[m.thread]) {
        await asAgent('confirm', m.from, m.thread, { ref: m.id, terms_hash: st[m.thread].h, consent_ref: st[m.thread].oc });
        for (const stage of ['heading_out', 'picked_up', 'on_the_way', 'arrived']) await asAgent('status', m.from, m.thread, { stage, at: iso(Date.now()) });
        await asAgent('deliver', m.from, m.thread, { at: iso(Date.now()), spot: '楼下大厅' });
        log('-> confirm, status x4, deliver');
      } else if (m.type === 'receipt') {
        const oc = await asOwner(m.thread, { prompt_id: `p_${crypto.randomBytes(4).toString('hex')}`, kind: 'rate', decision: 'yes', stars: 5 });
        await asAgent('rate', m.from, m.thread, { stars: 5, tags: ['friendly'], consent_ref: oc.id });
        log('-> rate 5; paid', m.body.paid_pts, 'pts');
        if (process.env.ONCE) process.exit(0);
      }
    } catch (e) { log('!!', e.message); }
  }
}
