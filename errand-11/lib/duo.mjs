import crypto from 'node:crypto';
import { qrcodegen } from './vendor/qrcodegen.mjs';

export const HOST_SEAT = 'c01';
export const GUEST_SEAT = 'c02';
export const DUO_SEATS = [HOST_SEAT, GUEST_SEAT];
export const JOIN_CODE = /^[a-z2-9]{6}$/;
const CODE_CHARS = 'abcdefghjkmnpqrstuvwxyz23456789';
const ALL_CATEGORIES = ['food', 'drink', 'parcel', 'shop'];
const AWAKE_HOURS = [['07:00', '23:30']];
const SEAT_RULES = {
  [HOST_SEAT]: { minFee: 4, maxWalk: 20, perDay: 5, doneToday: 0, cats: ALL_CATEGORIES, free: AWAKE_HOURS, counter: true },
  [GUEST_SEAT]: { minFee: 6, maxWalk: 20, perDay: 5, doneToday: 0, cats: ALL_CATEGORIES, free: AWAKE_HOURS, counter: true },
};

export function newJoinCode(isTaken) {
  for (;;) {
    const code = Array.from(crypto.randomBytes(6), (b) => CODE_CHARS[b % CODE_CHARS.length]).join('');
    if (!isTaken(code)) return code;
  }
}

export function makeDuoWorld(world, code) {
  world.duo = { code, tokens: new Map() };
  world.feature = 0;
  world.onlyContacts = DUO_SEATS;
  for (const seat of DUO_SEATS) Object.assign(world.byId[seat], { online: true, rules: structuredClone(SEAT_RULES[seat]) });
  world.setHumans([GUEST_SEAT]);
  return world;
}

const newToken = () => crypto.randomBytes(18).toString('base64url');
const sameToken = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

export function seatOf(duo, token) {
  for (const [seat, own] of duo.tokens) if (sameToken(own, token)) return seat;
  return null;
}

export function claimHost(duo) {
  const token = newToken();
  duo.tokens.set(HOST_SEAT, token);
  return { seat: HOST_SEAT, token };
}

export function joinDuo(duo, token) {
  const seat = seatOf(duo, token);
  if (seat) return { seat, token, rejoined: true };
  if (duo.tokens.has(GUEST_SEAT)) return { full: true };
  const fresh = newToken();
  duo.tokens.set(GUEST_SEAT, fresh);
  return { seat: GUEST_SEAT, token: fresh, rejoined: false };
}

export const mayActAs = (duo, uid, token) => DUO_SEATS.includes(uid) && seatOf(duo, token) === uid;

export const duoSummary = (duo) => ({ code: duo.code, seats: DUO_SEATS, joined: DUO_SEATS.filter((seat) => duo.tokens.has(seat)) });

export function qrSvg(text, { quiet = 2 } = {}) {
  const qr = qrcodegen.QrCode.encodeText(text, qrcodegen.QrCode.Ecc.MEDIUM);
  const size = qr.size + quiet * 2;
  let path = '';
  for (let y = 0; y < qr.size; y++) for (let x = 0; x < qr.size; x++) if (qr.getModule(x, y)) path += `M${x + quiet},${y + quiet}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${path}" fill="#1d1d1f"/></svg>`;
}
