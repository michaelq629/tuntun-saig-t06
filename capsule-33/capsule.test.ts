// Order #33 tests. Offline: no model calls (CAPSULE_OFFLINE path), temp data dir.
// Run: node --test capsule-33/capsule.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bannedIn, highlight, templateLetter, detectLang, type Turn } from "./letter.ts";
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
      const r = await post("/api/save", { draftId: draft.draftId, pin: "2580", confirm });
      assert.equal(r.status, 400, `confirm=${String(confirm)}`);
      assert.equal((await r.json()).error, "confirm_required");
    }
    assert.equal((await post("/api/save", { draftId: draft.draftId, pin: "12", confirm: true })).status, 400, "short PIN refused");
    assert.equal(readdirSync(join(dataDir, "cards")).length, 0, "still nothing on disk");

    const saved = await post("/api/save", { draftId: draft.draftId, pin: "2580", confirm: true, durationSec: 151 });
    assert.equal(saved.status, 200);
    const { id, url } = await saved.json();
    assert.match(id, /^[A-Za-z0-9_-]{22}$/, "128-bit url token");
    const cookie = saved.headers.get("set-cookie")!.split(";")[0];
    assert.match(saved.headers.get("set-cookie")!, /HttpOnly/);
    const stored = JSON.parse(readFileSync(join(dataDir, "cards", `${id}.json`), "utf8"));
    assert.equal(stored.public, false, "private by default");
    assert.ok(!JSON.stringify(stored).includes("Q1"), "the chat transcript is not stored");
    assert.ok(!JSON.stringify(stored).includes("2580"), "the PIN is not stored in clear");
    assert.equal((await post("/api/save", { draftId: draft.draftId, pin: "2580", confirm: true })).status, 410, "a draft can be sealed once");

    // stranger vs owner
    const stranger = await (await fetch(B + url)).text();
    assert.ok(!stranger.includes("武汉光谷"), "stranger cannot read the letter");
    assert.ok(stranger.includes("只有它的主人能看"));
    assert.equal((await fetch(B + url + "/img")).status, 403);
    const ownerRes = await fetch(B + url, { headers: { cookie } });
    assert.equal(ownerRes.headers.get("cache-control"), "private, no-store");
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
    assert.equal((await form("0000")).status, 401);
    const ok = await form("2580");
    assert.equal(ok.status, 303);
    const cookie2 = ok.headers.get("set-cookie")!.split(";")[0];
    assert.ok((await (await fetch(B + url, { headers: { cookie: cookie2 } })).text()).includes("武汉光谷"));
    // 20 wrong guesses in parallel: the lock still holds (at most 5 tries in total before it closes)
    const burst = await Promise.all(Array.from({ length: 20 }, () => form("1111")));
    const tried = burst.filter((r) => r.status === 401).length;
    assert.ok(tried <= 4, `${tried} parallel guesses were checked; the 5th wrong one closes the lock`);
    assert.equal(burst.filter((r) => r.status === 429).length, 20 - tried);
    assert.equal((await form("2580")).status, 429, "even the right PIN waits during the lock");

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
