import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'acorn';

const CHECKED_DIRS = ['lib', 'public', 'scripts', 'tests'];
const CHECKED_FILES = ['server.mjs'];
const CHECKED_EXTRA_DIRS = ['examples'];
const ALLOWED_COMMENT = /^\s*(quirk:|SPDX-License-Identifier:)/;

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const files = [
  ...CHECKED_FILES.map((f) => path.join(root, f)),
  ...[...CHECKED_DIRS, ...CHECKED_EXTRA_DIRS].flatMap((d) => fs.readdirSync(path.join(root, d)).filter((f) => /\.(m?js)$/.test(f)).map((f) => path.join(root, d, f))),
];
const htmlAndCss = fs.readdirSync(path.join(root, 'public')).filter((f) => /\.(html|css)$/.test(f)).map((f) => path.join(root, 'public', f));

const problems = [];
for (const file of files) {
  const comments = [];
  parse(fs.readFileSync(file, 'utf8'), { ecmaVersion: 'latest', sourceType: 'module', allowHashBang: true, onComment: comments, locations: true });
  for (const c of comments) if (!ALLOWED_COMMENT.test(c.value)) problems.push(`${path.relative(root, file)}:${c.loc.start.line} comment not allowed: ${c.value.trim().slice(0, 50)}`);
}
for (const file of htmlAndCss) {
  const text = fs.readFileSync(file, 'utf8');
  const pattern = file.endsWith('.css') ? /\/\*[\s\S]*?\*\//g : /<!--[\s\S]*?-->/g;
  for (const m of text.matchAll(pattern)) problems.push(`${path.relative(root, file)}:${text.slice(0, m.index).split('\n').length} comment not allowed`);
}
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`no-comments check: ${files.length + htmlAndCss.length} files clean`);
