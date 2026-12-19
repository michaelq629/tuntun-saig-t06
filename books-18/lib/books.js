import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { simulateDays } from './simulate.js';
import { simulatedWeather } from './weather.js';
import { validateEntry } from './validate.js';
import { addDays, isDay } from './dates.js';
import { emptyBook } from './store.js';

export const MAX_ENTRIES_PER_SAVE = 20;
export const MAX_SAID_CHARS = 300;
export const LLM_CACHE_LIMIT = 500;
const SOURCES = new Set(['voice', 'text', 'manual']);

export class BookError extends Error {
  constructor(status, zh, en, extra = {}) {
    super(en);
    this.status = status;
    this.zh = zh;
    this.en = en;
    this.extra = extra;
  }
}

export function demoBook(today) {
  const book = emptyBook();
  const simThrough = addDays(today, -1);
  const { entries, days } = simulateDays(simThrough);
  return { ...book, entries, days, simThrough };
}

export function refreshDemoBook(book, today) {
  const simThrough = addDays(today, -1);
  if (book.simThrough === simThrough) return false;
  const { entries, days } = simulateDays(simThrough);
  const own = book.entries.filter((e) => e.source !== 'sim' && e.day > simThrough);
  book.entries = [...entries, ...own];
  book.days = { ...days, ...Object.fromEntries(Object.entries(book.days).filter(([day]) => day > simThrough)) };
  book.simThrough = simThrough;
  return true;
}

function toRaw(input) {
  const kind = input?.kind === 'purchase' ? 'purchase' : 'sale';
  const qty = Number(input?.qty);
  const raw = { kind, itemId: String(input?.itemId ?? ''), qty: Number.isFinite(qty) ? qty : null, unit: input?.unit ? String(input.unit) : null, heard: input?.heard ? String(input.heard).slice(0, 40) : null };
  if (kind === 'sale') return { ...raw, spec: input?.specId ? String(input.specId) : null, totalFen: null };
  const amount = Number(input?.amount);
  return { ...raw, spec: null, totalFen: Number.isFinite(amount) ? Math.round(amount) : null };
}

export function checkEntries(inputs) {
  if (!Array.isArray(inputs) || inputs.length === 0) throw new BookError(400, '没有要记的账。', 'Nothing to record.');
  if (inputs.length > MAX_ENTRIES_PER_SAVE) throw new BookError(400, `一次最多记 ${MAX_ENTRIES_PER_SAVE} 条。`, `At most ${MAX_ENTRIES_PER_SAVE} lines at a time.`);
  const checked = inputs.map((input) => validateEntry(toRaw(input)));
  const bad = checked.filter((e) => !e.ok);
  if (bad.length) {
    const first = bad[0].checks.find((c) => c.level === 'error');
    throw new BookError(422, `有 ${bad.length} 条还不能记：${first.zh}`, `${bad.length} line(s) cannot be recorded yet: ${first.en}`, { entries: checked });
  }
  return checked;
}

export function addEntries(book, inputs, { day, said, source, now = Date.now() }) {
  if (!isDay(day)) throw new BookError(400, '日期不对。', 'Invalid date.');
  const checked = checkEntries(inputs);
  if (!book.days[day]) book.days[day] = simulatedWeather(day);
  const saved = checked.map((e) => ({
    id: randomUUID(), day, kind: e.kind, itemId: e.itemId, specId: e.specId, qty: e.qty, unit: e.unit, unitPrice: e.unitPrice, amount: e.amount,
    said: String(said ?? '').slice(0, MAX_SAID_CHARS), heard: e.heard, source: SOURCES.has(source) ? source : 'manual', at: now,
  }));
  book.entries.push(...saved);
  return saved;
}

export function updateEntry(book, id, input) {
  const index = book.entries.findIndex((e) => e.id === id);
  if (index < 0) throw new BookError(404, '找不到这条账。', 'That line was not found.');
  const old = book.entries[index];
  const [checked] = checkEntries([{ ...old, ...input, kind: old.kind }]);
  book.entries[index] = { ...old, itemId: checked.itemId, specId: checked.specId, qty: checked.qty, unit: checked.unit, unitPrice: checked.unitPrice, amount: checked.amount, editedAt: Date.now() };
  return book.entries[index];
}

export function deleteEntry(book, id) {
  const before = book.entries.length;
  book.entries = book.entries.filter((e) => e.id !== id);
  if (book.entries.length === before) throw new BookError(404, '找不到这条账。', 'That line was not found.');
}

export function bookCache(book) {
  return {
    get: (key) => book.llmCache?.[key],
    set: (key, value) => {
      book.llmCache = book.llmCache ?? {};
      book.llmCache[key] = value;
      const keys = Object.keys(book.llmCache);
      if (keys.length > LLM_CACHE_LIMIT) delete book.llmCache[keys[0]];
    },
  };
}

export function sampleCache(seedFile, runtimeFile) {
  const read = (file) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {});
  const memory = { ...read(seedFile), ...read(runtimeFile) };
  return {
    get: (key) => memory[key],
    set: (key, value) => {
      memory[key] = value;
      writeFileSync(runtimeFile, JSON.stringify(memory));
    },
    all: () => memory,
  };
}

export function ownerFirstCache(ownCache, shared) {
  return { get: (key) => ownCache.get(key) ?? shared.get(key), set: (key, value) => ownCache.set(key, value) };
}
