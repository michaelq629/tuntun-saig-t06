// Zone and event rules, shared by the browser (instant re-check when a zone is drawn) and Node (eval scripts, tests).
// Coordinates of zones are fractions of the picture (0–1), so a zone fits any picture size from the same camera.

export const CLASSES = {
  motor: { zh: '机动车', en: 'Motor vehicle', color: '#3B5BDB' },
  nonmotor: { zh: '非机动车', en: 'Non-motor vehicle', color: '#D6336C' },
  person: { zh: '行人', en: 'Pedestrian', color: '#0CA678' },
};
export const ZONE_TYPES = {
  walk: { zh: '步行区', en: 'Walking zone', color: '#0CA678' },
  noentry: { zh: '禁行区', en: 'No-entry zone', color: '#E03131' },
};

// 射线法判断点是否在多边形内：从点向右发一条射线，穿过边的次数为奇数即在内部；对凹多边形也成立。
export function inPoly([x, y], poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// Where an object touches the ground: bottom-centre of its box, as a fraction of the picture.
// 为什么用框底部中点（脚点）：摄像头俯视时，车身上半部会"压"到后方区域上，只有着地点才代表车真正在哪个区域。
export const footPoint = (d, w, h) => [(d.box[0] + d.box[2] / 2) / w, (d.box[1] + d.box[3]) / h];

export function iou(a, b) {
  const x1 = Math.max(a[0], b[0]), y1 = Math.max(a[1], b[1]), x2 = Math.min(a[0] + a[2], b[0] + b[2]), y2 = Math.min(a[1] + a[3], b[1] + b[3]);
  const i = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  return i / (a[2] * a[3] + b[2] * b[3] - i + 1e-9);
}

export const isVehicle = (d) => d.cls === 'motor' || d.cls === 'nonmotor';

// Counts for one picture. Riders (a person on a bicycle/e-bike) belong to their vehicle, not to the pedestrians.
export function counts(res) {
  const c = { motor: 0, nonmotor: 0, person: 0, riders: 0 };
  for (const d of res.dets) {
    if (d.cls === 'person' && d.rider) c.riders++;
    else c[d.cls]++;
  }
  return c;
}

// Vehicles standing inside a zone. 禁行区: any vehicle (机动车 or 非机动车) is a prompt.
// 步行区: a 机动车 is a prompt; 非机动车 may pass slowly there (the fast-through-crowd check watches them).
export function zoneHits(res, zones) {
  const hits = [];
  for (const z of zones) {
    if (!z.points || z.points.length < 3) continue;
    for (const d of res.dets) {
      if (!isVehicle(d)) continue;
      if (z.type === 'walk' && d.cls !== 'motor') continue;
      const p = footPoint(d, res.w, res.h);
      if (inPoly(p, z.points)) hits.push({ zone: z, det: d, at: p, level: levelOf(z, d) });
    }
  }
  return hits;
}
const levelOf = (z, d) => (z.type === 'noentry' ? (d.cls === 'motor' ? 'red' : 'orange') : 'yellow');
