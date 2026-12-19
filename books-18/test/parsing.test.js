import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseNumber, findQuantities, findMoney, parseMoneyPhrase, toJin } from '../lib/numbers.js';
import { parseByRules, normalizeText } from '../lib/rules.js';
import { validateEntry, sameEntry } from '../lib/validate.js';
import { extractEntries } from '../lib/extract.js';
import { simulateDays, chineseNumber } from '../lib/simulate.js';

const truthSet = (file) => JSON.parse(readFileSync(new URL(`../eval/${file}`, import.meta.url), 'utf8')).sentences;
const readAll = (text) => parseByRules(text).map(validateEntry);
const matches = (entries, expect) => entries.length === expect.length && expect.every((e) => entries.some((g) => sameEntry(g, e)));

test('Chinese numerals, including colloquial forms, become numbers', () => {
  const cases = { 二十三: 23, 一百二: 120, 两百五: 250, 一千零五: 1005, 十二: 12, 两万三: 23000, 三百零五: 305, 一点五: 1.5, '3.5': 3.5, 十: 10, 一百二十: 120, 九十九: 99, '４０': 40 };
  for (const [text, value] of Object.entries(cases)) assert.equal(parseNumber(text), value, text);
  assert.equal(parseNumber('五一'), null);
});

test('quantities understand 两, 半, 斤 and 公斤', () => {
  const first = (text) => findQuantities(text)[0];
  assert.deepEqual([first('三斤半').qty, first('三斤半').unit], [3.5, '斤']);
  assert.deepEqual([first('三斤二两').qty, first('三斤二两').unit], [3.2, '斤']);
  assert.deepEqual([first('两公斤').qty, first('两公斤').unit], [2, '公斤']);
  assert.deepEqual([first('半斤').qty, first('半斤').unit], [0.5, '斤']);
  assert.deepEqual([first('二两葱').qty, first('二两葱').unit], [2, '两']);
  assert.equal(toJin(2, '公斤'), 4);
  assert.equal(toJin(2, '两'), 0.2);
  assert.equal(toJin(500, '克'), 1);
});

test('money understands 块, 毛 and the 三块一斤 trap', () => {
  const fen = (text) => findMoney(text)[0]?.fen;
  assert.equal(fen('十二块八'), 1280);
  assert.equal(fen('两块五毛'), 250);
  assert.equal(fen('八块八毛八'), 888);
  assert.equal(fen('五毛'), 50);
  assert.equal(fen('三块一斤'), 300);
  assert.equal(fen('十六块一斤'), 1600);
  assert.equal(fen('28元'), 2800);
  assert.equal(parseMoneyPhrase('花了一百四'), 14000);
  assert.equal(parseMoneyPhrase('收了480'), 48000);
  assert.equal(parseMoneyPhrase('一百二'), 12000);
});

test('the rule parser reads every ground-truth sentence exactly (main and held-out sets)', () => {
  for (const sentence of [...truthSet('sentences.json'), ...truthSet('holdout.json')]) {
    assert.ok(matches(readAll(sentence.text), sentence.expect), `${sentence.id} ${sentence.text}`);
  }
});

test('the rule parser reproduces all 30 simulated days from the owner sentences', () => {
  const { entries } = simulateDays('2026-12-18');
  const groups = new Map();
  for (const e of entries) groups.set(`${e.day}|${e.said}`, [...(groups.get(`${e.day}|${e.said}`) ?? []), e]);
  let checked = 0;
  for (const [key, expect] of groups) {
    assert.ok(matches(readAll(key.split('|')[1]), expect), key);
    checked += 1;
  }
  assert.ok(checked > 150);
});

test('common Whisper mishearings are repaired before parsing', () => {
  assert.equal(normalizeText('热干面卖了23万。'), '热干面卖了23碗。');
  assert.equal(normalizeText('今天卖了30万招牌面'), '今天卖了30碗招牌面');
  assert.equal(normalizeText('净了30斤减水面'), '进了30斤碱水面');
  assert.equal(normalizeText('联合买了12斤：4.51斤'), '莲藕买了12斤：4块5一斤');
  assert.equal(normalizeText('偶家卖了二十份鲁蛋三十个'), '藕夹卖了二十份卤蛋三十个');
  assert.equal(normalizeText('进了一万二的货'), '进了一万二的货');
});

test('weighed goods that are not on the menu can only be a purchase, even if heard as 卖', () => {
  const entries = readAll('豆浆卖了40杯,蛋酒卖了25碗,又卖了半斤葱花,3块钱。');
  assert.deepEqual(entries.map((e) => [e.kind, e.itemId, e.qty, e.amount]), [['sale', 'soy-milk', 40, 16000], ['sale', 'egg-wine', 25, 15000], ['purchase', 'scallion', 0.5, 300]]);
  assert.equal(readAll('卤蛋卖了两斤')[0]?.ok ?? false, false);
});

test('sales always use the menu price and flag a missing size', () => {
  const [entry] = readAll('炸酱面卖了十碗');
  assert.equal(entry.specId, 's');
  assert.equal(entry.amount, 16000);
  assert.ok(entry.checks.some((c) => c.level === 'warn'));
  const [spoken] = readAll('炸酱面小碗卖了十碗，收了一百块');
  assert.equal(spoken.amount, 16000);
  assert.ok(spoken.checks.some((c) => c.level === 'warn' && c.zh.includes('按菜单价')));
});

test('impossible entries are refused, odd ones are flagged', () => {
  assert.equal(validateEntry({ kind: 'sale', itemId: 'lu-egg', qty: 2, unit: '斤' }).ok, false);
  assert.equal(validateEntry({ kind: 'sale', itemId: 'yuzi-zhajiang', spec: 's', qty: 5000, unit: '碗' }).ok, false);
  assert.equal(validateEntry({ kind: 'sale', itemId: 'yuzi-zhajiang', spec: 's', qty: 2.5, unit: '碗' }).ok, false);
  assert.equal(validateEntry({ kind: 'sale', itemId: 'crayfish', qty: 2, unit: '碗' }).ok, false);
  assert.equal(validateEntry({ kind: 'purchase', itemId: 'noodle', qty: 30, unit: '斤', totalFen: null }).ok, false);
  const pricey = validateEntry({ kind: 'purchase', itemId: 'noodle', qty: 10, unit: '斤', totalFen: 50000 });
  assert.equal(pricey.ok, true);
  assert.ok(pricey.checks.some((c) => c.level === 'warn'));
  const kilos = validateEntry({ kind: 'purchase', itemId: 'beef', qty: 2, unit: '公斤', totalFen: 16000 });
  assert.deepEqual([kilos.qty, kilos.unit, kilos.unitPrice], [4, '斤', 4000]);
});

test('without the AI the extractor falls back to rules', async () => {
  const result = await extractEntries('热干面卖了二十三碗', { useLlm: false });
  assert.equal(result.method, 'rules');
  assert.equal(result.entries[0].amount, 32200);
});

test('simulated sentences use Chinese numerals the parser can read back', () => {
  for (const n of [1, 10, 11, 20, 52, 100, 105, 120, 250, 1005, 2300]) assert.equal(parseNumber(chineseNumber(n)), n, String(n));
});
