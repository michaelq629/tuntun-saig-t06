import { createEvent } from '../lib/events.mjs';
import { SAMPLE_INPUT } from '../lib/sample-event.mjs';
import { chinaTimeToEpoch, DAY_MS } from '../lib/china-time.mjs';

export const NOW = chinaTimeToEpoch('2026-12-19', '10:00');
export const PUBLIC_URL = 'https://event-t04.besafr.app';

export function makeEvent(input = {}, { now = NOW, kind = 'user', slug = 'test01' } = {}) {
  return createEvent({ ...SAMPLE_INPUT, ...input }, { id: `e-${slug}`, slug, now, publicUrl: PUBLIC_URL, kind });
}

export function seededRandom(seed = 7) {
  let state = seed;
  return (max) => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state % max;
  };
}

export function person(index, overrides = {}) {
  return { name: `测试${index}`, phone: `1370000${String(1000 + index).slice(-4)}`, partySize: 1, hasConsent: true, ...overrides };
}

export function daysFromNow(days) {
  return new Date(NOW + days * DAY_MS + 8 * 3_600_000).toISOString().slice(0, 10);
}
