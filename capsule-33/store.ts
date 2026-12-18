import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// Cards are saved only after the owner confirms. Nothing from the chat is stored: only the confirmed letter,
// the optional picture, and hashes of the owner's secrets.
//  - id:       128-bit random token, the card URL /c/<id> (what goes on the NFC card). Not listed anywhere.
//  - ownerKey: 256-bit random secret in an HttpOnly cookie on the phone that saved it. We keep only its SHA-256.
//  - PIN:      4–8 digits the owner chooses, so they can open it from any phone in ten years. scrypt + salt.
//  - public:   false by default. Only the owner can flip it.

export type Card = {
  id: string;
  ownerHashes: string[]; // one per phone that saved or unlocked it
  pinSalt: string;
  pinHash: string;
  public: boolean;
  createdAt: string;
  openAt: string;
  name: string;
  title: string;
  letter: string;
  lang: "zh" | "en";
  ownRatio: number;
  durationSec: number | null;
  image: { ext: string; mime: string; ai: boolean } | null;
  sample?: boolean; // made by the guided tour
};

export const ID_RE = /^[A-Za-z0-9_-]{22}$/;

export class Store {
  dir: string;
  constructor(dataDir: string) {
    this.dir = join(dataDir, "cards");
    mkdirSync(this.dir, { recursive: true });
  }
  private path(id: string, ext = "json") {
    if (!ID_RE.test(id)) throw new Error("bad id");
    return join(this.dir, `${id}.${ext}`);
  }
  get(id: string): Card | null {
    if (!ID_RE.test(id)) return null;
    const p = this.path(id);
    if (!existsSync(p)) return null;
    return JSON.parse(readFileSync(p, "utf8")) as Card;
  }
  put(card: Card) {
    const p = this.path(card.id);
    writeFileSync(p + ".tmp", JSON.stringify(card, null, 2), { mode: 0o600 });
    renameSync(p + ".tmp", p);
  }
  putImage(id: string, ext: string, bytes: Buffer) {
    writeFileSync(this.path(id, ext), bytes, { mode: 0o600 });
  }
  image(card: Card): Buffer | null {
    if (!card.image) return null;
    const p = this.path(card.id, card.image.ext);
    return existsSync(p) ? readFileSync(p) : null;
  }
  delete(card: Card) {
    if (card.image) rmSync(this.path(card.id, card.image.ext), { force: true });
    rmSync(this.path(card.id), { force: true });
  }
}

export function newToken(bytes: number): string {
  return randomBytes(bytes).toString("base64url");
}

export function sha256(s: string): string {
  return createHash("sha256").update(s).digest("hex");
}

export function hashPin(pin: string, salt = randomBytes(16).toString("hex")): { salt: string; hash: string } {
  return { salt, hash: scryptSync(pin, salt, 32).toString("hex") };
}

export function checkPin(card: Card, pin: string): boolean {
  const a = Buffer.from(hashPin(pin, card.pinSalt).hash, "hex");
  const b = Buffer.from(card.pinHash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

export function checkOwnerKey(card: Card, key: string | undefined): boolean {
  if (!key) return false;
  const a = Buffer.from(sha256(key), "hex");
  return card.ownerHashes.some((h) => {
    const b = Buffer.from(h, "hex");
    return a.length === b.length && timingSafeEqual(a, b);
  });
}

// Wrong PINs: 5 per card, then a 15-minute lock. A 4-digit PIN behind a 128-bit URL is plenty with this.
const fails = new Map<string, { n: number; until: number }>();
export function pinLocked(id: string): number {
  const f = fails.get(id);
  return f && f.until > Date.now() ? Math.ceil((f.until - Date.now()) / 60_000) : 0;
}
export function pinFailed(id: string) {
  const f = fails.get(id) ?? { n: 0, until: 0 };
  f.n++;
  if (f.n >= 5) {
    f.until = Date.now() + 15 * 60_000;
    f.n = 0;
  }
  fails.set(id, f);
}
export function pinOk(id: string) {
  fails.delete(id);
}
