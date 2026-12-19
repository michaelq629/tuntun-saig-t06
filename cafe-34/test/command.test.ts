import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { commandByRules, checkCommand, dateIn, ACTION_EXAMPLES } from "../src/command.ts";

const staff = JSON.parse(readFileSync(new URL("../data/staff.json", import.meta.url), "utf8")).staff;
const TODAY = "2026-12-19";
const dates = ["2026-12-19", "2026-12-20", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27"];

test("action chips map to the right command without the model", () => {
  assert.deepEqual(commandByRules(ACTION_EXAMPLES[0], staff, TODAY), { action: "reassign", fromId: "s03", toId: "s05", date: "2026-12-23", part: "afternoon" });
  assert.deepEqual(commandByRules(ACTION_EXAMPLES[1], staff, TODAY), { action: "decide", staffId: "s03", approve: true, kind: "early" });
  assert.deepEqual(commandByRules(ACTION_EXAMPLES[2], staff, TODAY), { action: "autofill" });
  assert.deepEqual(commandByRules(ACTION_EXAMPLES[3], staff, TODAY), { action: "reassign", fromId: "s03", toId: "s05", date: "2026-12-23", part: "afternoon" });
  assert.deepEqual(commandByRules(ACTION_EXAMPLES[4], staff, TODAY), { action: "decide", staffId: "s03", approve: true, kind: "early" });
  assert.deepEqual(commandByRules(ACTION_EXAMPLES[5], staff, TODAY), { action: "autofill" });
});

test("other phrasings: reject, unavailable, export, nothing", () => {
  assert.deepEqual(commandByRules("拒绝刘雨桐的换班", staff, TODAY), { action: "decide", staffId: "s05", approve: false, kind: "drop" });
  assert.deepEqual(commandByRules("王乐宁下周二不能来", staff, TODAY), { action: "unavailable", staffId: "s03", date: "2026-12-22" });
  assert.deepEqual(commandByRules("导出工资表", staff, TODAY), { action: "export" });
  assert.equal(commandByRules("本周谁有缺卡或迟到", staff, TODAY), null);
  assert.equal(commandByRules("唱首歌", staff, TODAY), null);
});

test("dates: 周X is the coming one, 下周X is next week, 12/23 is literal", () => {
  assert.equal(dateIn("周三", TODAY), "2026-12-23");
  assert.equal(dateIn("周六", TODAY), "2026-12-19");
  assert.equal(dateIn("下周一", TODAY), "2026-12-21");
  assert.equal(dateIn("12/24", TODAY), "2026-12-24");
  assert.equal(dateIn("明天", TODAY), "2026-12-20");
});

test("model output is checked: unknown names, past dates, bad actions and self-swaps are refused", () => {
  assert.ok(checkCommand({ action: "reassign", from: "王乐宁", to: "刘雨桐", date: "2026-12-23" }, staff, dates));
  for (const bad of [
    null, "x", { action: "delete_all" }, { action: "reassign", from: "王乐宁", to: "不存在", date: "2026-12-23" },
    { action: "reassign", from: "王乐宁", to: "王乐宁", date: "2026-12-23" },
    { action: "reassign", from: "王乐宁", to: "刘雨桐", date: "2026-12-16" },
    { action: "decide", who: "王乐宁", approve: "yes" },
    { action: "unavailable", who: "王乐宁", date: "2027-01-01" },
  ]) assert.equal(checkCommand(bad, staff, dates), null, JSON.stringify(bad));
});
