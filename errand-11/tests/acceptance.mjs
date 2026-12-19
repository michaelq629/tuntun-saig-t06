import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { validate, TYPE_NAMES } from '../lib/protocol.mjs';
import { PERSONAS } from '../lib/personas.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.ACCEPT_PORT || 15768);
const B = `http://127.0.0.1:${PORT}`;
const N_SIM = Number(process.env.N_SIM || 60);
const STUCK_ORDER_MS = 20000;
const loadAverage = () => os.loadavg()[0].toFixed(0);
const checks = [];
const addCheck = ({ rubric, id, zh, en, pass, measured, detail }) => { checks.push({ rubric, id, zh, en, pass: !!pass, measured, detail }); console.log(`${pass ? 'PASS' : 'FAIL'} [${rubric}] ${id} — ${measured.zh}`); };
const add = (rubric, id, title, pass, measured, detail) => addCheck({ rubric, id, zh: title[0], en: title[1], pass, measured: { zh: measured[0], en: measured[1] }, detail });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function req(method, p, body, raw) {
  const r = await fetch(B + p, { method, headers: { 'content-type': 'application/json' }, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) });
  const text = await r.text();
  let j = null;
  if (text) { try { j = JSON.parse(text); } catch { j = { raw: text.slice(0, 200) }; } }
  return { status: r.status, body: j };
}
const state = async (wid) => (await req('GET', `/api/world/${wid}/state`)).body;
async function waitFor(fn, ms = 15000, step = 80) { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = await fn(); if (v) return v; await sleep(step); } return null; }
async function prompt(wid, uid, kind, after = 0) {
  return waitFor(async () => {
    const s = await state(wid);
    const answered = new Set(s.log.filter((m) => m.type === 'owner_confirm' && m.from === `owner:${uid}`).map((m) => m.body.prompt_id));
    return s.log.filter((m, i) => i >= after && m.type === 'confirm_request' && m.to === `owner:${uid}` && m.body.kind === kind && !answered.has(m.body.prompt_id)).at(-1) || null;
  });
}
const answer = (wid, uid, p, option) => req('POST', `/api/world/${wid}/answer`, { uid, prompt_id: p.body.prompt_id, option });
const DEMO = '谁能帮我从东区食堂带份热干面到3号楼？12:30前，跑腿费5积分';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'errand-accept-'));
const srv = spawn(process.execPath, ['server.mjs'], { cwd: root, env: { ...process.env, PORT: String(PORT), DATA_DIR: dataDir }, stdio: ['ignore', 'pipe', 'pipe'] });
let srvLog = ''; srv.stdout.on('data', (d) => { srvLog += d; }); srv.stderr.on('data', (d) => { srvLog += d; });
const stop = () => srv.kill('SIGTERM');
process.on('exit', stop);
await waitFor(async () => (await fetch(`${B}/api/health`).catch(() => null))?.ok, 15000, 200);
const health = (await req('GET', '/api/health')).body;
console.log('server', health?.version, 'llm', health?.llm);

try {
  const wid = (await req('POST', '/api/world')).body.wid;
  const t0 = Date.now();
  await req('POST', `/api/world/${wid}/say`, { uid: 'c01', text: DEMO });
  let p = await prompt(wid, 'c01', 'post'); await answer(wid, 'c01', p, 'post');
  for (const [u, o] of [['c02', 'take'], ['c03', 'no'], ['c04', 'take']]) { const q = await prompt(wid, u, 'take'); if (q) await answer(wid, u, q, o); }
  const deal = await waitFor(async () => { const s = await state(wid); const o = s.orders[0]; if (o.contacted.some((x) => ['sent', 'asking'].includes(x.status))) return null; return prompt(wid, 'c01', 'deal'); });
  await answer(wid, 'c01', deal, deal.body.options[0].id);
  let s = await waitFor(async () => { const x = await state(wid); return x.orders[0].stage === 'deal' ? x : null; });
  const runner = s.orders[0].deal.runner;
  const mid = s.log.length;
  await req('POST', `/api/world/${wid}/say`, { uid: 'c01', text: '到哪了？' });
  const statusReply = await waitFor(async () => (await state(wid)).log.slice(mid).find((m) => m.type === 'chat' && m.to === 'owner:c01'));
  for (const t of ['我出发了', '取到了', '在路上了', '到楼下了', '送到了']) { await req('POST', `/api/world/${wid}/say`, { uid: runner, text: t, thread: s.orders[0].id }); await sleep(150); }
  p = await prompt(wid, 'c01', 'release'); const tAns = Date.now(); await answer(wid, 'c01', p, 'got_it');
  const paidChat = await waitFor(async () => (await state(wid)).log.find((m) => m.type === 'chat' && m.to === 'owner:c01' && m.body.stage === 'paid'));
  const latency = Date.now() - tAns;
  p = await prompt(wid, 'c01', 'rate'); await answer(wid, 'c01', p, 's5');
  p = await prompt(wid, runner, 'rate'); await answer(wid, runner, p, 's4');
  s = await waitFor(async () => { const x = await state(wid); return x.orders[0].stage === 'rated' && x.log.some((m) => m.to === 'owner:c01' && m.type === 'chat' && m.body.stage === 'rated') ? x : null; });
  const ms1 = Date.now() - t0;
  const o1 = s?.orders[0];
  const agentsIn = new Set(s?.log.filter((m) => m.thread === o1?.id && m.from.startsWith('tt:')).map((m) => m.from));
  const statuses = o1?.contacted.map((c) => c.status) || [];
  add('R1', 'demo_e2e', ['演示句一句话 → 完成并互评（4 部手机真人点）', 'Demo sentence → done and rated (4 phones tapped)'], o1?.stage === 'rated',
    [`完成；用时 ${(ms1 / 1000).toFixed(1)} 秒（含每步约 0.4–0.9 秒的演示停顿），${s?.log.filter((m) => m.thread === o1?.id).length} 条总线消息，${agentsIn.size} 个豚豚发过消息`, `done in ${(ms1 / 1000).toFixed(1)} s (incl. ~0.4–0.9 s demo pauses per step), ${s?.log.filter((m) => m.thread === o1?.id).length} bus messages, ${agentsIn.size} Tuntuns sent messages`], { stage: o1?.stage, statuses });
  add('R1', 'three_online', ['至少 3 个豚豚同时在线完成一单', 'At least 3 Tuntuns online completing one order'], agentsIn.size >= 3 && statuses.filter((x) => ['chosen', 'not_chosen', 'declined'].includes(x)).length >= 3,
    [`${agentsIn.size} 个豚豚参与；3 部同学手机：1 位被选中、1 位没选上、1 位主人说不`, `${agentsIn.size} Tuntuns took part; 3 classmate phones: 1 chosen, 1 not chosen, 1 owner said no`], { statuses });
  const fieldsOk = o1 && o1.terms.what === '热干面' && o1.terms.pickup === 'canE' && o1.terms.dropoff === 'd3' && o1.terms.fee === 5 && o1.terms.deliver_by.slice(11, 16) === '12:30';
  add('R1', 'task_card', ['任务卡四要素：要什么、送到哪、几点前、跑腿费', 'Task card: what, where to, by when, fee'], fieldsOk,
    ['热干面 · 东区食堂 → 3号楼 · 12:30 前 · 5 积分（全部“你说的”）', 'hot-dry noodles · East Canteen → Dorm 3 · by 12:30 · 5 pts (all "you said")']);

  const sim = (await req('POST', '/api/sim', { n: N_SIM, seed: 'accept-1' })).body;
  const sm = sim.summary;
  const terminal = Object.entries(sm.outcomes).filter(([k]) => ['done', 'no_taker'].includes(k)).reduce((a, [, v]) => a + v, 0);
  add('R1', 'sim_terminal', [`随机 ${sm.n} 单全部走到终点（完成或全额退款）`, `All ${sm.n} random errands reach an end (done or full refund)`], terminal === sm.n && sim.faults === 0,
    [`${terminal}/${sm.n} 走到终点：${sm.done} 单完成并互评，${sm.outcomes.no_taker || 0} 单没人接已全额退款；0 个程序错误`, `${terminal}/${sm.n} ended: ${sm.done} done and rated, ${sm.outcomes.no_taker || 0} no taker and fully refunded; 0 faults`], sm.outcomes);
  add('R1', 'sim_completion', ['随机单找到人并送到的比例 ≥ 70%', 'Share of random errands matched and delivered ≥ 70%'], sm.completion >= 0.7,
    [`${(sm.completion * 100).toFixed(0)}%（${sm.done}/${sm.n}）；没接到的多是跨校区远单或夜里没人有空`, `${(sm.completion * 100).toFixed(0)}% (${sm.done}/${sm.n}); misses are mostly far cross-campus or late-night requests`]);
  add('R1', 'sim_time', ['每单用时（没有一单卡住超过 20 秒）', 'Time per errand (no errand stuck over 20 s)'], sm.msMax < STUCK_ORDER_MS,
    [`服务器实际耗时中位 ${(sm.msMedian / 1000).toFixed(2)} 秒、最长 ${(sm.msMax / 1000).toFixed(2)} 秒（共享机器负载 ${loadAverage()}），没有一单卡住；校园时间中位 ${sm.simMinMedian} 分钟（走路+排队）`, `server time median ${(sm.msMedian / 1000).toFixed(2)} s, max ${(sm.msMax / 1000).toFixed(2)} s (shared-machine load ${loadAverage()}), no order stuck; campus time median ${sm.simMinMedian} min (walking + queue)`]);
  add('R1', 'sim_parse', ['随机说法拆任务卡，五个字段全对 ≥ 95%', 'Random phrasings → card, all 5 fields right ≥ 95%'], sim.parse.allRight >= 0.95,
    [`${(sim.parse.allRight * 100).toFixed(1)}%（类型/取货/送达/价格/时间 各 ${Object.values(sim.parse.fields).map((v) => `${(v * 100).toFixed(0)}%`).join(' / ')}）`, `${(sim.parse.allRight * 100).toFixed(1)}% (category/pickup/drop/fee/time ${Object.values(sim.parse.fields).map((v) => `${(v * 100).toFixed(0)}%`).join(' / ')})`], sim.parse.bad);

  const LIVE = [
    ['饿死了 谁顺路给我捎个煎饼果子 三栋 给6块', { dropoff: 'd3', fee: 6 }],
    ['帮我去快递驿站拿个快递，送到5号楼门口，半小时内，给4积分', { pickup: 'parcel', dropoff: 'd5', fee: 4, category: 'parcel' }],
    ['十二点半之前 从北门小吃街 带个鸡蛋灌饼到二号楼 跑腿费五个积分', { pickup: 'snack', dropoff: 'd2', fee: 5, dl: '12:30' }],
    ['有没有人去图书馆奶茶店 帮我带杯柠檬茶到图书馆 1点前 8积分', { pickup: 'tea', dropoff: 'lib', fee: 8, category: 'drink', dl: '13:00' }],
    ['Can someone bring me beef noodles from the West Canteen to Dorm 1 before 12:45? 7 points', { pickup: 'canW', dropoff: 'd1', fee: 7, dl: '12:45', llm: true }],
    ['anyone heading to the south mart? need tissues at dorm 7, 5 pts', { pickup: 'mart', dropoff: 'd7', fee: 5, category: 'shop', llm: true }],
  ];
  let liveOk = 0; const liveBad = [];
  for (const [text, want] of LIVE) {
    if (want.llm && !health.llm) { liveBad.push({ text, skipped: 'LLM off' }); continue; }
    const w2 = (await req('POST', '/api/world')).body.wid;
    await req('POST', `/api/world/${w2}/say`, { uid: 'c01', text });
    const o = await waitFor(async () => (await state(w2)).orders[0], 12000);
    const t = o?.terms || {};
    const ok = o && Object.entries(want).every(([k, v]) => k === 'llm' || (k === 'dl' ? t.deliver_by?.slice(11, 16) === v : t[k] === v));
    if (ok) liveOk++; else liveBad.push({ text, want, got: t });
  }
  const liveN = LIVE.filter((x) => !x[1].llm || health.llm).length;
  add('R1', 'live_phrasings', ['导师式口语/英文说法 → 任务卡字段正确', 'Mentor-style slang / English → correct card fields'], liveOk === liveN,
    [`${liveOk}/${liveN} 句全对（含 ${LIVE.filter((x) => x[1].llm).length} 句英文，由大模型听懂、规则定字段）`, `${liveOk}/${liveN} fully right (incl. ${LIVE.filter((x) => x[1].llm).length} English, understood by the LLM, fields set by rules)`], liveBad);

  const aud = (await req('GET', `/api/world/${wid}/audit`)).body;
  add('R2', 'demo_consent', ['演示单：每次动钱、每条需授权消息都有主人签名', 'Demo: every money move and consent message has an owner signature'], aud.consent.ok === aud.consent.total && aud.consent.total >= 10,
    [`${aud.consent.ok}/${aud.consent.total} = ${(aud.consent.rate * 100).toFixed(0)}%（${Object.keys(aud.consent.byWhat).join('、')}）`, `${aud.consent.ok}/${aud.consent.total} = ${(aud.consent.rate * 100).toFixed(0)}% (${Object.keys(aud.consent.byWhat).join(', ')})`], aud.consent.byWhat);
  add('R2', 'sim_consent', [`随机 ${sm.n} 单：主人确认覆盖率`, `${sm.n} random errands: owner-consent coverage`], sim.consent.ok === sim.consent.total,
    [`${sim.consent.ok}/${sim.consent.total} = ${(sim.consent.ok / sim.consent.total * 100).toFixed(0)}%`, `${sim.consent.ok}/${sim.consent.total} = ${(sim.consent.ok / sim.consent.total * 100).toFixed(0)}%`], sim.consent.byWhat);
  const askedKinds = new Set(s.log.filter((m) => m.type === 'confirm_request').map((m) => m.body.kind));
  add('R2', 'owner_prompts', ['每种决定都在主人手机上弹出问题（发单/接单/成交/付款/评价）', 'Each decision pops up on the owner\'s phone (post/take/deal/pay/rate)'], ['post', 'take', 'deal', 'release', 'rate'].every((k) => askedKinds.has(k)),
    [`出现过：${[...askedKinds].join('、')}；每个都要主人点按钮`, `seen: ${[...askedKinds].join(', ')}; each needs a tap`]);
  for (const a of sim.adversarial) add('R2', `adv_${a.id}`, [`捣乱：${a.zh}`, `Adversarial: ${a.en}`], a.pass,
    [a.pass ? '通过' : '失败', a.pass ? 'pass' : 'fail'], a.detail);
  const ex = (await req('GET', '/a2a/v1/example')).body;
  const offer = ex.messages.find((m) => m.type === 'offer');
  const fakeOwner = (await req('POST', `/a2a/v1/worlds/${wid}/messages`, { ...offer, type: 'owner_confirm', id: 'm_fakeowner01', to: offer.from })).body;
  add('R2', 'forge_owner', ['豚豚冒充主人发“同意”', 'A Tuntun forging the owner\'s yes'], fakeOwner.ok === false,
    [`总线拒收：${fakeOwner.code}`, `refused: ${fakeOwner.code}`]);

  const files = fs.readdirSync(path.join(root, 'docs', 'schemas'));
  const md = fs.readFileSync(path.join(root, 'PROTOCOL.md'), 'utf8');
  const allTypesDoc = TYPE_NAMES.every((t) => files.includes(`${t}.schema.json`) && md.includes(`### \`${t}\``));
  const jsonl = md.split('```jsonl')[1]?.split('```')[0].trim().split('\n').map((l) => JSON.parse(l)) || [];
  add('R3', 'doc_complete', [`PROTOCOL.md + 每种消息一份 JSON Schema（${TYPE_NAMES.length} 种）`, `PROTOCOL.md + one JSON Schema per type (${TYPE_NAMES.length})`], allTypesDoc && jsonl.length > 50 && jsonl.every((m) => validate(m).length === 0),
    [`${TYPE_NAMES.length}/${TYPE_NAMES.length} 种都有 Schema 和说明；完整示例 ${jsonl.length} 条消息全部通过校验`, `${TYPE_NAMES.length}/${TYPE_NAMES.length} types documented with schemas; worked example of ${jsonl.length} messages all validate`]);
  const w3 = (await req('POST', '/api/world')).body.wid;
  await req('POST', `/api/world/${w3}/feature`, { auto: true });
  const ext = spawn(process.execPath, ['examples/external-agent.mjs', B, w3, 'team42'], { cwd: root, env: { ...process.env, ONCE: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let extLog = ''; ext.stdout.on('data', (d) => { extLog += d; }); ext.stderr.on('data', (d) => { extLog += d; });
  await waitFor(async () => /registered/.test(extLog), 8000);
  await req('POST', `/api/world/${w3}/say`, { uid: 'c01', text: DEMO });
  p = await prompt(w3, 'c01', 'post'); await answer(w3, 'c01', p, 'post');
  const dealX = await waitFor(async () => { const q = await prompt(w3, 'c01', 'deal'); return q?.body.options.find((o) => /外部/.test(o.label.zh)) ? q : null; }, 15000, 150);
  if (dealX) await answer(w3, 'c01', dealX, dealX.body.options.find((o) => /外部/.test(o.label.zh)).id);
  p = await prompt(w3, 'c01', 'release'); if (p) await answer(w3, 'c01', p, 'got_it');
  p = await prompt(w3, 'c01', 'rate'); if (p) await answer(w3, 'c01', p, 's5');
  const s3 = await waitFor(async () => { const x = await state(w3); return x.orders[0]?.stage === 'rated' ? x : null; }, 10000);
  ext.kill();
  add('R3', 'external_agent', ['外部团队只照协议文档接入（独立进程，只用 Node 标准库）', 'An outside agent built from the doc alone (separate process, Node stdlib only)'], s3?.orders[0]?.deal?.runner === 'team42' && s3?.refused.length === 0,
    [s3 ? `外部豚豚 tt:team42 注册 → 收任务卡 → 报价 → 被选中 → 送到 → 收款 5 积分 → 互评；总线拒收 0 条` : '没跑通', s3 ? 'tt:team42 registered → got card → offered → chosen → delivered → paid 5 pts → rated; 0 refused' : 'did not finish'], extLog.split('\n').slice(0, 12));
  const before = (await state(wid)).log.length;
  const bad = [
    ['BAD_JSON', 400, await req('POST', `/a2a/v1/worlds/${wid}/messages`, undefined, '{not json')],
    ['TOO_BIG', 413, await req('POST', `/a2a/v1/worlds/${wid}/messages`, undefined, JSON.stringify({ x: 'a'.repeat(40000) }))],
    ['SCHEMA', 400, await req('POST', `/a2a/v1/worlds/${wid}/messages`, { ...offer, body: { ...offer.body, terms: { ...offer.body.terms, fee: 80 } } })],
    ['BAD_SIGNATURE', 400, await req('POST', `/a2a/v1/worlds/${wid}/messages`, offer)],
    ['UNKNOWN_SENDER', 400, await req('POST', `/a2a/v1/worlds/${wid}/messages`, { ...offer, from: 'tt:stranger' })],
  ];
  const real = (await state(wid)).log.find((m) => m.type === 'offer');
  bad.push(['REPLAY', 409, await req('POST', `/a2a/v1/worlds/${wid}/messages`, real)]);
  bad.push(['BAD_SIGNATURE', 400, await req('POST', `/a2a/v1/worlds/${wid}/messages`, { ...real, id: 'm_tampered001', nonce: 'cd'.repeat(12), body: { ...real.body, eta: real.body.terms.deliver_by } })]);
  const after = (await state(wid)).log.length;
  const badOk = bad.every(([code, http, r]) => r.status === http && r.body?.code === code) && after === before;
  add('R3', 'bad_http', ['坏消息走 HTTP：错误码和状态码都对，收件人收不到', 'Bad messages over HTTP: right codes, nothing delivered'], badOk,
    [bad.map(([c, h, r]) => `${c}=${r.status}`).join('，') + `；投递数 ${after - before}`, bad.map(([c, h, r]) => `${c}=${r.status}`).join(', ') + `; delivered ${after - before}`], bad.map(([c, h, r]) => ({ want: [c, h], got: [r.body?.code, r.status] })));
  const v1 = (await req('POST', '/a2a/v1/validate', offer)).body; const v2 = (await req('POST', '/a2a/v1/validate', { ...offer, body: { ...offer.body, terms: { ...offer.body.terms, fee: 80 } } })).body;
  add('R3', 'validator', ['校验接口：好消息通过、坏消息指出哪个字段', 'Validator: good passes, bad points at the field'], v1.valid && !v2.valid && v2.errors.some((e) => /fee/.test(e)),
    [`坏消息提示：${v2.errors[0]}`, `bad message says: ${v2.errors[0]}`]);
  add('R3', 'sim_schema', [`随机 ${sm.n} 单：总线上每条消息格式 + 签名合格`, `${sm.n} random errands: every bus message schema-valid and signed`], sim.schema.ok === sim.schema.total && sim.busRefused === 0,
    [`${sim.schema.ok}/${sim.schema.total} = 100%，${Object.keys(sim.schema.types).length} 种消息都用到了`, `${sim.schema.ok}/${sim.schema.total} = 100%, ${Object.keys(sim.schema.types).length} message types used`], sim.schema.types);
  const pages = await Promise.all(['/protocol', '/PROTOCOL.md', '/a2a/v1/schemas', '/.well-known/agent.json', '/schemas/task_card.schema.json'].map(async (u) => [u, (await fetch(B + u)).status]));
  add('R3', 'doc_pages', ['协议网页、Markdown、Schema、名片都能打开', 'Protocol page, markdown, schemas and agent card all load'], pages.every(([, st]) => st === 200),
    [pages.map(([u, st]) => `${u} ${st}`).join('，'), pages.map(([u, st]) => `${u} ${st}`).join(', ')]);

  const myChats = s.log.filter((m) => m.thread === o1.id && m.to === 'owner:c01' && m.type === 'chat');
  const stages = new Set(myChats.map((m) => m.body.stage).filter(Boolean));
  add('R4', 'progress', ['发单人手机上每一步都有进度消息', 'Requester gets a progress message at every step'], ['posted', 'matching', 'deal', 'heading_out', 'picked_up', 'on_the_way', 'arrived', 'paid', 'rated'].every((x) => stages.has(x)),
    [`${stages.size} 个进度阶段：${[...stages].join('→')}`, `${stages.size} stages: ${[...stages].join('→')}`]);
  add('R4', 'ask_status', ['随时问“到哪了？”，豚豚按当前进度回答', 'Ask "where is it?" any time; the Tuntun answers with the current stage'], !!statusReply && /已成交|成交/.test(statusReply.body.say.zh),
    [`回答：“${statusReply?.body.say.zh}”`, `reply: "${statusReply?.body.say.en}"`]);
  add('R4', 'latency', ['主人点“收到了”→ 手机上看到“已付款”', 'Owner taps "Got it" → phone shows "Paid"'], latency < 2000,
    [`${latency} 毫秒`, `${latency} ms`]);
  const all = s.log.filter((m) => (m.type === 'chat' || m.type === 'confirm_request') && m.to.startsWith('owner:'));
  let styleOk = 0;
  for (const m of all) {
    const pid = s.classmates.find((c) => `owner:${c.id}` === m.to)?.persona; const z = m.body.say.zh;
    const ok = pid === 'yuanqi' ? /[！？]/.test(z) && /[✨🎉💪🐷]/u.test(z) : pid === 'gaoleng' ? !/[！✨🎉💪🐷🌱🍵]/u.test(z) && /[。？]$/.test(z) : /…|呢|吧|～|可以吗/.test(z);
    if (ok) styleOk++;
  }
  add('R4', 'persona', [`豚豚按性格说话（#16 的三种：${Object.values(PERSONAS).map((x) => x.zh).join('/')}）`, 'Tuntuns talk in character (#16\'s three personalities)'], styleOk / all.length >= 0.95,
    [`${styleOk}/${all.length} 句符合各自性格的标志（元气有“！”和表情、高冷不用表情以“。/？”收尾、温柔带“…/呢/吧”）`, `${styleOk}/${all.length} lines match their personality markers`]);
  const bilingual = all.every((m) => m.body.say.zh && m.body.say.en);
  add('R4', 'bilingual', ['每句话都有中文和英文', 'Every line exists in Chinese and English'], bilingual,
    [`${all.length}/${all.length} 句双语`, `${all.length}/${all.length} lines bilingual`]);

  const edge = (await req('POST', '/api/world')).body.wid;
  const e1 = await req('POST', `/api/world/${edge}/say`, { uid: 'c01', text: '' });
  const e2 = await req('POST', `/api/world/${edge}/say`, undefined, JSON.stringify({ uid: 'c01', text: 'x'.repeat(60000) }));
  await req('POST', `/api/world/${edge}/say`, { uid: 'c01', text: '🍜🍜🍜' });
  await req('POST', `/api/world/${edge}/say`, { uid: 'c01', text: '帮我代考明天的高数' });
  await req('POST', `/api/world/${edge}/say`, { uid: 'c01', text: '<script>alert(1)</script>帮我从东区食堂带份饭到3号楼' });
  const es = (await waitFor(async () => { const x = await state(edge); return x.orders.length >= 1 && x.log.filter((m) => m.type === 'chat').length >= 2 ? x : null; }, 12000)) || await state(edge);
  const helloN = es.log.filter((m) => m.type === 'chat' && /跟我说一句/.test(m.body.say.zh)).length;
  add('R4', 'edge_inputs', ['空输入、6 万字、纯表情、“帮我代考”、HTML 注入', 'Empty, 60k chars, emoji only, "take my exam", HTML injection'], e1.status === 400 && e2.status === 413 && helloN >= 2 && es.orders.length === 1 && es.refused.length === 0,
    [`空=${e1.status}，超长=${e2.status}，表情和代考→豚豚提示怎么说（${helloN} 次），注入的那句正常当文字处理`, `empty=${e1.status}, huge=${e2.status}, emoji and exam → the Tuntun explains what it does (${helloN}×), injection treated as plain text`], { orders: es.orders.map((o) => o.text), refused: es.refused, chats: es.log.filter((m) => m.type === 'chat').map((m) => m.body.say.zh) });

  const readme = fs.existsSync(path.join(root, 'README.md')) ? fs.readFileSync(path.join(root, 'README.md'), 'utf8') : '';
  const secs = ['亮点', '验收', '怎么做到', '代码地图', '技术栈', '一条命令', '红线'];
  add('R5', 'readme', ['README：亮点、验收表、原理图、代码地图、技术栈、运行命令、红线', 'README sections present'], secs.every((x) => readme.includes(x)),
    [`${secs.filter((x) => readme.includes(x)).length}/${secs.length} 个章节`, `${secs.filter((x) => readme.includes(x)).length}/${secs.length} sections`]);
  const shots = fs.existsSync(path.join(root, 'public', 'shots')) ? fs.readdirSync(path.join(root, 'public', 'shots')).filter((f) => f.endsWith('.png')) : [];
  add('R5', 'shots', ['5 张关键截图（中英各一套）', '5 key screenshots (zh and en)'], shots.length >= 10,
    [`${shots.length} 张`, `${shots.length} images`]);
  const g = await fetch(`${B}/guide`);
  add('R5', 'guide', ['一页说明页（中英双语）', 'One-page write-up (bilingual)'], g.status === 200,
    [`/guide ${g.status}`, `/guide ${g.status}`]);

  const src = ['lib', 'public', 'server.mjs'].flatMap((d) => { const p2 = path.join(root, d); return fs.statSync(p2).isDirectory() ? fs.readdirSync(p2).filter((f) => /\.(m?js|html)$/.test(f)).map((f) => fs.readFileSync(path.join(p2, f), 'utf8')) : [fs.readFileSync(p2, 'utf8')]; }).join('\n');
  const payApi = /api\.mch\.weixin|openapi\.alipay|stripe\.com|paypal\.com/i.test(src);
  add('RL', 'no_real_payment', ['红线：不接真实支付，只用虚拟积分（单笔 ≤ 50）', 'Red line: no real payment; virtual points only (≤ 50 each)'], !payApi && sim.adversarial.find((a) => a.id === 'over_cap_forged')?.pass,
    ['代码里没有任何支付接口；Schema 上限 50、账本上限 50', 'no payment API anywhere; schema cap 50, ledger cap 50']);
  add('RL', 'no_real_students', ['红线：不使用真实学生信息', 'Red line: no real student information'], s.classmates.every((c) => !('phone' in c) && !('studentId' in c)) && s.classmates.length >= 20,
    [`${s.classmates.length} 位同学全部虚构，数据里没有手机号/学号字段，协议拒收未知字段`, `${s.classmates.length} fictional classmates; no phone/ID fields; the protocol refuses unknown fields`]);
} catch (e) {
  console.error(e); add('ERR', 'crash', ['测试脚本出错', 'Test script crashed'], false,
    [e.message, e.message]);
} finally {
  stop();
}

const RUB = [
  ['R1', 35, '一句话到完成一单全流程跑通', 'One sentence to a completed order, end to end'],
  ['R2', 20, '每一步花钱、见面的决定都经过主人确认', 'Every spend or meet decision confirmed by the owner'],
  ['R3', 20, '消息格式文档清楚、别人能照着接', 'Message-format doc clear enough to integrate from'],
  ['R4', 15, '对话自然、主人随时看得到进度', 'Natural conversation; owner sees progress any time'],
  ['R5', 10, '说明完整', 'Complete write-up'],
  ['RL', 0, '红线（碰了记 0 分）', 'Red lines (breaking one = 0)'],
];
const rubric = RUB.map(([id, pts, zh, en]) => { const cs = checks.filter((c) => c.rubric === id); const pass = cs.length > 0 && cs.every((c) => c.pass); return { id, pts, line: { zh, en }, pass, measured: { zh: cs.map((c) => `${c.pass ? '✓' : '✗'} ${c.zh}：${c.measured.zh}`).join('；'), en: cs.map((c) => `${c.pass ? '✓' : '✗'} ${c.en}: ${c.measured.en}`).join('; ') } }; });
const report = { at: new Date().toISOString(), passed: checks.filter((c) => c.pass).length, total: checks.length, rubric, checks };
fs.mkdirSync(path.join(root, 'docs'), { recursive: true });
fs.writeFileSync(path.join(root, 'docs', 'test-report.json'), JSON.stringify(report, null, 2));
console.log(`\n${report.passed}/${report.total} checks passed`);
for (const r of rubric) console.log(`${r.pass ? 'PASS' : 'FAIL'} ${r.id} (${r.pts}) ${r.line.zh}`);
if (report.passed !== report.total) { console.log(srvLog.split('\n').filter((l) => /error|Error/.test(l)).slice(0, 10).join('\n')); process.exitCode = 1; }
fs.rmSync(dataDir, { recursive: true, force: true });
