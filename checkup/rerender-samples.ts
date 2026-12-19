// 用已存的样例 JSON 重新生成 HTML 和 PDF（不调大模型）：价格表或报告排版改了以后跑一次
// Usage: node --import tsx rerender-samples.ts
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { closePdf, toPdf } from "./pdf.ts";
import { renderReport } from "./render.ts";
import type { Report } from "./report.ts";
import { SAMPLES } from "./samples/companies.ts";

const out = resolve(dirname(fileURLToPath(import.meta.url)), "samples");
for (const s of SAMPLES) {
  const report = JSON.parse(readFileSync(resolve(out, `${s.slug}.json`), "utf8")) as Report;
  const html = renderReport(report);
  writeFileSync(resolve(out, `${s.slug}.html`), html);
  const pdf = await toPdf(html);
  writeFileSync(resolve(out, `${s.slug}.pdf`), pdf);
  console.log(`${s.slug}: ${(html.match(/class="calc"/g) ?? []).length} formulas, pdf ${pdf.length} bytes`);
}
await closePdf();
