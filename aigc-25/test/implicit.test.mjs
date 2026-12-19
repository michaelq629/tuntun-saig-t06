import assert from 'node:assert/strict';
import test from 'node:test';
import sharp from 'sharp';
import { encodePngInternationalText, readPngChunks, writePngChunks } from '../lib/containers.mjs';
import { readImplicitLabels, STANDARD_FIELDS, writeImplicitLabel } from '../lib/implicit.mjs';
import { photoLike } from './helpers.mjs';

const REQUEST = { contentProducer: '江岸区墨以文化', produceId: 'MY-TEST-001', contentPropagator: '墨以公众号', propagateId: 'WX-01', label: '1' };

for (const format of ['png', 'jpeg', 'webp']) {
  test(`rubric 25: ${format} label written can be read back field by field`, async () => {
    const original = await photoLike(format);
    const written = await writeImplicitLabel(original, REQUEST);
    const readBack = await readImplicitLabels(written.buffer);
    assert.equal(readBack.hasStandardLabel, true);
    assert.equal(readBack.standardLabel.ContentProducer, '江岸区墨以文化');
    assert.equal(readBack.standardLabel.ProduceID, 'MY-TEST-001');
    assert.equal(readBack.standardLabel.ContentPropagator, '墨以公众号');
    assert.equal(readBack.standardLabel.PropagateID, 'WX-01');
    assert.equal(readBack.standardLabel.Label, '1');
    assert.deepEqual(Object.keys(readBack.standardLabel), STANDARD_FIELDS);
    assert.ok(readBack.signals.some((signal) => signal.key === 'iptc-digital-source'));
  });

  test(`rubric 25: ${format} label is visible to an independent reader (libvips) and pixels are unchanged`, async () => {
    const original = await photoLike(format);
    const written = await writeImplicitLabel(original, REQUEST);
    const xmp = (await sharp(written.buffer).metadata()).xmp.toString('utf8');
    assert.match(xmp, /TC260:AIGC=/);
    assert.match(xmp, /MY-TEST-001/);
    const before = await sharp(original).raw().toBuffer();
    const after = await sharp(written.buffer).raw().toBuffer();
    assert.ok(before.equals(after));
    assert.equal(written.pixelsUnchanged, true);
  });
}

test('red line: an existing producer label is kept and only empty propagator fields are filled', async () => {
  const foreign = (await writeImplicitLabel(await photoLike('jpeg'), { contentProducer: '豆包（第三方）', produceId: 'DB-123' })).buffer;
  const relabelled = await writeImplicitLabel(foreign, { contentProducer: '冒充者', produceId: 'FAKE', contentPropagator: '墨以公众号', propagateId: 'WX-9' });
  const readBack = await readImplicitLabels(relabelled.buffer);
  assert.equal(readBack.standardLabel.ContentProducer, '豆包（第三方）');
  assert.equal(readBack.standardLabel.ProduceID, 'DB-123');
  assert.equal(readBack.standardLabel.ContentPropagator, '墨以公众号');
  assert.deepEqual(relabelled.added, ['ContentPropagator', 'PropagateID']);
  const again = await writeImplicitLabel(relabelled.buffer, { contentProducer: 'x', contentPropagator: 'y', propagateId: 'z' });
  assert.equal(again.unchanged, true);
  assert.ok(again.buffer.equals(relabelled.buffer));
});

test('reads a platform-style XMP label written as an element, not an attribute', async () => {
  const json = JSON.stringify({ Label: '1', ContentProducer: '001191110108MA01KP2T5U00000', ProduceID: 'abc', ReservedCode1: '', ContentPropagator: '', PropagateID: '', ReservedCode2: '' }).replace(/"/g, '&quot;');
  const packet = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:TC260="http://www.tc260.org.cn/ns/AIGC/1.0/"><TC260:AIGC>${json}</TC260:AIGC></rdf:Description></rdf:RDF></x:xmpmeta>`;
  const image = await sharp(await photoLike('jpeg')).withXmp(packet).jpeg().toBuffer();
  const readBack = await readImplicitLabels(image);
  assert.equal(readBack.standardLabel.ContentProducer, '001191110108MA01KP2T5U00000');
  const relabelled = await writeImplicitLabel(image, { contentProducer: 'other', contentPropagator: '墨以' });
  assert.equal((await readImplicitLabels(relabelled.buffer)).standardLabel.ContentProducer, '001191110108MA01KP2T5U00000');
});

test('recognises C2PA manifests and Stable Diffusion parameters as other AI hints', async () => {
  const chunks = readPngChunks(await photoLike('png'));
  const withHints = writePngChunks([chunks[0], encodePngInternationalText('parameters', 'a castle, Steps: 20, Sampler: Euler a'), { type: 'caBX', data: Buffer.from('jumbc2pa claim_generator Adobe Firefly trainedAlgorithmicMedia') }, ...chunks.slice(1)]);
  const info = await readImplicitLabels(withHints);
  assert.equal(info.hasStandardLabel, false);
  assert.equal(info.hasImplicitLabel, true);
  assert.deepEqual(info.signals.map((signal) => signal.key).sort(), ['c2pa-manifest', 'generator-parameters']);
  const written = await writeImplicitLabel(withHints, REQUEST);
  const after = await readImplicitLabels(written.buffer);
  assert.ok(after.signals.some((signal) => signal.key === 'c2pa-manifest'));
  assert.ok(after.pngText.some((entry) => entry.keyword === 'parameters'));
});

test('a clean image has no label and an unsupported file is refused', async () => {
  const info = await readImplicitLabels(await photoLike('jpeg'));
  assert.equal(info.hasStandardLabel, false);
  assert.equal(info.hasImplicitLabel, false);
  await assert.rejects(() => readImplicitLabels(Buffer.from('GIF89a not an image')), /Only PNG, JPEG and WebP/);
});

test('a new label needs a producer', async () => {
  const image = await photoLike('png');
  await assert.rejects(() => writeImplicitLabel(image, { contentProducer: '  ' }), RangeError);
});
