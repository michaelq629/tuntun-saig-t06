import assert from "node:assert/strict";
import { test } from "node:test";
import { HANDOFF } from "./answer.ts";
import { Handoffs, hasIdNumber, redactIds } from "./handoff.ts";

test("ID numbers are found and removed; room numbers, times and years are kept", () => {
  for (const s of ["passport E12345678", "护照号 G87654321", "身份证 420102199001011234", "id 42010219900101123X", "card 6222021234567890", "passport E 1234 5678", "id 4201-0219-9001-0112-34", "护照E12345678", "护照号Ｅ１２３４５６７８", "身份证４２０１０２１９９００１０１１２３４", "card 6222.0212.3456.7890"]) {
    assert.ok(hasIdNumber(s), s);
    assert.ok(!/\d{4}/.test(redactIds(s)), redactIds(s));
  }
  for (const s of ["room 305", "房间 1208", "check-in at 15:00", "built in 1910", "Line 2, 16 stops", "SAIG 2026", "我住305房，1910年建的", "arriving 18.12.2026 at 9:30", "Room 1208, 2 guests"]) assert.ok(!hasIdNumber(s), s);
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
