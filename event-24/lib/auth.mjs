import { randomBytes, timingSafeEqual, createHash } from 'node:crypto';

export const SESSION_COOKIE = 'ev24_session';
export const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
export const MAX_FAILURES = 10;
export const FAILURE_WINDOW_MS = 10 * 60 * 1000;

const digest = (value) => createHash('sha256').update(String(value)).digest();

export class FailureLimiter {
  constructor() {
    this.failures = new Map();
  }

  isLockedOut(key, now) {
    const recent = (this.failures.get(key) ?? []).filter((at) => now - at < FAILURE_WINDOW_MS);
    this.failures.set(key, recent);
    return recent.length >= MAX_FAILURES;
  }

  recordFailure(key, now) {
    this.failures.set(key, [...(this.failures.get(key) ?? []), now]);
  }
}

export class Gate {
  constructor(pin) {
    this.pinDigest = digest(pin);
    this.sessions = new Map();
    this.limiter = new FailureLimiter();
  }

  login(pin, key, now) {
    if (this.limiter.isLockedOut(key, now)) return { status: 'locked' };
    if (!timingSafeEqual(digest(pin), this.pinDigest)) {
      this.limiter.recordFailure(key, now);
      return { status: 'wrong' };
    }
    const token = randomBytes(24).toString('base64url');
    this.sessions.set(token, now + SESSION_TTL_MS);
    return { status: 'ok', token };
  }

  isValid(token, now) {
    const expiresAt = token ? this.sessions.get(token) : undefined;
    if (!expiresAt) return false;
    if (expiresAt < now) {
      this.sessions.delete(token);
      return false;
    }
    return true;
  }

  logout(token) {
    this.sessions.delete(token);
  }
}

export function cookieToken(header) {
  const match = String(header ?? '').split(';').map((part) => part.trim()).find((part) => part.startsWith(`${SESSION_COOKIE}=`));
  return match ? match.slice(SESSION_COOKIE.length + 1) : null;
}

export function sessionCookie(token, { isSecure, maxAgeMs = SESSION_TTL_MS }) {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${Math.floor(maxAgeMs / 1000)}${isSecure ? '; Secure' : ''}`;
}
