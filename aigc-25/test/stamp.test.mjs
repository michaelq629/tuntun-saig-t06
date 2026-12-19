import assert from 'node:assert/strict';
import test from 'node:test';
import { readImplicitLabels, writeImplicitLabel } from '../lib/implicit.mjs';
import { labelImage } from '../lib/pipeline.mjs';
import { chooseCorner, stampVisibleLabel } from '../lib/stamp.mjs';
import { photoLike, withText } from './helpers.mjs';

test('the visible label avoids a corner that already has text', () => {
  const placement = chooseCorner({ preferred: 'bottom-right', width: 1000, height: 800, text: 'AI生成', occupied: [{ x: 0.7, y: 0.85, width: 0.28, height: 0.1 }] });
  assert.equal(placement.corner, 'bottom-left');
  assert.equal(placement.geometry.fontSize, 40);
});

for (const format of ['png', 'jpeg', 'webp']) {
  test(`stamping a ${format} keeps an existing metadata label from someone else`, async () => {
    const foreign = (await writeImplicitLabel(await photoLike(format), { contentProducer: '即梦（第三方）', produceId: 'JM-1' })).buffer;
    const stamped = await stampVisibleLabel(foreign, { text: 'AI生成' });
    assert.equal(stamped.stamped, true);
    const info = await readImplicitLabels(stamped.buffer);
    assert.equal(info.standardLabel.ContentProducer, '即梦（第三方）');
    assert.equal(info.format, format);
  });
}

test('end to end: an unlabelled image gets both labels and both read back', async () => {
  const result = await labelImage(await photoLike('jpeg', { width: 900, height: 600 }), { explicit: { enabled: true, text: 'AI生成', corner: 'bottom-right' }, implicit: { enabled: true, contentProducer: '江岸区墨以文化' } });
  assert.equal(result.before.explicit.hasExplicitLabel, false);
  assert.equal(result.after.explicit.hasExplicitLabel, true);
  assert.equal(result.after.explicit.best.position, 'bottom-right');
  assert.equal(result.after.implicit.standardLabel.ContentProducer, '江岸区墨以文化');
});

test('red line: an image that already shows a label is not stamped again', async () => {
  const labelled = await withText(await photoLike('jpeg', { width: 900, height: 600 }), { text: '豆包AI生成', x: 880, y: 585, size: 22, anchor: 'end' });
  const result = await labelImage(labelled, { explicit: { enabled: true }, implicit: { enabled: false } });
  assert.equal(result.explicitStep.reason, 'already-labelled');
  assert.ok(result.buffer.equals(labelled));
});
