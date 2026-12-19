// 演示视频托管：GET /dl/<文件>，从本目录的 dl/ 读取（视频不进仓库）。
// 支持 Range 请求，iPhone Safari 播放 mp4 需要它；Cache-Control 让 Cloudflare 缓存。
import { createReadStream, existsSync, statSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";

const TYPES: Record<string, string> = { html: "text/html; charset=utf-8", mp4: "video/mp4", jpg: "image/jpeg", png: "image/png", vtt: "text/vtt; charset=utf-8" };

/** Returns false when the file isn't ours to serve (caller then 404s). */
export function serveDl(req: IncomingMessage, res: ServerResponse, dir: string, name: string): boolean {
  const m = /^[A-Za-z0-9][A-Za-z0-9._-]*\.(html|mp4|jpg|png|vtt)$/.exec(name);
  if (!m) return false;
  const path = join(dir, name);
  if (!existsSync(path)) return false;
  const size = statSync(path).size;
  const head = req.method === "HEAD";
  const base = { "Content-Type": TYPES[m[1]], "Cache-Control": "public, max-age=3600", "Accept-Ranges": "bytes" };
  const r = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ""));
  if (r && (r[1] || r[2])) {
    const start = r[1] ? Number(r[1]) : Math.max(0, size - Number(r[2]));
    const end = r[1] && r[2] ? Math.min(Number(r[2]), size - 1) : size - 1;
    if (start > end || start >= size) {
      res.writeHead(416, { "Content-Range": `bytes */${size}` });
      res.end();
      return true;
    }
    res.writeHead(206, { ...base, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": end - start + 1 });
    if (head) res.end();
    else createReadStream(path, { start, end }).pipe(res);
    return true;
  }
  res.writeHead(200, { ...base, "Content-Length": size });
  if (head) res.end();
  else createReadStream(path).pipe(res);
  return true;
}
