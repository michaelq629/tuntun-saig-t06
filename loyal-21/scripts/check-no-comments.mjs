import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const ROOTS = ['server.ts', 'lib', 'public', 'scripts', 'test'];
const CODE_FILE = /\.(ts|mjs|js|css)$/;
const files = [];
const walk = (path) => {
  try { for (const name of readdirSync(path)) walk(join(path, name)); } catch { if (CODE_FILE.test(path)) files.push(path); }
};
ROOTS.forEach(walk);

const outsideStrings = (prefix) => {
  const plain = prefix.replace(/\\./g, '');
  return ['"', "'", '`'].every((quote) => plain.split(quote).length % 2 === 1);
};
const problems = [];
for (const file of files) {
  readFileSync(file, 'utf8').split('\n').forEach((line, index) => {
    if (line.includes('quirk:')) return;
    const lineComment = [...line.matchAll(/(^|\s)\/\/ /g)].find((match) => outsideStrings(line.slice(0, match.index)));
    const blockComment = /\/\*/.test(line) && outsideStrings(line.slice(0, line.indexOf('/*')));
    if (lineComment || blockComment) problems.push(`${file}:${index + 1}: ${line.trim().slice(0, 80)}`);
  });
}
for (const file of readdirSync('public').filter((name) => name.endsWith('.html'))) {
  readFileSync(join('public', file), 'utf8').split('\n').forEach((line, index) => {
    if (/<!--(?!DATA-->)/.test(line)) problems.push(`public/${file}:${index + 1}: ${line.trim().slice(0, 80)}`);
  });
}
if (problems.length) {
  console.error(`Comments are not allowed (use a better name, a test, or the README):\n${problems.join('\n')}`);
  process.exit(1);
}
console.log(`no comments: ${files.length} code files checked`);
