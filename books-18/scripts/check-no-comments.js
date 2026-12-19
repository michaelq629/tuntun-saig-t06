import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, extname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SKIP = new Set(['node_modules', 'data', 'eval', 'shots', 'docs']);
const ALLOWED = /^\s*\/\/ quirk:/;
const LOOSE_EQUALITY = new RegExp('[^=!<>]==[^=]|!=[^=]');
const REGEX_CAN_FOLLOW = new Set(['(', ',', '=', ':', '[', '!', '&', '|', '?', '{', '}', ';', '+', '-', '*', '%', '<', '>', '~', '^', '']);

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    if (SKIP.has(name) || name.startsWith('.')) return [];
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return ['.js', '.css', '.html'].includes(extname(name)) ? [path] : [];
  });
}

function jsComments(source) {
  const found = [];
  let i = 0;
  let line = 1;
  let lastSignificant = '';
  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];
    if (ch === '\n') { line += 1; i += 1; continue; }
    if (ch === '/' && next === '/') {
      const end = source.indexOf('\n', i);
      const text = source.slice(i, end < 0 ? undefined : end);
      if (!ALLOWED.test(text)) found.push({ line, text });
      i = end < 0 ? source.length : end;
      continue;
    }
    if (ch === '/' && next === '*') {
      const end = source.indexOf('*/', i + 2);
      found.push({ line, text: source.slice(i, Math.min(i + 60, end + 2)) });
      line += (source.slice(i, end).match(/\n/g) ?? []).length;
      i = end + 2;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      i += 1;
      while (i < source.length && source[i] !== ch) {
        if (source[i] === '\\') i += 1;
        else if (source[i] === '\n') line += 1;
        i += 1;
      }
      i += 1;
      lastSignificant = 'x';
      continue;
    }
    if (ch === '/' && REGEX_CAN_FOLLOW.has(lastSignificant)) {
      i += 1;
      let inClass = false;
      while (i < source.length && (source[i] !== '/' || inClass)) {
        if (source[i] === '\\') i += 1;
        else if (source[i] === '[') inClass = true;
        else if (source[i] === ']') inClass = false;
        i += 1;
      }
      i += 1;
      lastSignificant = 'x';
      continue;
    }
    if (!/\s/.test(ch)) lastSignificant = /[\w$)\]]/.test(ch) ? 'x' : ch;
    i += 1;
  }
  return found;
}

function markupComments(source, ext) {
  const pattern = ext === '.css' ? /\/\*[\s\S]*?\*\//g : /<!--(?!BOOT-->)[\s\S]*?-->/g;
  return [...source.matchAll(pattern)].map((m) => ({ line: source.slice(0, m.index).split('\n').length, text: m[0].slice(0, 60) }));
}

const problems = [];
for (const file of files(ROOT)) {
  const source = readFileSync(file, 'utf8');
  const ext = extname(file);
  const comments = ext === '.js' ? jsComments(source) : markupComments(source, ext);
  for (const c of comments) problems.push(`${relative(ROOT, file)}:${c.line} comment: ${c.text}`);
  if (ext === '.js') {
    source.split('\n').forEach((text, n) => {
      if (LOOSE_EQUALITY.test(text.replace(/(['"`]).*?\1/g, ''))) problems.push(`${relative(ROOT, file)}:${n + 1} use === / !==`);
      if (/console\.(log|debug)\(/.test(text)) problems.push(`${relative(ROOT, file)}:${n + 1} console.log`);
    });
  }
}
if (problems.length) {
  process.stderr.write(`${problems.join('\n')}\n${problems.length} problem(s)\n`);
  process.exit(1);
}
process.stdout.write('lint ok: no comments, strict equality, no console.log\n');
