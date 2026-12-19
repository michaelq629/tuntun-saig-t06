import { randomInt } from 'node:crypto';
import { HOUR_MS } from './china-time.mjs';
import { sendNow, scheduleReminders, cancelPendingReminders } from './reminders.mjs';
import { maskName, maskPhone } from './masking.mjs';

export const MAX_PARTY_SIZE = 3;
export const MAX_NAME_CHARS = 20;
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 6;
export const CHECK_IN_OPENS_BEFORE_MS = 3 * HOUR_MS;
export const CHECK_IN_CLOSES_AFTER_MS = 2 * HOUR_MS;
const PHONE_PATTERN = /^1[3-9]\d{9}$/;

export class SignupError extends Error {
  constructor(status, zh, en, field = null) {
    super(en);
    this.status = status;
    this.zh = zh;
    this.field = field;
  }
}

export function validateRegistration(raw = {}) {
  const name = String(raw.name ?? '').replace(/[\u0000-\u001f<>]/g, '').trim();
  if (!name) throw new SignupError(400, '请填写称呼', 'Please enter your name', 'name');
  if ([...name].length > MAX_NAME_CHARS) throw new SignupError(400, `称呼最多 ${MAX_NAME_CHARS} 个字`, `Name is limited to ${MAX_NAME_CHARS} characters`, 'name');
  const phone = String(raw.phone ?? '').replace(/[\s-]/g, '');
  if (!PHONE_PATTERN.test(phone)) throw new SignupError(400, '请填写 11 位手机号（1 开头）', 'Please enter an 11-digit mainland mobile number starting with 1', 'phone');
  const partySize = Number(raw.partySize ?? 1);
  if (!Number.isInteger(partySize) || partySize < 1 || partySize > MAX_PARTY_SIZE) throw new SignupError(400, `每次最多为 ${MAX_PARTY_SIZE} 人报名`, `You can book 1–${MAX_PARTY_SIZE} seats at a time`, 'partySize');
  if (raw.hasConsent !== true) throw new SignupError(400, '请先勾选同意：报名信息仅用于本次活动', 'Please tick the box: your details are used for this event only', 'hasConsent');
  return { name, phone, partySize, lang: raw.lang === 'en' ? 'en' : 'zh' };
}

export function seatsTaken(event) {
  return event.registrations.filter((item) => item.status === 'confirmed').reduce((sum, item) => sum + item.partySize, 0);
}

export function waitlist(event) {
  return event.registrations.filter((item) => item.status === 'waitlist').sort((a, b) => a.createdAt - b.createdAt || a.seq - b.seq);
}

export function signupState(event, now) {
  if (event.purgedAt) return 'deleted';
  if (now > event.plan.signupDeadlineAt) return 'closed';
  return 'open';
}

function newCode(event, random) {
  const used = new Set(event.registrations.map((item) => item.code));
  for (;;) {
    const code = Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[random(CODE_ALPHABET.length)]).join('');
    if (!used.has(code)) return code;
  }
}

export function register(event, raw, now, { random = randomInt } = {}) {
  const state = signupState(event, now);
  if (state === 'deleted') throw new SignupError(410, '这个活动已结束，报名信息已删除', 'This event is over and its sign-up data has been deleted');
  if (state === 'closed') throw new SignupError(409, '报名已截止', 'Sign-up has closed');
  const details = validateRegistration(raw);
  const existing = event.registrations.find((item) => item.phone === details.phone && item.status !== 'cancelled');
  if (existing) return { registration: existing, isDuplicate: true };
  event.registrationSeq = (event.registrationSeq ?? 0) + 1;
  const fits = seatsTaken(event) + details.partySize <= event.plan.input.capacity;
  const registration = { id: `r${event.registrationSeq}`, seq: event.registrationSeq, code: newCode(event, random), ...details, status: fits ? 'confirmed' : 'waitlist', createdAt: now, checkedInAt: null };
  event.registrations.push(registration);
  if (fits) {
    sendNow(event, registration, 'confirm', now);
    scheduleReminders(event, registration, now);
  } else {
    const position = waitlist(event).findIndex((item) => item.id === registration.id) + 1;
    sendNow(event, registration, 'waitlist', now, { position });
    event.peakWaitlist = Math.max(event.peakWaitlist ?? 0, waitlist(event).length);
  }
  return { registration, isDuplicate: false };
}

export function findByCode(event, code) {
  const wanted = String(code ?? '').trim().toUpperCase();
  return event.registrations.find((item) => item.code === wanted) ?? null;
}

function promoteFromWaitlist(event, now) {
  const promoted = [];
  for (const candidate of waitlist(event)) {
    if (seatsTaken(event) + candidate.partySize > event.plan.input.capacity) continue;
    candidate.status = 'confirmed';
    candidate.promotedAt = now;
    sendNow(event, candidate, 'promoted', now);
    scheduleReminders(event, candidate, now);
    promoted.push(candidate);
  }
  return promoted;
}

export function cancel(event, code, now) {
  const registration = findByCode(event, code);
  if (!registration) throw new SignupError(404, '没找到这个确认码', 'No booking with that code');
  if (registration.status === 'cancelled') return { registration, promoted: [] };
  if (now > event.plan.startAt) throw new SignupError(409, '活动已开始，不能再取消', 'The event has started; it can no longer be cancelled');
  const wasConfirmed = registration.status === 'confirmed';
  registration.status = 'cancelled';
  registration.cancelledAt = now;
  cancelPendingReminders(event, registration.id);
  sendNow(event, registration, 'cancelled', now);
  return { registration, promoted: wasConfirmed ? promoteFromWaitlist(event, now) : [] };
}

export function checkIn(event, code, now) {
  const registration = findByCode(event, code);
  if (!registration) throw new SignupError(404, '没找到这个确认码', 'No booking with that code');
  if (registration.status !== 'confirmed') throw new SignupError(409, '这个确认码不是正式报名（候补或已取消）', 'That code is not a confirmed booking (waitlisted or cancelled)');
  if (now < event.plan.startAt - CHECK_IN_OPENS_BEFORE_MS) throw new SignupError(409, '签到在活动开始前 3 小时开放', 'Check-in opens 3 hours before the start');
  if (now > event.plan.endAt + CHECK_IN_CLOSES_AFTER_MS) throw new SignupError(409, '活动已结束，签到已关闭', 'The event is over; check-in is closed');
  if (!registration.checkedInAt) registration.checkedInAt = now;
  return registration;
}

export function organiserView(registration, event) {
  const position = registration.status === 'waitlist' ? waitlist(event).findIndex((item) => item.id === registration.id) + 1 : null;
  return {
    id: registration.id,
    code: registration.code,
    name: maskName(registration.name),
    phone: maskPhone(registration.phone),
    partySize: registration.partySize,
    status: registration.status,
    waitlistPosition: position,
    createdAt: registration.createdAt,
    checkedInAt: registration.checkedInAt,
    promotedAt: registration.promotedAt ?? null,
  };
}

export function participantView(registration, event) {
  return {
    ...organiserView(registration, event),
    messages: event.outbox.filter((item) => item.registrationId === registration.id).map((item) => ({ kind: item.kind, text: item.text, sentAt: item.sentAt })),
    upcoming: event.reminders.filter((item) => item.registrationId === registration.id && item.status === 'scheduled').map((item) => ({ kind: item.kind, dueAt: item.dueAt })),
  };
}
