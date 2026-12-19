import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

export const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.md': 'text/markdown; charset=utf-8',
};
const JSON_TYPE = 'application/json; charset=utf-8';
const GZIP_MIN_BYTES = 1024;

export const httpError = (status, message) => Object.assign(new Error(message), { status });

export function send(res, status, body, type = JSON_TYPE) {
  let data = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  const headers = { 'content-type': type, 'cache-control': 'no-store, no-transform' };
  const acceptsGzip = /\bgzip\b/.test(res.req?.headers['accept-encoding'] || '');
  if (data.length > GZIP_MIN_BYTES && acceptsGzip) {
    data = zlib.gzipSync(data, { level: 6 });
    headers['content-encoding'] = 'gzip';
    headers.vary = 'accept-encoding';
  }
  res.writeHead(status, headers);
  res.end(data);
}

export function redirect(res, location, status = 301) {
  res.writeHead(status, { location, 'cache-control': 'no-store, no-transform' });
  res.end();
}

export function readBody(req, limitBytes) {
  return new Promise((resolve, reject) => {
    const parts = [];
    let received = 0;
    req.on('data', (chunk) => {
      received += chunk.length;
      if (received > limitBytes) {
        reject(httpError(413, '请求太大 / request too large'));
        req.destroy();
      } else parts.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(parts)));
    req.on('error', reject);
  });
}

export function serveFile(res, file, cache) {
  fs.stat(file, (statError, stat) => {
    if (statError || !stat.isFile()) return send(res, 404, { error: '未找到 / not found' });
    const stream = fs.createReadStream(file);
    stream.on('open', () => {
      res.writeHead(200, { 'content-type': CONTENT_TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': `${cache}, no-transform` });
      stream.pipe(res);
    });
    stream.on('error', () => (res.headersSent ? res.destroy() : send(res, 404, { error: '未找到 / not found' })));
  });
}

export function readVersion(dir) {
  try {
    return fs.readFileSync(path.join(dir, 'VERSION'), 'utf8').trim();
  } catch {
    return `dev${Date.now().toString(36)}`;
  }
}

export const stampVersion = (text, version) => text
  .replace(/(\b(?:src|href)=")(\/[\w./-]+\.(?:js|css))"/g, `$1$2?v=${version}"`)
  .replace(/(\bfrom\s*|\bimport\(\s*)'(\/[\w./-]+\.js)'/g, `$1'$2?v=${version}'`);

export function resolveInside(base, relative) {
  const full = path.normalize(path.join(base, relative));
  return full.startsWith(base + path.sep) ? full : null;
}
