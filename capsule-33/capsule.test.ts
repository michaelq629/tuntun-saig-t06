// Order #33 tests. Offline: no model calls (CAPSULE_OFFLINE path), temp data dir.
// Run: node --test capsule-33/capsule.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bannedIn, draftLetter, highlight, inventedIn, isThin, plan, templateLetter, detectLang, type Turn } from "./letter.ts";
import { start } from "./server.ts";

const ANSWERS = ["今天在武汉光谷的黑客松现场，楼下的热干面已经凉了。", "最放不下的是我妈，她一直说想去新疆看雪。", "你带她去新疆了吗？", "别再说等忙完这阵了。"];
const history: Turn[] = ANSWERS.flatMap((a, i) => [{ role: "assistant" as const, content: `Q${i + 1}` }, { role: "user" as const, content: a }]);

test("highlight marks only the person's exact words", () => {
  const letter = "致2036年的我：\n\n我在武汉光谷的黑客松现场，突然很想你。别再说等忙完这阵了。";
  const { segments, ownRatio } = highlight(letter, ANSWERS.join("\n"));
  const own = segments.filter((s) => s.own).map((s) => s.text);
  assert.deepEqual(own, ["在武汉光谷的黑客松现场，", "别再说等忙完这阵了。"]);
  assert.equal(segments.map((s) => s.text).join(""), letter, "segments rebuild the letter exactly");
  assert.ok(ownRatio > 0.4 && ownRatio < 0.8, `ratio ${ownRatio}`);
});

test("highlight ignores short coincidences (<4 CJK chars)", () => {
  const { segments } = highlight("我妈说新疆。", ANSWERS.join("\n"));
  assert.equal(segments.filter((s) => s.own).length, 0);
});

test("highlight stays fast on hostile input", () => {
  const t = Date.now();
  highlight("!".repeat(4000), "!".repeat(12000));
  highlight("a".repeat(3999) + "b", "a".repeat(12000));
  highlight("今天".repeat(2000), "今天".repeat(6000));
  assert.ok(Date.now() - t < 500, `took ${Date.now() - t}ms`);
});

test("echo cleanup keeps apostrophes and drops stray quotes", async () => {
  const { balanceQuotes } = await import("./letter.ts");
  assert.equal(balanceQuotes("Still building things because they’re fun."), "Still building things because they’re fun.");
  assert.equal(balanceQuotes("等忙完这阵”这句话"), "等忙完这阵这句话");
});

test("banned platitudes are caught", () => {
  assert.deepEqual(bannedIn("愿你被这个世界温柔以待，未来可期"), ["被这个世界温柔以待", "温柔以待", "未来可期"]);
  assert.deepEqual(bannedIn("Be the best version of yourself"), ["best version of yourself"]);
  assert.deepEqual(bannedIn("别再说等忙完这阵了。"), []);
});

test("template fallback letter is built only from the answers", () => {
  const t = templateLetter(history, "zh", 2036, "2026.12.19");
  for (const a of ANSWERS) assert.ok(t.letter.includes(a), `contains ${a}`);
  assert.ok(t.letter.startsWith("致2036年的我："));
  assert.equal(bannedIn(t.letter).length, 0);
});

test("language follows what the person writes", () => {
  assert.equal(detectLang("今天在武汉", "en"), "zh");
  assert.equal(detectLang("I'm in Wuhan fixing a bug", "zh"), "en");
  assert.equal(detectLang("", "en"), "en");
});

test("server: save needs explicit confirmation; card is private by default; owner-only public toggle; PIN unlock", async () => {
  const dataDir = mkdtempSync(join(tmpdir(), "capsule-test-"));
  const s = await start({ port: 0, dataDir, offline: true, quiet: true });
  const B = `http://127.0.0.1:${s.port}`;
  const post = (p: string, body: unknown, headers: Record<string, string> = {}) =>
    fetch(B + p, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body), redirect: "manual" });
  try {
    // the chat opens with a fixed question
    const turn = await (await post("/api/turn", { lang: "zh", name: "小林", history: [] })).json();
    assert.match(turn.reply, /小林/);

    const draft = await (await post("/api/draft", { lang: "zh", name: "小林", history })).json();
    assert.ok(draft.draftId && draft.letter.includes(ANSWERS[0]));
    assert.equal(readdirSync(join(dataDir, "cards")).length, 0, "nothing on disk before confirmation");

    // (d) no save without explicit confirm:true
    for (const confirm of [undefined, false, "true", 1]) {
      const r = await post("/api/save", { draftId: draft.draftId, draftKey: draft.draftKey, pin: "2580", confirm });
      assert.equal(r.status, 400, `confirm=${String(confirm)}`);
      assert.equal((await r.json()).error, "confirm_required");
    }
    assert.equal((await post("/api/save", { draftId: draft.draftId, draftKey: draft.draftKey, pin: "12", confirm: true })).status, 400, "short PIN refused");
    assert.equal(readdirSync(join(dataDir, "cards")).length, 0, "still nothing on disk");

    const saved = await post("/api/save", { draftId: draft.draftId, draftKey: draft.draftKey, pin: "2580", confirm: true, durationSec: 151 });
    assert.equal(saved.status, 200);
    const { id, url } = await saved.json();
    assert.match(id, /^[A-Za-z0-9_-]{22}$/, "128-bit url token");
    const cookie = saved.headers.get("set-cookie")!.split(";")[0];
    assert.match(saved.headers.get("set-cookie")!, /HttpOnly/);
    const stored = JSON.parse(readFileSync(join(dataDir, "cards", `${id}.json`), "utf8"));
    assert.equal(stored.public, false, "private by default");
    assert.ok(!JSON.stringify(stored).includes("Q1"), "the chat transcript is not stored");
    assert.ok(!JSON.stringify(stored).includes("2580"), "the PIN is not stored in clear");
    assert.equal((await post("/api/save", { draftId: draft.draftId, draftKey: draft.draftKey, pin: "2580", confirm: true })).status, 410, "a draft can be sealed once");

    // stranger vs owner
    const stranger = await (await fetch(B + url)).text();
    assert.ok(!stranger.includes("武汉光谷"), "stranger cannot read the letter");
    assert.ok(stranger.includes("这封信已封存") && stranger.includes("是你写的？输入开启密码打开"));
    assert.equal((await fetch(B + url + "/img")).status, 403);
    const ownerRes = await fetch(B + url, { headers: { cookie } });
    assert.equal(ownerRes.headers.get("cache-control"), "private, no-store, no-transform");
    assert.equal(ownerRes.headers.get("x-robots-tag"), "noindex, nofollow");
    const owner = await ownerRes.text();
    assert.ok(owner.includes("武汉光谷") && owner.includes("公开这封信"));
    assert.ok(owner.includes("用时 2:31"));

    // only the owner can make it public
    assert.equal((await post(url + "/visibility", { public: true })).status, 403);
    assert.equal((await post(url + "/visibility", { public: true }, { cookie })).status, 200);
    assert.ok((await (await fetch(B + url)).text()).includes("武汉光谷"), "public after opt-in");
    assert.equal((await fetch(B + url + "/img")).status, 200);
    assert.equal((await post(url + "/visibility", { public: false }, { cookie })).status, 200);
    assert.ok(!(await (await fetch(B + url)).text()).includes("武汉光谷"), "private again");

    // PIN unlock from another phone; 5 wrong tries lock it
    const form = (pin: string) => fetch(B + url + "/unlock", { method: "POST", body: new URLSearchParams({ pin }), redirect: "manual" });
    const wrong = await form("0000");
    assert.equal(wrong.status, 303, "wrong PIN redirects (Post/Redirect/Get)");
    assert.match(wrong.headers.get("location")!, /e=pin/);
    assert.ok((await (await fetch(B + wrong.headers.get("location"))).text()).includes("密码不对"), "error shown on the GET page");
    const ok = await form("2580");
    assert.equal(ok.status, 303);
    const cookie2 = ok.headers.get("set-cookie")!.split(";")[0];
    assert.ok((await (await fetch(B + url, { headers: { cookie: cookie2 } })).text()).includes("武汉光谷"));
    // 20 wrong guesses in parallel: the lock still holds (at most 5 tries in total before it closes)
    const burst = await Promise.all(Array.from({ length: 20 }, () => form("1111")));
    const where = (r: Response) => r.headers.get("location") ?? "";
    const tried = burst.filter((r) => /e=pin/.test(where(r))).length;
    assert.ok(tried <= 4, `${tried} parallel guesses were checked; the 5th wrong one closes the lock`);
    assert.equal(burst.filter((r) => /e=locked/.test(where(r))).length, 20 - tried);
    assert.match(where(await form("2580")), /e=locked/, "even the right PIN waits during the lock");

    // unknown or malformed ids
    assert.equal((await fetch(B + "/c/AAAAAAAAAAAAAAAAAAAAAA")).status, 404);
    assert.equal((await fetch(B + "/c/../../etc/passwd")).status, 404);

    // owner can delete
    assert.equal((await post(url + "/delete", {})).status, 403);
    assert.equal((await post(url + "/delete", {}, { cookie })).status, 200);
    assert.equal((await fetch(B + url)).status, 404);
    assert.equal(readdirSync(join(dataDir, "cards")).length, 0, "files removed");
  } finally {
    s.close();
  }
});

test("a draft survives a server restart, encrypted, and only with the browser's key", async () => {
  const dataDir = mkdtempSync(join(tmpdir(), "capsule-restart-"));
  let s = await start({ port: 0, dataDir, offline: true, quiet: true });
  let B = `http://127.0.0.1:${s.port}`;
  const post = (p: string, body: unknown) => fetch(B + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const draft = await (await post("/api/draft", { lang: "zh", name: "小林", history })).json();
  assert.ok(draft.draftKey, "browser gets the draft key");
  const files = readdirSync(join(dataDir, "drafts"));
  assert.equal(files.length, 1);
  const onDisk = readFileSync(join(dataDir, "drafts", files[0]));
  assert.ok(!onDisk.toString("utf8").includes("武汉") && !onDisk.toString("latin1").includes("draft"), "no plaintext on disk");
  s.close(); // the tunnel / server drops
  s = await start({ port: 0, dataDir, offline: true, quiet: true });
  B = `http://127.0.0.1:${s.port}`;
  try {
    assert.equal((await post("/api/save", { draftId: draft.draftId, pin: "2580", confirm: true })).status, 410, "no key, no draft");
    assert.equal((await post("/api/save", { draftId: draft.draftId, draftKey: Buffer.alloc(32).toString("base64url"), pin: "2580", confirm: true })).status, 410, "wrong key, no draft");
    const ok = await post("/api/save", { draftId: draft.draftId, draftKey: draft.draftKey, pin: "2580", confirm: true });
    assert.equal(ok.status, 200, "the letter is sealed after the restart");
    assert.equal(readdirSync(join(dataDir, "drafts")).length, 0, "encrypted draft deleted once sealed");
  } finally {
    s.close();
  }
});

test("Claude draft outside 40–75% gets one corrective redraft that states the measured %", async () => {
  process.env.CAPSULE_CLAUDE_BIN = fileURLToPath(new URL("./test-fixtures/fake-claude.mjs", import.meta.url));
  try {
    const d = await draftLetter(history, "zh", "小林");
    assert.equal(d.source, "claude-opus-5-5");
    assert.equal(d.tries, 2, "second (corrected) Claude draft used");
    assert.ok(d.ownRatio >= 0.4 && d.ownRatio <= 0.75, `own words ${Math.round(d.ownRatio * 100)}%`);
  } finally {
    delete process.env.CAPSULE_CLAUDE_BIN;
  }
});

test("thin-answer detector (zh + en)", () => {
  for (const t of ["还好", "不知道", "工作", "挺好的", "开心", "嗯嗯", "最近挺忙的"]) assert.ok(isThin(t, "zh"), `zh thin: ${t}`);
  for (const t of ["fine", "idk", "work", "happy", "Not sure.", "busy with stuff", "things are okay i guess"]) assert.ok(isThin(t, "en"), `en thin: ${t}`);
  for (const t of ["今天在武汉光谷的黑客松现场，楼下的热干面已经凉了。", "最放不下的是我妈，她一直说想去新疆看雪。"]) assert.ok(!isThin(t, "zh"), `zh rich: ${t}`);
  for (const t of ["I'm in a co-working space in Wuhan fixing a bug at 2am.", "My little sister Lily starts university next year."]) assert.ok(!isThin(t, "en"), `en rich: ${t}`);
  // question 4 asks for one sentence: short is fine, generic is not
  assert.ok(!isThin("别再说等忙完这阵了。", "zh", 4));
  assert.ok(!isThin("Stop waiting for the perfect time.", "en", 4));
  assert.ok(isThin("还好", "zh", 4));
});

test("nudge plan: 1 per question, 2 per session, skip never nags", () => {
  const A = (c: string, nudge = false): Turn => (nudge ? { role: "assistant", content: c, nudge } : { role: "assistant", content: c });
  const U = (c: string): Turn => ({ role: "user", content: c });
  assert.equal(plan([], false, "zh").kind, "open");
  assert.deepEqual(plan([A("Q1"), U("还好")], false, "zh"), { kind: "nudge", q: 1, answered: 0 });
  assert.deepEqual(plan([A("Q1"), U("还好"), A("N", true)], true, "zh"), { kind: "next", q: 2, answered: 1 }, "skip");
  assert.deepEqual(plan([A("Q1"), U("还好"), A("N", true), U("嗯")], false, "zh"), { kind: "next", q: 2, answered: 1 }, "thin again: move on");
  const two = [A("Q1"), U("还好"), A("N", true), U("嗯"), A("Q2"), U("不知道"), A("N", true), U("今天在武汉光谷的黑客松现场，楼下的热干面已经凉了。"), A("Q3"), U("没什么")];
  assert.equal(plan(two, false, "zh").kind, "next", "third thin answer: nudges used up");
  assert.equal(plan([A("Q1"), U("a"), A("Q2"), U("b"), A("Q3"), U("c"), A("Q4"), U("别再说等忙完这阵了。")], false, "zh").kind, "done");
});

test("anti-slop: invented people, places, names and numbers are flagged", () => {
  const said = ANSWERS.join("\n");
  assert.deepEqual(inventedIn("致2036年的我：\n\n我妈想去新疆看雪。别再说等忙完这阵了。", said, "zh"), []);
  assert.ok(inventedIn("致2036年的我：\n\n记得奶奶在杭州西湖边等你。", said, "zh").includes("奶奶"));
  assert.ok(inventedIn("致2036年的我：\n\n那年我们在杭州市的3号楼。", said, "zh").some((x) => x.includes("杭州市")));
  assert.ok(inventedIn("致2036年的我：\n\n那年我们在3号楼。", said, "zh").includes("3"));
  assert.deepEqual(inventedIn("Dear me in 2036,\n\nDid you keep the promise to Lily?", "I promised Lily", "en"), []);
  assert.ok(inventedIn("Dear me in 2036,\n\nSay hi to Tom and your dog.", "I promised Lily", "en").includes("Tom"));
  assert.ok(bannedIn("愿你被这个世界温柔以待，诗和远方", "").includes("诗和远方"));
  assert.deepEqual(bannedIn("我们说好的诗和远方", "我想要诗和远方"), [], "their own words are not slop");
});

test("server: thin answer → nudge → skip; thin → nudge → rich; no third nudge", async () => {
  const dataDir = mkdtempSync(join(tmpdir(), "capsule-nudge-"));
  const s = await start({ port: 0, dataDir, offline: true, quiet: true });
  const turn = async (history: Turn[], skip = false) =>
    (await (await fetch(`http://127.0.0.1:${s.port}/api/turn`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lang: "zh", history, skip }) })).json()) as { reply: string; nudge: boolean; answered: number; done: boolean };
  try {
    const h: Turn[] = [];
    const push = (r: { reply: string; nudge: boolean }) => h.push(r.nudge ? { role: "assistant", content: r.reply, nudge: true } : { role: "assistant", content: r.reply });
    push(await turn(h));
    h.push({ role: "user", content: "还好" });
    let r = await turn(h);
    assert.ok(r.nudge && r.answered === 0 && /具体/.test(r.reply), "nudge 1");
    push(r);
    r = await turn(h, true);
    assert.ok(!r.nudge && r.answered === 1 && /在意/.test(r.reply), "skip → question 2");
    push(r);
    h.push({ role: "user", content: "不知道" });
    r = await turn(h);
    assert.ok(r.nudge, "nudge 2");
    push(r);
    h.push({ role: "user", content: "最放不下的是我妈，她一直说想去新疆看雪。" });
    r = await turn(h);
    assert.ok(!r.nudge && r.answered === 2, "rich answer → question 3");
    push(r);
    h.push({ role: "user", content: "没什么" });
    r = await turn(h);
    assert.ok(!r.nudge && r.answered === 3, "nudges used up: no nagging");
  } finally {
    s.close();
  }
});

test("organiser dashboard: PIN-protected, counts only, never any letter content; xlsx is clean", async () => {
  const ExcelJS = (await import("exceljs")).default;
  const dataDir = mkdtempSync(join(tmpdir(), "capsule-admin-"));
  process.env.CAPSULE_ADMIN_PIN = "4321";
  const s = await start({ port: 0, dataDir, offline: true, quiet: true });
  const B = `http://127.0.0.1:${s.port}`;
  const post = (p: string, body: unknown) => fetch(B + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const MARK = "秘密标记XQ7"; // must never reach the dashboard
  try {
    // a real sealed letter with the marker in the name, an answer, the title and the letter
    await post("/api/turn", { lang: "zh", history: [] });
    const h: Turn[] = [{ role: "assistant", content: "Q1" }, { role: "user", content: `今天在武汉光谷，${MARK}的热干面已经凉了。` }];
    const draft = await (await post("/api/draft", { lang: "zh", name: MARK, history: h, choices: { picture: "none", tone: "playful", length: "short" } })).json();
    assert.equal(draft.choices.tone, "playful");
    assert.equal(draft.imagesLeft, 0, "no AI picture when the person chose none");
    const saved = await post("/api/save", { draftId: draft.draftId, draftKey: draft.draftKey, title: MARK, letter: `${draft.letter}\n\n${MARK}`, pin: "2580", confirm: true, durationSec: 150 });
    assert.equal(saved.status, 200);
    const sample = await (await post("/api/draft", { lang: "en", history: [{ role: "user", content: "x" }], sample: true })).json();
    assert.match(sample.letter, /Stop waiting for the perfect time/, "tour uses the built-in sample letter");

    // auth
    assert.match(await (await fetch(B + "/admin?lang=zh")).text(), /主办方登录/, "login page first");
    assert.equal((await fetch(B + "/admin/export.xlsx")).status, 401, "export needs the PIN");
    const wrong = await fetch(B + "/admin/login", { method: "POST", body: new URLSearchParams({ pin: "0000", lang: "zh" }), redirect: "manual" });
    assert.match(wrong.headers.get("location")!, /e=wrong/);
    // 5 wrong PINs from one client lock that client only, not the organiser elsewhere
    const tryPin = (pin: string, ip: string) => fetch(B + "/admin/login", { method: "POST", headers: { "cf-connecting-ip": ip }, body: new URLSearchParams({ pin, lang: "zh" }), redirect: "manual" });
    for (let k = 0; k < 5; k++) await tryPin("1111", "203.0.113.9");
    assert.match((await tryPin("4321", "203.0.113.9")).headers.get("location")!, /e=locked/, "attacker locked out");
    const ok = await tryPin("4321", "198.51.100.7");
    const cookie = ok.headers.get("set-cookie")!.split(";")[0];
    assert.match(ok.headers.get("set-cookie")!, /HttpOnly/);

    // counts, and no content
    const html = await (await fetch(B + "/admin?lang=zh", { headers: { cookie } })).text();
    assert.ok(html.includes('id="kSealed"') && />1</.test(html.slice(html.indexOf('id="kSealed"'), html.indexOf('id="kAvg"'))), "1 letter sealed");
    assert.ok(html.includes("2:30"), "average time to seal 2:30");
    for (const bad of [MARK, "热干面", "2580", "光谷"]) assert.ok(!html.includes(bad), `dashboard leaks "${bad}"`);
    assert.ok(!/[×÷]/.test(html.replace(/<script[\s\S]*?<\/script>/g, "")), "no formula symbols on the dashboard");

    // xlsx: summary first, per hour, anonymised events last; frozen header; values only; no content
    const x = await fetch(B + "/admin/export.xlsx?lang=en", { headers: { cookie } });
    assert.equal(x.status, 200);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(await x.arrayBuffer()) as never);
    assert.deepEqual(wb.worksheets.map((w) => w.name), ["Summary", "Per hour", "Events (anonymised)"]);
    for (const ws of wb.worksheets) {
      assert.equal((ws.views[0] as { ySplit?: number })?.ySplit, 1, `${ws.name}: header frozen`);
      assert.ok(ws.getRow(1).font?.bold, `${ws.name}: bold header`);
      ws.eachRow((row) =>
        row.eachCell((c) => {
          assert.ok(!c.formula && typeof c.value !== "object" || c.value instanceof Date || c.value === null, `${ws.name} ${c.address}: formula or rich value`);
          const v = String(c.value ?? "");
          for (const bad of [MARK, "热干面", "2580", "光谷"]) assert.ok(!v.includes(bad), `${ws.name} ${c.address} leaks "${bad}"`);
          assert.ok(!/^=/.test(v), `${ws.name} ${c.address}: formula text`);
        }),
      );
    }
    const sum = wb.getWorksheet("Summary")!;
    assert.equal(sum.getRow(3).getCell(2).value, 1, "Summary: letters sealed");

    // logout ends the session
    await fetch(B + "/admin/logout", { method: "POST", headers: { cookie }, body: new URLSearchParams({ lang: "zh" }) });
    assert.equal((await fetch(B + "/admin/export.xlsx", { headers: { cookie } })).status, 401, "session ended");
    // /sop explains numbers in words, no formula symbols
    const sop = await (await fetch(B + "/sop?lang=zh")).text();
    assert.ok(!/[×÷＝]| = /.test(sop.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, "")), "no formula text on /sop");
  } finally {
    s.close();
    delete process.env.CAPSULE_ADMIN_PIN;
  }
});
