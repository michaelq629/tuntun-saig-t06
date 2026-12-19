import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, extname, normalize, sep } from 'node:path';
import { createHash } from 'node:crypto';

export const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.csv': 'text/csv; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.pdf': 'application/pdf',
};

const REWRITE_PATTERN = /(\bfrom\s*["']|\bimport\s*\(\s*["']|<script[^>]*\bsrc=["']|<link[^>]*\bhref=["'])(\/?[\w./-]+\.(?:js|css|svg))(?=["'])/g;

export function contentHash(dir) {
  const hash = createHash('sha256');
  for (const name of readdirSync(dir).sort()) {
    const path = join(dir, name);
    if (statSync(path).isFile()) hash.update(name).update(readFileSync(path));
  }
  return hash.digest('hex').slice(0, 10);
}

export function staticServer(publicDir) {
  const version = contentHash(publicDir);
  const cache = new Map();
  return {
    version,
    lookup(urlPath) {
      const relative = normalize(decodeURIComponent(urlPath === '/' ? '/index.html' : urlPath)).replace(/^[/\\]+/, '');
      const path = join(publicDir, relative);
      if (!path.startsWith(publicDir + sep) || !existsSync(path) || !statSync(path).isFile()) return null;
      if (cache.has(path)) return cache.get(path);
      const extension = extname(path);
      let body = readFileSync(path);
      if (['.html', '.js', '.css'].includes(extension)) body = Buffer.from(body.toString('utf8').replace(REWRITE_PATTERN, (match, prefix, spec) => `${prefix}${spec}?v=${version}`));
      const entry = { body, type: CONTENT_TYPES[extension] ?? 'application/octet-stream', isHtml: extension === '.html' };
      cache.set(path, entry);
      return entry;
    },
  };
}

export function safeChild(dir, name) {
  if (!/^[\w.\-一-鿿]+$/.test(name) || name.startsWith('.')) return null;
  const path = join(dir, name);
  return path.startsWith(dir + sep) && existsSync(path) && statSync(path).isFile() ? path : null;
}
