// 悬停算式的测试：把报告里每个算式重新算一遍，核对每一步的等号和取整，并核对算式的结果等于显示的数字
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { renderReport } from "./render.ts";
import type { Report } from "./report.ts";
import { SAMPLES } from "./samples/companies.ts";

const here = dirname(fileURLToPath(import.meta.url));
const unesc = (s: string) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const nums = (s: string) => [...s.replace(/,/g, "").matchAll(/\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));

// 一行算式 → 逐步核对，返回最后的结果
function checkLine(line: string): number {
  const math = line
    .replace(/（[^）]*）/g, "") // 全角括号里是说明文字
    .replace(/,/g, "")
    .replace(/[^0-9.×÷+()=→ ]/g, " ");
  const parts = math.split(/([=→])/);
  let prev: number | null = null;
  let value = NaN;
  for (let i = 0; i < parts.length; i += 2) {
    const expr = parts[i]!.trim();
    const sep = i > 0 ? parts[i - 1] : null;
    assert.ok(expr, `empty step in: ${line}`);
    assert.match(expr, /^[0-9.×÷+() ]+$/, `bad step "${expr}" in: ${line}`);
    value = Function(`return (${expr.replace(/×/g, "*").replace(/÷/g, "/")})`)() as number;
    assert.ok(Number.isFinite(value), `not a number: ${expr}`);
    if (sep === "=") assert.ok(Math.abs(value - prev!) <= Math.max(0.011, Math.abs(value) * 0.002), `${prev} ≠ ${value} in: ${line}`);
    if (sep === "→") {
      const first = nums(expr)[0]!;
      const ok = [1, 100, 500, 1000].some((s) => Math.round(prev! / s) * s === first) || Math.ceil(prev!) === first || (prev! < 1 && first === 1);
      assert.ok(ok, `${prev} → ${first} is not a rounding, in: ${line}`);
    }
    prev = value;
  }
  return value;
}

function checkReport(r: Report, label: string): { count: number; examples: string[] } {
  const html = renderReport(r);
  const re = /<span class="calc" tabindex="0" aria-describedby="(calc\d+)">([^<]*)<\/span><span class="calc-src" id="\1" hidden>([^<]*)<\/span>/g;
  let count = 0;
  const examples: string[] = [];
  for (const m of html.matchAll(re)) {
    count++;
    const shown = [...new Set(nums(m[2]!))].sort((a, b) => a - b);
    const lines = unesc(m[3]!).split("\n");
    const ends = [...new Set(lines.map(checkLine))].sort((a, b) => a - b);
    assert.deepEqual(ends, shown, `${label}: tooltip for "${m[2]}" ends at ${ends} but shows ${shown}`);
    examples.push(`${m[2]} ⇒ ${unesc(m[3]!)}`);
  }
  // 每个 .calc 都有对应的算式，id 不重复
  assert.equal((html.match(/class="calc"/g) ?? []).length, count, `${label}: a .calc span without a matching formula`);
  const ids = [...html.matchAll(/id="(calc\d+)"/g)].map((x) => x[1]);
  assert.equal(new Set(ids).size, ids.length, `${label}: duplicate tooltip ids`);
  return { count, examples };
}

test("every sample report's hover formulas re-evaluate to the numbers shown", () => {
  for (const s of SAMPLES) {
    const file = resolve(here, "samples", `${s.slug}.json`);
    const r = JSON.parse(readFileSync(file, "utf8")) as Report;
    const { count } = checkReport(r, s.slug);
    // 每个智能体至少：开发费用（价格卡、合计行、汇总表）、工期（价格卡、汇总表）、每月合计（价格卡、合计行、汇总表），加上人天单价和3个的合计
    const diy = r.agents.filter((a) => a.scope.platform === "diy").length;
    assert.ok(count >= 3 * 8 - diy * 3 + 2, `${s.slug}: only ${count} tooltips`);
  }
});

test("stored customer reports still render and their formulas check out", () => {
  const dir = resolve(here, "../../data/checkup-reports");
  if (!existsSync(dir)) return;
  let reports = 0;
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".json"))) {
    const r = JSON.parse(readFileSync(resolve(dir, f), "utf8")) as Report;
    // 最早一批报告的开发明细没有 info 字段，改价格表之前就已经打不开，和算式无关，跳过
    if (!Array.isArray(r.agents) || !r.agents.length || r.agents.some((a) => a.estimate.lines.some((l) => !l.info))) continue;
    checkReport(r, f);
    reports++;
  }
  assert.ok(reports > 0);
});

test("a formula that does not match the number shown is not displayed", async () => {
  const { tipper } = await import("./render.ts");
  const tip = tipper();
  assert.equal(tip("100元", { lines: ["低值：50 + 50 = 100"], ends: [100, 100] }, [100, 100]).includes('class="calc"'), true);
  assert.equal(tip("120元", { lines: ["低值：50 + 50 = 100"], ends: [100, 100] }, [120, 120]), "120元");
  assert.equal(tip("120元", null, [120, 120]), "120元");
});
