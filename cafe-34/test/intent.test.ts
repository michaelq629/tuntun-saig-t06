// Natural-language commands with the model stubbed: 3 Chinese and 2 English sentences, plus the guards.
import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveIntent, type Call, type IntentContext } from "../src/intent.ts";

const facts = { name: "林晓雨", hourlyRateYuan: "32.00", recordedHours: "13:34", payYuan: "434.13", scheduledThisWeek: "12:00", nextShift: "mon 2026-12-21 07:30-11:30 barista", clockedIn: false };
const zh: IntentContext = { lang: "zh", tab: "shifts", facts };
const en: IntentContext = { lang: "en", tab: "clock", facts };

// Stub for the model: answers the way a good model should, so the test checks our plumbing and guards.
const ANSWERS: Record<string, object> = {
  "我这周挣了多少": { action: "pay", reply: "这周已记录 13:34，应发 ¥434.13。" },
  "我想看看这周工资多少": { action: "pay", reply: "这周应发 ¥434.13。" },
  "我下个班几点开始": { action: "nextShift", reply: "下一个班是周一 07:30 到 11:30。" },
  "How much have I made this week?": { action: "pay", reply: "You've earned ¥434.13 this week." },
  "I'm starting work now": { action: "clockIn", reply: "Clocking you in." },
  "can you make the words bigger": { action: "largeText", reply: "Making the text bigger." },
};
const stub: Call = async (messages) => {
  const cmd = JSON.parse(messages[1].content).command as string;
  return JSON.stringify(ANSWERS[cmd] ?? { action: "none", reply: "" });
};

test("3 natural Chinese sentences map to the right action with a checked reply", async () => {
  assert.deepEqual(await resolveIntent("我这周挣了多少", zh, stub), { action: "pay", reply: "这周已记录 13:34，应发 ¥434.13。" });
  assert.deepEqual(await resolveIntent("我想看看这周工资多少", zh, stub), { action: "pay", reply: "这周应发 ¥434.13。" });
  assert.equal((await resolveIntent("我下个班几点开始", zh, stub))?.action, "nextShift");
});

test("2 natural English sentences map to the right action", async () => {
  assert.equal((await resolveIntent("How much have I made this week?", en, stub))?.action, "pay");
  assert.deepEqual(await resolveIntent("I'm starting work now", en, stub), { action: "clockIn", reply: "Clocking you in." });
});

test("the two sentences from the order: 我想看看这周工资多少 -> pay, can you make the words bigger -> largeText", async () => {
  assert.equal((await resolveIntent("我想看看这周工资多少", zh, stub))?.action, "pay");
  assert.equal((await resolveIntent("can you make the words bigger", en, stub))?.action, "largeText");
});

test("a reply with a number we never gave the model is dropped (no made-up numbers)", async () => {
  const liar: Call = async () => JSON.stringify({ action: "pay", reply: "这周应发 ¥999.99。" });
  assert.deepEqual(await resolveIntent("我这周挣了多少", zh, liar), { action: "pay", reply: "" });
});

test("timeouts, errors, bad JSON and unknown actions fall back (null)", async () => {
  assert.equal(await resolveIntent("x", zh, async () => { throw new Error("timeout"); }), null);
  assert.equal(await resolveIntent("x", zh, async () => "not json"), null);
  assert.equal(await resolveIntent("x", zh, async () => JSON.stringify({ action: "deleteEverything", reply: "ok" })), null);
  assert.deepEqual(await resolveIntent("x", zh, async () => '```json\n{"action":"help","reply":"好的"}\n```'), { action: "help", reply: "好的" });
});

test("the prompt carries the actions, language, tab and the person's facts, and no model name", async () => {
  let seen = "";
  await resolveIntent("工资", zh, async (m) => { seen = m.map((x) => x.content).join("\n"); return '{"action":"pay","reply":""}'; });
  for (const s of ["clockIn", "fullSchedule", "Simplified Chinese", "shifts", "434.13", "林晓雨"]) assert.ok(seen.includes(s), s);
  assert.doesNotMatch(seen, /grok/i);
});
