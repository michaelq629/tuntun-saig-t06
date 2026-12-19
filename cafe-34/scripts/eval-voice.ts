import { readFileSync, writeFileSync } from "node:fs";
import { understand } from "../src/assist.ts";
import { callGrok } from "../src/model.ts";

const { today, cases } = JSON.parse(readFileSync(new URL("../test/fixtures/phrases.json", import.meta.url), "utf8")) as { today: string; cases: { text: string; want: Record<string, unknown> }[] };
const lines: string[] = [];
let modelPass = 0;
let finalPass = 0;
for (const c of cases) {
  const started = Date.now();
  const got = await understand(c.text, { today, myShifts: [] }, callGrok);
  const ok = Object.entries(c.want).every(([k, v]) => (got as Record<string, unknown>)[k] === v);
  if (ok) finalPass++;
  if (ok && got.by === "model") modelPass++;
  lines.push(`${ok ? "PASS" : "FAIL"}  ${got.by.padEnd(5)} ${String(Date.now() - started).padStart(5)} ms  ${c.text}  ->  ${JSON.stringify({ ...got, by: undefined })}`);
}
lines.push("", `today ${today}; ${finalPass}/${cases.length} understood correctly (${modelPass} by the model, ${finalPass - modelPass} by the offline rules after the model missed or failed)`);
console.log(lines.join("\n"));
writeFileSync(new URL("../docs/voice-eval.txt", import.meta.url), `${lines.join("\n")}\n`);
