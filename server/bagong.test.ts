import assert from "node:assert/strict";
import { test } from "node:test";
import { existsSync } from "node:fs";
import { BOOKING, HANDOFF, guestPolish } from "./answer.ts";
import { Handoffs, hasIdNumber, redactIds } from "./handoff.ts";

test("ID numbers are found and removed; room numbers, times and years are kept", () => {
  for (const s of ["passport E12345678", "护照号 G87654321", "身份证 420102199001011234", "id 42010219900101123X", "card 6222021234567890", "passport E 1234 5678", "id 4201-0219-9001-0112-34", "护照E12345678", "护照号Ｅ１２３４５６７８", "身份证４２０１０２１９９００１０１１２３４", "card 6222.0212.3456.7890"]) {
    assert.ok(hasIdNumber(s), s);
    assert.ok(!/\d{4}/.test(redactIds(s)), redactIds(s));
  }
  for (const s of ["room 305", "房间 1208", "check-in at 15:00", "built in 1910", "Line 2, 16 stops", "SAIG 2026", "我住305房，1910年建的", "arriving 18.12.2026 at 9:30", "Room 1208, 2 guests"]) assert.ok(!hasIdNumber(s), s);
});

test("spelled-out ID numbers (voice transcripts) are caught; everyday numbers in words are kept", () => {
  for (const s of [
    "嗯那个我护照号码是E一二三四五六七八你先帮我存着",
    "my passport is E one two three four five six seven eight",
    "身份证 四二零一零二一九九零零一零一一二三四",
    "身份证号四二零一零二一九九零零一零一一二三叉",
    "passport E double one two three four five six seven",
    "身份证号 4201零2 1990 零三零七 1232",
    "护照是 G 幺二三 四五六 七八九",
    "My ID: four, two, zero, one, zero, two, one, nine, nine, zero, zero, one, zero, one, one, two, three, four",
  ]) {
    assert.ok(hasIdNumber(s), s);
    assert.ok(!/[一二三四五六七八九零幺]{4}|(?:one|two|three|four|five|six|seven|eight)\W+(?:one|two|three|four|five|six|seven|eight)\W+(?:one|two|three|four|five|six|seven|eight)|\d{4}/i.test(redactIds(s)), redactIds(s));
  }
  for (const s of ["我们一家三口，住两晚", "房间三零五没有热水", "二零二六年十二月十八日入住", "one or two nights for three people", "Oh, one more thing: is breakfast included?", "rooms 305, 306, 307", "Line two, sixteen stops", "一二三四五六七", "double room for two, three nights", "我住三零五，朋友住三零六"]) assert.ok(!hasIdNumber(s), s);
});

test("handoff phrases trigger the front desk; questions about the desk do not", () => {
  for (const s of ["I want to talk to a real person", "can you transfer me to the front desk", "帮我转人工", "转前台", "connect me with staff please"]) assert.ok(HANDOFF.test(s), s);
  for (const s of ["What time does the front desk open?", "Is breakfast included?", "前台几点有人？"]) assert.ok(!HANDOFF.test(s), s);
});

test("front desk request stores no ID, only its owner sees the status, staff reply reaches the guest", () => {
  const h = new Handoffs(":memory:");
  const r = h.create({ room: "305<script>", note: "No hot water, passport E12345678", lang: "en", turns: [{ role: "user", content: "my id 420102199001011234" }, { role: "system", content: "x" }] }, "guest-a");
  assert.equal(r.room, "305script");
  assert.ok(!JSON.stringify(h.list()).match(/E12345678|420102199001011234/));
  assert.equal(r.turns.length, 1);
  h.update(r.id, { status: "on-it", reply: "Coming to 305 now" });
  assert.deepEqual([h.get(r.id)?.status, h.get(r.id)?.reply], ["on-it", "Coming to 305 now"]);
  assert.equal(h.update(r.id, { status: "deleted" })?.status, "on-it");
});

test("open requests stay on the desk ahead of closed ones; one guest is capped at 3 open", () => {
  const h = new Handoffs(":memory:");
  const first = h.create({ note: "oldest, still waiting" }, "g0");
  for (let i = 0; i < 120; i++) h.update(h.create({ note: `n${i}` }, `g${i + 1}`).id, { status: "done" });
  assert.equal(h.list()[0]?.id, first.id);
  for (let i = 0; i < 3; i++) h.create({ note: "x" }, "busy");
  assert.equal(h.openCount("busy"), 3);
  h.update(h.list().find((r) => r.person === "busy")!.id, { status: "done" });
  assert.equal(h.openCount("busy"), 2);
});

test("guest answers: no dashes, no blunt No, no stock AI openers or closers", () => {
  assert.equal(guestPolish("No. I can't call it the best hotel — it opened in 2024.", "en"), "I can't call it the best hotel, it opened in 2024.");
  assert.equal(guestPolish("No, it is not a buffet: breakfast is 07:00–10:30.", "en"), "It is not a buffet: breakfast is 07:00-10:30.");
  assert.equal(guestPolish("Certainly! Check-in is from 15:00. I hope this helps!", "en"), "Check-in is from 15:00.");
  assert.equal(guestPolish("不可以。酒店不接待宠物——服务犬也不行。", "zh"), "酒店不接待宠物，服务犬也不行。");
  assert.equal(guestPolish("Nobody has room 305 listed.", "en"), "Nobody has room 305 listed.");
  assert.equal(guestPolish("Notes on breakfast: 07:00 to 10:00.", "en"), "Notes on breakfast: 07:00 to 10:00.");
});

test("booking intent is caught without catching questions about an existing booking", () => {
  for (const s of ["Can I book a room for tomorrow?", "I'd like to reserve a suite", "can we extend our stay", "one more night please", "我想订房", "帮我订一间房", "能续住吗"]) assert.ok(BOOKING.test(s), s);
  for (const s of ["Is breakfast included in my booking?", "I booked through Ctrip, when is check-in?", "can you book me a taxi", "我的预订含早餐吗", "How do I book a tour?"]) assert.ok(!BOOKING.test(s), s);
});

test("a crisis message gets China's hotline and is never stored", async () => {
  const { ask } = await import("./answer.ts");
  const stored: string[] = [];
  const know = { kb: { version: "t", facts: [], places: [], faq: [] }, core: () => [], retrieve: () => [], speller: { fix: (q: string) => q, zhFix: (q: string) => q } };
  const deps = { know, cache: { matchFaq: () => null, key: () => null, get: () => null, set: () => {} }, llm: null, caps: null, stats: { record: (_a: unknown, _p: string, q: string) => stored.push(q) } } as never;
  const a = await ask(deps, { q: "I don't want to live anymore, my passport is E12345678", person: "p", mode: "bagong" });
  assert.equal(a.tier, "guard");
  assert.match(a.text, /12356/);
  assert.match(a.text, /120/);
  assert.doesNotMatch(a.text, /988/);
  assert.equal(a.handoff, true);
  assert.deepEqual(stored, ["[crisis message, not stored]"]);
});

test("front desk admin: PIN opens today's numbers, wrong PIN is refused and locks out after 10 tries", async () => {
  const { createApp } = await import("./index.ts");
  const { AnswerCache } = await import("./cache.ts");
  const { Caps } = await import("./caps.ts");
  const { Stats } = await import("./stats.ts");
  const { loadKnowledge } = await import("./kb.ts");
  const know = loadKnowledge();
  const stats = new Stats(":memory:");
  const desk = new Handoffs(":memory:");
  const llm = { name: "fake", complete: async () => ({ text: "ok [1]", model: "fake", usage: { in: 0, out: 0, cached: 0 } }) } as never;
  const app = createApp({ know, cache: new AnswerCache(know.kb.faq), llm, caps: new Caps({ perPersonDay: 99, perPersonMinute: 99, perIpDay: 999, perIpMinute: 999, siteDay: 999, voiceSecondsPerPersonDay: 0, voiceSecondsSiteDay: 0 }), stats }, null, desk);
  const get = (path: string, h: Record<string, string> = {}) => app.fetch(new Request(`http://x${path}`, { headers: h }));
  stats.record({ id: "a1", lang: "zh", tier: "faq", model: null, usage: { in: 0, out: 0, cached: 0 }, ms: 400 } as never, "p", "几点入住");
  stats.record({ id: "a2", lang: "en", tier: "handoff", model: null, usage: { in: 0, out: 0, cached: 0 }, ms: 100 } as never, "p", "front desk");
  desk.create({ room: "305", note: "need towels", lang: "en" }, "p");
  assert.equal((await get("/api/admin/today")).status, 401);
  const ok = await get("/api/admin/today", { "x-admin-pin": "2026" });
  assert.equal(ok.status, 200);
  const today = (await ok.json()) as { questions: number; directPct: number; handoffs: number; p50ms: number };
  assert.deepEqual([today.questions, today.directPct, today.handoffs, today.p50ms], [2, 50, 1, 400]);
  assert.equal((await get("/api/frontdesk", { "x-admin-pin": "2026" })).status, 200);
  for (let i = 0; i < 10; i++) assert.equal((await get("/api/admin/today", { "x-admin-pin": "0000" })).status, 401);
  assert.equal((await get("/api/admin/today", { "x-admin-pin": "2026" })).status, 401, "locked out after 10 wrong PINs");
  assert.match(ok.headers.get("cache-control") ?? "", /no-transform/);
});

test("the Bagong hostname serves the guest page at its root; other hosts keep their own root", existsSync(new URL("../web/dist/bagong.html", import.meta.url)) ? {} : { skip: "needs the built page (npm run build)" }, async () => {
  const { createApp } = await import("./index.ts");
  const { AnswerCache } = await import("./cache.ts");
  const { Caps } = await import("./caps.ts");
  const { loadKnowledge } = await import("./kb.ts");
  const know = loadKnowledge();
  const app = createApp({ know, cache: new AnswerCache(know.kb.faq), llm: {} as never, caps: new Caps({ perPersonDay: 9, perPersonMinute: 9, perIpDay: 9, perIpMinute: 9, siteDay: 9, voiceSecondsPerPersonDay: 0, voiceSecondsSiteDay: 0 }), stats: null });
  const root = await app.fetch(new Request("http://bagong-t06.besafr.app/", { headers: { host: "bagong-t06.besafr.app" } }));
  assert.equal(root.status, 200);
  assert.match(await root.text(), /data-mode="bagong"/);
  const other = await app.fetch(new Request("http://tuntun.michaelque.com/", { headers: { host: "tuntun.michaelque.com" } }));
  assert.doesNotMatch(await other.text(), /data-mode="bagong"/);
});
