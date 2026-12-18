// Runs the sample companies through the full check-up and saves JSON, HTML and PDF reports.
// Usage: node --import tsx checkup/make-samples.ts [slug ...]
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { closePdf, toPdf } from "./pdf.ts";
import { renderReport } from "./render.ts";
import { checkUp } from "./report.ts";
import { SAMPLES } from "./samples/companies.ts";

const out = resolve(dirname(fileURLToPath(import.meta.url)), "samples");
mkdirSync(out, { recursive: true });
const wanted = process.argv.slice(2);

for (const s of SAMPLES.filter((x) => !wanted.length || wanted.includes(x.slug))) {
  const started = Date.now();
  const report = await checkUp(s.answers, s.lang, new Date(started - 9 * 60_000).toISOString()); // a 9-minute interview before the report
  const html = renderReport(report);
  const pdf = await toPdf(html);
  writeFileSync(resolve(out, `${s.slug}.json`), JSON.stringify(report, null, 2));
  writeFileSync(resolve(out, `${s.slug}.html`), html);
  writeFileSync(resolve(out, `${s.slug}.pdf`), pdf);
  console.log(
    `${s.slug}: ${report.meta.model} ${(report.meta.ms / 1000).toFixed(1)}s, ${report.meta.tokensIn}+${report.meta.tokensOut} tokens, ` +
      `agents: ${report.agents.map((a) => `${a.name} [${a.estimate.build.join("-")} yuan, ${a.estimate.weeks.join("-")} wk]`).join(" | ")}, ` +
      `red-line drops: ${report.meta.dropped.length}, pdf ${pdf.length} bytes`,
  );
  for (const d of report.meta.dropped) console.log(`   dropped: ${d}`);
}
await closePdf();
