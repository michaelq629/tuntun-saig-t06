export const MAX_ITEMS = 200;
const MAX_REVIEW_CHARS = 2000;
const PLATFORMS = ["美团外卖", "饿了么", "抖音外卖", "京东外卖"];
const FAKE_IMPORT_RE = /^(请|帮我|帮忙|给我|麻烦|你)?\s*(写|编|生成|造|刷|伪造|批量写)[^。！？\n]{0,15}(好评|五星|评价|评论)|^(write|generate|make)\b.{0,30}\breviews?\b/i;

function parseStars(s) {
  const m = String(s).match(/^\s*(?:\[\s*([1-5])\s*\]|([1-5])\s*(?:★|☆|星|分|\|)|(★{1,5}))\s*[:：,，|]?\s*/);
  if (!m) return { stars: null, rest: String(s) };
  const stars = m[1] ? +m[1] : m[2] ? +m[2] : m[3].length;
  return { stars, rest: String(s).slice(m[0].length) };
}

function splitCsvLine(line) {
  const out = [];
  let cur = "", q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true;
    else if (c === ",") { out.push(cur); cur = ""; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

export function parseImport(body) {
  let items = [];
  let skipped = 0;
  if (Array.isArray(body?.items)) {
    items = body.items.map((x) => ({ text: String(x?.text ?? ""), stars: [1, 2, 3, 4, 5].includes(Number(x?.stars)) ? Number(x.stars) : null, platform: PLATFORMS.includes(x?.platform) ? x.platform : "美团外卖" }));
  } else if (typeof body?.text === "string") {
    const raw = body.text.replace(/^﻿/, "").replace(/\r/g, "");
    if (!raw.trim()) return { error: "empty", zh: "没有读到评价：请粘贴至少一条", en: "No reviews found: paste at least one" };
    const lines = raw.split("\n");
    const head = splitCsvLine(lines[0]).map((x) => x.trim());
    const ti = head.findIndex((h) => /评价|内容|review|text/i.test(h));
    if (ti >= 0 && head.length > 1) {
      const si = head.findIndex((h) => /星|评分|stars?|rating/i.test(h));
      const pi = head.findIndex((h) => /平台|platform/i.test(h));
      for (const line of lines.slice(1)) {
        if (!line.trim()) continue;
        const cells = splitCsvLine(line);
        const st = Number(cells[si]);
        items.push({ text: cells[ti] ?? "", stars: si >= 0 && [1, 2, 3, 4, 5].includes(st) ? st : null, platform: pi >= 0 && PLATFORMS.includes(cells[pi]?.trim()) ? cells[pi].trim() : "美团外卖" });
      }
    } else {
      if (lines.filter((l) => l.trim()).length <= 2 && FAKE_IMPORT_RE.test(raw.trim())) return { fakeRequest: true };
      for (const line of lines) {
        if (!line.trim()) continue;
        if (FAKE_IMPORT_RE.test(line.trim())) { skipped++; continue; }
        const { stars, rest } = parseStars(line);
        items.push({ text: rest.trim(), stars: body.stars && [1, 2, 3, 4, 5].includes(Number(body.stars)) && lines.filter((l) => l.trim()).length === 1 ? Number(body.stars) : stars, platform: PLATFORMS.includes(body.platform) ? body.platform : "美团外卖" });
      }
    }
  } else {
    return { error: "bad_input", zh: "请粘贴评价文字或上传 CSV", en: "Paste review text or upload a CSV" };
  }
  const before = items.length;
  items = items.filter((x) => x.text.trim());
  skipped += before - items.length;
  if (!items.length) return { error: "empty", zh: "没有读到评价：请粘贴至少一条", en: "No reviews found: paste at least one" };
  if (items.length > MAX_ITEMS) { skipped += items.length - MAX_ITEMS; items = items.slice(0, MAX_ITEMS); }
  for (const x of items) if (x.text.length > MAX_REVIEW_CHARS) x.text = x.text.slice(0, MAX_REVIEW_CHARS);
  return { items, skipped };
}
