import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const FOLDERS = ['lib', 'public', 'scripts', 'test'];
const ALLOWED = /\/\/ quirk:/;
const COMMENT_PATTERNS = [/(^|[^:'"`\\])\/\/(?!\/)/, /\/\*/, /<!--/];

function stripStrings(line) {
  return line.replace(/(['"`])(?:\\.|(?!\1).)*\1/g, '""').replace(/\/(?![*/])(?:\\.|\[[^\]]*\]|[^/\n])+\/[gimsuy]*/g, '/x/');
}

const files = [path.join(ROOT, 'server.mjs')];
for (const folder of FOLDERS) {
  for (const entry of await fs.readdir(path.join(ROOT, folder))) {
    if (/\.(mjs|js|cjs|css|html)$/.test(entry)) {
      files.push(path.join(ROOT, folder, entry));
    }
  }
}
const findings = [];
for (const file of files) {
  const lines = (await fs.readFile(file, 'utf8')).split('\n');
  lines.forEach((line, index) => {
    const code = stripStrings(line).replace(/https?:\/\/\S+/g, '');
    if (!ALLOWED.test(line) && COMMENT_PATTERNS.some((pattern) => pattern.test(code))) {
      findings.push(`${path.relative(ROOT, file)}:${index + 1}: ${line.trim().slice(0, 100)}`);
    }
  });
}
if (findings.length > 0) {
  process.stderr.write(`Comments are not allowed (see README):\n${findings.join('\n')}\n`);
  process.exit(1);
}
process.stdout.write(`No comments in ${files.length} files.\n`);
