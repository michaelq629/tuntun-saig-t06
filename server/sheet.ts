import { readFileSync } from "node:fs";

// Renders the Bagong House guest information sheet in English and Chinese (data/bagong-house-rules.md
// and data/bagong-house-rules.zh.md) plus the history sources (data/bagong-facts.md header) as one page:
// /bagong-rules.html. An EN | 中文 switch shows one language at a time; it starts in the language the
// guest picked in the assistant (localStorage "tt-lang"), else ?lang=, else the browser language.
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);

const CTRIP = "https://hotels.ctrip.com/hotels/124576571.html";
function sourceTag(line: string, zh: boolean): string {
  const ctrip = /\[src:ctrip\]/.test(line);
  const part = /\[part\]/.test(line);
  const label = ctrip
    ? part
      ? zh ? "部分来自酒店携程页面，其余为示例" : "Partly from the hotel's Ctrip listing; the rest is a sample"
      : zh ? "来源：酒店携程页面" : "Source: the hotel's Ctrip listing"
    : zh ? "示例，待酒店确认" : "Sample rule, for the hotel to confirm";
  return ctrip ? ` <a class="tag" href="${CTRIP}" target="_blank" rel="noopener">${label}</a>` : ` <span class="tag">${label}</span>`;
}

function section(md: string, zh = false): string {
  const body: string[] = [];
  let open = false;
  const close = () => {
    if (open) body.push("</ul>");
    open = false;
  };
  for (const raw of md.split("\n")) {
    const line = raw.trim();
    if (line.startsWith("# ")) {
      close();
      body.push(`<h1>${esc(line.slice(2))}</h1>`);
    } else if (line.startsWith("## ")) {
      close();
      body.push(`<h2>${esc(line.slice(3))}</h2>`);
    } else if (line.startsWith("- ")) {
      if (!open) body.push("<ul>");
      open = true;
      body.push(`<li>${esc(line.slice(2).replace(/\s*\[(?:rules|part|src:[\w-]+)\]/g, ""))}${sourceTag(line, zh)}</li>`);
    } else if (line) {
      close();
      body.push(`<p class="note">${esc(line.replace(/内容与英文版 \S+ 一一对应。/, ""))}</p>`);
    }
  }
  close();
  return body.join("\n");
}

export function sheetPage(rulesEn: string, rulesZh: string, historyMd: string): string {
  const sources = [...historyMd.matchAll(/\[src:[\w-]+\]\s*=\s*(https?:\/\/[^\s;]+)\s*(?:\(([^)]*)\))?/g)].map((m) => `<li><a href="${esc(m[1] ?? "")}" rel="noopener" target="_blank">${esc(m[2] ?? decodeURIComponent(m[1] ?? ""))}</a></li>`);
  const list = `<ul>${sources.join("")}</ul>`;
  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>巴公房子住客须知 · Bagong House Guest Sheet</title><link rel="icon" href="/tuntun.png">
<style>:root{--bg:#F6F7F9;--ink:#0B1B33;--muted:#5E6B80;--line:#E7EAF0}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 -apple-system,"PingFang SC",system-ui,sans-serif}main{max-width:680px;margin:0 auto;padding:16px 16px 60px}h1{font-size:25px;margin:14px 0 6px}h2{font-size:18px;margin:24px 0 8px}ul{background:#fff;border:1px solid var(--line);border-radius:16px;padding:12px 16px 12px 34px;margin:0}li{margin:6px 0}.note{color:var(--muted);font-size:14px}.tag{display:inline-block;font-size:12px;color:var(--muted);background:var(--bg);border:1px solid var(--line);border-radius:999px;padding:0 8px;margin-left:4px;text-decoration:none}a.tag{color:#2F7BF6}a{color:#2F7BF6}.top{display:flex;justify-content:space-between;align-items:center;gap:12px}.back{font-size:14px;font-weight:600;text-decoration:none}.sw{display:flex;background:#fff;border:1px solid var(--line);border-radius:999px;padding:3px}.sw button{border:0;background:none;font:inherit;font-size:13px;font-weight:700;color:var(--muted);padding:6px 12px;border-radius:999px;cursor:pointer}.sw button.on{background:var(--ink);color:#fff}[data-l]{display:none}[data-l].on{display:block}</style></head>
<body><main>
<div class="top"><a class="back" href="/bagong.html"><span data-l="en">← Guest assistant</span><span data-l="zh">← 住客助手</span></a><div class="sw"><button data-to="en">EN</button><button data-to="zh">中文</button></div></div>
<section data-l="en" lang="en">${section(rulesEn)}
<h2>Sources for the building's history</h2><p class="note">Every history answer cites one or more of these, Chinese sources first. Where they disagree, the assistant says so.</p>${list}</section>
<section data-l="zh" lang="zh-CN">${section(rulesZh, true)}
<h2>这栋楼历史的出处</h2><p class="note">每条历史回答都会标出下面一个或几个出处，中文来源优先；来源说法不一致时，助手会说明。</p>${list}</section>
</main>
<script>
(function(){
  var q=new URLSearchParams(location.search).get("lang"),s=null;
  try{s=localStorage.getItem("tt-lang")}catch(e){}
  var lang=(q||s||(navigator.language||"").slice(0,2))==="zh"?"zh":"en";
  function show(l){lang=l;document.documentElement.lang=l==="zh"?"zh-CN":"en";
    document.querySelectorAll("[data-l]").forEach(function(e){e.classList.toggle("on",e.getAttribute("data-l")===l)});
    document.querySelectorAll("[data-to]").forEach(function(b){b.classList.toggle("on",b.getAttribute("data-to")===l)});
    try{localStorage.setItem("tt-lang",l)}catch(e){}}
  document.querySelectorAll("[data-to]").forEach(function(b){b.onclick=function(){show(b.getAttribute("data-to"))}});
  show(lang);
})();
</script></body></html>`;
}

export function loadSheet(root: URL): string {
  const read = (p: string) => readFileSync(new URL(p, root), "utf8");
  return sheetPage(read("data/bagong-house-rules.md"), read("data/bagong-house-rules.zh.md"), read("data/bagong-facts.md"));
}
