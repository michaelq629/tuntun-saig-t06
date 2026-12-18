// Red lines: respectful, person-first, non-pitying wording in every UI string, and no real staff data.
// Also checks the zh/en voice and typed commands the order names.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DICT } from "../public/i18n.js";
import { parseCommand } from "../public/commands.js";
import { ASSUMPTIONS, SOP } from "../public/content.js";

const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const staffFile = readFileSync(new URL("../data/staff.json", import.meta.url), "utf8");

// Pity, "inspiration", deficit or medical framing. None of it belongs in a work tool.
const BANNED_ZH = ["残废", "残疾人", "残障人", "身残志坚", "可怜", "不幸", "患者", "病人", "坚强", "励志", "克服残疾", "弱势", "照顾", "帮扶", "残缺", "瘸", "瞎", "聋", "哑", "智障", "正常人"];
const BANNED_EN = ["handicap", "the disabled", "disabled people", "suffer", "victim", "wheelchair-bound", "confined to", "brave", "inspiring", "inspirational", "despite", "special needs", "cripple", "afflicted", "invalid", "normal people", "able-bodied"];

const allText = [...Object.values(DICT.zh), ...Object.values(DICT.en), html.replace(/<[^>]+>/g, " "), staffFile, JSON.stringify(ASSUMPTIONS), JSON.stringify(SOP)].join("\n");

test("no pitying, deficit or medical wording in any UI string, the page or the staff data", () => {
  const hits = [...BANNED_ZH, ...BANNED_EN].filter((w) => allText.toLowerCase().includes(w.toLowerCase()));
  assert.deepEqual(hits, []);
});

test("every UI string exists in both Chinese and English", () => {
  assert.deepEqual(Object.keys(DICT.zh).sort(), Object.keys(DICT.en).sort());
});

test("staff data is marked fictional and holds no ID, phone or medical fields", () => {
  const data = JSON.parse(staffFile);
  assert.match(data.note, /fictional/);
  for (const s of data.staff) {
    assert.deepEqual(Object.keys(s).sort(), ["availability", "hourlyRate", "id", "maxWeeklyHours", "name", "prefs", "training"]);
  }
  assert.doesNotMatch(JSON.stringify(data.staff), /\d{17}[\dXx]|1[3-9]\d{9}|diagnos|disabilit|诊断|残疾证/); // no ID numbers, phone numbers or diagnoses
});

test("every documented phrase goes to its own action through the fixed parser (longest match)", async () => {
  const { COMMANDS } = await import("../public/commands.js");
  const wrong: string[] = [];
  let n = 0;
  for (const c of COMMANDS) for (const p of [...c.zh, ...c.en]) { n++; if (parseCommand(p) !== c.action) wrong.push(`${p} -> ${parseCommand(p)} (want ${c.action})`); }
  assert.deepEqual(wrong, []);
  assert.ok(n >= 94, `${n} phrases`);
  // Questions about the next shift never clock anyone in or out; pay phrasings from the chips map to pay.
  for (const q of ["上班吗", "下班吗", "哪天上班", "几点下班", "明天几点上班", "when do i work"]) assert.equal(parseCommand(q), "nextShift", q);
  for (const q of ["我这周挣了多少？", "我赚了多少钱", "How much did I earn this week?", "how much have I made"]) assert.equal(parseCommand(q), "pay", q);
  for (const [q, a] of [["zoom out", "normalText"], ["all shifts", "fullSchedule"], ["看排班", "myShifts"], ["排班", "myShifts"]] as const) assert.equal(parseCommand(q), a, q);
});

test("voice and typed commands from the order, in Chinese and English", () => {
  const cases: [string, string][] = [
    ["查看我的排班", "myShifts"], ["show my shifts", "myShifts"], ["Show my shifts.", "myShifts"],
    ["上班打卡", "clockIn"], ["上班打卡。", "clockIn"], ["clock in", "clockIn"], ["Clock in", "clockIn"],
    ["下班打卡", "clockOut"], ["clock out", "clockOut"],
    ["查看全部排班", "fullSchedule"], ["我的工资", "pay"], ["培训", "training"], ["下一班", "nextShift"],
    ["明天几点上班", "nextShift"], // a question must not clock anyone in
    ["放大字体", "largeText"], ["英文", "english"], ["中文", "chinese"], ["帮助", "help"],
    ["ｃｌｏｃｋ　ｉｎ", "clockIn"], // full-width input from a Chinese keyboard
  ];
  for (const [text, action] of cases) assert.equal(parseCommand(text), action, text);
  assert.equal(parseCommand("唱首歌"), null);
  assert.equal(parseCommand(""), null);
});

test("every schedule rule has a name in Chinese and English", async () => {
  const { RULES } = await import("../src/scheduler.ts");
  const missing = RULES.flatMap((r) => (["zh", "en"] as const).filter((l) => !(DICT[l] as Record<string, string>)[`rule_${r}`]).map((l) => `${l}:rule_${r}`));
  assert.deepEqual(missing, []);
});

test("every error code the server can send has a message in Chinese and English", () => {
  const src = ["../server.ts", "../src/pay.ts"].map((f) => readFileSync(new URL(f, import.meta.url), "utf8")).join("\n");
  const codes = new Set([...src.matchAll(/code: "([a-z_]+)"/g)].map((m) => m[1]));
  for (const m of src.matchAll(/code: ("[a-z_]+"(?: \| "[a-z_]+")+)/g)) for (const c of m[1].matchAll(/"([a-z_]+)"/g)) codes.add(c[1]);
  assert.ok(codes.size >= 10, `found ${codes.size} codes`);
  const missing = [...codes].flatMap((c) => (["zh", "en"] as const).filter((l) => !(DICT[l] as Record<string, string>)[`err_${c}`]).map((l) => `${l}:err_${c}`));
  assert.deepEqual(missing, []);
});

test("assumptions and SOP exist in both languages with the same structure", () => {
  assert.equal(ASSUMPTIONS.zh.length, ASSUMPTIONS.en.length);
  assert.equal(SOP.zh.phases.length, SOP.en.phases.length);
  for (const l of ["zh", "en"] as const) for (const ph of SOP[l].phases) for (const k of ["when", "steps", "cafe", "us", "staff", "deliver", "check"]) assert.ok((ph as Record<string, string>)[k], `${l} ${ph.name} ${k}`);
});

test("no formula text in any UI string or note (rule 15): no ×, ÷, = or − anywhere", () => {
  const strings = [...Object.values(DICT.zh), ...Object.values(DICT.en), JSON.stringify(ASSUMPTIONS)];
  const bad = strings.filter((x) => /[×÷=−]/.test(String(x)));
  assert.deepEqual(bad, []);
});
