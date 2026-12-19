import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { understandByRules, understand, checkModelAnswer, modelPrompt, type ModelCall } from "../src/assist.ts";

const { today, cases } = JSON.parse(readFileSync(new URL("./fixtures/phrases.json", import.meta.url), "utf8")) as { today: string; cases: { text: string; want: Record<string, unknown> }[] };
const matches = (got: Record<string, unknown>, want: Record<string, unknown>) => Object.entries(want).every(([k, v]) => got[k] === v);

test(`the offline rules understand all ${cases.length} natural phrasings (zh and en) without the model`, () => {
  const wrong = cases.filter((c) => !matches(understandByRules(c.text, today) as unknown as Record<string, unknown>, c.want)).map((c) => `${c.text} -> ${JSON.stringify(understandByRules(c.text, today))}`);
  assert.ok(cases.length >= 20);
  assert.deepEqual(wrong, []);
});

test("a weekday without 这周/下周 means the next one on or after today", () => {
  assert.equal(understandByRules("周六换个班", today).date, "2026-12-19");
  assert.equal(understandByRules("周五换个班", today).date, "2026-12-25");
  assert.equal(understandByRules("这周五换个班", today).date, "2026-12-18");
});

test("the model's answer is checked: unknown intents, made-up dates and bad times are dropped", () => {
  assert.equal(checkModelAnswer('{"intent":"fire_everyone"}', today), null);
  assert.equal(checkModelAnswer("not json", today), null);
  const far = checkModelAnswer('{"intent":"drop","date":"2027-03-01"}', today)!;
  assert.equal(far.date, undefined);
  const past = checkModelAnswer('{"intent":"drop","date":"2026-12-01"}', today)!;
  assert.equal(past.date, undefined);
  const bad = checkModelAnswer('{"intent":"early","leaveAt":"25:99","minutes":9999}', today)!;
  assert.deepEqual(bad, { intent: "early", date: today, minutes: 60 });
  assert.equal(checkModelAnswer('{"intent":"more","count":40}', today)!.count, 5);
});

test("the model never sees pay rates or hours: the prompt carries only the sentence, the calendar and shift times", () => {
  const [system, user] = modelPrompt("帮我换个班", { today, myShifts: [{ date: "2026-12-23", start: "14:00", end: "18:00" }] });
  assert.match(system.content, /2026-12-23 next wed/);
  assert.doesNotMatch(system.content + user.content, /¥|yuan|rate|pay rate|hourlyRate/);
});

test("model failure, timeout or a 'none' answer falls back to the rules, so a request is never lost", async () => {
  const boom: ModelCall = async () => { throw new Error("timeout"); };
  const nothing: ModelCall = async () => '{"intent":"none"}';
  const r1 = await understand("我下周三下午有课，帮我换个班", { today, myShifts: [] }, boom);
  const r2 = await understand("我下周三下午有课，帮我换个班", { today, myShifts: [] }, nothing);
  const r3 = await understand("我下周三下午有课，帮我换个班", { today, myShifts: [] }, null);
  for (const r of [r1, r2, r3]) assert.deepEqual([r.intent, r.date, r.part, r.by], ["drop", "2026-12-23", "afternoon", "rules"]);
  const ok: ModelCall = async () => '{"intent":"leave","date":"2026-12-25"}';
  assert.equal((await understand("下周五家里有事", { today, myShifts: [] }, ok)).by, "model");
});

test("dates are worked out by code: when the model gets 'tomorrow' wrong, the calendar date from the rules wins", async () => {
  const wrongDay: ModelCall = async () => '{"intent":"leave","date":"2026-12-21"}';
  const r = await understand("明天我来不了，能找人替我吗", { today, myShifts: [] }, wrongDay);
  assert.deepEqual([r.intent, r.date, r.by], ["drop", "2026-12-20", "model"]);
});
