import sharp from 'sharp';
import { detectExplicitLabel } from './explicit.mjs';
import { assertImplicitLabelsKept, pixelFingerprint, readImplicitLabels, writeImplicitLabel } from './implicit.mjs';
import { stampVisibleLabel } from './stamp.mjs';

export async function checkImage(buffer, fileName = '') {
  const implicit = await readImplicitLabels(buffer);
  const { width, height } = await sharp(buffer, { failOn: 'none' }).metadata();
  const explicit = await detectExplicitLabel(buffer);
  return {
    fileName,
    format: implicit.format,
    width,
    height,
    sizeBytes: buffer.length,
    fingerprint: await pixelFingerprint(buffer),
    explicit,
    implicit
  };
}

export async function labelImage(buffer, { explicit = {}, implicit = {} }) {
  const before = await checkImage(buffer);
  let current = buffer;
  let explicitStep = { requested: Boolean(explicit.enabled), stamped: false };
  if (explicit.enabled && before.explicit.hasExplicitLabel) {
    explicitStep = { requested: true, stamped: false, reason: 'already-labelled', existing: before.explicit.best };
  } else if (explicit.enabled) {
    const occupied = before.explicit.textLines.map((line) => line.box);
    explicitStep = { requested: true, ...await stampVisibleLabel(current, { text: explicit.text, corner: explicit.corner, occupied }) };
    current = explicitStep.buffer;
    delete explicitStep.buffer;
    assertImplicitLabelsKept(before.implicit, await readImplicitLabels(current));
  }
  let implicitStep = { requested: Boolean(implicit.enabled) };
  if (implicit.enabled) {
    const written = await writeImplicitLabel(current, implicit);
    current = written.buffer;
    implicitStep = { requested: true, label: written.label, preserved: written.preserved, added: written.added, unchanged: written.unchanged, pixelsUnchanged: written.pixelsUnchanged };
  }
  const after = await checkImage(current);
  return { buffer: current, before, after, explicitStep, implicitStep };
}
