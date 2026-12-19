import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const here = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const raw = fs.readFileSync(process.argv[2], 'utf8');
const b64 = (raw.match(/"payload":\s*"([A-Za-z0-9+/=\s]+)"/) || [])[1];
if (!b64) throw new Error('payload not found');
const files = JSON.parse(zlib.gunzipSync(Buffer.from(b64.replace(/\s+/g, ''), 'base64')).toString('utf8'));
for (const [f, text] of Object.entries(files)) { fs.writeFileSync(path.join(here, f), text); console.log('wrote', f, text.length); }
