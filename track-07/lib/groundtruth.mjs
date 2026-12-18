// Ground truth for the simulated snapshot library: the attribute schema of a generated person, the matcher
// used by the accuracy test, and the English prompt fragment sent to the image model.
// Build time and accuracy test only; the search engine never reads ground truth.

export const COLORS = ['black', 'white', 'gray', 'red', 'blue', 'navy', 'yellow', 'green', 'pink', 'purple', 'orange', 'brown', 'beige'];

const FIELDS = {
  who: (p) => p.who, role: (p) => p.role,
  topColor: (p) => p.top.color, topKind: (p) => p.top.kind,
  bottomColor: (p) => p.bottom.color, bottomKind: (p) => p.bottom.kind,
  bagKind: (p) => p.bag?.kind, bagColor: (p) => p.bag?.color,
  hatColor: (p) => p.hat?.color, extra: (p) => p.extra?.kind, extraColor: (p) => p.extra?.color,
};

/** True when the person satisfies every field of the rule (each field lists the accepted values). */
export function personMatches(person, rule) {
  return Object.entries(rule).every(([k, accepted]) => accepted.includes(FIELDS[k](person)));
}

/** Minutes since midnight from "HH:MM" or an ISO time. */
export const minutes = (t) => { const m = /(\d{1,2}):(\d{2})/.exec(t.includes('T') ? t.split('T')[1] : t); return +m[1] * 60 + +m[2]; };

/** True when the snapshot satisfies the query: a matching person, inside the time window and camera if the query names them. */
export function imageMatches(image, query) {
  if (query.camera && image.camera !== query.camera) return false;
  if (query.time) { const t = minutes(image.time); if (t < minutes(query.time[0]) || t > minutes(query.time[1])) return false; }
  return image.persons.some((p) => personMatches(p, query.match));
}

const article = (w) => (/^[aeiou]/.test(w) ? 'an' : 'a');
const pants = (b) => (b.kind === 'jeans' ? `${b.color === 'blue' ? 'blue' : b.color} jeans` : b.kind === 'skirt' ? `a ${b.color} skirt` : `${b.color} trousers`);

/** English description of one person for the image prompt. */
export function describe(p) {
  if (p.role === 'delivery') return 'a food delivery rider in a bright yellow jacket and yellow helmet riding an electric scooter with a yellow delivery box on the back';
  if (p.role === 'student') return `${article(p.who)} ${p.who === 'boy' ? 'teenage boy' : 'teenage girl'} student wearing a Chinese blue-and-white school uniform tracksuit with a ${p.bag?.color || 'black'} backpack`;
  const who = { child: 'young child about 8 years old', boy: 'teenage boy', girl: 'teenage girl' }[p.who] || p.who;
  const parts = [`${article(who)} ${who} wearing ${article(p.top.color)} ${p.top.color} ${p.top.kind} and ${pants(p.bottom)}`];
  if (p.hat) parts.push(`wearing ${article(p.hat.color)} ${p.hat.color} ${p.hat.kind}`);
  if (p.bag) parts.push({ backpack: `carrying ${article(p.bag.color)} ${p.bag.color} backpack on the back`, handbag: `carrying ${article(p.bag.color)} ${p.bag.color} leather handbag`, suitcase: `pulling ${article(p.bag.color)} ${p.bag.color} rolling suitcase`, 'crossbody bag': `with ${article(p.bag.color)} ${p.bag.color} crossbody bag` }[p.bag.kind]);
  if (p.extra) parts.push({ umbrella: `holding an open ${p.extra.color} umbrella`, stroller: 'pushing a baby stroller', dog: 'walking a small dog on a leash', bicycle: 'riding a bicycle', cane: 'walking slowly with a walking cane', 'shopping bags': 'carrying several paper shopping bags', phone: 'looking at a phone' }[p.extra.kind]);
  return parts.join(', ');
}
