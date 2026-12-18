import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { Tokenizer } from '../lib/tokenizer.mjs';
import { splitParts } from '../lib/rank.mjs';
import { zip } from '../lib/export.mjs';
import { resample, squareBox } from '../lib/image.mjs';

const vocab = new URL('../models/vocab.txt', import.meta.url).pathname;

test('tokenizer: one token per Chinese character, [CLS] … [SEP]', { skip: !fs.existsSync(vocab) }, () => {
  const t = new Tokenizer(vocab);
  const ids = t.encode('穿红外套的人');
  assert.equal(ids.length, 8);
  assert.equal(ids[0], 101); assert.equal(ids.at(-1), 102);
  assert.deepEqual(t.basic('T恤 ABC'), ['t', '恤', 'abc']);
  assert.ok(t.encode('很'.repeat(100)).length === 52, 'truncated to the 52-token context');
});

test('description is split into parts that share the subject', () => {
  assert.deepEqual(splitParts('穿红外套、背黑色双肩包的人'), ['穿红外套的人', '背黑色双肩包的人']);
  assert.deepEqual(splitParts('穿绿色外套、黑色裤子的男子'), ['穿绿色外套的男子', '黑色裤子的男子']);
  assert.deepEqual(splitParts('推婴儿车的人'), []);
});

test('zip is valid (CRC checked by Python zipfile) and keeps UTF-8 names', () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'zip09-')), 'a.zip');
  fs.writeFileSync(f, zip([{ name: '原图/01.txt', data: Buffer.from('hello') }, { name: '结果清单.csv', data: Buffer.from('a,b') }]));
  const out = execFileSync('python3', ['-I', '-c', 'import sys,zipfile,json; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; print(json.dumps([z.namelist(), z.read(z.namelist()[0]).decode(), z.infolist()[0].date_time[0]]))', f]).toString();
  const [names, first, year] = JSON.parse(out);
  assert.deepEqual(names, ['原图/01.txt', '结果清单.csv']); assert.equal(first, 'hello'); assert.ok(year >= 2025);
});

test('resample averages when shrinking and pads outside the image', () => {
  const src = { w: 4, h: 2, rgba: new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255, 0, 0, 0, 255, 255, 255, 255, 255, 0, 0, 0, 255, 255, 255, 255, 255, 0, 0, 0, 255, 255, 255, 255, 255]) };
  const out = resample(src, [0, 0, 4, 2], 2, 1);
  assert.ok(Math.abs(out.rgba[0] - 127.5) <= 1, 'average of black and white');
  const pad = resample(src, [-4, 0, 4, 2], 1, 1, [9, 9, 9]);
  assert.equal(pad.rgba[0], 9);
  assert.deepEqual(squareBox([10, 0, 20, 100], 0), [-30, 0, 100, 100]);
});
