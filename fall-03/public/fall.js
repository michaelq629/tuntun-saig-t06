export const DEFAULTS = { holdSec: 10, confirm: 2, kpMin: 0.3, lieTorso: 55, lieLegs: 45, lieAspect: 1.25, lieAspectStrong: 1.5 };

const KP = { nose: 0, leftEar: 3, rightEar: 4, leftShoulder: 5, rightShoulder: 6, leftHip: 11, rightHip: 12, leftKnee: 13, rightKnee: 14, leftAnkle: 15, rightAnkle: 16 };
const ANGLE_RAMP_HALF_WIDTH = 15;
const ASPECT_RAMP_HALF_WIDTH = 0.3;
const LIE_SCORE_THRESHOLD = 0.5;
const CUE_SCORE = 0.6;
const STRONG_ASPECT_SCORE = 0.7;
const BOX_ONLY_DISCOUNT = 0.8;
const FLAT_BODY = { maxLegRise: 0.35, minAspect: 1, minTorso: 35 };
const FORESHORTENED = { minAspect: 1, minLegRise: 2 };
const FACE_DOWN_TOWARDS_CAMERA = { minAspect: 1.05, maxLegRise: -0.4 };
const COLLAPSED_ON_KNEES = { minHeadDrop: 0.6, maxLegRise: 0.2 };
const BEND = { minTorso: 45, minLegRise: 0.8 };
const STAND_MIN_LEG_RISE = 1.25;
const SIT_MIN_LEG_RISE = 0.55;
const SIT_MIN_ASPECT_WITHOUT_LEGS = 0.9;
const TRACK_MAX_CENTRE_DISTANCE = 0.9;
const TRACK_KEEP_UNSEEN_SEC = 2.5;
const LIE_GAP_TOLERANCE_SEC = 1.5;

const clamp01 = (value) => Math.max(0, Math.min(1, value));
const round2 = (value) => (value == null ? null : Math.round(value * 100) / 100);
const keypoint = (keypoints, index, minConfidence) => (keypoints[index] && keypoints[index][2] >= minConfidence ? keypoints[index] : null);
const midpoint = (a, b) => (a && b ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : a || b);
const degreesFromVertical = (a, b) => (a && b ? Math.atan2(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) * 180 / Math.PI : null);
const ramp = (value, threshold, halfWidth) => clamp01((value - (threshold - halfWidth)) / (2 * halfWidth));

export function classify(person, cfg = DEFAULTS) {
  const { kp, box } = person;
  const point = (index) => keypoint(kp, index, cfg.kpMin);
  const shoulders = midpoint(point(KP.leftShoulder), point(KP.rightShoulder));
  const hips = midpoint(point(KP.leftHip), point(KP.rightHip));
  const knees = midpoint(point(KP.leftKnee), point(KP.rightKnee));
  const ankles = midpoint(point(KP.leftAnkle), point(KP.rightAnkle));
  const head = point(KP.nose) || midpoint(point(KP.leftEar), point(KP.rightEar)) || shoulders;
  const foot = ankles || knees;
  const aspect = box[2] / Math.max(1, box[3]);
  const torso = degreesFromVertical(shoulders, hips);
  const legs = degreesFromVertical(hips, foot);
  const torsoLength = shoulders && hips ? Math.hypot(shoulders[0] - hips[0], shoulders[1] - hips[1]) : box[3] / 3;
  const headDrop = head && hips ? (head[1] - hips[1]) / Math.max(1, torsoLength) : null;
  const legRise = hips && foot ? (foot[1] - hips[1]) / Math.max(1, torsoLength) : null;
  const features = { torso: torso == null ? null : Math.round(torso), legs: legs == null ? null : Math.round(legs), aspect: Math.round(aspect * 100) / 100, legRise: round2(legRise), headDrop: round2(headDrop) };

  let lie = 0;
  if (torso != null) {
    const torsoScore = ramp(torso, cfg.lieTorso, ANGLE_RAMP_HALF_WIDTH);
    const legScore = legs != null ? ramp(legs, cfg.lieLegs, ANGLE_RAMP_HALF_WIDTH) : ramp(aspect, cfg.lieAspect, ASPECT_RAMP_HALF_WIDTH);
    lie = Math.min(torsoScore, legScore);
    if (legRise != null && Math.abs(legRise) < FLAT_BODY.maxLegRise && aspect > FLAT_BODY.minAspect && torso > FLAT_BODY.minTorso) lie = Math.max(lie, CUE_SCORE);
    if (aspect >= cfg.lieAspectStrong) lie = Math.max(lie, STRONG_ASPECT_SCORE);
    if (aspect > FORESHORTENED.minAspect && legRise != null && Math.abs(legRise) > FORESHORTENED.minLegRise) lie = Math.max(lie, CUE_SCORE);
    if (aspect > FACE_DOWN_TOWARDS_CAMERA.minAspect && legRise != null && legRise < FACE_DOWN_TOWARDS_CAMERA.maxLegRise) lie = Math.max(lie, CUE_SCORE);
    if (headDrop != null && headDrop > COLLAPSED_ON_KNEES.minHeadDrop && legRise != null && legRise < COLLAPSED_ON_KNEES.maxLegRise) lie = Math.max(lie, CUE_SCORE);
  } else {
    lie = clamp01((aspect - cfg.lieAspect) / (2 * ASPECT_RAMP_HALF_WIDTH)) * BOX_ONLY_DISCOUNT;
  }
  let pose = 'unknown';
  if (lie >= LIE_SCORE_THRESHOLD) pose = 'lie';
  else if (torso != null && torso > BEND.minTorso && legRise != null && legRise > BEND.minLegRise) pose = 'bend';
  else if (legRise != null) pose = legRise > STAND_MIN_LEG_RISE ? 'stand' : legRise > SIT_MIN_LEG_RISE ? 'sit' : 'squat';
  else if (torso != null) pose = aspect > SIT_MIN_ASPECT_WITHOUT_LEGS ? 'sit' : 'stand';
  return { pose, lie: Math.round(lie * 100) / 100, f: features };
}

function matchTracks(tracks, people) {
  const usedPeople = new Set();
  const candidates = [];
  for (const track of tracks) for (let j = 0; j < people.length; j++) {
    const [x, y, w, h] = people[j].box, [tx, ty, tw, th] = track.box;
    const distance = Math.hypot(x + w / 2 - tx - tw / 2, y + h / 2 - ty - th / 2) / Math.max(w, h, tw, th);
    if (distance < TRACK_MAX_CENTRE_DISTANCE) candidates.push([distance, track, j]);
  }
  candidates.sort((a, b) => a[0] - b[0]);
  const personOfTrack = new Map();
  for (const [, track, j] of candidates) if (!personOfTrack.has(track) && !usedPeople.has(j)) { personOfTrack.set(track, j); usedPeople.add(j); }
  return { personOfTrack, usedPeople };
}

export function runSequence(frames, cfg = DEFAULTS) {
  let tracks = [], nextId = 1;
  const events = [], perFrame = [];
  for (const frame of frames) {
    const people = (frame.people || []).map((p) => ({ ...p, ...classify(p, cfg) }));
    const { personOfTrack, usedPeople } = matchTracks(tracks, people);
    const nextTracks = [];
    for (const track of tracks) {
      const j = personOfTrack.get(track);
      if (j == null) { if (frame.t - track.seen <= TRACK_KEEP_UNSEEN_SEC) nextTracks.push(track); continue; }
      Object.assign(track, { box: people[j].box, seen: frame.t }); people[j].id = track.id; nextTracks.push(track);
    }
    people.forEach((p, j) => { if (!usedPeople.has(j)) { const track = { id: nextId++, box: p.box, seen: frame.t, run: 0, since: null, alerted: false }; p.id = track.id; nextTracks.push(track); } });
    tracks = nextTracks;
    for (const p of people) {
      const track = tracks.find((x) => x.id === p.id);
      if (p.pose === 'lie') { track.run++; if (track.since == null) track.since = frame.t; } else if (frame.t - (track.lieSeen ?? -1e9) > LIE_GAP_TOLERANCE_SEC || p.pose !== 'unknown') { track.run = 0; track.since = null; track.alerted = false; }
      if (p.pose === 'lie') track.lieSeen = frame.t;
      p.down = track.run >= cfg.confirm ? frame.t - track.since : 0;
      if (track.run >= cfg.confirm && p.down >= cfg.holdSec && !track.alerted) {
        track.alerted = true;
        p.alert = true;
        events.push({ id: track.id, t: frame.t, since: track.since, latency: Math.round((frame.t - track.since) * 10) / 10, box: p.box, score: p.score, lie: p.lie });
      }
    }
    perFrame.push({ t: frame.t, people });
  }
  return { perFrame, events };
}

export const POSE_ZH = { stand: '站', sit: '坐', squat: '蹲', bend: '弯腰', lie: '躺地', unknown: '?' };
export const POSE_EN = { stand: 'standing', sit: 'sitting', squat: 'squatting', bend: 'bending', lie: 'on ground', unknown: '?' };
