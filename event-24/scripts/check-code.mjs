import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CHECKED_DIRS = ['lib', 'public', 'scripts', 'test'];
const NO_CONSOLE_DIRS = ['lib', 'public'];
const ALLOWED_COMMENT = /^\/\/ quirk:/;
const RULES_FILE = 'scripts/check-code.mjs';

function sourceFiles() {
  const fromDirs = CHECKED_DIRS.flatMap((dir) => readdirSync(join(ROOT, dir)).filter((name) => /\.(m?js)$/.test(name)).map((name) => join(dir, name)));
  return ['server.mjs', ...fromDirs];
}

function isRegexStart(previous) {
  return !previous || /[(,=:[!&|?{};+\-*%<>~^]/.test(previous);
}

function findComments(code) {
  const comments = [];
  let quote = null;
  let inRegex = false;
  let inClass = false;
  let previous = '';
  let line = 1;
  for (let index = 0; index < code.length; index += 1) {
    const char = code[index];
    if (char === '\n') line += 1;
    if (quote) {
      if (char === '\\') index += 1;
      else if (char === quote) quote = null;
      continue;
    }
    if (inRegex) {
      if (char === '\\') index += 1;
      else if (char === '[') inClass = true;
      else if (char === ']') inClass = false;
      else if (char === '/' && !inClass) inRegex = false;
      continue;
    }
    if (char === '"' || char === "'" || char === '`') quote = char;
    else if (char === '/' && code[index + 1] === '/') {
      const end = code.indexOf('\n', index);
      const text = code.slice(index, end < 0 ? code.length : end);
      if (!ALLOWED_COMMENT.test(text)) comments.push({ line, text });
      index = end < 0 ? code.length : end - 1;
    } else if (char === '/' && code[index + 1] === '*') {
      comments.push({ line, text: code.slice(index, code.indexOf('*/', index) + 2).split('\n')[0] });
      index = code.indexOf('*/', index) + 1;
    } else if (char === '/' && isRegexStart(previous)) inRegex = true;
    if (!/\s/.test(char)) previous = char;
  }
  return comments;
}

const problems = [];
for (const file of sourceFiles()) {
  const code = readFileSync(join(ROOT, file), 'utf8');
  for (const comment of findComments(code)) problems.push(`${file}:${comment.line} comment not allowed: ${comment.text.slice(0, 60)}`);
  if (file === RULES_FILE) continue;
  code.split('\n').forEach((text, index) => {
    if (NO_CONSOLE_DIRS.some((dir) => file.startsWith(`${dir}/`)) && /\bconsole\.\w+\(/.test(text)) problems.push(`${file}:${index + 1} console call`);
    if (/\b(TODO|FIXME|XXX)\b|\bdebugger\b/.test(text)) problems.push(`${file}:${index + 1} leftover marker`);
    if (/catch\s*(\(\w*\))?\s*\{\s*\}/.test(text)) problems.push(`${file}:${index + 1} empty catch`);
    if (/[^=!]==[^=]|!=[^=]/.test(text.replace(/(['"`]).*?\1/g, ''))) problems.push(`${file}:${index + 1} use === / !==`);
  });
}

if (problems.length) {
  process.stderr.write(`${problems.join('\n')}\n${problems.length} problem(s)\n`);
  process.exit(1);
}
process.stdout.write(`checked ${sourceFiles().length} files: no comments, no console in lib/public, no empty catch, strict equality\n`);
