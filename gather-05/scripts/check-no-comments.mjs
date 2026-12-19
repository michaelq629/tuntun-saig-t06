import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCANNED_DIRS = ['lib', 'public', 'scripts', 'tests'];
const SCANNED_FILES = ['server.mjs'];
const ALLOWED_TAG = 'quirk:';
const REGEX_CAN_FOLLOW = new Set([...'(,=:[!&|?{};+-*%<>~^']);
const REGEX_KEYWORDS = /(?:^|[^\w$])(?:return|typeof|case|do|else|in|of|new|delete|void|throw|yield|await)$/;

function findComments(source) {
  const found = [];
  let i = 0;
  let line = 1;
  let lastSignificant = '';
  const templateDepth = [];
  const advance = (n = 1) => {
    for (let k = 0; k < n; k++) if (source[i++] === '\n') line++;
  };
  while (i < source.length) {
    const c = source[i];
    const next = source[i + 1];
    if (c === '/' && next === '/') {
      const end = source.indexOf('\n', i);
      const text = source.slice(i + 2, end < 0 ? source.length : end).trim();
      if (!text.startsWith(ALLOWED_TAG)) found.push({ line, text });
      advance((end < 0 ? source.length : end) - i);
      continue;
    }
    if (c === '/' && next === '*') {
      const end = source.indexOf('*/', i + 2);
      found.push({ line, text: source.slice(i + 2, end < 0 ? source.length : end).trim().slice(0, 60) });
      advance((end < 0 ? source.length : end + 2) - i);
      continue;
    }
    if (c === '\'' || c === '"') {
      advance();
      while (i < source.length && source[i] !== c) advance(source[i] === '\\' ? 2 : 1);
      advance();
      lastSignificant = c;
      continue;
    }
    if (c === '`' || (c === '}' && templateDepth.at(-1) === 0)) {
      if (c === '}') templateDepth.pop();
      advance();
      while (i < source.length && source[i] !== '`' && !(source[i] === '$' && source[i + 1] === '{')) advance(source[i] === '\\' ? 2 : 1);
      if (source[i] === '$') {
        templateDepth.push(0);
        advance(2);
      } else advance();
      lastSignificant = '`';
      continue;
    }
    if (c === '{' && templateDepth.length) templateDepth[templateDepth.length - 1]++;
    if (c === '}' && templateDepth.length) templateDepth[templateDepth.length - 1]--;
    if (c === '/') {
      const before = source.slice(Math.max(0, i - 12), i).trimEnd();
      const isRegex = !lastSignificant || REGEX_CAN_FOLLOW.has(lastSignificant) || REGEX_KEYWORDS.test(before);
      if (isRegex) {
        advance();
        let inClass = false;
        while (i < source.length && (source[i] !== '/' || inClass)) {
          if (source[i] === '[') inClass = true;
          if (source[i] === ']') inClass = false;
          advance(source[i] === '\\' ? 2 : 1);
        }
        advance();
        lastSignificant = 'regex';
        continue;
      }
    }
    if (!/\s/.test(c)) lastSignificant = c;
    advance();
  }
  return found;
}

function scriptFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return scriptFiles(full);
    return /\.(m?js)$/.test(entry.name) ? [full] : [];
  });
}

const files = [...SCANNED_DIRS.flatMap((d) => scriptFiles(path.join(ROOT, d))), ...SCANNED_FILES.map((f) => path.join(ROOT, f))];
let problems = 0;
for (const file of files) {
  for (const { line, text } of findComments(fs.readFileSync(file, 'utf8'))) {
    problems++;
    console.log(`${path.relative(ROOT, file)}:${line}  注释 / comment: ${text}`);
  }
}
console.log(problems ? `\n${problems} 处注释（只允许 // ${ALLOWED_TAG}）/ comments found` : `${files.length} 个文件，无注释 / no comments in ${files.length} files`);
process.exit(problems ? 1 : 0);
