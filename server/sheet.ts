import { readFileSync } from "node:fs";

// Renders the Bagong House guest information sheet (data/bagong-house-rules.md) and the
// list of history sources (data/bagong-facts.md header) as one plain page: /bagong-rules.html.
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);

export function sheetPage(rulesMd: string, historyMd: string): string {
  const body: string[] = [];
  let open = false;
  const close = () => {
    if (open) body.push("</ul>");
    open = false;
  };
  for (const raw of rulesMd.split("\n")) {
    const line = raw.trim();
    if (line.startsWith("# ")) continue;
    if (line.startsWith("## ")) {
      close();
      body.push(`<h2>${esc(line.slice(3))}</h2>`);
    } else if (line.startsWith("- ")) {
      if (!open) body.push("<ul>");
      open = true;
      body.push(`<li>${esc(line.slice(2).replace(/\s*\[rules\]/g, ""))}</li>`);
    } else if (line) {
      close();
      body.push(`<p class="note">${esc(line.replace(/Every bullet below is cited as \[rules\]\.?/, ""))}</p>`);
    }
  }
  close();
  const sources = [...historyMd.matchAll(/\[src:[\w-]+\]\s*=\s*(https?:\/\/[^\s;]+)\s*(?:\(([^)]*)\))?/g)].map((m) => `<li><a href="${esc(m[1] ?? "")}" rel="noopener" target="_blank">${esc(m[2] ?? decodeURIComponent(m[1] ?? ""))}</a></li>`);
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Bagong House Guest Sheet</title><link rel="icon" href="/tuntun.png">
<style>:root{--bg:#F6F7F9;--ink:#0B1B33;--muted:#5E6B80;--line:#E7EAF0}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 -apple-system,"PingFang SC",system-ui,sans-serif}main{max-width:680px;margin:0 auto;padding:20px 16px 60px}h1{font-size:26px;margin:8px 0}h2{font-size:18px;margin:26px 0 8px}ul{background:#fff;border:1px solid var(--line);border-radius:16px;padding:12px 16px 12px 34px;margin:0}li{margin:6px 0}.note{color:var(--muted);font-size:14px}a{color:#2F7BF6}.back{font-size:14px;font-weight:600;text-decoration:none}</style></head>
<body><main><a class="back" href="/bagong.html">← Guest assistant</a><h1>Bagong House guest information sheet<br><small style="font-size:17px;color:var(--muted)">巴公房子住客须知</small></h1>${body.join("\n")}
<h2>Sources for the building's history</h2><p class="note">Every history answer cites one or more of these. Where they disagree, the assistant says so.</p><ul>${sources.join("")}</ul></main></body></html>`;
}

export function loadSheet(root: URL): string {
  return sheetPage(readFileSync(new URL("data/bagong-house-rules.md", root), "utf8"), readFileSync(new URL("data/bagong-facts.md", root), "utf8"));
}
